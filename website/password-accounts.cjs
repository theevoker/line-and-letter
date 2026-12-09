'use strict';
const {randomBytes,createHash,scrypt,timingSafeEqual}=require('node:crypto');
const {promisify}=require('node:util');
const passwordKey=promisify(scrypt);
const random=()=>randomBytes(32).toString('base64url');
const hash=value=>createHash('sha256').update(value).digest('hex');
const clean=value=>typeof value==='string'?value.trim():'';
const validEmail=value=>value.length<=254 && /^[a-z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-z0-9-]+(?:\.[a-z0-9-]+)+$/i.test(value);
const anonymousSalt=randomBytes(16).toString('hex');

module.exports=({db,origin,secure,problem,readJson,json,publicUser,signIn,limitAuth})=>{
  db.exec(`
    CREATE TABLE IF NOT EXISTS password_emails (
      user_id INTEGER PRIMARY KEY REFERENCES users(id), email TEXT NOT NULL UNIQUE
    );
    CREATE TABLE IF NOT EXISTS email_challenges (
      browser TEXT PRIMARY KEY, email TEXT NOT NULL, code TEXT NOT NULL, created INTEGER NOT NULL,
      attempts INTEGER NOT NULL DEFAULT 0, username TEXT NOT NULL, display TEXT NOT NULL,
      salt TEXT NOT NULL, password TEXT NOT NULL, existing INTEGER
    );
    CREATE INDEX IF NOT EXISTS email_challenges_delivery ON email_challenges(email,created);
  `);
  const key=process.env.RESEND_API_KEY;
  const from=process.env.EMAIL_FROM;
  const emailEnabled=Boolean(key&&from);
  const cookie=secure?'__Host-llverify':'llverify';
  const minutes=15;
  const expires=minutes*60*1000;
  const setBrowser=(res,value,age)=>res.setHeader('Set-Cookie',cookie+'='+value+'; Path=/; HttpOnly; SameSite=Lax; Max-Age='+age+(secure?'; Secure':''));

  async function verification(res,email,details) {
    if(!emailEnabled)throw problem(503,'Email verification is unavailable. The site owner needs to configure email delivery.');
    const time=Date.now();
    const browser=random();
    const code=randomBytes(8).toString('base64url');
    db.prepare('DELETE FROM email_challenges WHERE created<?').run(time-expires);
    if(db.prepare('SELECT 1 FROM email_challenges WHERE email=? AND created>?').get(email,time-60000)) {
      throw problem(429,'A code was already requested for this address. Wait a minute before trying again.');
    }
    db.prepare('INSERT INTO email_challenges (browser,email,code,created,username,display,salt,password,existing) VALUES(?,?,?,?,?,?,?,?,?)')
      .run(hash(browser),email,hash(code),time,details.username,details.display,details.salt,details.password,details.id??null);
    try {
      const message=await fetch('https://api.resend.com/emails',{
        method:'POST',signal:AbortSignal.timeout(10000),
        headers:{Authorization:'Bearer '+key,'Content-Type':'application/json'},
        body:JSON.stringify({from,to:[email],subject:'Your Line & Letter verification code',
          text:'Your Line & Letter verification code is '+code+'.\n\nEnter it in the same browser at '+origin+'. It expires in '+minutes+' minutes. If you did not request it, ignore this email.'})
      });
      if(!message.ok)throw Error('provider HTTP '+message.status);
      await message.body?.cancel();
    } catch(error) {
      db.prepare('DELETE FROM email_challenges WHERE browser=?').run(hash(browser));
      console.error('Email verification delivery failed:',error.message);
      throw problem(502,'Could not send the verification email. Please try again later.');
    }
    setBrowser(res,browser,minutes*60);
    json(res,202,{verificationRequired:true});
  }

  async function verify(req,res) {
    const code=clean((await readJson(req)).code);
    const browser=(req.headers.cookie||'').split(';').map(value=>value.trim())
      .find(value=>value.startsWith(cookie+'='))?.slice(cookie.length+1)||'';
    if(!/^[A-Za-z0-9_-]{43}$/.test(browser)||!/^[A-Za-z0-9_-]{11}$/.test(code))throw problem(400,'Enter the complete code from your email in the browser that requested it.');
    const browserHash=hash(browser);
    const challenge=db.prepare('UPDATE email_challenges SET attempts=attempts+1 WHERE browser=? AND created>=? AND attempts<8 RETURNING *')
      .get(browserHash,Date.now()-expires);
    if(!challenge||!timingSafeEqual(Buffer.from(challenge.code,'hex'),Buffer.from(hash(code),'hex')))throw problem(400,'The code is incorrect or expired. Request a new code if needed.');
    db.exec('BEGIN IMMEDIATE');
    let user;
    try {
      db.prepare('DELETE FROM email_challenges WHERE browser=?').run(browserHash);
      if(db.prepare('SELECT 1 FROM password_emails WHERE email=?').get(challenge.email))throw problem(409,'That email address already belongs to an account.');
      let id=challenge.existing;
      if(id) {
        const previous=db.prepare('SELECT password FROM users WHERE id=?').get(id);
        if(!previous?.password || previous.password!==challenge.password || db.prepare('SELECT 1 FROM password_emails WHERE user_id=?').get(id)) {
          throw problem(409,'This account has already been verified or changed.');
        }
      } else {
        const result=db.prepare('INSERT INTO users(username,display,salt,password) VALUES(?,?,?,?) ON CONFLICT(username) DO NOTHING')
          .run(challenge.username,challenge.display,challenge.salt,challenge.password);
        if(!result.changes)throw problem(409,'That username is already taken. Choose another username.');
        id=result.lastInsertRowid;
      }
      db.prepare('INSERT INTO password_emails VALUES(?,?)').run(id,challenge.email);
      db.prepare('DELETE FROM sessions WHERE user_id=?').run(id);
      user=db.prepare('SELECT id,username,display FROM users WHERE id=?').get(id);
      db.exec('COMMIT');
    } catch(error) {
      db.exec('ROLLBACK');
      throw error;
    }
    signIn(req,res,user.id);
    const session=res.getHeader('Set-Cookie');
    setBrowser(res,'',0);
    res.setHeader('Set-Cookie',[session,res.getHeader('Set-Cookie')]);
    json(res,200,{user:publicUser(user)});
  }

  return {emailEnabled,route:async(req,res,url)=>{
    const route=url.pathname;
    if(req.method!=='POST'||!['/api/login','/api/register','/api/verify-email'].includes(route))return false;
    if(!limitAuth(req.socket.remoteAddress))throw problem(429,'Too many attempts. Try again in a minute.');
    if(route==='/api/verify-email') {await verify(req,res);return true;}
    const input=await readJson(req);
    const username=clean(input.username).toLowerCase();
    const email=clean(input.email).toLowerCase();
    const password=typeof input.password==='string'?input.password:'';
    if(!validEmail(email))throw problem(400,'Enter a valid email address.');
    if(password.length<10||password.length>128)throw problem(400,'Use a password between 10 and 128 characters.');
    if(route==='/api/register') {
      if(!/^[a-z0-9_]{3,24}$/.test(username))throw problem(400,'Use 3–24 letters, numbers or underscores for your username.');
      const display=clean(input.display);
      if(!display||display.length>60)throw problem(400,'Enter a display name of up to 60 characters.');
      if(db.prepare('SELECT 1 FROM users WHERE username=?').get(username))throw problem(409,'That username is already taken.');
      if(db.prepare('SELECT 1 FROM password_emails WHERE email=?').get(email))throw problem(409,'That email address already belongs to an account.');
      const salt=randomBytes(16).toString('hex');
      const key=await passwordKey(password,salt,64);
      await verification(res,email,{username,display,salt,password:key.toString('hex')});
    } else if(username) {
      const user=db.prepare('SELECT users.* FROM users LEFT JOIN password_emails ON users.id=password_emails.user_id WHERE username=? AND email IS NULL').get(username);
      const key=await passwordKey(password,user?.salt||anonymousSalt,64);
      if(!user?.password||!timingSafeEqual(key,Buffer.from(user.password,'hex')))throw problem(401,'Username or password is incorrect, or this account already has a verified email.');
      if(db.prepare('SELECT 1 FROM password_emails WHERE email=?').get(email))throw problem(409,'That email address already belongs to an account.');
      await verification(res,email,user);
    } else {
      const user=db.prepare('SELECT users.* FROM users JOIN password_emails ON user_id=users.id WHERE email=?').get(email);
      const key=await passwordKey(password,user?.salt||anonymousSalt,64);
      if(!user?.password||!timingSafeEqual(key,Buffer.from(user.password,'hex')))throw problem(401,'Incorrect email or password. If you have an older account, verify it first.');
      signIn(req,res,user.id);
      json(res,200,{user:publicUser(user)});
    }
    return true;
  }};
};
