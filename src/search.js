// Finds the problems a description is about: by meaning, by shared words, and by the emirate named.
// Without the model it falls back to shared words (match.js).
import { findMatches, wordScores } from './match.js';
import { closeness } from './meaning.js';
import { covers, mentioned } from './places.js';

// Everyday sentences this site is not about. A page must be closer to the question than any of these.
const UNRELATED = [
  'What should I cook for dinner tonight?', 'The weather is lovely today.', 'Who won the football match last night?',
  'How do I learn to play the guitar?', 'My cat likes to sleep on the sofa.', 'Tell me a joke.',
  'I am looking for a good book or film.', 'What time is it in London?', 'How do I start my own business?',
  'Which documents do I need to travel to another country?', 'How do I speed up my computer?', 'What is the best way to exercise?',
  'Where can I go with my family this weekend?', 'How do I renew an official document?', 'I feel sad today.', 'What does this word mean?',
  'Which product should I buy?', 'How do I clean this at home?',
  'ماذا أطبخ على العشاء؟', 'الجو جميل اليوم', 'من فاز في المباراة أمس؟', 'أبحث عن كتاب جيد للقراءة',
  'كيف أتعلم لغة جديدة؟', 'وين نروح في الإجازة مع العائلة؟', 'ما هي الأوراق المطلوبة للسفر؟', 'أريد أن أبدأ مشروعا',
];
// near: closest page against closest unrelated sentence. apart: does the page stand out from the average page?
// Set with examples of our own, never with the frozen test in tests/search/.
export const TUNING = { near: 1, apart: 0.25, words: 0.2, place: 0.03, least: 0.065, behind: 0.08 };

const LONG = 200;
const MAX_LINES = 25;
// Labels such as [name] and all numbers say nothing about the problem. The home page removes them before sending, too.
const onlyWords = (text) => String(text).replace(/\[[a-z]+\]/g, ' ').replace(/\S*[@\d\u0660-\u0669]\S*/g, ' ').replace(/\s+/g, ' ').trim();

export const problemText = (p, serviceName) => `${p.title} ${p.recognise} ${p.phrases ?? ''} ${serviceName}`;

const passages = (p) => [p.title, `${p.title}. ${p.recognise}`, ...String(p.phrases ?? '').split('\n').map((s) => s.trim()).filter(Boolean)];

export function createSearch(meaning) {
  const known = new Map(); // text -> vector, so each page is read by the model once
  const vectors = async (texts) => {
    for (const text of texts) if (!known.has(text)) known.set(text, (await meaning([text], 'passage'))[0]);
    return texts.map((text) => known.get(text));
  };

  // Every problem with its score, best first. A long text, such as a whole bill, is also read line by line,
  // because the line that matters is lost among the others.
  async function rank(query, problems) {
    const text = onlyWords(query);
    const lines = text.length <= LONG ? [] : query.split(/\n|(?<=[.!?؟])\s+/).map(onlyWords).filter((l) => l.split(' ').length >= 3).slice(0, MAX_LINES);
    const best = new Map();
    for (const part of [text, ...lines]) {
      for (const m of await rankOne(part, problems)) if (!(best.get(m.problem)?.score >= m.score)) best.set(m.problem, m);
    }
    return [...best.values()].sort((a, b) => b.score - a.score);
  }

  async function rankOne(query, problems) {
    const [q] = await meaning([query], 'query');
    const closest = (list) => Math.max(...list.map((v) => closeness(q, v)));
    const noise = closest(await vectors(UNRELATED));
    const words = wordScores(query, problems);
    const places = mentioned(query);
    const near = [];
    for (const problem of problems) near.push(closest(await vectors(passages(problem))));
    const usual = near.reduce((sum, n) => sum + n, 0) / near.length;
    return problems.map((problem, i) => {
      const place = !places.length || (problem.emirates ?? 'all') === 'all' ? 0
        : places.some((e) => covers(problem.emirates, e)) ? TUNING.place : -TUNING.place;
      const parts = { near: near[i] - noise, apart: near[i] - usual, words: words[i] };
      return { problem, parts, score: TUNING.near * parts.near + TUNING.apart * parts.apart + TUNING.words * words[i] + place };
    }).sort((a, b) => b.score - a.score);
  }

  let preparing = false;
  // problems need a `text` for word matching. Returns up to `limit`, best first, or a promise of them.
  function search(query, problems, limit = 3) {
    const byWords = () => findMatches(query, problems, limit);
    if (!meaning || preparing || !problems.length) return byWords();
    return rank(query, problems).then((all) => {
      const best = all[0].score;
      return all.filter((m) => m.score >= TUNING.least && m.score >= best - TUNING.behind).slice(0, limit).map((m) => m.problem);
    }).catch((error) => {
      console.error(`Search by meaning failed, using words: ${error.message}`);
      return byWords();
    });
  }
  // Reads every page once at the start. Until that is done, visitors get the word search instead of a long wait.
  search.prepare = async (problems) => {
    if (!meaning) return;
    preparing = true;
    await vectors([...UNRELATED, ...problems.flatMap(passages)]).catch((error) => console.error(`Reading the pages failed: ${error.message}`));
    preparing = false;
  };
  search.rank = rank;
  return search;
}
