'use strict';

const { createServer } = require('node:http');
const { createHash, randomBytes, scrypt, timingSafeEqual } = require('node:crypto');
const { promisify } = require('node:util');
const { mkdirSync, createReadStream, readFileSync, statSync, existsSync } = require('node:fs');
const { join, resolve } = require('node:path');
const { DatabaseSync } = require('node:sqlite');

const passwordKey = promisify(scrypt);
const dataDirectory = resolve(process.env.DATA_DIR || join(__dirname, 'data'));
const host = process.env.HOST || '127.0.0.1';
const port = Number(process.env.PORT || 3000);
const origin = new URL(process.env.PUBLIC_ORIGIN || 'http://localhost:' + port).origin;
const secure = origin.startsWith('https:');
const sessionAge = 30 * 86400;
const cookieName = secure ? '__Host-lineletter' : 'lineletter';
const editorPath = join(__dirname, 'public', 'editor.html');
mkdirSync(dataDirectory, { recursive:true, mode:0o700 });
const db = new DatabaseSync(join(dataDirectory, 'poetry.sqlite'));
db.exec(`
  PRAGMA journal_mode=WAL;
  PRAGMA foreign_keys=ON;
  PRAGMA busy_timeout=5000;
  CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY, username TEXT UNIQUE NOT NULL,
    display TEXT NOT NULL, salt TEXT NOT NULL, password TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS sessions (
    token TEXT PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id), expires INTEGER NOT NULL
  );
  CREATE INDEX IF NOT EXISTS sessions_expires ON sessions(expires);
  CREATE TABLE IF NOT EXISTS poems (
    id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER NOT NULL REFERENCES users(id),
    title TEXT NOT NULL, body TEXT NOT NULL, created TEXT NOT NULL
  );
`);

const publicUser = row => ({username:row.username, display:row.display});
const digest = token => createHash('sha256').update(token).digest('hex');
const now = () => Math.floor(Date.now()/1000);
const tokenFor = req => (req.headers.cookie || '').split(';').map(x=>x.trim()).find(x=>x.startsWith(cookieName+'='))?.slice(cookieName.length+1);
const tokenHash = req => {const token=tokenFor(req); return token && /^[A-Za-z0-9_-]{43}$/.test(token) ? digest(token) : '';};
const currentUser = req => db.prepare('SELECT users.id,users.username,users.display FROM sessions JOIN users ON users.id=sessions.user_id WHERE token=? AND expires>?').get(tokenHash(req),now());
function sessionCookie(token, age) {
  return cookieName+'='+token+'; Path=/; HttpOnly; SameSite=Lax; Max-Age='+age+(secure?'; Secure':'');
}
function signIn(req, res, id) {
  const token=randomBytes(32).toString('base64url');
  db.prepare('DELETE FROM sessions WHERE expires<=? OR token=?').run(now(),tokenHash(req));
  db.prepare('INSERT INTO sessions VALUES(?,?,?)').run(digest(token),id,now()+sessionAge);
  res.setHeader('Set-Cookie',sessionCookie(token,sessionAge));
}

const files = new Map([
  ['/', ['index.html','text/html; charset=utf-8']],
  ['/site.css', ['site.css','text/css; charset=utf-8']],
  ['/site.js', ['site.js','text/javascript; charset=utf-8']],
  ['/editor', ['documents.html','text/html; charset=utf-8']],
  ['/documents.js', ['documents.js','text/javascript; charset=utf-8']],
  ['/cloud-editor.js', ['cloud-editor.js','text/javascript; charset=utf-8']],
  ['/editor/write', [existsSync(editorPath)?editorPath:join(__dirname,'..','docs','index.html'),'text/html; charset=utf-8']]
]);
const attempts = new Map();
function limitAuth(address) {
  const time=Date.now();
  for (const [key, record] of attempts) if (record.expires<=time) attempts.delete(key);
  const key=address || 'unknown';
  const record=attempts.get(key) || {count:0,expires:time+60000};
  if (record.count>=12) return false;
  record.count++;
  attempts.set(key,record);
  return true;
}
function json(res, status, value) {
  res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'});
  res.end(JSON.stringify(value));
}
function problem(status, message) { return Object.assign(new Error(message),{status}); }
async function readJson(req, limit=48*1024) {
  if ((req.headers['content-type']||'').split(';')[0].trim()!=='application/json') throw problem(415,'Use JSON for this request.');
  let bytes=0;
  const chunks=[];
  for await (const chunk of req.iterator({destroyOnReturn:false})) {
    bytes+=chunk.length;
    if (bytes>limit) {req.resume(); throw problem(413,'This submission is too large.');}
    chunks.push(chunk);
  }
  try {
    const value=JSON.parse(Buffer.concat(chunks).toString('utf8'));
    if (!value || typeof value!=='object' || Array.isArray(value)) throw Error();
    return value;
  } catch { throw problem(400,'Invalid submission.'); }
}
function normalized(value) { return typeof value==='string'?value.trim():''; }
const anonymousSalt=randomBytes(16).toString('hex');
const features=require('./features.cjs')({db,origin,secure,json,problem,readJson,currentUser,signIn});
const cloudEditor=readFileSync(files.get('/editor/write')[0],'utf8').replace(/<\/html>\s*$/i,'<script src="/cloud-editor.js"></script></html>');

const server=createServer(async (req,res)=>{
  res.setHeader('X-Content-Type-Options','nosniff');
  res.setHeader('Referrer-Policy','same-origin');
  res.setHeader('X-Frame-Options','DENY');
  try {
    const url=new URL(req.url,origin);
    const path=url.pathname;
    const method=req.method;
    if (path==='/editor/write' && (method==='GET'||method==='HEAD')) {
      res.writeHead(200,{'Content-Type':'text/html; charset=utf-8','Content-Length':Buffer.byteLength(cloudEditor)});
      res.end(method==='HEAD'?undefined:cloudEditor);return;
    }
    if (files.has(path) && (method==='GET'||method==='HEAD')) {
      const [file,type]=files.get(path);
      const location=join(__dirname,'public',file);
      res.setHeader('Content-Security-Policy',"default-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'");
      res.writeHead(200,{'Content-Type':type,'Content-Length':statSync(location).size});
      if (method==='HEAD') res.end();
      else createReadStream(location).on('error',()=>res.destroy()).pipe(res);
      return;
    }
    if (!path.startsWith('/api/')) throw problem(404,'Page not found.');
    if (method!=='GET' && (req.headers.origin!==origin || req.headers['sec-fetch-site']==='cross-site')) throw problem(403,'Open the website at its configured address before submitting.');
    if (await features.route(req,res,url)) return;
    if (method==='GET' && path==='/api/me') {
      const user=currentUser(req);
      return json(res,200,{user:user?publicUser(user):null,googleEnabled:features.googleEnabled});
    }
    if (method==='POST' && (path==='/api/register'||path==='/api/login')) {
      if (!limitAuth(req.socket.remoteAddress)) throw problem(429,'Too many attempts. Try again in a minute.');
      const input=await readJson(req);
      const username=normalized(input.username).toLowerCase();
      const password=typeof input.password==='string'?input.password:'';
      if (!/^[a-z0-9_]{3,24}$/.test(username)) throw problem(400,'Use 3–24 letters, numbers or underscores for your username.');
      if (password.length<10||password.length>128) throw problem(400,'Use a password between 10 and 128 characters.');
      if (path==='/api/register') {
        const display=normalized(input.display);
        if (!display||display.length>60) throw problem(400,'Enter a display name of up to 60 characters.');
        const salt=randomBytes(16).toString('hex');
        const key=await passwordKey(password,salt,64);
        const result=db.prepare('INSERT INTO users (username,display,salt,password) VALUES (?,?,?,?) ON CONFLICT(username) DO NOTHING').run(username,display,salt,key.toString('hex'));
        if (!result.changes) throw problem(409,'That username is already taken.');
        signIn(req,res,result.lastInsertRowid);
        return json(res,201,{user:{username,display}});
      }
      const user=db.prepare('SELECT * FROM users WHERE username=?').get(username);
      const key=await passwordKey(password,(user?.password ? user.salt : anonymousSalt),64);
      if (!user?.password||!timingSafeEqual(key,Buffer.from(user.password,'hex'))) throw problem(401,'Incorrect username or password.');
      signIn(req,res,user.id);
      return json(res,200,{user:publicUser(user)});
    }
    if (method==='POST' && path==='/api/logout') {
      db.prepare('DELETE FROM sessions WHERE token=?').run(tokenHash(req));
      res.setHeader('Set-Cookie',sessionCookie('',0));
      return json(res,200,{});
    }
    if (method==='GET' && path==='/api/poems') {
      const before=url.searchParams.get('before');
      if (before!==null && (!/^\d{1,15}$/.test(before) || Number(before)<1)) throw problem(400,'Invalid feed cursor.');
      const rows=db.prepare('SELECT poems.id,title,body,created,username,display FROM poems JOIN users ON users.id=poems.user_id WHERE (? IS NULL OR poems.id < ?) ORDER BY poems.id DESC LIMIT 21').all(before,before);
      const poems=rows.slice(0,20);
      return json(res,200,{poems,next:rows.length>20?poems.at(-1).id:null});
    }
    if (method==='POST' && path==='/api/poems') {
      const user=currentUser(req);
      if (!user) throw problem(401,'Sign in to publish.');
      const {title:rawTitle,body:rawBody}=await readJson(req);
      const title=normalized(rawTitle);
      const body=typeof rawBody==='string'?rawBody.replace(/\r\n?/g,'\n'):'';
      if (!title||title.length>120||!body.trim()||body.length>10000) throw problem(400,'Enter a title up to 120 characters and a poem up to 10,000 characters.');
      const created=new Date().toISOString();
      const result=db.prepare('INSERT INTO poems (user_id,title,body,created) VALUES (?,?,?,?)').run(user.id,title,body,created);
      return json(res,201,{id:result.lastInsertRowid});
    }
    const poemId=/^\/api\/poems\/(\d{1,15})$/.exec(path);
    if (method==='DELETE' && poemId) {
      const user=currentUser(req);
      if (!user) throw problem(401,'Sign in to delete a poem.');
      const result=db.prepare('DELETE FROM poems WHERE id=? AND user_id=?').run(Number(poemId[1]),user.id);
      if (!result.changes) throw problem(404,'Poem not found.');
      return json(res,200,{});
    }
    throw problem(404,'Page not found.');
  } catch(error) {
    if (!error.status) console.error(error);
    if (!res.headersSent) json(res,error.status||500,{error:error.status?error.message:'Something went wrong.'});
    else res.end();
  }
});
server.listen(port,host,()=>console.log('Line & Letter listening at '+origin));
