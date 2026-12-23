// Finds differences that repeat, such as "Abu Dhabi", so a method can be split into versions.
export const MIN_SAME = 5;

const PLACES = {
  'abu dhabi': ['abu dhabi', 'abudhabi', 'auh', 'ابوظبي', 'ابو ظبي'],
  dubai: ['dubai', 'dxb', 'دبي'],
  sharjah: ['sharjah', 'الشارقه'],
  ajman: ['ajman', 'عجمان'],
  fujairah: ['fujairah', 'الفجيره'],
  'ras al khaimah': ['ras al khaimah', 'ras al-khaimah', 'rak', 'راس الخيمه'],
  'umm al quwain': ['umm al quwain', 'umm al-quwain', 'uaq', 'ام القيوين'],
  'al ain': ['al ain', 'alain', 'العين'],
};

// Words that do not describe a difference.
const SKIP = new Set(`
i im am is are was were be been in at on of to for from with by the a an my me we our it its this that there here
and or but so if then also just very only same different difference nothing none no not n/a na did do does had has have
i'm it's was branch area city live living based one time day days week method did't didn't worked work
في من الى على مع انا كان كانت هو هي هذا لا لم ما نفس
`.split(/\s+/).filter(Boolean));
const NEGATIONS = new Set(['not', 'no', 'outside', 'ليس', 'خارج']);

function normalise(text) {
  return String(text).toLowerCase()
    .replace(/[\u064B-\u065F\u0640]/g, '').replace(/[أإآ]/g, 'ا').replace(/ة/g, 'ه')
    .replace(/’/g, "'");
}

// The short phrases (one or two words) that a note is about.
export function phrases(text) {
  let s = normalise(text);
  for (const [name, spellings] of Object.entries(PLACES)) {
    for (const spelling of spellings) {
      s = s.replace(new RegExp(`(?<![\\p{L}])(?:في|ب)?\\s?${spelling}(?![\\p{L}])`, 'gu'), ` ${name.replaceAll(' ', '_')} `);
    }
  }
  const out = new Set();
  for (const part of s.split(/[.,;:!?؟،\n()]+/)) {
    let previous = null;
    let negated = false;
    for (const [word] of part.matchAll(/[\p{L}\p{N}_'-]+/gu)) {
      if (NEGATIONS.has(word)) { negated = true; previous = null; continue; }
      if (SKIP.has(word)) { previous = null; continue; }
      // "not in Dubai" must not count as Dubai.
      if (negated) { negated = false; continue; }
      const clean = word.replaceAll('_', ' ');
      out.add(clean);
      if (previous) out.add(`${previous} ${clean}`);
      previous = clean;
    }
  }
  return out;
}

export const mentions = (text, phrase) => phrases(text).has(phrase);

// notes: [{ id, different }]. taken: phrases that already have a version or were dismissed.
export function suggestions(notes, taken = []) {
  const found = new Map();
  for (const note of notes) {
    for (const phrase of phrases(note.different)) {
      if (!found.has(phrase)) found.set(phrase, []);
      found.get(phrase).push(note.id);
    }
  }
  const skip = new Set(taken.flatMap((label) => [normalise(label), ...phrases(label)]));
  const chosen = [];
  const candidates = [...found].filter(([phrase, ids]) => ids.length >= MIN_SAME && !skip.has(phrase))
    .sort((a, b) => b[1].length - a[1].length || b[0].length - a[0].length);
  for (const [phrase, ids] of candidates) {
    // Do not offer "abu" as well as "abu dhabi" for the same results.
    if (chosen.every((c) => !ids.every((id) => c.ids.includes(id)))) chosen.push({ phrase, ids, count: ids.length });
  }
  return chosen;
}

export const toLabel = (phrase) => phrase.replace(/(^|\s)\p{Ll}/gu, (m) => m.toUpperCase());

// Moves the results that mention `phrase` from the general method to the new version.
export function moveToVersion(db, fromMethod, toMethod, phrase) {
  const rows = db.all(`SELECT a.id, r.different FROM attempts a JOIN results r ON r.attempt_id = a.id
    WHERE a.method_id = ? AND r.status IN ('approved','pending')`, fromMethod);
  const moving = rows.filter((r) => mentions(r.different, phrase));
  for (const row of moving) db.run('UPDATE attempts SET method_id = ? WHERE id = ?', toMethod, row.id);
  return moving.length;
}
