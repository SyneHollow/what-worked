// Legal limits for public pages: no company, shop or person names, no insults or accusations.
import { clean } from '../public/clean.js';
import t from './text/en.js';

const words = (s) => new Set(s.split(/\s+/).filter(Boolean));

const INSULTS_EN = words(`
thief thieves theft steal steals stealing stole stolen scam scams scammed scammer scammers scamming fraud frauds
fraudster fraudsters fraudulent crook crooks criminal criminals corrupt liar liars lie lied lies lying cheat cheats
cheated cheating cheater cheaters swindle swindled swindler conman ripoff rip-off idiot idiots stupid moron morons
dumb bastard bastards shit fuck fucking asshole bitch pathetic disgusting dishonest
`);
const INSULT_PHRASES = [/\brip(?:ped|s|ping)?\s+(?:me\s+|us\s+|you\s+|people\s+)?off\b/i, /\bcon\s+artists?\b/i];
const INSULTS_AR = words(`
حرامي حراميه لص لصوص سرقه سارق سرقوا نصاب نصابين نصب محتال محتالين احتيال كذاب كذابين غبي اغبياء حقير حقيرين
`);

// Capital letters that are not company names.
const SAFE_CAPITALS = words(`
i i'm i've i'd i'll aed usd eur sar vat sms otp pin id iban atm pdf app uae po ok
monday tuesday wednesday thursday friday saturday sunday january february march april may june july august
september october november december ramadan eid english arabic dubai abu dhabi sharjah ajman fujairah
ras al khaimah umm quwain ain emirates emirati
`);

// Ordinary words that often start a sentence or a step, so a capital there means nothing.
const COMMON = words(`
a about above accept add after again against ago all allow almost already also always am an and another answer any
anyone anything app apply are around arrange as ask at attach avoid away back bank be because been before begin
being below best better between bill billed both bring but by call called can cancel cannot card case cash chat
check choose claim clear click close collect come complain complaint confirm contact continue contract copy could
count date day days dear deliver delivery deposit describe did do document does done don't down download during each
early either email end ensure enter even evening every everything explain fee fees fill final find finish first
follow for form formal found from full get give go gone good got had has have he hello help her here him his hold
how however if import important in include insist instead into is it its just keep know last late later latest
leave less let letter list log look lost make many mark may me mean meet mention message might mobile money month
more most move much must my name near need never new next no not note nothing notice now number of off offer office
often on once one online only open or order other our out over own page paid pay payment people phone photo pick
plan please point politely post prepare press print problem proof provide provider put quote rate read reason
receipt receive record refund refuse remain reply report request reschedule resend return review right run same say
screenshot search second see seek select sell send sent service set several she should show sign since so some
someone something soon speak start state statement stay step steps still stop submit such support sure take tap tell
than that the their them then there these they thing think this those though three through time to today together
told tomorrow too try turn two type under unless until up upload us use usually very visit wait want warranty was
way we week well were what when where whether which while who why will with within without won't work worked would
write wrong yes yet you your thank otherwise repairing
account address agent agreement airline amount apartment balance booking branch broadband building car charge
charged charges clinic company contract counter courier customer data deadline electricity employee flight gym
insurance internet item landlord meter month office parcel policy property rent school shop store subscription
tenant ticket water wifi
`);

const COMPANY_MARKERS = [
  /\b\p{L}[\p{L}&'-]*(?:\s+\p{L}[\p{L}&'-]*)?\s+(?:LLC|L\.L\.C\.?|Ltd\.?|Inc\.?|PJSC|FZE|FZCO|FZ-LLC|Co\.)(?![\p{L}])/gu,
  /\b(?:company|shop|store|firm)\s+(?:called|named)\s+["“']?\p{L}+/giu,
  /(?<![\p{L}])(?:شركة|شركه|محل|متجر|مؤسسة|مؤسسه)\s+\p{L}+/gu,
  /(?<![\p{L}\p{N}])@[\p{L}\p{N}_.]{2,}/gu,
];

function normalise(s) {
  return s.normalize('NFC').toLowerCase()
    .replace(/[\u064B-\u065F\u0640\u200B-\u200F]/g, '')
    .replace(/[أإآ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي').replace(/’/g, "'");
}

const escapeRegex = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

export function containsName(text, name) {
  const needle = normalise(name.trim());
  if (!needle) return false;
  const pattern = escapeRegex(needle).replace(/\s+/g, '[\\s\\-]+');
  return new RegExp(`(?<![\\p{L}\\p{N}])(?:[وبل]|ال)?${pattern}(?:'s)?(?![\\p{L}\\p{N}])`, 'u').test(normalise(text));
}

export function findInsults(text) {
  const found = new Set();
  for (const [word] of String(text).matchAll(/[\p{L}\p{M}]+(?:['’-][\p{L}]+)*/gu)) {
    const w = normalise(word);
    if (INSULTS_EN.has(w) || INSULTS_AR.has(w) || INSULTS_AR.has(w.replace(/^(?:ال|و|وال)/, ''))) found.add(word);
  }
  for (const phrase of INSULT_PHRASES) {
    const m = String(text).match(phrase);
    if (m) found.add(m[0]);
  }
  return [...found];
}

function capitalPhrases(text) {
  const found = [];
  // Split into sentences and lines so we know which word opens each one.
  for (const sentence of String(text).split(/[.!?؟\n\r:;"“”()]+/)) {
    const tokens = [...sentence.matchAll(/[\p{L}\p{M}\p{N}&'’-]+/gu)].map((m) => ({ value: m[0], start: m.index }));
    let phrase = [];
    const flush = () => { if (phrase.length) found.push(phrase.join(' ')); phrase = []; };
    let previousEnd = 0;
    tokens.forEach((tok, i) => {
      if (/,/.test(sentence.slice(previousEnd, tok.start))) flush();
      previousEnd = tok.start + tok.value.length;
      const key = tok.value.toLowerCase().replace(/’/g, "'").replace(/'s$/, '');
      const capital = /\p{Lu}/u.test(tok.value);
      const safe = SAFE_CAPITALS.has(key) || (i === 0 && COMMON.has(key) && !/\p{Lu}/u.test(tok.value.slice(1)));
      if (capital && !safe) phrase.push(tok.value);
      else flush();
    });
    flush();
  }
  return found;
}

// Takes approved names out before looking for unknown capitals. The longest go first.
function withoutNames(text, names) {
  return [...names].sort((a, b) => b.length - a.length).reduce((out, name) =>
    out.replace(new RegExp(`(?<![\\p{L}\\p{N}])${escapeRegex(name)}(?![\\p{L}\\p{N}])`, 'gu'), ' , '), text);
}

// fields: { fieldName: text }. blockedNames: the admin's private list.
// blocked = cannot be published. warnings = admin must tick each one.
// allowedNames: government offices the admin has approved. Companies are never allowed.
export function checkPublic(fields, blockedNames = [], allowedNames = []) {
  const blocked = [];
  const warnings = [];
  const seen = new Set();
  const add = (list, field, word, reason) => {
    const key = `${reason}|${field}|${word}`;
    if (!seen.has(key)) { seen.add(key); list.push({ key, field, word, reason }); }
  };

  for (const [field, value] of Object.entries(fields)) {
    const text = String(value ?? '');
    for (const name of blockedNames) if (containsName(text, name)) add(blocked, field, name, 'listed');
    for (const word of findInsults(text)) add(blocked, field, word, 'insult');
    for (const marker of COMPANY_MARKERS) {
      for (const m of text.matchAll(marker)) add(warnings, field, m[0], 'company');
    }
    for (const phrase of capitalPhrases(withoutNames(text, allowedNames))) add(warnings, field, phrase, 'capital');
    if (clean(text, t.tokens).found.length) add(warnings, field, clean(text, t.tokens).text, 'private');
  }
  return { blocked, warnings };
}
