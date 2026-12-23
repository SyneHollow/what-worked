// Matching by shared words, with rare words counting for more. No AI. Used beside the model, and alone without it.

const STOP = new Set(`
the a an and or but if of to in on at for with from by is are was were be been am i me my we our you your he she
it its they them their this that these those not no do did does have has had can could would will should just
so as than then there here what when how why who which dear hello hi thanks thank please regards sir madam
name phone account email link id customer service aed dirham dirhams
في من على الى عن مع هذا هذه ذلك التي الذي ان انا انت هو هي لا ما لم قد كان تم يا او ثم لي لك
`.split(/\s+/).filter(Boolean));

function stem(word) {
  if (/\p{Script=Arabic}/u.test(word)) {
    const w = word.replace(/[\u064B-\u065F\u0640]/g, '').replace(/[أإآ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي');
    return w.length > 4 ? w.replace(/^(?:وال|بال|لل|ال)/, '') : w;
  }
  if (word.length > 5 && word.endsWith('ing')) return word.slice(0, -3).replace(/(.)\1$/, '$1');
  if (word.length > 4 && word.endsWith('ed')) return word.slice(0, -2).replace(/(.)\1$/, '$1');
  if (word.length > 3 && word.endsWith('s') && !word.endsWith('ss')) return word.slice(0, -1);
  return word;
}

export function terms(text) {
  const out = new Set();
  for (const [word] of String(text).toLowerCase().matchAll(/\p{L}[\p{L}\p{M}]+/gu)) {
    if (!STOP.has(word)) out.add(stem(word).replace(/e$/, ''));
  }
  return out;
}

function compare(query, problems) {
  const docs = problems.map((p) => ({ problem: p, terms: terms(p.text) }));
  const df = new Map();
  for (const d of docs) for (const t of d.terms) df.set(t, (df.get(t) ?? 0) + 1);
  const weight = (t) => Math.log(1 + docs.length / (df.get(t) ?? 0.5));
  const length = (set) => Math.sqrt([...set].reduce((sum, t) => sum + weight(t) ** 2, 0));

  const q = terms(query);
  const qLength = length(q);
  return docs.map((d) => {
    const shared = [...q].filter((t) => d.terms.has(t));
    const dot = shared.reduce((sum, t) => sum + weight(t) ** 2, 0);
    return { problem: d.problem, score: shared.length ? dot / (qLength * length(d.terms)) : 0, shared: shared.length };
  });
}

// One score from 0 to 1 for each problem, in the same order.
export const wordScores = (query, problems) => compare(query, problems).map((m) => m.score);

// problems: [{ id, text }]. Returns up to `limit` likely matches, best first.
export function findMatches(query, problems, limit = 3) {
  return compare(query, problems)
    .filter((m) => m.shared >= 2 && m.score >= 0.12)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
    .map((m) => m.problem);
}
