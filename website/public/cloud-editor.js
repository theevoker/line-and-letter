'use strict';

(()=>{
  const id=new URLSearchParams(location.search).get('id');
  const path='/api/documents/'+id;
  const status=document.getElementById('save');
  let ready=false;
  let previous='';
  let version;
  let share;
  let timer;
  let saving;
  let conflict=false;

  function clean(html) {
    const template=document.createElement('template');
    template.innerHTML=html;
    const safe=document.createDocumentFragment();
    const allowed=new Set(['P','DIV','SPAN','BR','H1','H2','H3','BLOCKQUOTE','B','I','U','STRONG','EM','UL','OL','LI','FONT','PRE','S','SUB','SUP']);
    const fonts=new Set(['Georgia','Arial','Calibri','Times New Roman','Courier New','Verdana']);
    function append(from,to,depth) {
      if(depth>64)return;
      for(const child of from.childNodes) {
        if(child.nodeType===Node.TEXT_NODE) {to.append(document.createTextNode(child.textContent));continue;}
        if(child.nodeType!==Node.ELEMENT_NODE)continue;
        if(!allowed.has(child.tagName)) {
          if(!['SCRIPT','STYLE','IFRAME','OBJECT','TEMPLATE','SVG','MATH'].includes(child.tagName.toUpperCase()))append(child,to,depth+1);
          continue;
        }
        const copy=document.createElement(child.tagName.toLowerCase());
        const align=child.style.textAlign||child.getAttribute('align');
        if(paragraphAlignments.has(align))copy.style.textAlign=align;
        const dir=child.getAttribute('dir');
        if(['auto','rtl','ltr'].includes(dir))copy.dir=dir;
        const color=child.style.color||child.getAttribute('color')||'';
        if(/^(#[0-9a-f]{3,8}|rgba?\([\d., %]+\)|[a-z]{3,20})$/i.test(color))copy.style.color=color;
        const font=(child.style.fontFamily||child.getAttribute('face')||'').replace(/["']/g,'');
        if(fonts.has(font))copy.style.fontFamily=font;
        const fontSize=child.getAttribute('size');
        if(child.tagName==='FONT'&&/^[1-7]$/.test(fontSize))copy.setAttribute('size',fontSize);
        if(/^\d{1,2}px$/.test(child.style.fontSize))copy.style.fontSize=child.style.fontSize;
        if(['bold','700'].includes(child.style.fontWeight))copy.style.fontWeight='bold';
        if(child.style.fontStyle==='italic')copy.style.fontStyle='italic';
        if(child.style.textDecorationLine==='underline')copy.style.textDecorationLine='underline';
        if(child.hasAttribute('data-manual-niqqud'))copy.setAttribute('data-manual-niqqud','');
        for(const key of ['auto-niqqud','niqqud-source']) {
          const value=child.getAttribute('data-'+key)||'';
          if(/^[\p{Script=Hebrew}\p{M}׳״'\-]{1,100}$/u.test(value))copy.setAttribute('data-'+key,value);
        }
        append(child,copy,depth+1);
        to.append(copy);
      }
    }
    append(template.content,safe,0);
    return safe;
  }
  function getDraft() {
    return {title:title.value,html:editor.innerHTML,body:editor.innerText,
      spacing:editor.style.lineHeight,alignment:draftAlignment(),language:language.value,autoNiqqud:autoNiqqud.checked};
  }
  async function api(url,method='GET',body) {
    const response=await fetch(url,{method,headers:body?{'Content-Type':'application/json'}:undefined,
      body:body?JSON.stringify(body):undefined});
    const data=await response.json();
    if(!response.ok)throw Object.assign(new Error(data.error),{status:response.status});
    return data;
  }
  async function flush() {
    clearTimeout(timer);
    if(conflict)throw new Error('A newer version was saved elsewhere. Copy your changes before reloading.');
    if(saving) {await saving;return flush();}
    const snapshot=getDraft();
    const serialized=JSON.stringify(snapshot);
    if(serialized===previous)return;
    saving=api(path,'PUT',{...snapshot,version}).then(result=>{
      version=result.version;
      previous=serialized;
      status.textContent='Saved to your account';
    }).catch(error=>{
      if(error.status===409)conflict=true;
      status.textContent=error.message;
      throw error;
    }).finally(()=>{saving=null;});
    await saving;
  }
  window.saveCloudDraft=()=>{
    if(!ready||conflict||JSON.stringify(getDraft())===previous)return;
    status.textContent='Saving…';
    clearTimeout(timer);
    timer=setTimeout(()=>flush().catch(()=>{}),550);
  };
  window.addEventListener('beforeunload',event=>{
    if(ready&&JSON.stringify(getDraft())!==previous)event.preventDefault();
  });
  editor.addEventListener('paste',event=>{
    if(!ready||!event.clipboardData)return;
    event.preventDefault();
    document.execCommand('insertText',false,event.clipboardData.getData('text/plain'));
  },true);
  editor.addEventListener('drop',event=>event.preventDefault(),true);
  const shareButton=document.createElement('button');
  shareButton.textContent='Share';
  shareButton.className='export';
  shareButton.disabled=true;
  document.getElementById('export').before(shareButton);
  const documents=document.createElement('a');
  documents.href='/editor';
  documents.textContent='Documents';
  documents.className='export cloud-back';
  title.before(documents);

  const dialog=document.createElement('dialog');
  dialog.className='cloud-share';
  dialog.innerHTML='<h2>Share document</h2><p>Anyone with the link can read the latest saved version.</p><label>Read-only link <input readonly></label><div><button data-action="link">Create link</button><button data-action="copy">Copy link</button><button data-action="revoke">Revoke link</button></div><button data-action="publish">Publish as poem</button><form method="dialog"><button>Close</button></form><p role="status"></p>';
  document.body.append(dialog);
  const feedback=dialog.querySelector('[role=status]');
  const url=dialog.querySelector('input');
  function showLink() {
    url.value=share?location.origin+'/editor?share='+share:'';
    dialog.querySelector('[data-action=copy]').disabled=!share;
    dialog.querySelector('[data-action=revoke]').disabled=!share;
    dialog.querySelector('[data-action=link]').disabled=Boolean(share);
  }
  shareButton.onclick=()=>{feedback.textContent='';showLink();dialog.showModal();};
  dialog.addEventListener('click',async event=>{
    const action=event.target.dataset.action;
    if(!action)return;
    const control=event.target;
    control.disabled=true;
    try {
      if(action==='link') {
        await flush();
        share=(await api(path+'/share','POST')).share;
      } else if(action==='copy') {
        url.select();
        if(navigator.clipboard) {await navigator.clipboard.writeText(url.value);feedback.textContent='Link copied.';}
        else feedback.textContent='Link selected. Copy it with your keyboard.';
      } else if(action==='revoke') {
        await api(path+'/share','DELETE');
        share=null;
        feedback.textContent='Link revoked.';
      } else if(action==='publish' && confirm('Publish this document as a poem in the public feed?')) {
        await flush();
        const draft=getDraft();
        await api('/api/poems','POST',{title:draft.title||'Untitled document',body:draft.body});
        feedback.textContent='Published in the poetry feed.';
      }
    } catch(error) {feedback.textContent=error.message;}
    finally {control.disabled=false;showLink();}
  });
  (async()=>{
    if(!/^[a-f0-9]{32}$/.test(id||''))throw new Error('Choose a document from your list.');
    const doc=await api(path);
    title.value=doc.title;
    editor.replaceChildren(clean(doc.html||''));
    editor.style.lineHeight=['1','1.25','1.5','2'].includes(doc.spacing)?doc.spacing:'';
    document.getElementById('spacing').value=editor.style.lineHeight;
    editor.style.textAlign=paragraphAlignments.has(doc.alignment)?doc.alignment:'';
    language.value=['auto','en','he'].includes(doc.language)?doc.language:'auto';
    autoNiqqud.checked=doc.autoNiqqud!==false;
    version=doc.version;
    share=doc.share;
    previous=JSON.stringify(getDraft());
    ready=true;
    editor.contentEditable='true';
    title.disabled=false;
    shareButton.disabled=false;
    updateDraft();
    refreshReview();
    status.textContent='Saved to your account';
  })().catch(error=>{status.textContent=error.status===401?'Sign in from Documents to open this draft.':error.message;});
})();
