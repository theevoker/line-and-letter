'use strict';
const $ = selector => document.querySelector(selector);
let user=null;
const returnToEditor=new URLSearchParams(location.search).get('next')==='editor';
let register=false;
let legacy=false;
let emailEnabled=false;
let resumeWriting=false;
let next=null;
let loading=false;
const auth=$('#credentials');
const verification=$('#verify-email');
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
  $('#friends').hidden=!value;
  $('#friends-link').hidden=!value;
  if(value) loadFriends();
  $('#account').hidden=true;
  $('#publish').hidden=!value;
  $('#byline').textContent=value?'Publishing as '+value.display+' (@'+value.username+')':'';
  $('#publish-status').textContent='';
}
function authMode(create,oldAccount=false) {
  register=create;
  legacy=oldAccount;
  verification.hidden=true;
  auth.hidden=false;
  $('#username-field').hidden=!create&&!oldAccount;
  auth.elements.username.required=create||oldAccount;
  auth.elements.username.disabled=!create&&!oldAccount;
  $('#legacy').hidden=create||oldAccount;
  $('#auth-config').textContent=(create||oldAccount)&&!emailEnabled?'Email verification is unavailable until the site owner sets up email delivery.':'';

  $('#account-title').textContent=create?'Create an account':oldAccount?'Verify an older account':'Sign in';
  $('#account-submit').textContent=create?'Create account':oldAccount?'Send verification code':'Sign in';
  $('#swap').textContent=create||oldAccount?'Sign in instead':'Create an account';
  $('#display-field').hidden=!create;
  auth.elements.display.required=create;
  auth.elements.password.autocomplete=create?'new-password':'current-password';
  $('#account-status').textContent='';
}
function openAccount() {
  $('#account').hidden=false;
  $('#account').scrollIntoView({block:'start'});
  (verification.hidden?auth.elements.email:verification.elements.code).focus({preventScroll:true});
}
$('#account-button').onclick=()=>{resumeWriting=false;openAccount();};
$('#swap').onclick=()=>authMode(!register&&!legacy);
$('#legacy').onclick=()=>authMode(false,true);
$('#request-again').onclick=()=>{
  authMode(register,legacy);
  auth.elements.email.focus();
  $('#account-status').textContent='Enter your details again to request a new code.';
};
$('#write-link').onclick=event=>{
  if(user) return;
  event.preventDefault();
  resumeWriting=true;
  openAccount();
};
async function completeSignIn(account) {
  auth.reset();
  verification.reset();
  authMode(false);
  setUser(account);
  if(returnToEditor){location.href='/editor';return;}
  if(resumeWriting) {
    $('#publish').scrollIntoView({block:'start'});
    composer.elements.title.focus({preventScroll:true});
  }
  await loadFeed();
}
auth.onsubmit=async event=>{
  event.preventDefault();
  const submit=$('#account-submit');
  submit.disabled=true;
  try {
    const result=await api(register?'register':'login','POST',Object.fromEntries(new FormData(auth)));
    if(result.verificationRequired) {
      auth.elements.password.value='';
      auth.hidden=true;
      verification.hidden=false;
      verification.reset();
      $('#verify-status').textContent='';
      verification.elements.code.focus();
    } else await completeSignIn(result.user);
  } catch(error) { $('#account-status').textContent=error.message; }
  finally { submit.disabled=false; }
};
verification.onsubmit=async event=>{
  event.preventDefault();
  const submit=verification.querySelector('[type=submit]');
  submit.disabled=true;
  try {
    const {user:account}=await api('verify-email','POST',{code:verification.elements.code.value});
    await completeSignIn(account);
  } catch(error) {$('#verify-status').textContent=error.message;}
  finally {submit.disabled=false;}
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
function commentsFor(poem) {
  const details=node('details','','comments');
  details.append(node('summary','Comments'));
  const list=node('div','','comment-list');
  const status=node('p','','status');
  status.setAttribute('role','status');
  details.append(list,status);
  let loaded=false;
  async function refresh() {
    try {
      const {comments}=await api('poems/'+poem.id+'/comments');
      list.replaceChildren();
      for(const comment of comments) {
        const row=node('article','','comment');
        const by=node('bdi',comment.display+' (@'+comment.username+')');
        const body=node('p',comment.body);
        body.dir='auto';
        row.append(by,body);
        if(comment.username===user?.username) {
          const remove=node('button','Delete comment');
          remove.onclick=async()=>{
            try {await api('comments/'+comment.id,'DELETE');await refresh();}
            catch(error){status.textContent=error.message;}
          };
          row.append(remove);
        }
        list.append(row);
      }
      status.textContent=comments.length?'':'No comments yet.';
      loaded=true;
    } catch(error){status.textContent=error.message;}
  }
  details.addEventListener('toggle',()=>{if(details.open&&!loaded)refresh();});
  if(user) {
    const form=node('form','');
    const label=node('label','Write a comment');
    const input=node('textarea','');
    input.rows=2;
    input.maxLength=1500;
    input.required=true;
    input.dir='auto';
    label.append(input);
    const send=node('button','Post comment');
    send.type='submit';
    form.append(label,send);
    form.onsubmit=async event=>{
      event.preventDefault();
      send.disabled=true;
      try {await api('poems/'+poem.id+'/comments','POST',{body:input.value});form.reset();await refresh();}
      catch(error){status.textContent=error.message;}
      finally{send.disabled=false;}
    };
    details.append(form);
  } else details.append(node('p','Sign in to leave a comment.','meta'));
  return details;
}
async function friendAction(username,action) {
  try {
    await api('friends','POST',{username,action});
    $('#friend-status').textContent=action==='request'?'Friend request sent or already pending.':'';
    await loadFriends();
  } catch(error) { $('#friend-status').textContent=error.message; }
}
async function loadFriends() {
  try {
    const {people}=await api('friends');
    const list=$('#friend-list');
    list.replaceChildren();
    const actions={
      incoming:[['Accept','accept'],['Decline','decline']],
      outgoing:[['Cancel request','cancel']],
      friend:[['Remove friend','remove']]
    };
    for(const person of people) {
      const row=node('div','','friend-row');
      row.append(node('bdi',person.display+' (@'+person.username+')'),
        node('span',{incoming:'Incoming request',outgoing:'Request sent',friend:'Friend'}[person.status],'meta'));
      for(const [label,action] of actions[person.status]) {
        const button=node('button',label);
        button.type='button';
        button.onclick=async()=>{button.disabled=true;await friendAction(person.username,action);button.disabled=false;};
        row.append(button);
      }
      list.append(row);
    }
  } catch(error){$('#friend-status').textContent=error.message;}
}
$('#friends-link').addEventListener('click',loadFriends);
$('#friend-form').onsubmit=async event=>{
  event.preventDefault();
  const form=event.currentTarget;
  await friendAction(form.elements.username.value,'request');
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
  article.append(title,meta,body,commentsFor(poem));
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
  try {
    const config=await api('me');
    emailEnabled=config.emailEnabled;
    setUser(config.user);
    $('#google-status').hidden=Boolean(config.googleEnabled);
    $('#google').hidden=!config.googleEnabled;
    if(returnToEditor) $('#google').href='/api/auth/google?next=editor';
    if(!config.user && (location.hash==='#account'||returnToEditor))openAccount();
    if(new URLSearchParams(location.search).get('signin')==='failed'){
      openAccount();
      $('#account-status').textContent='Google sign-in could not be completed. Please try again.';
    }
  }
  catch(error) { $('#account-status').textContent=error.message; }
  await loadFeed();
})();
