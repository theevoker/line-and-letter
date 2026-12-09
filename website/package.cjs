'use strict';
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { execFileSync } = require('node:child_process');

const output = path.resolve(process.argv[2] || 'line-and-letter-website.tar.gz');
const staging = fs.mkdtempSync(path.join(os.tmpdir(), 'line-letter-web-'));
try {
  for (const name of ['start.cjs','server.cjs','features.cjs','password-accounts.cjs','package.json','DEPLOY.md','public']) {
    fs.cpSync(path.join(__dirname,name),path.join(staging,name),{recursive:true});
  }
  fs.copyFileSync(path.join(__dirname,'..','docs','index.html'),path.join(staging,'public','editor.html'));
  fs.copyFileSync(path.join(__dirname,'..','THIRD-PARTY-NOTICES.txt'),path.join(staging,'THIRD-PARTY-NOTICES.txt'));
  execFileSync('tar',['-czf',output,'-C',staging,'.']);
  console.log(output);
} finally {
  fs.rmSync(staging,{recursive:true,force:true});
}
