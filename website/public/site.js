'use strict';
const $ = selector => document.querySelector(selector);
let user=null;
let register=false;
let resumeWriting=false;
let next=null;
let loading=false;
const auth=$('#credentials');
const composer=$('#composer');

async function api(path,method='GET',body) {
  const options={method};
  if (body!==undefined) {
    options.headers={'Content-Type':'application/json'};
    options.body=JSON.stringify(body);
  }
  const response=await fetch('/api/'+path,options);
  const data=await response.json();
  if (!response.ok) throw new Error(data.error);
  return data;
}
function node(tag,text,className) {
  const item=document.createElement(tag);
  item.textContent=text;
  if(className) item.className=className;
  return item;
}
function setUser(value) {
  user=value;
  $('#account-button').hidden=Boolean(value);
  $('#logout').hidden=!value;
  $('#account').hidden=true;
  $('#publish').hidden=!value;
  $('#byline').textContent=value?'Publishing as '+value.display+' (@'+value.username+')':'';
  $('#publish-status').textContent='';
}
function authMode(create) {
  register=create;
  $('#account-title').textContent=create?'Create an account':'Sign in';
  $('#account-submit').textContent=create?'Create account':'Sign in';
  $('#swap').textContent=create?'Sign in instead':'Create an account';
  $('#display-field').hidden=!create;
  auth.elements.display.required=create;
  auth.elements.password.autocomplete=create?'new-password':'current-password';
  $('#account-status').textContent='';
}
function openAccount() {
  $('#account').hidden=false;
  $('#account').scrollIntoView({block:'start'});
  auth.elements.username.focus({preventScroll:true});
}
$('#account-button').onclick=()=>{resumeWriting=false;openAccount();};
$('#swap').onclick=()=>authMode(!register);
$('#write-link').onclick=event=>{
  if(user) return;
  event.preventDefault();
  resumeWriting=true;
  openAccount();
};
auth.onsubmit=async event=>{
  event.preventDefault();
  const submit=$('#account-submit');
  submit.disabled=true;
  try {
    const {user:account}=await api(register?'register':'login','POST',Object.fromEntries(new FormData(auth)));
    auth.reset();
    setUser(account);
    if(resumeWriting) {
      $('#publish').scrollIntoView({block:'start'});
      composer.elements.title.focus({preventScroll:true});
    }
    await loadFeed();
  } catch(error) { $('#account-status').textContent=error.message; }
  finally { submit.disabled=false; }
};
$('#logout').onclick=async()=>{
  try {
    await api('logout','POST',{});
    composer.reset();
    setUser(null);
    await loadFeed();
  } catch(error) { $('#feed-status').textContent=error.message; }
};
composer.onsubmit=async event=>{
  event.preventDefault();
  const submit=composer.querySelector('button');
  submit.disabled=true;
  try {
    await api('poems','POST',Object.fromEntries(new FormData(composer)));
    composer.reset();
    $('#publish-status').textContent='Your poem is published.';
    await loadFeed();
    $('#feed').scrollIntoView({block:'start'});
  } catch(error) { $('#publish-status').textContent=error.message; }
  finally { submit.disabled=false; }
};
function poemCard(poem) {
  const article=node('article','','poem');
  const title=node('h3',poem.title);
  title.dir='auto';
  const date=new Date(poem.created);
  const time=node('time',date.toLocaleDateString());
  time.dateTime=poem.created;
  const meta=node('p','','meta');
  const author=node('bdi',poem.display+' (@'+poem.username+')');
  meta.append(author,' · ',time);
  const body=node('p',poem.body,'verse');
  body.dir='auto';
  article.append(title,meta,body);
  if(user?.username===poem.username) {
    const remove=node('button','Delete poem');
    remove.type='button';
    remove.onclick=async()=>{
      if(!window.confirm('Delete “'+poem.title+'” from the feed?')) return;
      remove.disabled=true;
      try { await api('poems/'+poem.id,'DELETE'); await loadFeed(); }
      catch(error) { $('#feed-status').textContent=error.message; remove.disabled=false; }
    };
    article.append(remove);
  }
  return article;
}
async function loadFeed(older=false) {
  if(loading) { if(older)return; await loading; return loadFeed(); }
  if(older&&!next)return;
  const more=$('#more');
  const status=$('#feed-status');
  more.disabled=true;
  $('#refresh').disabled=true;
  loading=(async()=>{
    try {
      const result=await api('poems'+(older?'?before='+next:''));
      if(!older)$('#poems').replaceChildren();
      $('#poems').append(...result.poems.map(poemCard));
      next=result.next;
      more.hidden=!next;
      status.textContent=$('#poems').children.length?'':'No poems have been published yet.';
    } catch(error) { status.textContent=error.message; }
    finally { more.disabled=false; $('#refresh').disabled=false; }
  })();
  await loading;
  loading=false;
}
$('#more').onclick=()=>loadFeed(true);
$('#refresh').onclick=()=>loadFeed();
(async()=>{
  authMode(false);
  try { setUser((await api('me')).user); }
  catch(error) { $('#account-status').textContent=error.message; }
  await loadFeed();
})();
