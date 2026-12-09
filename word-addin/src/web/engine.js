'use strict';
const words = text => text.match(/[A-Za-z]+(?:['’][A-Za-z]+)*|[א-ת][א-ת\u0591-\u05BD\u05BF\u05C1\u05C2\u05C4\u05C5\u05C7׳״']*/gu) || [];
const hasHebrew = text => /[א-ת]/u.test(text);
const hebrewKey = word => word.replace(/\p{M}/gu, '');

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


function wordLines(text) { return [...text.matchAll(/[^\r\n\u000b]+/gu)].map(match=>({text:match[0],offset:match.index,runs:[{start:0,length:match[0].length,offset:0,target:{}}]})); }
function rangeFor(line,start,end) {return {start:line.offset+start,end:line.offset+end};}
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

const hebrewReadings = wordHebrewReadings;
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
