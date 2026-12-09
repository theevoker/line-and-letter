'use strict';

const byId=id=>document.getElementById(id);
const notice=message=>{byId('doc-status').textContent=message;};
const link=new URLSearchParams(location.search).get('share');
async function request(url,method='GET') {
  const response=await fetch('/api/'+url,{method});
  const body=await response.json();
  if(!response.ok)throw new Error(body.error);
  return body;
}
function node(tag,text,className) {
  const el=document.createElement(tag);
  el.textContent=text;
  if(className)el.className=className;
  return el;
}
async function load() {
  const list=byId('doc-list');
  if(link!==null) {
    byId('heading').textContent='Shared document';
    if(!/^[\w-]{43}$/.test(link))throw new Error('This shared link is invalid.');
    const doc=await request('shared/'+link);
    byId('heading').textContent=doc.title;
    byId('heading').dir='auto';
    document.title=doc.title+' · Line & Letter';
    const body=node('article',doc.body,'poem verse');
    body.dir='auto';
    list.replaceChildren(body);
    notice('Read-only');
    return;
  }
  const {user}=await request('me');
  if(!user) {
    byId('sign-in').hidden=false;
    notice('Sign in to open your documents from any device.');
    return;
  }
  const {documents}=await request('documents');
  byId('new-doc').hidden=false;
  notice(documents.length?'Saved to your account.':'Start a document to save it to your account.');
  list.replaceChildren();
  for(const doc of documents) {
    const row=node('article','','surface document-row');
    const open=node('a',doc.title);
    open.dir='auto';
    open.href='/editor/write?id='+doc.id;
    const date=node('time',new Date(doc.updated).toLocaleString(),'meta');
    date.dateTime=doc.updated;
    const remove=node('button','Delete');
    remove.type='button';
    remove.onclick=async()=>{
      if(!confirm('Delete “'+doc.title+'” and revoke its shared link?'))return;
      remove.disabled=true;
      try {await request('documents/'+doc.id,'DELETE'); await load();}
      catch(error) {notice(error.message);remove.disabled=false;}
    };
    row.append(open,date,remove);
    list.append(row);
  }
}
byId('new-doc').onclick=async()=>{
  byId('new-doc').disabled=true;
  try { const {id}=await request('documents','POST'); location.href='/editor/write?id='+id; }
  catch(error) {notice(error.message);byId('new-doc').disabled=false;}
};
load().catch(error=>notice(error.message));
