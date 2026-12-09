'use strict';

const $ = selector => document.querySelector(selector);
const editor = $('#editor');
const title = $('#title');
const panel = $('#panel');
const cloudDraft = location.pathname === '/editor/write';
const storageKey = 'line-and-letter-draft-v1';
const words = text => text.match(/[A-Za-z]+(?:['’][A-Za-z]+)*|[א-ת][א-ת\u0591-\u05BD\u05BF\u05C1\u05C2\u05C4\u05C5\u05C7׳״']*/gu) || [];
const hasHebrew = text => /[א-ת]/u.test(text);
const hebrewKey = word => word.replace(/\p{M}/gu, '');
const paragraphAlignments = new Set(['left', 'center', 'right', 'justify']);
const language = $('#language');
const autoNiqqud = $('#auto-niqqud');
const draft = () => editor.innerText;
let selection;
let issues = [];
let lines = [];
let marks = [];
let activeIssue = null;
let composing = false;
let insertingNiqqud = false;
let layoutFrame;
let rhymeQuery = '';
let refreshTimer;
let niqqudContextPoint;
let niqqudRevision = 0;
let unfinishedNiqqud;
const sheet = $('.sheet-wrap');
const overlay = $('#annotations');
const explanation = $('#explanation');
const niqqudMenu = $('#niqqud-menu');

if (cloudDraft) {
  editor.replaceChildren();
  editor.contentEditable = 'false';
  title.value = '';
  title.disabled = true;
  $('#save').textContent = 'Opening document…';
} else try {
  const saved = JSON.parse(localStorage.getItem(storageKey));
  if (saved) {
    editor.innerHTML = saved.html;
    title.value = saved.title;
    editor.style.lineHeight = saved.spacing;
    $('#spacing').value = saved.spacing;
    if (paragraphAlignments.has(saved.alignment)) editor.style.textAlign = saved.alignment;
    if (['auto', 'en', 'he'].includes(saved.language)) language.value = saved.language;
    if (typeof saved.autoNiqqud === 'boolean') autoNiqqud.checked = saved.autoNiqqud;
  }
} catch {
  $('#save').textContent = 'Local saving unavailable';
}

function draftAlignment() {
  const value = editor.style.textAlign || editor.getAttribute('align');
  return paragraphAlignments.has(value) ? value : '';
}

function updateDraft() {
  const tokens = words(draft());
  const hebrewCount = tokens.filter(hasHebrew).length;
  const total = tokens.length;
  editor.lang = language.value === 'auto' ? (hebrewCount > total / 2 ? 'he' : 'en') : language.value;
  editor.dir = language.value === 'auto' ? 'auto' : editor.lang === 'he' ? 'rtl' : 'ltr';
  $('#count').textContent = total + (total === 1 ? ' word' : ' words');
  if (cloudDraft) { window.saveCloudDraft?.(); return; }
  try {
    localStorage.setItem(storageKey, JSON.stringify({html: editor.innerHTML, title: title.value, spacing:editor.style.lineHeight, alignment:draftAlignment(), language:language.value, autoNiqqud:autoNiqqud.checked}));
    $('#save').textContent = 'Saved on this device';
  } catch {
    $('#save').textContent = 'Local saving unavailable';
  }
}

function rememberSelection() {
  const current = getSelection();
  if (!current.rangeCount || !editor.contains(current.anchorNode) || !editor.contains(current.focusNode)) return;
  selection = current.getRangeAt(0).cloneRange();
  for (const command of ['bold', 'italic', 'underline', 'justifyLeft', 'justifyCenter', 'justifyRight', 'justifyFull']) {
    const button = $('[data-cmd="' + command + '"]');
    const active = document.queryCommandState(command);
    button.classList.toggle('active-format', active);
    button.setAttribute('aria-pressed', active);
  }
}
document.addEventListener('selectionchange', rememberSelection);

function restoreSelection() {
  editor.focus();
  const current = getSelection();
  if (!selection || !editor.contains(selection.commonAncestorContainer)) return;
  current.removeAllRanges();
  current.addRange(selection);
}

function format(command, value) {
  restoreSelection();
  document.execCommand(command, false, value);
  rememberSelection();
  onEdit();
}
document.querySelectorAll('[data-cmd]').forEach(button => {
  button.addEventListener('mousedown', event => event.preventDefault());
  button.addEventListener('click', () => format(button.dataset.cmd));
});
for (const [id, command] of Object.entries({block:'formatBlock', font:'fontName', size:'fontSize', color:'foreColor'})) {
  $('#' + id).addEventListener('change', event => format(command, event.target.value));
}
$('#spacing').addEventListener('change', event => {
  editor.style.lineHeight = event.target.value;
  updateDraft();
  scheduleLayout();
});
editor.addEventListener('paste', event => {
  event.preventDefault();
  document.execCommand('insertText', false, event.clipboardData.getData('text/plain'));
});
title.addEventListener('input', updateDraft);
language.addEventListener('change', () => {
  updateDraft();
  scheduleLayout();
});
$('#blank').addEventListener('click', () => {
  if (draft().trim() && !confirm('Replace the current draft with a blank page? Export it first if you want to keep a copy.')) return;
  editor.replaceChildren();
  editor.style.textAlign = '';
  editor.removeAttribute('align');
  title.value = 'Untitled draft';
  selection = null;
  rhymeQuery = '';
  clearRhyme();
  onEdit();
  editor.focus();
});
$('#export').addEventListener('click', () => {
  const name = title.value.trim() || 'Untitled draft';
  const label = document.createElement('title');
  label.textContent = name;
  const manuscript = editor.cloneNode(true);
  for (const span of manuscript.querySelectorAll('span[data-auto-niqqud]')) span.replaceWith(...span.childNodes);
  const align = draftAlignment() || 'start';
  const page = '<!doctype html><html lang="' + editor.lang + '"><meta charset="utf-8">' + label.outerHTML +
    $('#manuscript-layout').outerHTML +
    '<body class="exported-manuscript" dir="' + editor.dir + '" style="font-family:Georgia,Arial,serif;text-align: ' + align + ';line-height:' +
    (editor.style.lineHeight || 1.6) + '">' + manuscript.innerHTML + '</body></html>';
  const url = URL.createObjectURL(new Blob([page], {type:'text/html'}));
  const link = document.createElement('a');
  link.href = url;
  link.download = name.replace(/[\\/:*?"<>|]/g, '_') + '.html';
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
});

function node(tag, contents, className) {
  const element = document.createElement(tag);
  if (contents) element.textContent = contents;
  if (className) element.className = className;
  return element;
}
function button(contents, handler, className) {
  const element = node('button', contents, className);
  element.addEventListener('click', handler);
  return element;
}

const typoPairs = {
  teh:'the', recieve:'receive', seperate:'separate', definately:'definitely', paragrpah:'paragraph', somehting:'something',
  wierd:'weird', becuase:'because', untill:'until', occured:'occurred', tommorow:'tomorrow',
  freind:'friend', goverment:'government', writting:'writing', alot:'a lot', sentance:'sentence',
  thier:'their', accomodate:'accommodate', rhythym:'rhythm', rhymingg:'rhyming', grammer:'grammar'
};
const reviewRules = [
  [/\b([a-z]+)\s+\1\b/gi, 'Repetition', 'This word appears twice in a row. Keep both if the repetition is deliberate.', match => match[1]],
  [/\b(could|would|should) of\b/gi, 'Grammar', 'Use “have” after this modal verb.', match => match[1] + ' have'],
  [/\b(he|she|it) (are|were)\b/gi, 'Grammar', 'Check subject–verb agreement. “Were” can be intentional in a hypothetical or in dialogue.', match => match[1] + (match[2].toLowerCase() === 'are' ? ' is' : ' was')],
  [/\b(a) ([aeiou][a-z]+)\b/gi, 'Grammar', 'Use “an” before a vowel sound. Check how this word is pronounced.', match => (match[1] === 'A' ? 'An ' : 'an ') + match[2]],
  [/\s+([,.!?;:])/g, 'Punctuation', 'Remove the space before this punctuation mark.', match => match[1]],
  [/\b(very|really|quite) ([a-z]+)\b/gi, 'Style', 'Try reading this without the intensifier, or choose a more precise word. Keep it if it suits the voice.', match => match[2]],
  [/\b(began|started|was beginning|were beginning) to [a-z]+\b/gi, 'Style', 'Consider using the action verb directly if the moment of starting is incidental.'],
  [/\b(in order to|due to the fact that|at this point in time)\b/gi, 'Clarity', 'A shorter phrase may keep the sentence moving.', match => ({'in order to':'to','due to the fact that':'because','at this point in time':'now'})[match[0].toLowerCase()]],
  [/\b(could|would|should|will|must|might|may|can)\b\s*([.!?]|$)/gi, 'Incomplete thought', 'Check whether this sentence ends before the action is clear. Add the missing verb or make sure the action is clear from the previous sentence.'],
  [/\b(we|they|you)\s+(is|was|has|does)\b/gi, 'Grammar', 'Check that the verb agrees with its subject. This form may be intentional in dialogue.', match => match[1] + ' ' + ({is:'are',was:'were',has:'have',does:'do'})[match[2].toLowerCase()]],
  [/\b(he|she|it)\s+(have|do)(?!\s+not\b)\b/gi, 'Grammar', 'In standard English, use the singular verb with this subject.', match => match[1] + (match[2].toLowerCase() === 'have' ? ' has' : ' does')],
  [/\b(he|she|it)\s+don['’]t\b/gi, 'Grammar', 'Use “doesn’t” with this subject in standard English.', match => match[1] + ' doesn’t'],
  [/\b(we|they|you|I)\s+doesn['’]t\b/gi, 'Grammar', 'Use “don’t” with this subject in standard English.', match => match[1] + ' don’t'],
  [/\b(can|could|may|might|must|shall|should|will|would)\s+to\s+([a-z]+)\b/gi, 'Grammar', 'A modal verb normally takes the base form of the next verb.', match => match[1] + ' ' + match[2]],
  [/\b(should|would|could)\s+have\s+(went|saw|took|wrote|gave|ate|ran|did|spoke)\b/gi, 'Grammar', 'Use the past participle after “have”.', match => match[1] + ' have ' + ({went:'gone',saw:'seen',took:'taken',wrote:'written',gave:'given',ate:'eaten',ran:'run',did:'done',spoke:'spoken'})[match[2].toLowerCase()]],
  [/\ba\s+(hour|honest|honor|honour|heir)\b/gi, 'Grammar', 'These words begin with a vowel sound. Use “an”.', match => 'an ' + match[1]],
  [/\ban\s+(university|uniform|unicorn|user|useful|usual|European|one-way)\b/gi, 'Grammar', 'These words begin with a consonant sound. Use “a”.', match => 'a ' + match[1]],
  [/\b(return back|repeat again|new innovation|final outcome|past history|future plans|unexpected surprise|end result)\b/gi, 'Clarity', 'The two words can carry the same idea. Keep the longer form if the distinction matters here.', match => ({'return back':'return','repeat again':'repeat','new innovation':'innovation','final outcome':'outcome','past history':'history','future plans':'plans','unexpected surprise':'surprise','end result':'result'})[match[0].toLowerCase()]],
  [/\b(has the ability to|made a decision to|is able to|was able to|on a daily basis|a large number of)\b/gi, 'Clarity', 'Try the shorter form if it preserves your meaning and tone.', match => ({'has the ability to':'can','made a decision to':'decided to','is able to':'can','was able to':'could','on a daily basis':'daily','a large number of':'many'})[match[0].toLowerCase()]],
  [/\b(there (?:is|are|was|were))\s+(?:a\s+|an\s+|the\s+)?[a-z]+(?:\s+[a-z]+)?\s+(?:that|who)\b/gi, 'Clarity', 'Try putting the person or thing doing the action at the start of the sentence.'],
  [/\b(which is to say that|it is important to note that|it goes without saying that)\b/gi, 'Clarity', 'Try starting with the point itself. Keep the introduction if the narrator would say it this way.']
];

const hebrewTypos = {'ביגלל':'בגלל', 'מיכיוון':'מכיוון', 'ביכלל':'בכלל', 'כימעט':'כמעט', 'ליפני':'לפני', 'מיצטער':'מצטער', 'בימקום':'במקום', 'אוליי':'אולי'};
const hebrewRules = [
  [/(?<![\p{L}\p{M}])(היא|את)\s+(הולך|כותב|אומר|יודע|חושב|יכול|צריך)(?![\p{L}\p{M}])/gu, 'דקדוק', 'בדקו התאמה בין הנושא לפועל או לתואר בלשון נקבה.', match => match[1] + ' ' + ({הולך:'הולכת',כותב:'כותבת',אומר:'אומרת',יודע:'יודעת',חושב:'חושבת',יכול:'יכולה',צריך:'צריכה'})[match[2]]],
  [/(?<!\p{L})הוא\s+(הולכת|כותבת|אומרת|יודעת|חושבת|יכולה|צריכה)(?![\p{L}\p{M}])/gu, 'דקדוק', 'בדקו התאמה בין ״הוא״ לפועל או לתואר בלשון זכר.', match => 'הוא ' + ({הולכת:'הולך',כותבת:'כותב',אומרת:'אומר',יודעת:'יודע',חושבת:'חושב',יכולה:'יכול',צריכה:'צריך'})[match[1]]],
  [/(?<!\p{L})(הם|הן)\s+(היה|הייתה)(?![\p{L}\p{M}])/gu, 'דקדוק', 'הנושא ברבים. בדקו אם צריך להשתמש ב״היו״.', match => match[1] + ' היו'],
  [/(?<!\p{L})(הוא|היא)\s+(היו)(?![\p{L}\p{M}])/gu, 'דקדוק', 'הנושא ביחיד. בדקו אם צריך להשתמש ב״היה״ או ״הייתה״.', match => match[1] + (match[1] === 'הוא' ? ' היה' : ' הייתה')],
  [/(?<!\p{L})((?:[א-ת]\p{M}*){2,})\s+\1(?![\p{L}\p{M}])/gu, 'חזרה', 'המילה מופיעה פעמיים ברצף. אם זו חזרה מכוונת, אפשר להשאיר אותה.', match => match[1]],
  [/(?<!\p{L})(בגלל ש|למרות ש)(?=\p{L}|\s|$)/gu, 'סגנון', 'אם מתאים למשלב של הטקסט, שקלו ״מפני ש״ או ״אף ש״.', match => match[1] === 'בגלל ש' ? 'מפני ש' : 'אף ש'],
  [/(?<!\p{L})(בשל העובדה ש|על מנת ש)(?=\p{L}|\s|$)/gu, 'בהירות', 'אפשר לקצר את הביטוי אם המשמעות והקול נשמרים.', match => match[1] === 'בשל העובדה ש' ? 'מפני ש' : 'כדי ש'],
  [/(?<!\p{L})(בעת ובעונה אחת|חזר בחזרה|שוב פעם)(?!\p{L})/gu, 'בהירות', 'אפשר לקצר את הביטוי אם המשמעות והקול נשמרים.', match => ({'בעת ובעונה אחת':'בו בזמן','חזר בחזרה':'חזר','שוב פעם':'שוב'})[match[1]]],
  [/(?<!\p{L})(אבל|מפני ש|משום ש|כדי ש|למרות ש|ואם)\s*([.!?]|$)/gu, 'משפט לא גמור', 'בדקו אם חסר המשך שמסביר את הקישור למשפט הבא. בשירה ובדיאלוג ההפסקה יכולה להיות מכוונת.']
];

function manuscriptLines() {
  const result = [];
  let text = '';
  let runs = [];
  function finish() {
    if (text.trim()) result.push({text, runs});
    text = '';
    runs = [];
  }
  function read(current) {
    if (current.nodeType === Node.TEXT_NODE) {
      for (const match of current.data.matchAll(/[^\n]+|\n/g)) {
        if (match[0] === '\n') {
          finish();
        } else {
          runs.push({target:current, start:text.length, offset:match.index, length:match[0].length});
          text += match[0];
        }
      }
      return;
    }
    if (current.nodeName === 'BR') {
      finish();
      return;
    }
    const block = /^(P|DIV|H[1-6]|LI|UL|OL|BLOCKQUOTE|PRE)$/.test(current.nodeName);
    if (block) finish();
    current.childNodes.forEach(read);
    if (block) finish();
  }
  editor.childNodes.forEach(read);
  finish();
  return result;
}

function rangeFor(line, start, end) {
  const first = line.runs.find(run => start < run.start + run.length);
  const last = line.runs.find(run => end <= run.start + run.length);
  const range = new Range();
  range.setStart(first.target, first.offset + start - first.start);
  range.setEnd(last.target, last.offset + end - last.start);
  return range;
}

const niqqudLibrary = new Map(`
אֲנִי אַתָּה הוּא הִיא אֲנַחְנוּ אַתֶּם אַתֶּן הֵם הֵן אוֹתִי אוֹתוֹ אוֹתָהּ אוֹתָנוּ
אוֹ כֵּן לֹא גַּם אֲבָל רַק כְּמוֹ אֲשֶׁר אֲפִלּוּ אוּלַי תָּמִיד לְעוֹלָם כְּבָר עֲדַיִן
עַכְשָׁיו הַיּוֹם אֶתְמוֹל מָחָר לִפְנֵי אַחֲרֵי עַד מֵאָז פִּתְאוֹם כָּאן שָׁם לָמָּה אֵיךְ
מָה מִי מָתַי אֵיפֹה הֵיכָן אִם כִּי אוּלָם בְּכָל בְּלִי בִּגְלַל בִּמְקוֹם מִפְּנֵי
אֶל עַל אֵצֶל עִם שֶׁל שֶׁלִּי שֶׁלְּךָ שֶׁלּוֹ שֶׁלָּהּ שֶׁלָּנוּ שֶׁלָּהֶם לִי לוֹ לָהּ לָנוּ לָכֶם לָהֶם
זֶה זֹאת אֵלֶּה אוֹתוֹ אוֹתָהּ כָּל יוֹתֵר פָּחוֹת מְעַט מְאוֹד הַרְבֵּה טוֹב טוֹבָה רַע רָעָה
שָׁלוֹם חֲלוֹם חַלּוֹן אוֹר חֹשֶׁךְ צֵל אוֹרֵחַ עֵץ עֵצִים פֶּרַח פְּרָחִים אֲדָמָה אֶבֶן אֲבָנִים
יָם מַיִם מַיִים שָׁמַיִם שָׁמַיִים שֶׁמֶשׁ יָרֵחַ כּוֹכָב כּוֹכָבִים עָנָן עֲנָנִים גֶּשֶׁם רוּחַ
בּוֹקֶר עֶרֶב צָהֳרַיִם לַיְלָה לֵילוֹת יוֹם יָמִים שָׁנָה שָׁנִים זְמַן רֶגַע שָׁעָה שָׁעוֹת
עוֹלָם מָקוֹם דֶּרֶךְ שְׁבִיל רְחוֹב עִיר עָרִים דֶּלֶת קִיר חֶדֶר גַּג רִצְפָּה
שִׁיר שִׁירִים מִלָּה מִלִּים שׁוּרָה שׁוּרוֹת מִשְׁפָּט סִפּוּר סִיפּוּר סִפּוּרִים סוֹפֵר סוֹפֶרֶת
דַּף דַּפִּים עַמּוּד פֶּרֶק כְּתִיבָה קְרִיאָה מְגִלָּה שִׁירָה סִפְרִיָּה סִפְרִיָּיה סִפְרִיּוֹת
אַהֲבָה תִּקְוָה דִּמְעָה דְּמָעוֹת זִכָּרוֹן שַׁלְוָה שֶׁקֶט רַעַשׁ קוֹל קוֹלוֹת
צִפּוֹר צִפּוֹרִים כָּנָף כְּנָפַיִם חַיָּה חַיּוֹת חָתוּל כֶּלֶב כְּלָבִים סוּס סוּסִים
יֶלֶד יַלְדָּה יְלָדִים יְלָדוֹת אִישׁ אִשָּׁה אִישָּׁה אֲנָשִׁים נָשִׁים מִשְׁפָּחָה
אָב אַבָּא אִמָּא אִימָּא אָח אָחוֹת חָבֵר חֲבֵרָה חֲבֵרִים לֵב יָד יָדַיִם עַיִן עֵינַיִם פֶּה
גָּדוֹל גְּדוֹלָה קָטָן קְטַנָּה חָדָשׁ חֲדָשָׁה יָשָׁן יְשָׁנָה יָפֶה יָפָה בָּהִיר בְּהִירָה
קָרוֹב קְרוֹבָה רָחוֹק רְחוֹקָה מָתוֹק מְתוּקָה עָצוּב עֲצוּבָה שָׂמֵחַ שְׂמֵחָה
הוֹלֵךְ הוֹלֶכֶת כּוֹתֵב כּוֹתֶבֶת כָּתַב כָּתְבָה כָּתַבְתִּי לִכְתֹּב לִכְתּוֹב
אוֹמֵר אוֹמֶרֶת אָמַר אָמְרָה אָמַרְתִּי לוֹמַר יוֹדֵעַ יוֹדַעַת יָדַע לָדַעַת רוֹצֶה
חוֹשֵׁב חוֹשֶׁבֶת חָשַׁב לַחְשֹׁב לַחְשׁוֹב יָכוֹל יְכוֹלָה צָרִיךְ צְרִיכָה
רוֹאֶה רוֹאָה רָאָה רָאִיתִי לִרְאוֹת קָרָאתִי לִקְרֹא לִקְרוֹא מַקְשִׁיב מַקְשִׁיבָה
שׁוֹמֵעַ שׁוֹמַעַת שָׁמַע לִשְׁמֹעַ לִשְׁמוֹעַ מְסַפֵּר מְסַפֶּרֶת סִיפֵּר
נוֹפֵל נוֹפֶלֶת עוֹלָה יוֹרֵד יוֹרֶדֶת זוֹרֵחַ זוֹרַחַת שׁוֹקֵעַ שׁוֹקַעַת שָׁקַע
הוֹלְכִים הוֹלְכוֹת קוֹרֵא קוֹרֵאת קוֹרְאִים קוֹרְאוֹת זָרַח זָרְחָה הֵאִיר הֵאִירָה
הַשֶּׁמֶשׁ הַיָּרֵחַ הַכּוֹכָב הַיָּם הַמַּיִם הַגֶּשֶׁם הָרוּחַ הַחוֹל הַיֶּלֶד הַיַלְדָּה
הַסֵּפֶר הַשִּׁיר הַסִּפּוּר הַסִּיפּוּר הַחַלּוֹן הַדֶּלֶת הַבַּיִת הָאוֹר הַחֹשֶׁךְ
בַּבֹּקֶר בָּעֶרֶב בַּלַּיְלָה בַּיּוֹם בַּבַּיִת בַּחֶדֶר בַּיָּם בַּשָּׁמַיִם
לַבַּיִת לַחֶדֶר לַדֶּלֶת לַיָּם לַחַלּוֹן כְּדֵי בְּלִי גְּשָׁמִים דּוּגְמָה דּוּגְמָאוֹת
`.trim().split(/\s+/u).map(word => [hebrewKey(word), [[word, '', null]]]));

const near = (...keys) => keys;
const homographs = {
  ספר: [
    ['סֵפֶר', 'יצירה לקריאה', near('קראתי','קרא','קורא','קוראת','לקרוא','פתחתי','פתח','קניתי','מעניין','חדש','ישן','לקריאה','על','בספרייה')],
    ['סָפַר', 'מנה פריטים', near('עד','מטבעות','כוכבים','צעדים','שניות','אחד','שתיים','שלוש')],
    ['סַפָּר', 'מעצב שיער', near('שיער','תספורת','מספרה','מקצועי','גזר')]
  ],
  דוד: [
    ['דּוֹד', 'קרוב משפחה', near('שלי','שלך','שלו','שלנו','משפחה','יקר','אהוב','מבקר')],
    ['דָּוִד', 'שם פרטי', near('המלך','בן','גוליית','ירושלים')],
    ['דּוּד', 'מכל מים', near('שמש','חשמל','מים','חמים','התקין','חימום')]
  ],
  בקר: [
    ['בֹּקֶר','תחילת היום',near('טוב','מוקדם','כל','התעורר','אור','ארוחת')],
    ['בָּקָר','בהמות או בשר בקר',near('בשר','עדר','פרות','מגדל','טחון')],
    ['בִּקֵּר','ערך ביקור',near('אצל','אותו','בבית','בחנות','בחדר')]
  ],
  שמן: [
    ['שֶׁמֶן','נוזל לבישול וכדומה',near('זית','זיתים','קנולה','טיגון','בקבוק','כף','קצת','שפך')],
    ['שָׁמֵן','תואר המתאר גודל גוף או תכולת שומן',near('איש','ילד','חתול','כלב','בשר','גבינה')]
  ],
  את: [
    ['אֶת','לפני מושא ישיר מיודע', (left,right) => (right[0]?.startsWith('ה') ? 4 : 0) + (['ראתה','ראיתי','ראה','קראה','קראתי','קרא','פתח','פתחה','פתחתי','אוהב','אוהבת','שמעתי','שמע','שמר','שמרה','בחר','בחרה','בחרתי'].includes(left[0]) ? 3 : 0)],
    ['אַתְּ','פנייה בלשון נקבה', (left,right) => ['כותבת','קוראת','יכולה','רוצה','הולכת','אומרת','חושבת','יודעת','צריכה','יפה','טובה','כאן','שם'].includes(right[0]) ? 5 : 0]
  ],
  עלה: [
    ['עָלֶה','עלה של צמח',near('ירוק','יבש','נשר','עץ','נפל','פרח','שלכת')],
    ['עָלָה','התרומם או התייקר',near('במדרגות','מחיר','למעלה','לגג','לבמה','לראש','לאוטובוס')]
  ],
  לבנה: [
    ['לְבָנָה','הירח או הצבע הלבן',near('זרחה','מלאה','הירח','ירח','שמיים','בשמיים','שמלה','חולצה','יונה','כבשה','מכונית','עננה')],
    ['לְבֵנָה','אבן בניין',near('לבניין','קיר','בנייה','אדומה','הניח','סיתת')]
  ],
  דודה: [
    ['דּוֹדָה','אחות של אחד ההורים',near('הגיעה','ביקרה','מבוגרת','חביבה','אמרה','היקרה','שלה','שלי','שלך')],
    ['דּוֹדָהּ','הדוד שלה',near('הגיע','ביקר','מבוגר','התקשר','אמר','היקר')]
  ],
  עין: [
    ['עַיִן','איבר הראייה',near('עצם','פקח','פקחה','אחת','ימין','שמאל','כחולה')],
    ['עֵין','בסמיכות, למשל שם מעיין או מקום',near('גדי','כרם','חרוד','מים','הסערה')]
  ],
  שם: [
    ['שָׁם','במקום ההוא',near('היתה','הייתה','היה','עמד','ישב','חיכה','נמצא','גר','הלכתי','ראיתי')],
    ['שֵׁם','כינוי או שם פרטי',near('של','פרטי','משפחה','חדש','מיוחד','מה','קיבל','בחר','ידוע')],
    ['שָׂם','הניח דבר',near('הניח','בכיס','בתיק','במגירה','בסל','בצלחת')]
  ],
  שר: [
    ['שָׁר','מבצע שיר',near('שיר','בקול','במקהלה','במה','עליזה','מנגינה','שירים')],
    ['שַׂר','חבר ממשלה',near('החינוך','האוצר','הביטחון','הבריאות','הממשלה')]
  ],
  יצר: [
    ['יָצַר','עשה או ברא',near('יצירה','פסל','תמונה','דגם','מנגינה','סרט','שיר')],
    ['יֵצֶר','דחף פנימי',near('הרע','הטוב','פנימי','הרס','כיבוש')]
  ],
  כתב: [
    ['כָּתַב','העלה דברים על הכתב',near('שיר','מכתב','סיפור','מילים','משפט','לה','לו','על','את')],
    ['כְּתָב','סימנים כתובים או מסמך',near('יד','עת','אישום','ערבות','תביעה')],
    ['כַּתָּב','עיתונאי',near('חדשות','עיתון','טלוויזיה','נשלח','דיווח')]
  ],
  רוצה: [
    ['רוֹצֶה','זכר',near('הוא','אתה','הילד','האיש','אבא')],
    ['רוֹצָה','נקבה',near('היא','את','הילדה','האישה','אמא','אימא')]
  ]
};
for (const [word, candidates] of Object.entries(homographs)) niqqudLibrary.set(word, candidates);

// Inflection can change the vowels of the stem, so common suffix forms have their own entries.
for (const pointed of `
תּוֹךְ תּוֹכוֹ תּוֹכָהּ תּוֹכָם תּוֹכָן תּוֹכֵנוּ
סְפָרִים סִפְרִי סִפְרוֹ סִפְרָהּ סִפְרֵנוּ סִפְרָם סְפָרַי סְפָרָיו סְפָרֶיהָ סְפָרֵינוּ סִפְרֵיהֶם
בֵּיתִי בֵּיתוֹ בֵּיתָהּ בֵּיתֵנוּ בֵּיתָם בָּתִּים בָּתֵּינוּ בָּתֵּיהֶם
יָדִי יָדוֹ יָדָהּ יָדָם יָדֵינוּ יָדָיו יָדֶיהָ יְדֵיהֶם עֵינִי עֵינוֹ עֵינָהּ עֵינָיו עֵינֶיהָ עֵינֵינוּ עֵינֵיהֶם
לִבִּי לִבּוֹ לִבָּהּ לִבָּם לִבֵּנוּ לְבָבוֹת קוֹלִי קוֹלוֹ קוֹלָהּ קוֹלֵנוּ קוֹלָם
יְלָדַי יְלָדָיו יְלָדֶיהָ יְלָדֵינוּ יַלְדֵיהֶם יַלְדִּי יַלְדּוֹ יַלְדָּהּ יַלְדֵּנוּ
חֲבֵרִי חֲבֵרוֹ חֲבֵרָהּ חֲבֵרֵנוּ חֲבֵרָם חֲבֵרַי חֲבֵרָיו חֲבֵרֵינוּ
שִׁירִי שִׁירוֹ שִׁירָהּ שִׁירֵנוּ שִׁירֵיהֶם מִלּוֹתַי מִלּוֹתָיו מִלּוֹתֶיהָ מִלּוֹתֵינוּ
חֲלוֹמִי חֲלוֹמוֹ חֲלוֹמָהּ חֲלוֹמֵנוּ חֲלוֹמוֹת חֲלוֹמוֹתַי חֲלוֹמוֹתָיו חֲלוֹמוֹתֵיהֶם
דַּרְכִּי דַּרְכּוֹ דַּרְכָּהּ דַּרְכֵּנוּ דַּרְכָּם דְּרָכִים דַּרְכֵיהֶם
מְקוֹמִי מְקוֹמוֹ מְקוֹמָהּ מְקוֹמֵנוּ מְקוֹמָם מְקוֹמוֹת שְׁמוֹת שְׁמִי שְׁמוֹ שְׁמָהּ שְׁמָם
כָּתַבְתְּ כָּתַבְתָּ כָּתַבְנוּ כְּתַבְתֶּם כְּתַבְתֶּן כָּתְבוּ קָרָאנוּ קָרְאוּ
הָלַכְתִּי הָלַכְנוּ הָלְכוּ רָאִינוּ רָאִיתֶם רָאוּ אָמַרְנוּ אֲמַרְתֶּם אָמְרוּ
שָׁמַעְתִּי שָׁמַעְנוּ שָׁמְעוּ חָשַׁבְתִּי חָשַׁבְנוּ חָשְׁבוּ רָצִיתִי רָצִינוּ רָצוּ
`.trim().split(/\s+/u)) {
  const key = hebrewKey(pointed);
  const previous = niqqudLibrary.get(key) || [];
  if (!previous.some(([existing]) => existing === pointed)) niqqudLibrary.set(key, [...previous, [pointed, '', null]]);
}
niqqudLibrary.set('ספרו', [
  ['סִפְרוֹ', 'הספר שלו', near('קראתי', 'קרא', 'את', 'חדש', 'החדש', 'של')],
  ['סָפְרוּ', 'מנו פריטים', near('מטבעות', 'כוכבים', 'צעדים', 'עד', 'שלוש')],
  ['סִפְּרוּ', 'סיפרו משהו', near('סיפור', 'שקרים', 'על', 'סיפורים', 'שמעתי', 'לנו')]
]);
niqqudLibrary.set('כתבת', [
  ['כָּתַבְתָּ', 'פנייה בלשון זכר', near('אתה')],
  ['כָּתַבְתְּ', 'פנייה בלשון נקבה', near('את')],
  ['כַּתֶּבֶת', 'עיתונאית', near('חדשות', 'עיתון', 'טלוויזיה', 'דיווחה')]
]);

function addLibraryReading(pointed) {
  const key = hebrewKey(pointed);
  if (!niqqudLibrary.has(key)) niqqudLibrary.set(key, [[pointed, '', null]]);
}

// The stems encode the vowel changes of each inflection family. The endings
// are shared by adjectives and present-tense verbs of the same shape.
for (const stem of `
טוֹב רָע גְּדוֹל קְטַנּ יָפ חֲדָשׁ יְשָׁנ רְחוֹק קְרוֹב מְתוּק מְלוּח חַמּ קָר חֲזָק חַלָּשׁ
רַכּ קָשׁ קַלּ כְּבֵד מְהִיר אִטִּי אֲרֻכּ קְצָר גְּבוֹה נְמוּכ נְקִי מְלֻכְלָכ רְחָב צָר
יְקָר זוֹל חֲכָמ אֲמִתִּי זָהִיר זְהִיר שְׁקֵט רוֹעֲשׁ בְּהִיר כֵּה נָעִימ עֲצוּב עֲיֵפ רְעֵב
כְּחֻלּ אֲדֻמּ יְרֻקּ צְהֻבּ לְבָנ שְׁחוֹר וְרֻדּ סְגֻלּ מְיֻחָד מְעַנְיְנ מַתְחִיל חֲשׁוּב
הוֹלְכ כּוֹתְב קוֹרְא אוֹמְר יוֹדְע חוֹשְׁב רוֹצ רוֹא אוֹכְל שׁוֹת שׁוֹמְע אוֹהֲב רוֹכְב
יוֹשְׁב עוֹמְד עוֹבְד לוֹמְד רָצ נוֹפְל עוֹל יוֹרְד זוֹרְח שׁוֹקְע שָׂמ נָח עָפ
מְחַכּ מְדַבְּר מְסַפְּר מְצַיְּר מְנַגְּנ מַקְשִׁיב מַחְזִיק מַרְגִּישׁ מֵבִינ מַכִּיר
מִתְקָרְב מִתְרַחֲק מִתְעַיְּפ מִתְגַּעְגְּע מְחַפְּשׂ מוֹצְא מְבַקְּשׁ מְקַבְּל
`.trim().split(/\s+/u)) {
  addLibraryReading(stem + 'ִים');
  addLibraryReading(stem + 'וֹת');
}

for (const pointed of `
וָו וָוִים וֶרֶד וְרָדִים וִילוֹן וִילוֹנוֹת וִיטָמִין וִיטָמִינִים יְהוּדָה יְרוּשָׁלַיִם יְלָדִים
דְּבָרִים דְּבָרֵי דְּבָרַי דְּבָרָיו דִּבְרֵיהֶם מְלָכִים מַלְכֵי מַלְכֵיהֶם עֲבָדִים
גְּבָרִים נָשִׁים בָּנִים בָּנוֹת אִמָּהוֹת אִימָּהוֹת אָבוֹת אַחִים אֲחָיו אֲחָיוֹת אֲחָיוֹתֵינוּ
עָרִים יִשּׁוּבִים יְשׁוּבִים כְּפָרִים רְחוֹבוֹת סִמְטָאוֹת כִּכָּרוֹת שְׁכֻנוֹת שְׁכוּנוֹת דִּירוֹת חֲדָרִים
חַדְרֵי בָּתִּים שֻׁלְחָנוֹת כִּסְאוֹת מִטּוֹת דְּלָתוֹת חַלּוֹנוֹת מִרְפָּסוֹת מַדְרֵגוֹת אֲרוֹנוֹת מַגֵּרוֹת
מַפְתְּחוֹת מַנְעוּלִים תְּקָרוֹת רִצְפּוֹת קִירוֹת גַּגּוֹת מַנּוֹרוֹת נֵרוֹת אוֹרוֹת צְלָלִים חֲשֵׁכוֹת
פְּרָחִים פִּרְחֵי פִּרְחֵיהֶם עֵצִים עֲצֵי עֲלֵי עָלִים שָׁרָשִׁים שׁוֹרָשִׁים עֲנָפִים גְּזָעִים
עֲשָׂבִים צְמָחִים גַּנִּים גִּנּוֹת שָׂדוֹת פַּרְדֵּסִים עֲמָקִים הָרִים גְּבָעוֹת יְעָרוֹת מִדְבָּרוֹת חוֹפוֹת
יַמִּים גַּלִּים נְחָלִים נְהָרוֹת אֲגַמִּים מַעְיָנוֹת חוֹלוֹת סְלָעִים אֲבָנִים אֲדָמוֹת
תַּפּוּחִים תַּפּוּזִים אֲגָסִים אֲפַרְסֵקִים תְּאֵנִים עֲנָבִים תְּמָרִים רִמּוֹנִים זֵיתִים פֵּרוֹת פֵּירוֹת יְרָקוֹת
כִּכָּרוֹת לְחָמִים עֻגּוֹת עוּגוֹת עוּגִיּוֹת פִּצּוֹת בֵּיצִים גְּבִינוֹת סְלָטִים מַרְקִים
חֲתוּלִים חֲתוּלוֹת כְּלָבִים כְּלָבוֹת סוּסִים פָּרוֹת עִזִּים כְּבָשִׂים גְּמַלִּים
אֲרָיוֹת דֻּבִּים דּוּבִּים שׁוּעָלִים זְאֵבִים דָּגִים עוֹפוֹת צִפּוֹרִים צִיפּוֹרִים יוֹנִים בַּרְוָזִים תַּרְנְגוֹלוֹת
פַּרְפָּרִים דְּבוֹרִים נְמָלִים זְבוּבִים פִּילִים קוֹפִים אֲרָנָבִים זְנָבוֹת
צְלִילִים קוֹלוֹת רְעָשִׁים מַנְגִּינוֹת מַקְהֵלוֹת כִּנּוֹרוֹת גִּיטָרוֹת תֻּפִּים תוּפִּים
סְפָרִים סִפְרֵי מִלּוֹנִים מִילוֹנִים עִתּוֹנִים פְּרָקִים סְעִיפִים כוֹתָרוֹת כוֹתַרְתּוֹת מִכְתָּבִים
מַחְבָּרוֹת עֵטִים עֶפְרוֹנוֹת צִיּוּרִים תְּמוּנוֹת תַּצְלוּמִים מַאֲמָרִים שִׁיעוּרִים תַּרְגִּילִים מִבְחָנִים
מִשְׁחָקִים חֲפָצִים חֲבֵרִים חֲבֵרוֹת מִשְׁפָּחוֹת כִּתּוֹת כִּיתּוֹת קְבוּצוֹת צְוָתִים תַּלְמִידִים תַּלְמִידוֹת
מוֹרִים מוֹרוֹת מְנַהֲלִים מְנַהֲלוֹת סְטוּדֶנְטִים סְטוּדֶנְטִיּוֹת רוֹפְאִים רוֹפְאוֹת
סוֹפְרִים סוֹפְרוֹת מְשׁוֹרְרִים מְשׁוֹרְרוֹת שַׂחְקָנִים שַׂחְקָנִיּוֹת אוֹמָנִים אָמָּנִים אָמָּנִיּוֹת
כַּתָּבִים כַּתָּבוֹת כְּתָבִים כְּתָבוֹת סַפָּרִים סַפָּרוֹת חַיָּלִים חַיָּלוֹת
שַׁבָּתוֹת חַגִּים חֳדָשִׁים שָׁבוּעוֹת חוֹרָפִים קֵיצִים אֲבִיבִים סְתָוִים רְגָעִים דַּקּוֹת שְׁנִיּוֹת
נְסִיעוֹת טִיּוּלִים טִיוּלִים מַסָּעוֹת רַכָּבוֹת אוֹטוֹבּוּסִים מְכוֹנִיּוֹת מְטוֹסִים אֳנִיּוֹת סִירוֹת
מַחְשְׁבִים מַסָּכִים טֶלֶפוֹנִים תּוֹכְנוֹת מִקְלָדוֹת מַכְשִׁירִים כַּבָּלִים סוֹלְלוֹת
מַרְאוֹת מַתָּנוֹת חֲלוֹמוֹת תִּקְווֹת אַהֲבוֹת שְׂמָחוֹת צְחוֹקִים זִכְרוֹנוֹת עִנְיָנִים סִבּוֹת
מַחְשָׁבוֹת רַעְיוֹנוֹת שְׁאֵלוֹת תְּשׁוּבוֹת בְּקָשׁוֹת הַצָּעוֹת הֶסְבֵּרִים טְעֻיּוֹת טְעוּיוֹת
לְבָבוֹת לִבּוֹת נְשָׁמוֹת עֵינַיִם אָזְנַיִם אֹזְנַיִם אֹוזְנַיִם אַפִּים שִׁנַּיִם שִׁינַּיִם
רַגְלַיִם כַּפּוֹת אֶצְבָּעוֹת רָאשִׁים פָּנִים גּוּפִים שְׂפָתַיִם בְּרָכַיִם כְּתֵפַיִם
`.trim().split(/\s+/u)) addLibraryReading(pointed);

// The same unpointed plural can name different things or be a verb.
niqqudLibrary.set('כתבים', [
  ['כְּתָבִים','טקסטים או מסמכים',near('עתיקים','ישנים','ספרים','קראתי','יד')],
  ['כַּתָּבִים','עיתונאים',near('עיתון','חדשות','טלוויזיה','דיווחו','עיתונאים')]
]);
niqqudLibrary.set('כתבות', [
  ['כַּתָּבוֹת','עיתונאיות',near('עיתונאיות','עיתון','חדשות','דיווחו','כתבים')],
  ['כַּתָּבוֹת','כתבות שהתפרסמו',near('קראתי','פרסמו','מאמרים','התפרסמו','כתבו')]
]);
niqqudLibrary.set('ספרים', [
  ['סְפָרִים','יצירות לקריאה',near('קורא','קראתי','ספרייה','חדשים','מעניינים','לקרוא')],
  ['סַפָּרִים','מעצבי שיער',near('תספורת','מספרה','שיער','גוזרים')]
]);

const hebrewReadings = JSON.parse($('#hebrew-readings').textContent);
const lookupSpelling = word => word.replace(/["“”]/g,'״').replace(/['‘’]/g,'׳');
const readingFlags = {nominal:1, construct:2, possessed:4, canonical:8, generated:16, article:32};

function prefixNiqqud(prefix, stem, definite) {
  const [letter, marks] = stem.normalize('NFD').match(/^([א-ת])(\p{M}*)/u).slice(1);
  const reduced = {'ֱ':'ֶ', 'ֲ':'ַ', 'ֳ':'ָ'};
  const matchingVowel = Object.keys(reduced).find(mark => marks.includes(mark));
  const begedKefet = /^[בגדכפת]$/u.test(letter);
  const rest = stem.normalize('NFD').slice(letter.length + marks.length);
  let vowel = 'ְ';
  let startMarks = marks;
  if ('ובכל'.includes(prefix) && letter === 'י' && marks.includes('ְ')) {
    vowel = 'ִ';
    startMarks = startMarks.replace('ְ', '');
  } else if (definite || prefix === 'ה') {
    vowel = /[אער]/u.test(letter) ? 'ָ' : 'ַ';
    if (!/[אהחער]/u.test(letter)) startMarks += startMarks.includes('ּ') ? '' : 'ּ';
  } else if (prefix === 'מ') {
    vowel = /[אהחער]/u.test(letter) ? 'ֵ' : 'ִ';
    if (vowel === 'ִ' && !startMarks.includes('ּ')) startMarks += 'ּ';
  } else if (prefix === 'ש') {
    vowel = 'ֶׁ';
    if (!/[אהחער]/u.test(letter) && !startMarks.includes('ּ')) startMarks += 'ּ';
  } else {
    if (matchingVowel) vowel = reduced[matchingVowel];
    else if (prefix === 'ו' && (/[בומפ]/u.test(letter) || marks.includes('ְ'))) vowel = 'ּ';
    else if (marks.includes('ְ')) vowel = 'ִ';
    if (begedKefet) startMarks = startMarks.replace('ּ', '');
  }
  const prefixDagesh = /^[בכ]$/u.test(prefix) ? 'ּ' : '';
  return (prefix + vowel + prefixDagesh + letter + startMarks + rest).normalize('NFD');
}

function niqqudCandidates(word, depth = 0) {
  const spelling = lookupSpelling(word);
  const canonical = hebrewSpellingAliases.get(spelling) || spelling;
  const direct = niqqudLibrary.get(canonical) || [];
  const attested = hebrewReadings[spelling] || hebrewReadings[canonical] || [];
  const candidates = [
    ...direct.map(([pointed,label,cues]) => ({
      pointed,label,cues,priority:2,nominal:articleStems.has(canonical)
    })),
    ...attested.map(([pointed,flags]) => {
      const construct = Boolean(flags & readingFlags.construct);
      const possessed = Boolean(flags & readingFlags.possessed);
      const article = Boolean(flags & readingFlags.article);
      const generated = Boolean(flags & readingFlags.generated);
      const nominal = Boolean(flags & readingFlags.nominal) && !construct && !possessed && !article;
      const label = generated ? 'נטייה לפי כלל' : construct ? 'סמיכות' : possessed ? 'נטיית שייכות' : 'מהמילון';
      return {pointed,label,cues:null,nominal,possessed,priority:generated ? -3 : Number(Boolean(flags & readingFlags.canonical)) - Number(construct)};
    })
  ];
  if (depth >= 5 || !/^[ובכלמשה][א-ת׳״]{2,}$/u.test(spelling)) return candidates;
  const prefix = spelling[0];
  const base = spelling.slice(1);
  const affixes = niqqudCandidates(base, depth + 1).flatMap(candidate => {
    if (prefix === 'ה' && !candidate.nominal && !articleStems.has(base)) return [];
    const label = 'תחילית ' + prefix + '־' + (candidate.possessed ? ' וסיומת שייכות' : '');
    const normal = {...candidate, label, prefix, priority:candidate.priority - 1,
      pointed:prefixNiqqud(prefix, candidate.pointed, false)};
    // An attached preposition can absorb the article, as in לָאֲנָשִׁים הָאֵלֶּה.
    if (!/^[בכל]/u.test(prefix) || !candidate.nominal && !articleStems.has(base)) return [normal];
    return [
      {...normal, article:false},
      {...normal, article:true, pointed:prefixNiqqud(prefix, candidate.pointed, true), label:label + ' עם ה״א הידיעה'}
    ];
  });
  const seen = new Set();
  return [...candidates,...affixes].filter(({pointed,cues}) => {
    const key = pointed.normalize('NFD');
    if (seen.has(key) && !cues) return false;
    seen.add(key);
    return true;
  });
}

const articleStems = new Set('אנשים ילדים ילדות נשים בית בתים חדר ספר ספרים דלת חלון עיר רחוב שמש ירח ים עץ פרח ספרייה חלום ציפור חתול כלב עולם אדמה אבן מקום גן הר הרים חבר חברים'.split(' '));
// Full and pointed spelling can differ in their use of vowel letters.
const hebrewSpellingAliases = new Map(Object.entries({
  ליבי:'לבי', ליבו:'לבו', ליבנו:'לבנו',
  שולחן:'שלחן', שולחנות:'שלחנות', חוכמה:'חכמה', תוכנית:'תכנית',
  תוכניות:'תכניות', אונייה:'אניה', אוניות:'אניות',
  סיפור:'ספור', סיפורים:'ספורים', הסיפור:'הספור', טיפש:'טפש',
  אומנם:'אמנם', צוהריים:'צהריים', זיכרון:'זכרון'
}));
for (const pointing of 'שֻׁלְחָן שֻׁלְחָנוֹת חׇכְמָה תׇּכְנִית תׇּכְנִיּוֹת אֳנִיָּה אֳנִיּוֹת סִפּוּר סִפּוּרִים הַסִּפּוּר טִפֵּשׁ אׇמְנָם צָהֳרַיִים זִכָּרוֹן'.split(' ')) {
  niqqudLibrary.set(hebrewKey(pointing), [[pointing, '', null]]);
}

function hebrewTokens(text) {
  // Quotes between Hebrew letters can mark an abbreviation. Quotes at
  // either edge of a word belong to the surrounding punctuation.
  return [...text.matchAll(/[א-ת](?:[א-ת]|\p{M}|[׳״'"‘’“”](?=[א-ת]))*/gu)];
}

function rankNiqqud(text, tokens, index, word = hebrewKey(tokens[index][0])) {
  const nearby = direction => {
    const context = [];
    for (let i = index + direction; tokens[i] && context.length < 2; i += direction) {
      const earlier = tokens[Math.min(i, i - direction)];
      const later = tokens[Math.max(i, i - direction)];
      const gap = text.slice(earlier.index + earlier[0].length, later.index);
      if (!/^[\s־–—"'׳״“”‘’«»()[\]{}-]*$/u.test(gap)) break;
      context.push(hebrewKey(tokens[i][0]));
    }
    return context;
  };
  const before = nearby(-1);
  const after = nearby(1);
  const quotes = [...word.matchAll(/[׳״'"‘’“”]/gu)].map(match => match[0]);
  const readings = niqqudCandidates(word).map(({pointed, label, cues, article, prefix, possessed, priority}) => {
    const weight = list => list.reduce((score, neighbor, i) => score + (cues.includes(neighbor) ? 3 - i : 0), 0);
    let score = typeof cues === 'function' ? cues(before, after) : cues ? weight(before) + weight(after) : 0;
    if (article != null) {
      const definite = /^(האלה|האלו|ההם|ההן|הזה|הזאת|הגדול|הגדולה|הגדולים|החדשים|החדשה|החדש)$/u.test(after[0] || '');
      score += definite ? Number(article) * 4 : Number(!article);
    }
    if (prefix === 'ל' && possessed && /^(אמר[הת]?|כתבה|שלחה|הגישה|נתנה|קראה)$/u.test(before[0] || '')) score += 3;
    let quoteIndex = 0;
    pointed = pointed.replace(/[׳״'"‘’“”]/gu, mark => quotes[quoteIndex++] || mark);
    return {pointed, label, score, priority};
  }).sort((a,b) => b.score - a.score || b.priority - a.priority);
  const seen = new Set();
  return readings.filter(({pointed}) => {
    const key = pointed.normalize('NFD');
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

function sentenceSlices(text) {
  const slices = [];
  let start = 0;
  for (const match of text.matchAll(/[.!?…׃]+["״'׳”’»)]*/gu)) {
    const end = match.index + match[0].length;
    slices.push({start, end, complete:true});
    start = end;
  }
  if (start < text.length) slices.push({start, end:text.length, complete:false});
  return slices;
}

function sentenceAt(manuscript, caret, afterLineBreak, finishingWord = false) {
  let previous;
  for (const line of manuscript) {
    const range = rangeFor(line, 0, line.text.length);
    const location = range.comparePoint(caret.startContainer, caret.startOffset);
    if (location < 0) break;
    if (location > 0) {
      previous = line;
      continue;
    }
    range.setEnd(caret.startContainer, caret.startOffset);
    const prefix = range.toString();
    if (!afterLineBreak && !finishingWord && /[\p{L}\p{M}\p{N}]$/u.test(prefix)) return null;
    const offset = prefix.trimEnd().length;
    if (afterLineBreak && offset === 0) break;
    const slice = sentenceSlices(line.text).find(part => part.start < offset && offset <= part.end);
    return slice ? {...slice, line, caretOffset:prefix.length, includeLastWord:finishingWord || slice.end < line.text.length} : null;
  }
  if (!afterLineBreak || !previous) return null;
  const slice = sentenceSlices(previous.text).at(-1);
  return slice ? {...slice, line:previous, includeLastWord:true} : null;
}

function trackUnfinishedNiqqud(caret) {
  if (!caret || !autoNiqqud.checked) return null;
  const scope = sentenceAt(manuscriptLines(),caret,false,true);
  if (!scope) return null;
  const word = hebrewTokens(scope.line.text).find(token =>
    token.index < scope.caretOffset && scope.caretOffset <= token.index + token[0].length);
  if (!word || hebrewKey(word[0]) !== word[0]) return null;
  return {scope, word:word[0], start:word.index,
    target:rangeFor(scope.line,word.index,word.index+word[0].length), revision:niqqudRevision};
}

async function finishUnfinishedNiqqud(clickedAway = false) {
  const pending = unfinishedNiqqud;
  if (!pending || composing || insertingNiqqud || !autoNiqqud.checked || pending.revision !== niqqudRevision) return;
  const current = getSelection();
  if (clickedAway !== true && document.activeElement === editor && current.isCollapsed && editor.contains(current.focusNode) &&
      pending.target.isPointInRange(current.focusNode,current.focusOffset)) return;
  unfinishedNiqqud = null;
  clearTimeout(refreshTimer);
  const canApply = () => pending.revision === niqqudRevision && autoNiqqud.checked && niqqudMenu.hidden;
  function apply(edits) {
    if (!canApply()) return false;
    // The current selection can be in a different paragraph or control.
    insertNiqqud(edits);
    if (edits.length) updateDraft();
    refreshReview();
    return true;
  }
  const cold = !phonikudReady;
  const edits = await niqqudEdits([pending.scope.line],pending.scope,!cold);
  if (!apply(edits) || !cold) return;
  try {
    await preparePhonikud(showModelStatus);
  } catch {
    return;
  }
  if (!canApply() || edits.some(edit => edit.start === pending.start) ||
      !editor.contains(pending.target.endContainer) || pending.target.toString() !== pending.word) return;
  const point = pending.target.cloneRange();
  point.collapse(false);
  const manuscript = manuscriptLines();
  const scope = sentenceAt(manuscript,point,false,true);
  if (scope) apply(await niqqudEdits(manuscript,scope));
}

function autoNiqqudMarker(line, start, end, token) {
  const run = line.runs.find(part => part.start <= start && part.start + part.length >= end);
  const marker = run?.target.parentElement?.closest('span[data-auto-niqqud]');
  if (!marker || marker.textContent !== token || marker.dataset.autoNiqqud !== token) return null;
  return marker;
}

function prepareNiqqudSentence(sentence) {
  const text = sentence.line.text.slice(sentence.start, sentence.end);
  const tokens = hebrewTokens(text);
  let input = '';
  let previous = 0;
  const keys = tokens.map(token => {
    const bare = hebrewKey(token[0]);
    const key = hebrewSpellingAliases.get(bare) || bare;
    input += text.slice(previous, token.index) + key;
    previous = token.index + token[0].length;
    return key;
  });
  return {...sentence, text, tokens, keys, input:input + text.slice(previous)};
}

async function predictNiqqud(sentences) {
  const predictions = [];
  for (let start = 0; start < sentences.length; start += 12) {
    const batch = sentences.slice(start, start + 12);
    const texts = await pointWithPhonikud(batch.map(sentence => sentence.input), showModelStatus);
    for (const [index, sentence] of batch.entries()) {
      const words = hebrewTokens(texts[index]);
      const valid = words.length === sentence.keys.length &&
        words.every((word, i) => hebrewKey(word[0]) === sentence.keys[i]);
      predictions.push(valid ? words.map(word => word[0]) : []);
    }
  }
  return predictions;
}

function showModelStatus(message, loading = false) {
  $('#model-status').textContent = message;
  $('#load-phonikud').disabled = loading || phonikudReady;
}

function closestNiqqudReading(prediction, readings) {
  const target = prediction.normalize('NFD');
  let best;
  let bestDistance = Infinity;
  for (const {pointed} of readings) {
    const word = pointed.normalize('NFD');
    if (word === target) return pointed;
    if (hebrewKey(word) !== hebrewKey(target)) continue;
    let distances = Array.from({length:target.length + 1},(_,index)=>index);
    for (const char of word) {
      const next = [distances[0] + 1];
      for (let i=0; i<target.length; i++) {
        next.push(Math.min(distances[i+1]+1,next[i]+1,distances[i]+Number(char!==target[i])));
      }
      distances = next;
    }
    if (distances.at(-1) < bestDistance) {
      bestDistance = distances.at(-1);
      best = pointed;
    }
  }
  return best;
}

async function niqqudEdits(manuscript, scope, useModel = true) {
  const changes = [];
  const scopes = scope ? [scope] : manuscript.flatMap(line =>
    sentenceSlices(line.text).map(slice => ({...slice, line, includeLastWord:true})));
  const sentences = scopes.map(prepareNiqqudSentence).filter(sentence => sentence.tokens.length);
  let predictions = [];
  if (useModel) {
    try {
      predictions = await predictNiqqud(sentences);
    } catch {
      showModelStatus('Phonikud is unavailable. Using the Hebrew dictionary.');
    }
  }
  for (const [sentenceIndex, sentence] of sentences.entries()) {
    const {line, text, tokens} = sentence;
    for (const [index, token] of tokens.entries()) {
      const start = sentence.start + token.index;
      const end = start + token[0].length;
      if (!sentence.includeLastWord && end === sentence.end) continue;
      const marker = autoNiqqudMarker(line, start, end, token[0]);
      if (!marker && token[0] !== hebrewKey(token[0])) continue;
      if (!line.runs.some(run => run.start <= start && run.start + run.length >= end)) continue;
      const source = marker?.dataset.niqqudSource || hebrewKey(token[0]);
      const prediction = predictions[sentenceIndex]?.[index];
      const readings = rankNiqqud(text, tokens, index, source);
      const [best, alternative] = readings;
      const contextualReading = best && best.score >= 3 && (!alternative || best.score > alternative.score);
      const modelReading = prediction && prediction !== hebrewKey(prediction) ? prediction : '';
      let pointed = best?.pointed || modelReading;
      if (!contextualReading && modelReading && (readings.length > 1 || best?.priority < 0)) {
        pointed = closestNiqqudReading(modelReading,readings) || pointed;
      }
      const auto = Boolean(pointed);
      pointed ||= source;
      if (pointed.normalize('NFD') === token[0].normalize('NFD')) continue;
      changes.push({line, start, end, original:token[0], pointed, source, marker, auto});
    }
  }
  return changes;
}

function insertNiqqud(changes) {
  if (!changes.length) return;
  const current = getSelection();
  const endpoints = document.activeElement === editor && current.rangeCount &&
      editor.contains(current.anchorNode) && editor.contains(current.focusNode) ? [
    {target:current.anchorNode, offset:current.anchorOffset},
    {target:current.focusNode, offset:current.focusOffset}
  ] : [];
  for (const point of endpoints) {
    if (point.target.nodeType === Node.TEXT_NODE) continue;
    point.bookmark = new Range();
    point.bookmark.setStart(point.target,point.offset);
    point.bookmark.collapse(true);
  }
  const edits = changes.map(change => {
    const range = rangeFor(change.line, change.start, change.end);
    return {...change, target:range.startContainer, start:range.startOffset, end:range.endOffset};
  });
  // Work right to left so preceding UTF-16 offsets still reference the same
  // text node. Never use the user's selection to perform automatic edits.
  insertingNiqqud = true;
  try {
    for (const edit of edits.reverse()) {
      const {target, start, end, original, pointed, marker} = edit;
      if (!editor.contains(target) || target.data.slice(start,end) !== original) continue;
      const existing = marker && marker.firstChild === target && marker.childNodes.length === 1;
      if (existing) {
        target.replaceData(start,end-start,pointed);
        for (const point of endpoints) {
          if (point.target === target && point.offset > start) {
            point.offset = point.offset >= end ? point.offset + pointed.length - original.length :
              start + Math.min(point.offset - start,pointed.length);
          }
        }
        if (edit.auto) marker.dataset.autoNiqqud = pointed;
        else {
          delete marker.dataset.autoNiqqud;
          delete marker.dataset.niqqudSource;
        }
        continue;
      }
      const after = target.splitText(end);
      const word = target.splitText(start);
      word.data = pointed;
      if (edit.auto) {
        const span = node('span');
        span.dataset.autoNiqqud = pointed;
        span.dataset.niqqudSource = edit.source;
        word.before(span);
        span.append(word);
      }
      for (const point of endpoints) {
        if (point.target !== target || point.offset <= start) continue;
        if (point.offset >= end) {
          point.target = after;
          point.offset -= end;
        } else {
          point.target = word;
          point.offset = Math.min(point.offset - start,pointed.length);
        }
      }
    }
    for (const point of endpoints) {
      if (!point.bookmark) continue;
      point.target = point.bookmark.startContainer;
      point.offset = point.bookmark.startOffset;
    }
    const [anchor, focus] = endpoints;
    if (anchor && editor.contains(anchor.target) && editor.contains(focus.target)) {
      current.setBaseAndExtent(anchor.target,anchor.offset,focus.target,focus.offset);
    }
    rememberSelection();
  } finally {
    insertingNiqqud = false;
  }
}

function openNiqqudMenu(change, token, options, position) {
  niqqudRevision++;
  closeExplanation();
  const close = button('×', () => {
    niqqudMenu.hidden = true;
    restoreSelection();
  }, 'close-note');
  close.setAttribute('aria-label', 'סגירת תפריט הניקוד');
  const heading = node('h3', 'ניקוד: ' + token);
  heading.id = 'niqqud-menu-title';
  niqqudMenu.replaceChildren(heading, close);
  const target = rangeFor(change.line, change.start, change.end);
  function apply(pointed) {
    if (!editor.contains(target.commonAncestorContainer) || target.toString() !== token) {
      niqqudMenu.hidden = true;
      return;
    }
    niqqudMenu.hidden = true;
    const marker = autoNiqqudMarker(change.line, change.start, change.end, token);
    if (marker) {
      marker.removeAttribute('data-auto-niqqud');
      marker.removeAttribute('data-niqqud-source');
    }
    selection = target.cloneRange();
    restoreSelection();
    insertingNiqqud = true;
    try {
      document.execCommand('insertText', false, pointed);
      rememberSelection();
    } finally {
      insertingNiqqud = false;
    }
    updateDraft();
    refreshReview();
  }
  const choices = node('div', '', 'niqqud-choices');
  for (const [index, {pointed, label, score}] of options.slice(0,16).entries()) {
    const choice = button(pointed + (label ? ' · ' + label : ''), () => apply(pointed));
    if (index === 0 && score > (options[1]?.score || 0)) choice.append(node('small', 'מתאים להקשר'));
    if (pointed.normalize('NFD') === token.normalize('NFD')) choice.setAttribute('aria-current', 'true');
    choices.append(choice);
  }
  niqqudMenu.append(choices);
  const modelStatus = node('p', 'מחפש ניקוד לפי ההקשר…', 'hint');
  niqqudMenu.append(modelStatus);
  const scope = sentenceSlices(change.line.text).find(part => part.start <= change.start && change.end <= part.end);
  if (scope) {
    const sentence = prepareNiqqudSentence({...scope, line:change.line});
    const wordIndex = sentence.tokens.findIndex(item => item.index + scope.start === change.start);
    predictNiqqud([sentence]).then(([prediction]) => {
      const pointed = prediction[wordIndex];
      if (!pointed || pointed === hebrewKey(pointed)) return;
      if (niqqudMenu.hidden || niqqudMenu.firstElementChild !== heading) return;
      permittedSpellings.add(hebrewKey(pointed));
      const existing = options.slice(0,16).findIndex(option => option.pointed.normalize('NFD') === pointed.normalize('NFD'));
      const choice = existing >= 0 ? choices.children[existing] : button(pointed, () => apply(pointed));
      choice.querySelector('small')?.remove();
      choice.append(node('small', 'Phonikud · לפי ההקשר'));
      choices.prepend(choice);
    }).catch(() => {}).finally(() => modelStatus.remove());
  } else modelStatus.remove();
  const form = node('form');
  const label = node('label', 'ניקוד ידני');
  label.htmlFor = 'manual-niqqud';
  const input = node('input', '', 'field');
  input.id = 'manual-niqqud';
  input.value = token;
  input.required = true;
  input.addEventListener('input', () => input.setCustomValidity(''));
  const palette = node('div', '', 'niqqud-palette');
  for (const [mark, name] of Object.entries({'ְ':'שווא','ֱ':'חטף סגול','ֲ':'חטף פתח','ֳ':'חטף קמץ','ִ':'חיריק','ֵ':'צירה','ֶ':'סגול','ַ':'פתח','ָ':'קמץ','ֹ':'חולם','ֻ':'קובוץ','ּ':'דגש או שורוק','ׁ':'נקודת שי״ן','ׂ':'נקודת שי״ן שמאלית','ׇ':'קמץ קטן'})) {
    const key = button('◌' + mark, () => {
      const end = input.selectionEnd;
      const afterLetter = input.value.slice(0, end).match(/[א-ת]\p{M}*$/u);
      if (!afterLetter) {
        input.focus();
        input.setCustomValidity('יש להציב את הסמן אחרי האות שרוצים לנקד.');
        input.reportValidity();
        return;
      }
      const marks = afterLetter[0].slice(1);
      const replaces = /[\u05B0-\u05BB\u05C7]/u.test(mark) ? /[\u05B0-\u05BB\u05C7]/gu : /[ׁׂ]/u.test(mark) ? /[ׁׂ]/gu : /ּ/gu;
      input.setRangeText((marks.replace(replaces, '') + mark).normalize('NFD'), end - marks.length, end, 'end');
      input.setCustomValidity('');
      input.focus();
    });
    key.type = 'button';
    key.title = name;
    key.setAttribute('aria-label', name);
    key.addEventListener('mousedown', event => event.preventDefault());
    palette.append(key);
  }
  const submit = node('button', 'שמירה', 'apply-note');
  const permittedSpellings = new Set([hebrewKey(token), ...options.map(option => hebrewKey(option.pointed))]);
  form.addEventListener('submit', event => {
    event.preventDefault();
    const value = input.value.trim();
    if (!permittedSpellings.has(hebrewKey(value)) || !/[\u05B0-\u05BC\u05C1\u05C2\u05C7]/u.test(value)) {
      input.setCustomValidity('יש לשמור את אותיות המילה ולהוסיף סימני ניקוד בלבד.');
      input.reportValidity();
      return;
    }
    apply(value.normalize('NFD'));
  });
  form.append(label, input, palette, submit);
  niqqudMenu.append(form);
  niqqudMenu.hidden = false;
  const bounds = sheet.getBoundingClientRect();
  const left = Math.max(8, Math.min(position.left, innerWidth - niqqudMenu.offsetWidth - 8));
  const top = Math.max(8, Math.min(position.bottom + 6, innerHeight - niqqudMenu.offsetHeight - 8));
  niqqudMenu.style.left = left - bounds.left + 'px';
  niqqudMenu.style.top = top - bounds.top + 'px';
  (choices.firstElementChild || input).focus({preventScroll:true});
}

function niqqudWordAt(x, y, caret) {
  for (const line of manuscriptLines()) {
    const tokens = hebrewTokens(line.text);
    for (const [index, token] of tokens.entries()) {
      const start = token.index;
      const end = start + token[0].length;
      const trailing = line.text.slice(end).match(/^[\p{P}\p{S}\uFE0F\u200D]*/u)[0];
      const range = rangeFor(line, start, end + trailing.length);
      if (caret && !range.isPointInRange(caret.startContainer, caret.startOffset)) continue;
      for (const rect of range.getClientRects()) {
        if (caret || x >= rect.left && x <= rect.right && y >= rect.top && y <= rect.bottom) {
          const source = autoNiqqudMarker(line, start, end, token[0])?.dataset.niqqudSource;
          return {change:{line, start, end}, token:token[0], options:rankNiqqud(line.text, tokens, index, source), position:rect};
        }
      }
    }
  }
  return null;
}

function reviewDraft(manuscript) {
  const findings = [];
  for (const line of manuscript) {
    const value = line.text;
    const add = (match, kind, message, replacement) => {
      const range = rangeFor(line, match.index, match.index + match[0].length);
      if (replacement && /^[A-Z]/.test(match[0])) replacement = replacement[0].toUpperCase() + replacement.slice(1);
      const isHebrew = hasHebrew(kind);
      findings.push({range, original:match[0], kind, message, replacement, lang:isHebrew ? 'he' : 'en',
        category:isHebrew ? ({'דקדוק':'grammar','כתיב':'spelling','משפט לא גמור':'incomplete-thought','פיסוק':'punctuation'})[kind] || 'style' : kind.toLowerCase().replaceAll(' ', '-')});
    };
    for (const match of value.matchAll(/\b[a-z]+\b/gi)) {
      const lower = match[0].toLowerCase();
      if (Object.hasOwn(typoPairs, lower) && typoPairs[lower] !== lower) add(match, 'Spelling', 'This looks like a common misspelling.', typoPairs[lower]);
    }
    for (const [pattern, kind, message, replace] of reviewRules) {
      for (const match of value.matchAll(pattern)) {
        if (pattern === reviewRules[3][0] && /^(uni(t|v|f|c|q|o)|eu|us(e|u)|one|once|u[kls])/i.test(match[2])) continue;
        if (kind === 'Punctuation' && hasHebrew(value)) {
          add(match, 'פיסוק', 'מחקו את הרווח שלפני סימן הפיסוק.', replace(match));
          continue;
        }
        add(match, kind, message, replace?.(match));
      }
    }
    if (hasHebrew(value)) {
      const offsets = [];
      const plain = value.replace(/[^]/gu, (character, offset) => {
        if (/\p{M}/u.test(character)) return '';
        for (let i = 0; i < character.length; i++) offsets.push(offset + i);
        return character;
      });
      offsets.push(value.length);
      const addHebrew = (match, kind, message, replacement) => {
        const start = offsets[match.index];
        const end = offsets[match.index + match[0].length];
        add({0:value.slice(start, end), index:start}, kind, message, replacement);
      };
      for (const match of hebrewTokens(plain)) {
        const word = match[0];
        if (Object.hasOwn(hebrewTypos, word)) {
          addHebrew(match, 'כתיב', 'זהו כתיב שגוי נפוץ.', hebrewTypos[word]);
        } else if (word.length > 1 && !niqqudCandidates(word).length) {
          const medial = {ך:'כ',ם:'מ',ן:'נ',ף:'פ',ץ:'צ'};
          const final = {כ:'ך',מ:'ם',נ:'ן',פ:'ף',צ:'ץ'};
          const last = word.at(-1);
          const normalized = word.slice(0,-1).replace(/[ךםןףץ]/gu, ch => medial[ch]) + (final[last] || last);
          if (normalized !== word && niqqudCandidates(normalized).length) {
            addHebrew(match, 'כתיב', 'ייתכן שנכתבה אות סופית באמצע המילה או שחסרה אות סופית בסופה.', normalized);
          }
        }
      }
      for (const [pattern, kind, message, replace] of hebrewRules) {
        for (const match of plain.matchAll(pattern)) addHebrew(match, kind, message, replace?.(match));
      }
    }
    for (const match of value.matchAll(/[^.!?\n]+[.!?]?/g)) {
      if (words(match[0]).length <= 32) continue;
      if (hasHebrew(match[0])) add(match, 'קצב הקריאה', 'נסו לפצל את המשפט במקום שבו הרעיון או הפעולה משתנים. משפט ארוך יכול להתאים לקצב איטי.');
      else add(match, 'Pacing', 'Try splitting this sentence at a change in action or thought. Longer sentences can work well when you want a slower pace.');
    }
  }
  return findings;
}

function closeExplanation() {
  explanation.hidden = true;
  activeIssue = null;
  for (const mark of marks) mark.element.classList.remove('selected-mark');
}

function placeExplanation(mark) {
  const bounds = sheet.getBoundingClientRect();
  const target = mark.element.getBoundingClientRect();
  const minLeft = Math.max(4, 8 - bounds.left);
  const maxLeft = Math.min(bounds.width, innerWidth - bounds.left - 8) - explanation.offsetWidth;
  explanation.style.left = Math.max(minLeft, Math.min(target.left - bounds.left, maxLeft)) + 'px';
  const showAbove = target.bottom + explanation.offsetHeight + 12 > innerHeight && target.top > explanation.offsetHeight + 12;
  explanation.style.top = (showAbove ? target.top - bounds.top - explanation.offsetHeight - 8 : target.bottom - bounds.top + 8) + 'px';
}

function showIssue(mark, focus) {
  const issue = mark.issue;
  closeExplanation();
  activeIssue = issue;
  marks.filter(item => item.issue === issue).forEach(item => item.element.classList.add('selected-mark'));
  const close = button('×', () => {closeExplanation(); restoreSelection();}, 'close-note');
  close.setAttribute('aria-label', issue.lang === 'he' ? 'סגירת הצעה' : 'Close suggestion');
  explanation.lang = issue.lang;
  explanation.dir = issue.lang === 'he' ? 'rtl' : 'ltr';
  const heading = node('h3', issue.kind);
  heading.id = 'explanation-title';
  const quote = issue.original.trim();
  explanation.replaceChildren(heading, close, node('blockquote', quote), node('p', issue.message));
  if (issue.replacement) {
    explanation.append(button((issue.lang === 'he' ? 'החלפה ל־' : 'Use ') + '“' + issue.replacement + '”', () => {
      if (!editor.contains(issue.range.commonAncestorContainer) || issue.range.toString() !== issue.original) {
        refreshReview();
        return;
      }
      selection = issue.range.cloneRange();
      restoreSelection();
      document.execCommand('insertText', false, issue.replacement);
      updateDraft();
      refreshReview();
    }, 'apply-note'));
  }
  explanation.hidden = false;
  placeExplanation(mark);
  if (focus) close.focus({preventScroll:true});
}

const rhymeFamilies = [
  'light night bright white sight flight write right kite bite height quiet? delight ignite tonight twilight',
  'rain again plain train pain gain chain lane grain reign vein remain refrain sustain explain terrain',
  'day away play stay way say may gray grey sway ray bay lay clay pray stray decay today',
  'sky high fly by my I eye sigh die lie tie try cry why dry goodbye butterfly',
  'moon tune soon noon June spoon swoon balloon afternoon',
  'sea see me be free tree three tea key flea agree decree bee knee we she he glee',
  'time rhyme chime climb lime prime sublime',
  'heart art part start chart smart apart depart',
  'love dove above glove shove', 'move groove prove improve remove',
  'flow go grow glow snow show know slow throw low below ago so though toe bow',
  'sound ground round found bound wound around profound surround',
  'spring sing ring bring wing king thing string cling swing',
  'air care fair there hair wear bare bear pair pear share stare square prayer rare repair',
  'stone alone own known grown shown thrown bone tone phone zone',
  'home roam foam dome comb poem?', 'fire higher wire tire choir desire inspire',
  'red bed said head lead read bread dead thread spread instead',
  'rose close nose goes knows blows shows flows grows chose prose',
  'blue true new through too you do shoe dew drew grew view few cue',
  'dream stream beam gleam seem team cream seam theme scheme',
  'deep sleep keep weep steep sweep leap cheap sheep',
  'dark spark mark park bark lark arc',
  'cold gold hold old bold told fold rolled sold mold behold',
  'end bend friend send lend mend blend tend spend pretend',
  'still will hill fill chill thrill spill until',
  'word heard bird stirred blurred third',
  'late fate gate wait weight straight great plate state date create',
  'windinned pinned grinned sinned thinned', 'wind mind find kind bind blind behind',
  'hand land sand stand band grand planned command',
  'dawn lawn drawn fawn gone?', 'song long strong wrong along belong',
  'face place grace space trace lace race embrace',
  'summer drummer comer newcomer', 'river shiver quiver giver deliver',
  'shore door more floor before four pour soar core roar explore',
  'cat bat hat mat flat rat sat that chat pat',
  'book look took cook hook brook shook', 'write right rite wright light night bright sight fight',
  'fall all ball call wall tall small hall crawl recall',
  'breath death Beth', 'breath breathe?', 'leaf grief brief relief belief',
  'flame name same game frame claim tame blame shame became',
  'world curled whirled hurled unfurled', 'yes dress guess less mess press stress',
  'voice choice rejoice', 'water daughter slaughter', 'paper taper vapor',
  'silver sliver?', 'orange', 'purple', 'shadow meadow?'
].map(group => group.toLowerCase().split(' ').filter(word => !word.endsWith('?') && word !== 'windinned'));

const hebrewVowels = Object.freeze({'ֱ':'e','ֲ':'a','ֳ':'o','ִ':'i','ֵ':'e','ֶ':'e',
  'ַ':'a','ָ':'a','ֹ':'o','ֺ':'o','ֻ':'u','ׇ':'o'});
const hebrewConsonants = Object.freeze({א:'ʔ',ב:'v',ג:'g',ד:'d',ה:'h',ו:'v',ז:'z',ח:'χ',ט:'t',
  י:'y',ך:'χ',כ:'χ',ל:'l',ם:'m',מ:'m',ן:'n',נ:'n',ס:'s',ע:'ʔ',ף:'f',פ:'f',ץ:'c',צ:'c',
  ק:'k',ר:'r',ש:'š',ת:'t'});
const rhymeLevelNames = ['','עובר · Basic','ראוי · Full','משובח · Rich'];
let hebrewRhymeIndex;

function hebrewSoundEnding(pointed) {
  const letters = [...pointed.normalize('NFD').matchAll(/([א-ת])(\p{M}*)/gu)];
  const phones = [];
  const vowels = [];
  let furtive = false;
  function speakVowel(sound) {
    vowels.push(phones.length);
    phones.push(sound);
  }
  for (const [index,[,letter,marks]] of letters.entries()) {
    const last = index === letters.length - 1;
    const dagesh = marks.includes('ּ');
    let vowel = [...marks].map(mark => hebrewVowels[mark]).find(Boolean);
    let sound = hebrewConsonants[letter];
    if (letter === 'ב' && dagesh) sound = 'b';
    if (letter === 'כ' && dagesh) sound = 'k';
    if (letter === 'פ' && dagesh) sound = 'p';
    if (letter === 'ש' && marks.includes('ׂ')) sound = 's';
    if (letter === 'ו' && (marks.includes('ֹ') || dagesh && !vowel)) {
      vowel ||= 'u';
      sound = '';
    }
    if (!vowel && (letter === 'א' || last && letter === 'ה' && !dagesh ||
        letter === 'י' && /^[ie]$/.test(phones.at(-1) || ''))) sound = '';
    if (last && vowel === 'a' && marks.includes('ַ') &&
        (letter === 'ח' || letter === 'ע' || letter === 'ה' && dagesh) &&
        /^[aiueo]$/.test(phones.at(-1) || '')) {
      furtive = true;
      speakVowel(vowel);
      if (sound) phones.push(sound);
      continue;
    }
    if (sound) phones.push(sound);
    if (vowel) speakVowel(vowel);
  }
  if (!vowels.length) return null;
  const hint = hebrewStress[hebrewKey(pointed)];
  const knownStress = hint?.length === vowels.length ? hint.indexOf('1') : -1;
  let stressed = knownStress >= 0 ? knownStress : Math.max(0,vowels.length - (furtive ? 2 : 1));
  if (knownStress < 0 && !furtive && vowels.length > 1 && phones[vowels.at(-1)] === 'e' &&
      letters.at(-2)?.[2].includes('ֶ') && vowels.at(-1) === phones.length - 2) stressed--;
  const vowel = vowels[stressed];
  const onset = vowel > 0 && !/^[aiueo]$/.test(phones[vowel-1]) ? vowel-1 : vowel;
  const previousVowel = vowels[stressed-1];
  return {basic:phones.slice(vowel).join(''), full:onset < vowel ? phones.slice(onset).join('') : '',
    rich:previousVowel === undefined ? '' : phones.slice(previousVowel).join('')};
}

function indexHebrewRhymes() {
  if (hebrewRhymeIndex) return hebrewRhymeIndex;
  hebrewRhymeIndex = new Map();
  const seen = new Set();
  function add(word,pointed) {
    const key = word + '\0' + pointed.normalize('NFD');
    if (seen.has(key)) return;
    seen.add(key);
    const ending = hebrewSoundEnding(pointed);
    if (!ending) return;
    if (!hebrewRhymeIndex.has(ending.basic)) hebrewRhymeIndex.set(ending.basic,[]);
    hebrewRhymeIndex.get(ending.basic).push({word,pointed,ending,common:niqqudLibrary.has(word)});
  }
  for (const [word,readings] of Object.entries(hebrewReadings)) {
    for (const [pointed,flags] of readings) {
      // Include attested inflections in the search ahead of derived guesses.
      if (!(flags & readingFlags.generated)) add(word,pointed);
    }
  }
  for (const [word,readings] of niqqudLibrary) {
    for (const [pointed] of readings) add(word,pointed);
  }
  return hebrewRhymeIndex;
}

function hebrewRhymeOptions(query, minimum) {
  const tokens = hebrewTokens(query);
  const word = tokens.at(-1)?.[0];
  if (!word) return [];
  const pronounced = [...word].some(char => Object.hasOwn(hebrewVowels,char) || char === 'ּ');
  const readings = pronounced ? [{pointed:word}] : rankNiqqud(query,tokens,tokens.length-1).slice(0,4);
  const soundIndex = indexHebrewRhymes();
  const matches = new Map();
  const queryWords = new Set([hebrewKey(word), ...readings.map(({pointed})=>hebrewKey(pointed))]);
  for (const [position,{pointed}] of readings.entries()) {
    const sound = hebrewSoundEnding(pointed);
    if (!sound) continue;
    for (const candidate of soundIndex.get(sound.basic) || []) {
      if (queryWords.has(candidate.word) || queryWords.has(hebrewKey(candidate.pointed))) continue;
      const full = Boolean(sound.full && sound.full === candidate.ending.full);
      const rich = Boolean(full && sound.rich && sound.rich === candidate.ending.rich);
      const level = rich ? 3 : full ? 2 : 1;
      if (level < minimum) continue;
      const score = level * 4 + Number(candidate.common) * 24 - position * 2;
      if ((matches.get(candidate.word)?.score ?? -Infinity) < score) {
        matches.set(candidate.word,{...candidate,level,score});
      }
    }
  }
  return [...matches.values()].sort((a,b)=>b.score-a.score ||
    Math.abs(a.word.length-word.length)-Math.abs(b.word.length-word.length) || a.word.localeCompare(b.word,'he'));
}

function rhymeOptions(query) {
  const term = words(query.toLowerCase()).at(-1);
  if (!term) return [];
  if (hasHebrew(term)) return hebrewRhymeOptions(query,2).map(result=>result.word);
  return [...new Set(rhymeFamilies.filter(group => group.includes(term)).flat())].filter(word => word !== term);
}

function clearRhyme() {
  panel.replaceChildren();
  showRhyme();
}

function showRhyme() {
  const form = node('form');
  const label = node('label', 'Word or line ending');
  label.htmlFor = 'rhyme-word';
  const input = node('input', '', 'field');
  input.id = 'rhyme-word';
  input.dir = 'auto';
  input.placeholder = 'e.g. summer light / אוהבים';
  input.value = rhymeQuery;
  const levelControl = node('div','','rhyme-level');
  const levelLabel = node('label','Hebrew rhyme level · רמת חריזה');
  levelLabel.htmlFor = 'rhyme-level';
  const levels = node('select','','field');
  levels.id = levelLabel.htmlFor;
  for (const level of [1,2,3]) {
    const option = node('option',rhymeLevelNames[level]);
    option.value = level;
    levels.append(option);
  }
  levels.value = '2';
  levelControl.append(levelLabel,levels);
  const ending = text => words(text.toLowerCase()).at(-1) || '';
  const syncLevels = () => {levelControl.hidden = !hasHebrew(ending(input.value));};
  input.addEventListener('input', () => {
    rhymeQuery = input.value;
    syncLevels();
  });
  syncLevels();
  const submit = node('button', 'Find rhymes', 'primary');
  submit.type = 'submit';
  const result = node('div');
  result.setAttribute('aria-live', 'polite');
  function showResults(query) {
    result.replaceChildren();
    const term = ending(query);
    if (!term) return;
    const isHebrew = hasHebrew(term);
    const matches = isHebrew ? hebrewRhymeOptions(query,Number(levels.value)) : rhymeOptions(query);
    const heading = node('h3', isHebrew ? 'חרוזים ל־״' + term + '״' : 'Rhymes for “' + term + '”');
    heading.dir = 'auto';
    result.append(heading);
    if (!matches.length) {
      result.append(node('p',isHebrew ? 'No matches at this level. Try a broader level or enter the word with niqqud.' :
        'No matches in the English rhyme list.', 'hint'));
      return;
    }
    const list = node('div');
    if (isHebrew) {
      list.lang = 'he';
      list.dir = 'rtl';
    }
    result.append(list);
    let shown = 0;
    const more = button('Show more rhymes', showPage, 'selection-button');
    function showPage() {
      for (const match of matches.slice(shown,shown+30)) {
        const chip = node('span',isHebrew ? match.pointed : match,'tag chip');
        if (isHebrew) chip.title = rhymeLevelNames[match.level];
        list.append(chip);
      }
      shown += 30;
      more.hidden = shown >= matches.length;
    }
    showPage();
    result.append(more);
  }
  form.addEventListener('submit', event => {
    event.preventDefault();
    rhymeQuery = input.value;
    showResults(rhymeQuery);
  });
  levels.addEventListener('change', () => showResults(input.value));
  const useSelection = button('Use selected text', () => {
    const selected = selection?.toString().trim();
    if (!selected) {
      result.replaceChildren(node('p', 'Select a word or line in the manuscript first.', 'hint'));
      return;
    }
    input.value = rhymeQuery = selected.split('\n').at(-1);
    syncLevels();
    showResults(rhymeQuery);
  }, 'selection-button');
  form.append(label, input, useSelection, levelControl, submit);
  panel.append(form,node('p','Hebrew levels match the stressed ending, the full stressed syllable, or a longer sound match. Add niqqud to specify a reading.','hint'),result);
}

const stressDictionary = {
  the:'0', a:'0', an:'0', of:'0', to:'0', for:'0', in:'0', on:'0', at:'0', and:'0', or:'0', as:'0',
  i:'0', you:'0', he:'0', she:'0', it:'0', we:'0', they:'0', me:'0', my:'0', her:'0', his:'0', their:'0',
  is:'0', was:'0', were:'0', are:'0', with:'0', from:'0', that:'0', by:'0',
  summer:'10', inside:'01', coming:'10', river:'10', evening:'10', again:'01', before:'01', beyond:'01',
  quiet:'10', window:'10', realized:'100', beginning:'010', beautiful:'100', poetry:'100',
  every:'10', people:'10', different:'100', family:'100', ocean:'10', away:'01', today:'01',
  tomorrow:'010', yesterday:'100', because:'01', about:'01', around:'01', into:'10',
  fire:'1', hour:'1', our:'1', choir:'1', rhythm:'10', orange:'10', poem:'10',
  little:'10', candle:'10', alone:'01', delight:'01', above:'01', below:'01', never:'10',
  together:'010', remember:'010', understand:'001', afternoon:'101', forever:'010', forget:'01'
};
const hebrewStress = {
  'אני':'01','אתה':'01','את':'1','הוא':'1','היא':'1','אנחנו':'010','הם':'1','הן':'1',
  'זה':'1','זאת':'1','של':'1','כל':'1','על':'1','עם':'1','אם':'1','או':'1','לא':'1','כן':'1',
  'גם':'1','אבל':'01','כמו':'01','כאן':'1','שם':'1','עכשיו':'01','אולי':'01','לפני':'01',
  'אור':'1','יום':'1','ים':'1','חם':'1','גל':'1','לב':'1','שיר':'1','קול':'1','שקט':'10',
  'מים':'10','שמיים':'010','שמים':'010','עיניים':'010','ידיים':'010','חיים':'01','לילה':'10',
  'שלום':'01','חלום':'01','חלון':'01','עולם':'01','כוכב':'01','גשם':'10','רוח':'10',
  'בוקר':'10','ערב':'10','בית':'10','דרך':'10','גשמים':'01','שמש':'10','ירח':'010',
  'מילה':'01','מילים':'01','שורה':'01','שורות':'01','אהבה':'001','תקווה':'01',
  'מנגינה':'001','ציפור':'01','ילד':'10','ילדה':'01','ילדים':'001','הולך':'01','הולכת':'010',
  'כותב':'01','כותבת':'010','אומר':'01','אומרת':'010','יודע':'010','יודעת':'010',
  'נופל':'01','עולה':'01','יורד':'01','זורח':'010','שוקע':'010','עף':'1','נח':'1'
};

function hebrewRhythm(word) {
  const spelling = hebrewKey(word);
  const key = hebrewSpellingAliases.get(spelling) || spelling;
  if (Object.hasOwn(hebrewStress, key)) {
    const stress = hebrewStress[key];
    return {count:stress.length, pattern:stress.replace(/0/g,'˘').replace(/1/g,'/')};
  }
  const pointed = word.normalize('NFD');
  const vowels = pointed.match(/ו\u05BC|[\u05B1-\u05BB\u05C7]/gu) || [];
  const count = vowels.length;
  return {count, pattern:count ? '·'.repeat(count) : '?', unknown:!count};
}

function lineRhythm(text) {
  const groups = words(text).map(word => {
    if (hasHebrew(word)) return hebrewRhythm(word);
    const stress = stressOf(word);
    return {count:stress.length, pattern:stress.replace(/0/g,'˘').replace(/1/g,'/')};
  });
  return {
    count:groups.reduce((total, group) => total + group.count, 0),
    incomplete:groups.some(group => group.unknown),
    pattern:groups.map(group => group.pattern).join(' ')
  };
}

function stressOf(word) {
  const lower = word.toLowerCase();
  if (Object.hasOwn(stressDictionary, lower)) return stressDictionary[lower];
  const bare = lower.replace(/['’]/g, '');
  const core = bare.replace(/([^aeiou])e(?:s|d)?$/, '$1');
  const vowelGroups = (core.match(/[aeiouy]+/g) || []).length;
  const terminalLe = /[^aeiou]le(?:s)?$/.test(bare);
  return '1' + '0'.repeat(Math.max(0, vowelGroups + Number(terminalLe) - 1));
}
function layoutAnnotations() {
  const origin = sheet.getBoundingClientRect();
  const fragment = document.createDocumentFragment();
  marks = [];
  for (const issue of issues) {
    for (const rect of issue.range.getClientRects()) {
      if (!rect.width || !rect.height) continue;
      const element = node('span', '', 'issue-mark');
      element.dataset.kind = issue.category;
      element.style.cssText = 'left:' + (rect.left - origin.left) + 'px;top:' + (rect.top - origin.top) +
        'px;width:' + rect.width + 'px;height:' + rect.height + 'px';
      if (issue === activeIssue) element.classList.add('selected-mark');
      marks.push({issue, element});
      fragment.append(element);
    }
  }
  if ($('#show-rhythm').checked) {
    for (const line of lines) {
      if (!line.pattern) continue;
      const first = line.range.getClientRects()[0];
      if (!first) continue;
      const badgeLabel = line.incomplete ? (line.count ? line.count + '+?' : '?') : String(line.count);
      const badge = node('span', badgeLabel, 'rhythm-badge');
      badge.style.top = (first.top - origin.top + first.height / 2) + 'px';
      badge.title = line.incomplete ? 'Partial estimate. Add niqqud to unrecognized Hebrew words.' : line.count + ' estimated syllables';
      badge.title += ' · ' + line.pattern;
      badge.setAttribute('aria-label', badge.title);
      badge.tabIndex = 0;
      badge.append(node('span', badge.title, 'rhythm-tooltip'));
      fragment.append(badge);
    }
  }
  overlay.replaceChildren(fragment);
  const activeMark = marks.find(mark => mark.issue === activeIssue);
  if (activeMark) placeExplanation(activeMark);
  else closeExplanation();
}

function scheduleLayout() {
  cancelAnimationFrame(layoutFrame);
  layoutFrame = requestAnimationFrame(layoutAnnotations);
}

function refreshReview() {
  clearTimeout(refreshTimer);
  closeExplanation();
  const manuscript = manuscriptLines();
  issues = reviewDraft(manuscript);
  lines = manuscript.map(line => ({range:rangeFor(line, 0, line.text.length), ...lineRhythm(line.text)}));
  $('#review-status').textContent = issues.length ?
    issues.length + ' suggestion' + (issues.length === 1 ? '' : 's') : 'No suggestions';
  $('#next-suggestion').disabled = !issues.length;
  layoutAnnotations();
}

$('#show-rhythm').addEventListener('change', scheduleLayout);
$('#load-phonikud').addEventListener('click', () => $('#phonikud-file').click());
$('#phonikud-file').addEventListener('change', async event => {
  const file = event.target.files[0];
  event.target.value = '';
  if (!file || phonikudReady) return;
  try {
    await loadLocalPhonikud(file,showModelStatus);
  } catch {
    showModelStatus('Phonikud could not load. Choose the published phonikud-1.0.int8.onnx file.');
  }
});
autoNiqqud.addEventListener('change', () => {
  niqqudRevision++;
  unfinishedNiqqud = null;
  updateDraft();
});
$('#point-draft').addEventListener('click', async event => {
  if (composing) return;
  const revision = ++niqqudRevision;
  const control = event.currentTarget;
  control.disabled = true;
  control.textContent = 'Pointing…';
  clearTimeout(refreshTimer);
  let updated = 0;
  function apply(edits) {
    if (!edits.length) return;
    insertNiqqud(edits);
    updated += edits.length;
    updateDraft();
    refreshReview();
  }
  try {
    if (!phonikudReady) {
      const immediate = await niqqudEdits(manuscriptLines(),null,false);
      if (revision !== niqqudRevision) return;
      apply(immediate);
    }
    const edits = await niqqudEdits(manuscriptLines());
    if (revision !== niqqudRevision) return;
    apply(edits);
    const unpointed = hebrewTokens(draft()).filter(word => word[0] === hebrewKey(word[0])).length;
    $('#pointing-status').textContent = unpointed ?
      unpointed + (unpointed === 1 ? ' Hebrew word is' : ' Hebrew words are') + ' still unpointed.' :
      updated ? 'Niqqud updated.' : 'No additional readings found.';
  } finally {
    control.disabled = false;
    control.textContent = 'Point draft';
  }
});
function showNiqqudMatch(match) {
  if (!match) {
    const message = 'Place the cursor inside a Hebrew word.';
    $('#niqqud-status').textContent = message;
    return;
  }
  $('#niqqud-status').textContent = '';
  openNiqqudMenu(match.change, match.token, match.options, match.position);
}

$('#edit-niqqud').addEventListener('mousedown', event => event.preventDefault());
$('#edit-niqqud').addEventListener('click', () => {
  const caret = selection?.cloneRange();
  showNiqqudMatch(caret && editor.contains(caret.startContainer) ? niqqudWordAt(null, null, caret) : null);
});
editor.addEventListener('contextmenu', event => {
  niqqudRevision++;
  refreshReview();
  niqqudContextPoint = event.clientX || event.clientY ? {x:event.clientX, y:event.clientY} : null;
});
editor.addEventListener('line-letter-edit-niqqud', () => {
  const caret = selection?.cloneRange();
  const match = niqqudContextPoint ? niqqudWordAt(niqqudContextPoint.x, niqqudContextPoint.y) :
    caret && editor.contains(caret.startContainer) ? niqqudWordAt(null, null, caret) : null;
  niqqudContextPoint = null;
  showNiqqudMatch(match);
});
$('#next-suggestion').addEventListener('click', () => {
  const issue = issues[(issues.indexOf(activeIssue) + 1) % issues.length];
  const mark = marks.find(item => item.issue === issue);
  if (!mark) return;
  mark.element.scrollIntoView({block:'nearest'});
  showIssue(mark, true);
});
$('#rhyme-tab').addEventListener('click', event => {
  panel.hidden = !panel.hidden;
  event.currentTarget.setAttribute('aria-expanded', !panel.hidden);
});
editor.addEventListener('click', event => {
  if (!getSelection().isCollapsed) return;
  const hits = marks.filter(({element}) => {
    const rect = element.getBoundingClientRect();
    return event.clientX >= rect.left && event.clientX <= rect.right &&
      event.clientY >= rect.top && event.clientY <= rect.bottom;
  });
  hits.sort((first, next) => first.issue.original.length - next.issue.original.length);
  if (hits.length) showIssue(hits[0], false);
  else closeExplanation();
});
document.addEventListener('pointerdown', event => {
  if (!event.target.closest('#editor, #explanation, #next-suggestion')) closeExplanation();
  if (!niqqudMenu.contains(event.target)) niqqudMenu.hidden = true;
  if (!event.target.closest('#editor, #niqqud-menu, #edit-niqqud, #explanation, #next-suggestion')) {
    setTimeout(() => finishUnfinishedNiqqud(true),0);
  }
});
document.addEventListener('keydown', event => {
  if (document.activeElement === editor && /^(Arrow(Left|Right|Up|Down)|Home|End|Page(Up|Down))$/.test(event.key)) {
    setTimeout(finishUnfinishedNiqqud,0);
  }
  if (event.key === 'Escape' && !niqqudMenu.hidden) {
    event.preventDefault();
    niqqudMenu.hidden = true;
    restoreSelection();
    return;
  }
  if (event.key !== 'Escape' || !activeIssue) return;
  const inPopup = explanation.contains(document.activeElement);
  closeExplanation();
  if (inPopup) restoreSelection();
});
window.addEventListener('resize', () => {
  niqqudMenu.hidden = true;
  scheduleLayout();
});
window.addEventListener('scroll', () => {
  const mark = marks.find(item => item.issue === activeIssue);
  if (mark) placeExplanation(mark);
}, {passive:true});
new ResizeObserver(scheduleLayout).observe(editor);

function onEdit(event) {
  if (composing || insertingNiqqud) return;
  const revision = ++niqqudRevision;
  updateDraft();
  closeExplanation();
  issues = [];
  lines = [];
  marks = [];
  overlay.replaceChildren();
  $('#next-suggestion').disabled = true;
  clearTimeout(refreshTimer);
  const undoing = event?.inputType === 'historyUndo' || event?.inputType === 'historyRedo';
  const lineBreak = event?.inputType === 'insertParagraph' || event?.inputType === 'insertLineBreak';
  const current = getSelection();
  const caret = current.rangeCount && current.isCollapsed && editor.contains(current.anchorNode) ?
    current.getRangeAt(0).cloneRange() : null;
  unfinishedNiqqud = undoing || lineBreak ? null : trackUnfinishedNiqqud(caret);
  refreshTimer = setTimeout(async () => {
    refreshReview();
    let anchor = caret;
    const stillEditing = () => revision === niqqudRevision && autoNiqqud.checked &&
      document.activeElement === editor && niqqudMenu.hidden && anchor && current.isCollapsed &&
      current.anchorNode === anchor.startContainer && current.anchorOffset === anchor.startOffset;
    async function pointCurrentSentence(useModel) {
      if (!stillEditing()) return false;
      const manuscript = manuscriptLines();
      const scope = sentenceAt(manuscript, anchor, lineBreak);
      if (!scope || !hasHebrew(scope.line.text.slice(scope.start, scope.end))) return false;
      const edits = await niqqudEdits(manuscript, scope, useModel);
      if (!stillEditing()) return false;
      if (edits.length) {
        insertNiqqud(edits);
        anchor = current.rangeCount ? current.getRangeAt(0).cloneRange() : null;
        updateDraft();
        refreshReview();
      }
      return true;
    }
    if (undoing || !stillEditing()) return;
    if (!phonikudReady) {
      if (!await pointCurrentSentence(false)) return;
      try {
        await preparePhonikud(showModelStatus);
      } catch {
        return;
      }
    }
    await pointCurrentSentence(true);
  }, 190);
}
editor.addEventListener('beforeinput', () => {
  if (!insertingNiqqud) niqqudRevision++;
});
editor.addEventListener('input', onEdit);
document.addEventListener('selectionchange', finishUnfinishedNiqqud);
editor.addEventListener('blur', () => queueMicrotask(finishUnfinishedNiqqud));
editor.addEventListener('compositionstart', () => {
  niqqudRevision++;
  unfinishedNiqqud = null;
  composing = true;
  clearTimeout(refreshTimer);
});
editor.addEventListener('compositionend', () => {
  composing = false;
  onEdit();
});
updateDraft();
clearRhyme();
refreshReview();

