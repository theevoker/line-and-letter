'use strict';
const { randomBytes, createHash } = require('node:crypto');

module.exports = ({db,origin,secure,json,problem,readJson,currentUser,signIn})=>{
  db.exec(`
    CREATE TABLE IF NOT EXISTS documents (
      id TEXT PRIMARY KEY, owner INTEGER NOT NULL REFERENCES users(id), title TEXT NOT NULL,
      draft TEXT NOT NULL, version INTEGER NOT NULL DEFAULT 1, updated TEXT NOT NULL,
      share TEXT UNIQUE
    );
    CREATE INDEX IF NOT EXISTS documents_owner ON documents(owner,updated);
    CREATE TABLE IF NOT EXISTS comments (
      id INTEGER PRIMARY KEY, poem_id INTEGER NOT NULL REFERENCES poems(id) ON DELETE CASCADE,
      author INTEGER NOT NULL REFERENCES users(id), body TEXT NOT NULL, created TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS comments_poem ON comments(poem_id,id);
    CREATE TABLE IF NOT EXISTS friendships (
      sender INTEGER NOT NULL REFERENCES users(id), recipient INTEGER NOT NULL REFERENCES users(id),
      accepted INTEGER NOT NULL DEFAULT 0, PRIMARY KEY(sender,recipient), CHECK(sender<>recipient)
    );
    CREATE TABLE IF NOT EXISTS google_users (
      subject TEXT PRIMARY KEY, account INTEGER NOT NULL REFERENCES users(id)
    );
    CREATE TABLE IF NOT EXISTS google_states (
      state TEXT PRIMARY KEY, browser TEXT NOT NULL, verifier TEXT NOT NULL, expires INTEGER NOT NULL,
      destination TEXT NOT NULL
    );
  `);
  const token=()=>randomBytes(32).toString('base64url');
  const hash=value=>createHash('sha256').update(value).digest('base64url');
  const now=()=>new Date().toISOString();
  const text=value=>typeof value==='string'?value:'';
  const authenticate=req=>{
    const user=currentUser(req);
    if (!user) throw problem(401,'Sign in to continue.');
    return user;
  };
  const googleId=process.env.GOOGLE_CLIENT_ID;
  const googleSecret=process.env.GOOGLE_CLIENT_SECRET;
  const googleEnabled=Boolean(googleId && googleSecret && (secure || new URL(origin).hostname==='localhost'));
  const callback=origin+'/api/auth/google/callback';
  const browserCookie=secure?'__Host-llgoogle':'llgoogle';
  const redirect=(res,to)=>{
    res.writeHead(303,{Location:to,'Cache-Control':'no-store','Referrer-Policy':'no-referrer'});
    res.end();
  };

  async function google(req,res,url) {
    if (!googleEnabled) throw problem(503,'Google sign-in is unavailable.');
    if (url.pathname==='/api/auth/google') {
      const state=token(), browser=token(), verifier=token();
      const destination=url.searchParams.get('next')==='editor'?'/editor':'/';
      db.prepare('DELETE FROM google_states WHERE expires<=?').run(Date.now());
      db.prepare('INSERT INTO google_states VALUES(?,?,?,?,?)').run(hash(state),hash(browser),verifier,Date.now()+300000,destination);
      res.setHeader('Set-Cookie',browserCookie+'='+browser+'; Path=/; HttpOnly; SameSite=Lax; Max-Age=300'+(secure?'; Secure':''));
      const query=new URLSearchParams({client_id:googleId,redirect_uri:callback,response_type:'code',scope:'openid profile',
        state,code_challenge:hash(verifier),code_challenge_method:'S256'});
      return redirect(res,'https://accounts.google.com/o/oauth2/v2/auth?'+query);
    }
    const state=url.searchParams.get('state')||'';
    const code=url.searchParams.get('code')||'';
    const browser=(req.headers.cookie||'').split(';').map(x=>x.trim()).find(x=>x.startsWith(browserCookie+'='))?.slice(browserCookie.length+1)||'';
    const saved=db.prepare('DELETE FROM google_states WHERE state=? AND browser=? AND expires>? RETURNING verifier,destination').get(hash(state),hash(browser),Date.now());
    if (!saved || !code) return redirect(res,'/?signin=failed#account');
    try {
      const exchange=await fetch('https://oauth2.googleapis.com/token',{method:'POST',signal:AbortSignal.timeout(10000),
        body:new URLSearchParams({client_id:googleId,client_secret:googleSecret,redirect_uri:callback,code,
          grant_type:'authorization_code',code_verifier:saved.verifier})});
      if (!exchange.ok) throw Error();
      const {access_token:access}=await exchange.json();
      if (!access) throw Error();
      const profile=await fetch('https://openidconnect.googleapis.com/v1/userinfo',
        {headers:{Authorization:'Bearer '+access},signal:AbortSignal.timeout(10000)});
      if (!profile.ok) throw Error();
      const identity=await profile.json();
      if (typeof identity.sub!=='string'||!identity.sub||identity.sub.length>255) throw Error();
      // Google subjects have their own sign-in records. Matching email or name never links an existing account.
      db.exec('BEGIN IMMEDIATE');
      let id;
      try {
        id=db.prepare('SELECT account FROM google_users WHERE subject=?').get(identity.sub)?.account;
        if (!id) {
          const username='google_'+randomBytes(8).toString('hex');
          const name=text(identity.name).trim().slice(0,60)||'Google user';
          id=db.prepare('INSERT INTO users(username,display,salt,password) VALUES(?,?,?,?)').run(username,name,'','').lastInsertRowid;
          db.prepare('INSERT INTO google_users VALUES(?,?)').run(identity.sub,id);
        }
        db.exec('COMMIT');
      } catch(error) {db.exec('ROLLBACK');throw error;}
      signIn(req,res,id);
      return redirect(res,saved.destination);
    } catch {return redirect(res,'/?signin=failed#account');}
  }

  return {googleEnabled, route:async(req,res,url)=>{
    const path=url.pathname, method=req.method;
    if (method==='GET' && ['/api/auth/google','/api/auth/google/callback'].includes(path)) {
      await google(req,res,url);return true;
    }
    const shared=/^\/api\/shared\/([\w-]{43})$/.exec(path);
    if (method==='GET' && shared) {
      const doc=db.prepare('SELECT title,draft FROM documents WHERE share=?').get(shared[1]);
      if (!doc) throw problem(404,'This shared document is unavailable.');
      json(res,200,{title:doc.title,body:JSON.parse(doc.draft).body||''});return true;
    }
    const docId=/^\/api\/documents\/([a-f0-9]{32})(\/share)?$/.exec(path);
    if (path==='/api/documents'||docId) {
      const user=authenticate(req);
      if (path==='/api/documents'&&method==='GET') {
        json(res,200,{documents:db.prepare('SELECT id,title,updated FROM documents WHERE owner=? ORDER BY updated DESC LIMIT 500').all(user.id)});return true;
      }
      if (path==='/api/documents'&&method==='POST') {
        const id=randomBytes(16).toString('hex');
        db.prepare('INSERT INTO documents(id,owner,title,draft,updated) VALUES(?,?,?,?,?)').run(id,user.id,'Untitled document','{}',now());
        json(res,201,{id});return true;
      }
      if (!docId) return false;
      const doc=db.prepare('SELECT * FROM documents WHERE id=? AND owner=?').get(docId[1],user.id);
      if (!doc) throw problem(404,'Document not found.');
      if (docId[2]&&method==='POST') {
        const share=doc.share||token();
        db.prepare('UPDATE documents SET share=? WHERE id=?').run(share,doc.id);
        json(res,200,{share});return true;
      }
      if (docId[2]&&method==='DELETE') {
        db.prepare('UPDATE documents SET share=NULL WHERE id=?').run(doc.id);
        json(res,200,{});return true;
      }
      if (docId[2]) return false;
      if (method==='GET') {
        json(res,200,{...JSON.parse(doc.draft),title:doc.title,version:doc.version,share:doc.share});return true;
      }
      if (method==='DELETE') {
        db.prepare('DELETE FROM documents WHERE id=?').run(doc.id);
        json(res,200,{});return true;
      }
      if (method==='PUT') {
        const input=await readJson(req,256*1024);
        const draft={html:text(input.html),body:text(input.body),spacing:text(input.spacing).slice(0,6),
          alignment:text(input.alignment).slice(0,10),language:text(input.language).slice(0,4),autoNiqqud:input.autoNiqqud===true};
        const title=text(input.title).trim()||'Untitled document';
        if (draft.html.length>180000||draft.body.length>45000||title.length>100) throw problem(400,'The document exceeds its size limit.');
        const result=db.prepare('UPDATE documents SET title=?,draft=?,version=version+1,updated=? WHERE id=? AND version=?')
          .run(title,JSON.stringify(draft),now(),doc.id,Number.isInteger(input.version)?input.version:0);
        if (!result.changes) throw problem(409,'A newer version was saved elsewhere.');
        json(res,200,{version:input.version+1});return true;
      }
      return false;
    }

    const commentPath=/^\/api\/poems\/(\d{1,15})\/comments$/.exec(path);
    if (commentPath) {
      const poem=Number(commentPath[1]);
      if (method==='GET') {
        const rows=db.prepare('SELECT comments.id,body,created,username,display FROM comments JOIN users ON author=users.id WHERE poem_id=? ORDER BY comments.id DESC LIMIT 100').all(poem);
        json(res,200,{comments:rows.reverse()});return true;
      }
      if (method==='POST') {
        const author=authenticate(req);
        const body=text((await readJson(req)).body).trim();
        if (!body||body.length>1500) throw problem(400,'Enter a comment up to 1,500 characters.');
        const result=db.prepare('INSERT INTO comments(poem_id,author,body,created) SELECT id,?,?,? FROM poems WHERE id=?').run(author.id,body,now(),poem);
        if (!result.changes) throw problem(404,'Poem not found.');
        json(res,201,{});return true;
      }
    }
    const commentId=/^\/api\/comments\/(\d{1,15})$/.exec(path);
    if (commentId&&method==='DELETE') {
      const author=authenticate(req);
      if (!db.prepare('DELETE FROM comments WHERE id=? AND author=?').run(Number(commentId[1]),author.id).changes) throw problem(404,'Comment not found.');
      json(res,200,{});return true;
    }

    if (path==='/api/friends') {
      const me=authenticate(req);
      if (method==='GET') {
        const rows=db.prepare(`SELECT username,display,CASE WHEN accepted=1 THEN 'friend' WHEN recipient=? THEN 'incoming' ELSE 'outgoing' END AS status
          FROM friendships JOIN users ON users.id=CASE WHEN sender=? THEN recipient ELSE sender END
          WHERE sender=? OR recipient=? ORDER BY username`).all(me.id,me.id,me.id,me.id);
        json(res,200,{people:rows});return true;
      }
      if (method==='POST') {
        const input=await readJson(req);
        const other=db.prepare('SELECT id FROM users WHERE username=?').get(text(input.username).trim().replace(/^@/,'').toLowerCase());
        if (!other||other.id===me.id) throw problem(404,'Enter another user’s username.');
        const action=input.action;
        if (action==='request') {
          db.prepare(`INSERT INTO friendships(sender,recipient) SELECT ?,? WHERE NOT EXISTS
            (SELECT 1 FROM friendships WHERE (sender=? AND recipient=?) OR (sender=? AND recipient=?))`)
            .run(me.id,other.id,me.id,other.id,other.id,me.id);
        } else if (action==='accept'||action==='decline') {
          const sql=action==='accept'?'UPDATE friendships SET accepted=1':'DELETE FROM friendships';
          if (!db.prepare(sql+' WHERE sender=? AND recipient=? AND accepted=0').run(other.id,me.id).changes) throw problem(404,'Friend request not found.');
        } else if (action==='remove'||action==='cancel') {
          const sql=action==='cancel'?'accepted=0 AND sender=? AND recipient=?':'accepted=1 AND ((sender=? AND recipient=?) OR (recipient=? AND sender=?))';
          const args=action==='cancel'?[me.id,other.id]:[me.id,other.id,me.id,other.id];
          db.prepare('DELETE FROM friendships WHERE '+sql).run(...args);
        } else throw problem(400,'Unknown friend action.');
        json(res,200,{});return true;
      }
    }
    return false;
  }};
};
