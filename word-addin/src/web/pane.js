'use strict';
const $ = selector => document.querySelector(selector);
const status = message => { $('#status').textContent = message; };
const showModelStatus = message => { $('#model-status').textContent = message; };
const modes = ['review','niqqud','rhyme','rhythm'];
function element(tag,text,className) {
  const result = document.createElement(tag);
  if (text) result.textContent = text;
  if (className) result.className = className;
  return result;
}
async function run(action) {
  try { await action(); }
  catch (error) { status(error.message || 'Word could not complete this action.'); }
}
function button(text,action) {
  const result = element('button',text);
  result.type = 'button';
  result.addEventListener('click', () => run(action));
  return result;
}
function bind(id,action) {
  $('#' + id).addEventListener('click',()=>run(action));
}
function showMode(mode) {
  for (const name of modes) {
    $('#' + name).hidden = name !== mode;
    const control = $('[data-mode="' + name + '"]');
    if (name === mode) control.setAttribute('aria-current','page');
    else control.removeAttribute('aria-current');
  }
  status('');
}

const inFlight = new Map();
let requestId = 0;
let reviewSerial = 0;
let manualSerial = 0;
function word(action, options) {
  return new Promise((resolve,reject)=>{
    const id = ++requestId;
    inFlight.set(id,{resolve,reject});
    window.chrome.webview.postMessage({id,action,...options});
  });
}
window.chrome.webview.addEventListener('message',({data})=>{
  const pending = inFlight.get(data.id);
  if (!pending) return;
  inFlight.delete(data.id);
  if (data.error) pending.reject(new Error(data.error));
  else pending.resolve(data.value);
});
const isBackground = new URLSearchParams(location.search).get("mode")==="background";
const scope = slot => word('scope',{slot});
const applyEdits = (snapshot, edits) => word('apply',{
  key:snapshot.key,text:snapshot.text,edits:[...edits].sort((a,b)=>b.start-a.start)
});
async function scanReview() {
  const serial = ++reviewSerial;
  const snapshot = await scope('review');
  if (serial!==reviewSerial) return;
  const findings = $('#findings');
  findings.replaceChildren();
  const issues = reviewDraft(wordLines(snapshot.text));
  for (const issue of issues.slice(0,100)) {
    const card = element('article','','card');
    const excerpt = element('p',issue.original.trim());
    excerpt.dir = 'auto';
    card.append(element('strong',issue.kind),excerpt,element('p',issue.message));
    const act = async pointed => {
      if (serial!==reviewSerial) throw new Error('Review the current text again.');
      const changed = await applyEdits(snapshot,[{start:issue.range.start,original:issue.original,pointed}]);
      if (!changed) throw new Error('The text changed. Review it again.');
      if (pointed===null) status('Passage selected in Word.');
      else {
        snapshot.text = snapshot.text.slice(0,issue.range.start) + pointed + snapshot.text.slice(issue.range.end);
        ++reviewSerial;
        findings.replaceChildren();
        status('Suggestion applied. Review again to refresh the results.');
      }
    };
    card.append(button('Find in Word',()=>act(null)));
    if (issue.replacement) card.append(button('Apply “'+issue.replacement+'”',()=>act(issue.replacement)));
    findings.append(card);
  }
  if (!issues.length) findings.append(element('p','No suggestions in this text.'));
}
async function pointSnapshot(snapshot, target, allowFinalWord) {
  const lines = wordLines(snapshot.text);
  const line = target===null ? null : lines.find(({offset,text})=>offset<=target && target<=offset+text.length);
  const cursor = line ? line.text.slice(0,target-line.offset).trimEnd().length : 0;
  const sentence = line && sentenceSlices(line.text).find(part=>part.start<cursor && cursor<=part.end);
  const selected = sentence ? {...sentence,line,includeLastWord:allowFinalWord || target>line.offset+sentence.end || /[\s.!?…׃]$/u.test(line.text.slice(0,target-line.offset)) || sentence.end<line.text.length} : null;
  if (target !== null && !selected) return 0;
  const changes = await niqqudEdits(lines,selected,phonikudReady);
  if (target !== null && !isBackground) return 0;
  return changes.length ? applyEdits(snapshot,changes.map(({original,pointed,line,start})=>({original,pointed,start:line.offset+start}))) : 0;
}
async function pointSelection() {
  status('Adding niqqud…');
  const changed = await pointSnapshot(await scope('current'),null,true);
  status(changed ? 'Updated '+changed+(changed===1?' word.':' words.') : 'No eligible unpointed words were changed.');
}
async function editNiqqud() {
  const serial = ++manualSerial;
  const container = $('#readings');
  container.replaceChildren();
  const snapshot = await scope('manual');
  if (serial!==manualSerial) return;
  const word = snapshot.text.trim();
  const tokens = hebrewTokens(word);
  if (tokens.length!==1 || tokens[0][0]!==word) throw new Error('Select exactly one Hebrew word in Word.');
  const readings = rankNiqqud(word,tokens,0);
  const permitted = new Set([hebrewKey(word),...readings.map(reading=>hebrewKey(reading.pointed))]);
  const apply = async value => {
    if (!permitted.has(hebrewKey(value))) throw new Error('Keep the spelling of the selected word.');
    if (serial!==manualSerial) throw new Error('Select the word again.');
    const count = await applyEdits(snapshot,[{start:snapshot.text.indexOf(word),original:word,pointed:value}]);
    if (!count) throw new Error('The word changed. Select it again.');
    container.replaceChildren();
    status('Niqqud updated.');
  };
  container.append(element('h2','Readings for '+word));
  for (const {pointed,label} of readings.slice(0,12)) {
    const control = button(pointed+(label?' · '+label:''),()=>apply(pointed));
    control.dir='rtl';
    container.append(control);
  }
  const input = element('input');
  input.value=word;
  input.dir='rtl';
  input.setAttribute('aria-label','Manual niqqud');
  container.append(input);
  for (const mark of 'ְֱֲֳִֵֶַָׇֹֻּׁׂ') {
    const control = button('◌'+mark,()=>{
      const index=input.selectionEnd;
      input.setRangeText(mark,index,index,'end');
      input.focus();
    });
    control.addEventListener('mousedown',event=>event.preventDefault());
    container.append(control);
  }
  container.append(button('Apply manual niqqud',()=>apply(input.value.trim().normalize('NFD'))));
}

function renderRhymes() {
  const query=$('#rhyme-word').value, term=words(query).at(-1), output=$('#rhymes');
  output.replaceChildren();
  if (!term) return;
  const isHebrew=hasHebrew(term);
  const matches=isHebrew?hebrewRhymeOptions(query,Number($('#rhyme-level').value)):rhymeOptions(query);
  if (!matches.length) {output.append(element('p','No rhymes at this level. Try a broader match or add niqqud.'));return;}
  const chips=element('div');
  chips.dir=isHebrew?'rtl':'ltr';
  const more=button('Show more',page);
  let visible=0;
  function page() {
    for (const match of matches.slice(visible,visible+30)) chips.append(element('span',isHebrew?match.pointed:match,'chip'));
    visible+=30;
    more.hidden=visible>=matches.length;
  }
  page();
  output.append(chips,more);
}

async function renderRhythm() {
  const {text} = await scope('current');
  const meters = $('#meters');
  meters.replaceChildren();
  for (const {text:line} of wordLines(text)) {
    if (!line.trim()) continue;
    const measure = lineRhythm(line);
    const card = element('article','','card');
    const excerpt = element('p',line);
    excerpt.dir = 'auto';
    card.append(element('strong',(measure.incomplete?'At least ':'')+measure.count+' syllables'),
      excerpt,element('p',measure.pattern,'meter'));
    meters.append(card);
  }
}
let previous;
window.setAutoBaseline = snapshot=>{ if (!previous) previous=snapshot; };
let dirtyCaret = null;
let checking = false;
let modelCheckAt = 0;
function loadCachedBackgroundModel() {
  if (!window.indexedDB || phonikudReady || phonikudSession || Date.now()<modelCheckAt) return;
  modelCheckAt = Date.now()+15000;
  const request = window.indexedDB.open('line-letter-phonikud',1);
  request.onupgradeneeded=()=>request.result.createObjectStore('models');
  request.onsuccess=()=>{
    const db=request.result;
    const count=db.transaction('models').objectStore('models').count(wordPhonikudAssets.model.sha256);
    count.onsuccess=()=>{
      if (count.result && !phonikudSession) {
        phonikudSession=startPhonikud(showModelStatus,undefined,true).catch(()=>{ phonikudSession=null; });
      }
    };
    db.close();
  };
}
window.pollAutoNiqqud = async()=>{
  if (!isBackground || checking) return;
  checking = true;
  try {
    loadCachedBackgroundModel();
    const current = await scope('auto');
    if (previous && previous.key!==current.key) {
      const old = previous;
      const target = dirtyCaret;
      dirtyCaret = null;
      previous = current;
      if (target!==null) await pointSnapshot(old,target,true);
    } else if (previous && previous.text!==current.text && current.collapsed) {
      dirtyCaret = current.caret;
      previous = current;
    } else if (dirtyCaret!==null && previous) {
      const moved = current.caret!==previous.caret || !current.collapsed;
      const atWordEnd = /[א-ת\p{M}]/u.test(current.text[current.caret-1]||'') &&
        !/\s/u.test(current.text[current.caret-1]||'');
      if (moved || !atWordEnd) {
        const target = dirtyCaret;
        dirtyCaret = null;
        const count = await pointSnapshot(current,target,moved);
        previous = count ? await scope('auto') : current;
      }
    } else previous = current;
  } catch { previous=null; dirtyCaret=null; }
  finally { checking=false; }
};
window.switchWritingMode = (mode,openWord)=>{
  showMode(modes.includes(mode)?mode:'review');
  if (openWord && mode==='niqqud') run(editNiqqud);
  if (openWord===false && mode==='review') run(scanReview);
  if (openWord===false && mode==='rhythm') run(renderRhythm);
};
for (const control of document.querySelectorAll('[data-mode]')) {
  control.addEventListener('click',()=>showMode(control.dataset.mode));
}
window.switchWritingMode(new URLSearchParams(location.search).get('mode'));
bind('scan',scanReview);
bind('point',pointSelection);
bind('edit-pointing',editNiqqud);
  bind('load-phonikud',()=>$('#phonikud-file').click());
  bind('download-phonikud',()=>preparePhonikud(showModelStatus));
  $('#phonikud-file').addEventListener('change',event=>run(async()=>{
    const [file]=event.target.files;
    if (file) await loadLocalPhonikud(file,showModelStatus);
  }));
  const syncLevels=()=>{$('#rhyme-level-label').hidden=!hasHebrew(words($('#rhyme-word').value).at(-1)||'');};
  $('#rhyme-word').addEventListener('input',syncLevels);
  $('#rhyme-form').addEventListener('submit',event=>{event.preventDefault();run(renderRhymes);});
  $('#rhyme-level').addEventListener('change',()=>run(renderRhymes));

bind('rhyme-selection',async()=>{
  const {text}=await scope('current');
  $('#rhyme-word').value=text.trim().split(/[\r\n\u000b]+/u).at(-1)||'';
  syncLevels();
  renderRhymes();
});
bind('scan-rhythm',renderRhythm);
