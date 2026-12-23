// Removes private details from pasted text. The browser and the server both use this file.
// Patterns (phones, emails, numbers) are reliable. Names are a best guess: see docs/GOTCHAS.md.

const words = (s) => new Set(s.split(/\s+/).filter(Boolean));

// Common given names. Words that are also everyday English (may, will, mark, bill, grace) are left out.
const LATIN_NAMES = words(`
ahmed ahmad mohammed mohammad muhammad mohamed mohamad ali omar omer hassan hussain hussein khalid khaled
abdullah abdulla abdul abdulrahman yousef youssef yusuf ibrahim ismail mustafa mahmoud hamad hamdan saeed said
salem salim sultan rashid rashed faisal fahad majid nasser tariq tarek zayed karim kareem samir sami waleed
walid bilal hamza adnan imran usman irfan shayaan shayan ayaan zain zayn
fatima fatma aisha aysha mariam maryam noura nora noor sara sarah layla laila leila huda hessa shamma mona
amna amina khadija zainab zeinab salma yasmin yasmeen reem rania dana lina hind latifa maitha shaikha
john james robert michael david william richard joseph thomas charles daniel matthew anthony andrew joshua
kevin brian george edward steven peter paul ryan jacob gary nicholas jonathan stephen larry justin scott
mary patricia jennifer linda elizabeth barbara susan jessica karen lisa nancy sandra ashley kimberly emily
donna michelle carol amanda melissa deborah stephanie rebecca laura helen emma olivia anna maria
raj rahul amit priya anil sunil vijay sanjay ravi deepak rajesh suresh ramesh anita sunita pooja neha
arjun vikram kumar sharma patel singh khan hussaini siddiqui ansari sheikh qureshi malik
joan jose juan carlos luis miguel angelo jasmine joy rowena maricel
`);

// Arabic names, written without hamza marks (see arabicKey).
const ARABIC_NAMES = words(`
محمد احمد علي عمر حسن حسين خالد عبدالله عبدالرحمن يوسف ابراهيم اسماعيل مصطفى محمود حمد حمدان سعيد سالم
سلطان راشد فيصل فهد ماجد ناصر طارق زايد كريم سامي وليد بلال حمزه عدنان عمران
فاطمه عايشه عائشه مريم نوره ساره ليلى هدى حصه شما منى امنه امينه خديجه زينب سلمى ياسمين ريم رانيا
دانه لينا هند لطيفه ميثا شيخه
`);

// Words that may follow a greeting or label but are not names.
const NOT_NAMES = words(`
customer sir madam sir/madam valued client member members team all subscriber user resident tenant landlord
guest friend everyone there the a an our your my we you i it this that please thank thanks service services
support care department desk centre center office manager agent bank account holder applicant passenger
unable not sorry writing calling complaining very still just also here now today
abu dhabi dubai sharjah ajman fujairah ras khaimah umm quwain ain emirates uae
العميل المشترك عميلنا عملينا الكريم الكريمه المحترم المحترمه السيد السيده بك بكم
`);

const BIDI_MARKS = /[\u200B-\u200F\u202A-\u202E\u2066-\u2069\uFEFF]/g;
const CURRENCY_BEFORE = /(?:\bAED|\bDhs?\.?|\bUSD|\bEUR|\bSAR|\bGBP|\$|€|£|درهم)\s*$/i;
const CURRENCY_AFTER = /^\s*(?:AED\b|Dhs?\b|dirhams?\b|USD\b|SAR\b|درهم)/i;
const DATE_LIKE = /^(?:\d{4}[-. ]\d{1,2}[-. ]\d{1,2}|\d{1,2}[-. ]\d{1,2}[-. ](?:19|20)\d{2}|(?:19|20)\d{2}[- ](?:19|20)\d{2})$/;

function arabicKey(word) {
  return word.replace(/[\u064B-\u065F\u0670\u0640]/g, '').replace(/[أإآ]/g, 'ا').replace(/ة/g, 'ه');
}

function westernDigits(s) {
  return s
    .replace(/[\u0660-\u0669]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/[\u06F0-\u06F9]/g, (d) => String(d.charCodeAt(0) - 0x06f0));
}

// A number after a label such as "Account number", also when it is printed in groups: 7719 3380 42.
const GROUP = String.raw` \d{2,}(?![\d\/.,\-]|\s*(?:AED|Dhs?|dirhams?|USD|SAR|درهم))`;
const VALUE = String.raw`\d{1,3}(?:${GROUP})+|[A-Z0-9][A-Z0-9\-\/]{3,}(?:${GROUP})*`;

const digitCount = (s) => s.replace(/\D/g, '').length;

function isAmount(text, start, end) {
  return CURRENCY_BEFORE.test(text.slice(0, start)) || CURRENCY_AFTER.test(text.slice(end))
    || /^[.,]\d/.test(text.slice(end));
}

export function clean(input, tokens) {
  const original = String(input ?? '').normalize('NFC').replace(BIDI_MARKS, '');
  // Same length as the original, so positions found here apply to the original.
  const text = westernDigits(original);
  const spans = [];

  const claim = (start, end, type) => {
    if (end > start && !spans.some((s) => start < s.end && end > s.start)) spans.push({ start, end, type });
  };

  // Claim the whole match, or group 1 when the pattern has one.
  const find = (regex, type, keep = () => true) => {
    for (const m of text.matchAll(regex)) {
      const [start, end] = m.indices[1] ?? m.indices[0];
      if (keep(text.slice(start, end), start, end)) claim(start, end, type);
    }
  };

  find(/[\p{L}\p{N}._%+-]+@[\p{L}\p{N}-]+(?:\.[\p{L}\p{N}-]+)+/dgu, 'email');
  find(/\b(?:https?:\/\/|www\.)[^\s<>"]+/dgi, 'link');
  find(/\b[a-z0-9-]+(?:\.[a-z0-9-]+)*\.(?:com|net|org|ae|io|ly|me|co|info|app)\b(?:\/[^\s<>"]*)?/dgi, 'link');
  // Home addresses and building names.
  const notAmount = (value, start, end) => !isAmount(text, start, end);
  find(/\bP\.?\s?O\.?\s?Box\s*\d+/dgi, 'address');
  find(/\b(?:flat|apartment|apt\.?|villa|room)\s*(?:no\.?|number|#)?\s*\d{1,5}[A-Za-z]?\b/dgi, 'address', notAmount);
  find(/\b(?:Unit|Office|Shop|Building|Bldg\.?|Street|Block)\s*(?:[Nn]o\.?|[Nn]umber|#)?\s*\d{1,5}[A-Za-z]?\b/dg, 'address', notAmount);
  find(/(?<![\p{L}])(?:(?!(?:The|This|That|My|Our|Your|His|Her|Their|A|An|Each|Every|In|At|On|To|From|Visit|Near)\s)\p{Lu}[\p{L}'’-]*[ \t]+){1,3}(?:Tower|Towers|Building|Residence|Residences|Heights|Gardens|Villas|Apartments|Plaza|Mansion|Street|Road)(?![\p{L}])/dgu, 'address');
  find(/(?<![\p{L}])(?:(?:و|ب)?(?:شقة|شقه|فيلا|مكتب)\s*(?:رقم)?\s*\d{1,5}|ص\.?\s?ب\.?\s*\d+|(?:بناية|بنايه|برج|شارع)\s+[\p{L}\d]+)/dgu, 'address');

  find(/\b784[- ]?\d{4}[- ]?\d{7}[- ]?\d\b/dg, 'id');
  find(/\b[A-Z]{2}\d{2}(?:[ -]?\d{4}){2,6}(?:[ -]?\d{1,4})?\b/dg, 'account');
  find(/\b[A-Z]{2}\d{2}[A-Z0-9]{11,30}\b/dg, 'account');
  find(/(?:[*xX•]{2,}[ -]?)+\d{2,6}\b/dg, 'account');
  // Card numbers go first, so a label such as "card" cannot take only the first four digits.
  find(/\b\d(?:[ -]?\d){12,18}\b/dg, 'account');

  const labelledValue = (value, start, end) =>
    digitCount(value) >= 4 && !DATE_LIKE.test(value) && !isAmount(text, start, end);
  find(new RegExp(String.raw`\b(?:account|acct|a\/c|customer|contract|reference|ref|invoice|bill|policy|booking|order|ticket|case|complaint|meter|premise|card|passport|licen[cs]e|plate|trn|id|member(?:ship)?|tracking|awb|pnr)(?:\s*(?:number|num|no|id|code|ending(?:\s+in)?))?\.?\s*(?::|#|=|\bis\b)?\s*#?\s*(${VALUE})`, 'dgi'), 'account', labelledValue);
  find(new RegExp(String.raw`(?:رقم\s*(?:الحساب|العميل|العقد|المرجع|الفاتورة|الطلب|البطاقة|الشكوى)?|حسابك|الحساب|المرجع)\s*[:：#]?\s*(${VALUE})`, 'dgiu'), 'account', labelledValue);

  // Phone numbers: 7 to 15 digits that are not a date or an amount.
  find(/(?<![\p{L}\d])(?<!\d[.,])(?:\+|00)?\(?\d{1,4}\)?(?:[ .\-]?\(?\d{2,4}\)?){1,5}(?!\d)/dgu, 'phone',
    (value, start, end) => {
      const n = digitCount(value);
      return n >= 7 && n <= 15 && !DATE_LIKE.test(value.trim()) && !isAmount(text, start, end);
    });
  find(/\d{6,}/dg, 'account', (value, start, end) => !isAmount(text, start, end));

  findNames(text, claim);

  spans.sort((a, b) => a.start - b.start);
  let out = '';
  let last = 0;
  for (const s of spans) {
    out += original.slice(last, s.start) + tokens[s.type];
    last = s.end;
  }
  out += original.slice(last);
  // details holds the private values themselves. Only the browser may use it, and it must never be sent.
  return { text: out, found: spans.map((s) => s.type), details: spans.map((s) => ({ type: s.type, value: original.slice(s.start, s.end).trim() })) };
}

// Amounts of money, for filling in a message on the device. Amounts are not private, so clean() leaves them.
export function findAmounts(input) {
  const text = westernDigits(String(input ?? '').normalize('NFC').replace(BIDI_MARKS, ''));
  const number = '\\d{1,3}(?:,\\d{3})+(?:\\.\\d{1,2})?|\\d+(?:\\.\\d{1,2})?';
  const pattern = new RegExp(`(?:\\b(?:AED|Dhs?\\.?)|درهم)\\s*(${number})|(?<![\\d.,])(${number})\\s*(?:AED\\b|Dhs?\\b|dirhams?\\b|درهم)`, 'giu');
  return [...new Set([...text.matchAll(pattern)].map((m) => `AED ${m[1] ?? m[2]}`))];
}

function findNames(text, claim) {
  const all = [...text.matchAll(/[\p{L}\p{M}'’]+(?:-[\p{L}\p{M}]+)*/gu)]
    .map((m) => ({ value: m[0], start: m.index, end: m.index + m[0].length }));
  const lower = (w) => w.toLowerCase().replace(/['’]s$/, '');
  const isArabic = (w) => /\p{Script=Arabic}/u.test(w);
  const isNotName = (w) => NOT_NAMES.has(lower(w)) || NOT_NAMES.has(arabicKey(w));
  const isKnown = (w) => {
    if (!isArabic(w)) return LATIN_NAMES.has(lower(w));
    const key = arabicKey(w);
    return ARABIC_NAMES.has(key) || (key.startsWith('و') && ARABIC_NAMES.has(key.slice(1)));
  };
  const isParticle = (w) => /^(?:al|el|bin|bint|ben|abu|abdul|van|de|بن|بنت|ابو|أبو|عبد|آل)$/i.test(w);
  const onlySpaceBetween = (a, b) => /^[ \t\-]*$/.test(text.slice(a.end, b.start));

  // Take the name starting at word i, plus any surname words that follow it.
  const takeName = (i) => {
    let end = i;
    for (let j = i + 1; j < all.length && j <= i + 4; j++) {
      const word = all[j].value;
      if (!onlySpaceBetween(all[j - 1], all[j]) || isNotName(word)) break;
      const afterParticle = isParticle(all[j - 1].value);
      const looksLikeSurname = isArabic(word)
        ? isKnown(word) || word.startsWith('ال') || isParticle(word)
        : /^\p{Lu}/u.test(word) || isKnown(word) || isParticle(word);
      if (!looksLikeSurname && !afterParticle) break;
      end = j;
    }
    while (end > i && isParticle(all[end].value)) end--;
    claim(all[i].start, all[end].end, 'name');
  };

  all.forEach((w, i) => { if (isKnown(w.value)) takeName(i); });

  // Words that announce a name. The next word is a name unless it is clearly something else.
  const triggers = [
    /(?:^|[^\p{L}])(?:[Dd]ear|DEAR|[Hh]i|[Hh]ello|[Hh]ey|[Aa]ttn|[Aa]ttention)[ \t]*[:,]?[ \t]+/dgu,
    /\b(?:Mr|Mrs|Ms|Miss|Dr|Eng|Prof|Sheikh|Sheikha|MR|MRS|MS)\.?[ \t]+/dg,
    /(?:[Nn]ame|NAME|[Aa]ccount [Hh]older|[Ff]rom|[Tt]o|[Tt]enant|[Ll]andlord|[Cc]ontact [Pp]erson|[Aa]gent|[Pp]assenger|[Bb]illed [Tt]o)[ \t]*:[ \t]*/dg,
    /(?:[Mm]y name is|[Ii] am|[Ii]'m|[Ss]poke (?:to|with)|[Aa]gent named)[ \t]+/dg,
    /(?:[Rr]egards|[Tt]hanks|[Tt]hank you|[Ss]incerely|[Cc]heers|[Bb]est wishes)[,!.]?[ \t]*\r?\n+[ \t]*(?:[-–—][ \t]*)?/dg,
    /(?:السيد|السيدة|الأستاذة|الأستاذ|الاستاذ|الدكتورة|الدكتور|المهندس|الشيخ|عزيزي|عزيزتي|العزيزة|العزيز|مرحباً|مرحبا)[ \t]*[\/:،]?[ \t]*/dgu,
    /(?:الاسم|اسم العميل|اسم المشترك|مع تحيات|اسمي)[ \t]*[:：]?[ \t\r\n]*/dgu,
  ];
  for (const [t, trigger] of triggers.entries()) {
    for (const m of text.matchAll(trigger)) {
      const at = m.indices[0][1];
      const i = all.findIndex((w) => w.start === at);
      if (i === -1) continue;
      const word = all[i].value;
      // Skip "Mr", "Mrs" and so on after a greeting; the honorific rule handles the name.
      if (/^(?:Mr|Mrs|Ms|Miss|Dr|Eng|Prof|Sheikh|Sheikha)$/i.test(word) || isNotName(word)) continue;
      // After "I am", only a capitalised word is treated as a name.
      if (t === 3 && !isArabic(word) && !/^\p{Lu}/u.test(word)) continue;
      takeName(i);
    }
  }
}
