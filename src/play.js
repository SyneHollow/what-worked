// The messages of the game: drafts, review, what visitors may see, and the results people agreed to share.
import { readFileSync } from 'node:fs';
import { ANSWERS, REPLIES, claimsRight, possible } from './moves.js';
import { checkPublic, containsName } from './safety.js';
import { officeNames } from './publish.js';
import { MIN_RESULTS } from './rank.js';
import { sha256 } from './db.js';

export const readMoves = () => JSON.parse(readFileSync(new URL('./official/moves.json', import.meta.url), 'utf8'));

// Laws may be named, like approved government offices.
const LAWS = ['Federal Law 15 of 2020', 'Federal Decree-Law 14 of 2023'];

// Puts the drafted messages on the review list. Running it twice adds nothing twice. Returns how many were added.
export function addMoves(db, drafts = readMoves()) {
  let added = 0;
  db.together(() => {
    for (const { title, moves } of drafts.problems) {
      const problem = db.get('SELECT id FROM problems WHERE title = ?', title);
      if (!problem || db.get('SELECT 1 FROM moves WHERE problem_id = ?', problem.id)) continue;
      for (const key of ANSWERS) {
        const { en, ar, cite } = moves[key];
        const id = Number(db.run("INSERT INTO moves (problem_id, move, en, ar, status) VALUES (?,?,?,?,'pending')", problem.id, key, en, ar).lastInsertRowid);
        for (const name of cite) {
          const { url, quote } = drafts.sources[name];
          db.run("INSERT INTO sources (kind, item_id, about, url, quote, read_on, checked_at) VALUES ('move',?,?,?,?,?,?)", id, en, url, quote, drafts.readOn, `${drafts.readOn}T00:00:00.000Z`);
        }
        added += 1;
      }
    }
    if (added) db.audit('system', 'moves.add', `${added} messages`);
  });
  return added;
}

export const hasMoves = (db, problemId) => Boolean(db.get('SELECT 1 FROM moves WHERE problem_id = ?', problemId));

// Every message of one problem, in the order of the game, with its sources.
export function movesOf(db, problemId) {
  const rows = new Map(db.all('SELECT * FROM moves WHERE problem_id = ?', problemId).map((r) => [r.move, r]));
  return ANSWERS.filter((key) => rows.has(key)).map((key) => ({ ...rows.get(key), sources: db.all("SELECT * FROM sources WHERE kind = 'move' AND item_id = ? ORDER BY id", rows.get(key).id) }));
}

export const movesHash = (moves) => sha256(JSON.stringify(moves.map((m) => [m.move, m.en, m.ar])));

// The same checks as every public text, and one more: a claim about rights needs an official quote.
export function reviewMoves(db, problemId, moves = movesOf(db, problemId)) {
  const fields = Object.fromEntries(moves.flatMap((m) => [[`en_${m.move}`, m.en], [`ar_${m.move}`, m.ar]]));
  return {
    ...checkPublic(fields, db.blockedNames(), [...officeNames(db), ...LAWS]),
    unsourced: moves.filter((m) => !m.sources.length && (claimsRight(m.en) || claimsRight(m.ar))).map((m) => m.move),
  };
}

// moves: as from movesOf, with the texts the admin sent and ar_checked for each. All twelve go public together, or none.
export function publishMoves(db, problemId, moves, { seenHash, acks, confirmed }) {
  const check = reviewMoves(db, problemId, moves);
  const fail = (reason) => ({ ok: false, reason, check });
  if (moves.length !== ANSWERS.length || moves.some((m) => !m.en || !m.ar)) return fail('missing');
  if (check.blocked.length) return fail('blocked');
  if (check.unsourced.length) return fail('unsourced');
  if (seenHash !== movesHash(moves)) return fail('changed');
  if (!confirmed || !check.warnings.every((w) => acks.includes(w.key))) return fail('tickAll');
  db.together(() => {
    for (const m of moves) db.run("UPDATE moves SET en = ?, ar = ?, ar_checked = ?, status = 'approved' WHERE id = ?", m.en, m.ar, m.ar_checked ? 1 : 0, m.id);
    db.audit('admin', 'moves.publish', `problem ${problemId}, Arabic checked: ${moves.filter((m) => m.ar_checked).length}`);
  });
  return { ok: true, check };
}

export function withdrawMoves(db, problemId) {
  if (!db.run("UPDATE moves SET status = 'pending' WHERE problem_id = ?", problemId).changes) return false;
  db.audit('admin', 'moves.withdraw', `problem ${problemId}`);
  return true;
}

// What a visitor gets, or null while any message still waits. Arabic only when a native speaker has checked it.
export function gameOf(db, problemId) {
  const moves = movesOf(db, problemId);
  if (moves.length !== ANSWERS.length || moves.some((m) => m.status !== 'approved')) return null;
  const names = db.blockedNames();
  if (moves.some((m) => names.some((n) => containsName(`${m.en}\n${m.ar}`, n)))) return null;
  return Object.fromEntries(moves.map((m) => [m.move, {
    en: m.en, ...(m.ar_checked && { ar: m.ar }), cite: m.sources.map((s) => ({ url: s.url, quote: s.quote, readOn: s.read_on })),
  }]));
}

// ----- Results -----

const OUTCOMES = ['worked', 'partly', 'failed'];
const FACTS = ['answers', 'days', 'problem', 'replies', 'result'];

// The five facts a person agreed to share, or null when anything is missing, extra or impossible.
export function readPlay(form) {
  if ([...form.keys()].sort().join() !== FACTS.join()) return null;
  const list = (name) => form.get(name).split(',').filter(Boolean);
  const play = { problem: Number(form.get('problem')), answers: list('answers'), replies: list('replies'), result: form.get('result'), days: Number(form.get('days')) };
  if (!/^\d{1,9}$/.test(form.get('problem')) || !/^\d{1,3}$/.test(form.get('days')) || play.days > 365 || !OUTCOMES.includes(play.result)) return null;
  if (play.answers.length > 60 || !play.answers.every((a) => ANSWERS.includes(a)) || !play.replies.every((r) => REPLIES.includes(r))) return null;
  if (!possible(play.answers, play.replies) || (play.replies.at(-1) === 'yes' && play.result === 'failed')) return null;
  return play;
}

export function savePlay(db, play) {
  const month = db.stamp().slice(0, 7); // never the day
  db.run("INSERT INTO plays (problem_id, answers, replies, result, days, month, status) VALUES (?,?,?,?,?,?,'pending')",
    play.problem, play.answers.join(), play.replies.join(), play.result, play.days, month);
  db.audit('visitor', 'play.submit', '', month);
}

// For each answer: [cases it won, cases that used it]. An answer wins when it was the last one before the problem was solved.
// Answers used in fewer than MIN_RESULTS approved cases are left out, so no page can show their number.
export function answerScores(db) {
  const all = {};
  for (const play of db.all("SELECT problem_id, answers, result FROM plays WHERE status = 'approved'")) {
    const answers = play.answers.split(',');
    const problem = (all[play.problem_id] ??= {});
    for (const key of new Set(answers)) {
      const score = (problem[key] ??= [0, 0]);
      score[1] += 1;
      if (play.result === 'worked' && answers.at(-1) === key) score[0] += 1;
    }
  }
  return Object.fromEntries(Object.entries(all)
    .map(([id, scores]) => [id, Object.fromEntries(Object.entries(scores).filter(([, [, used]]) => used >= MIN_RESULTS))])
    .filter(([, scores]) => Object.keys(scores).length));
}

// Messages whose official page has changed, for cases that are already running.
export function changedMoves(db) {
  const rows = db.all("SELECT DISTINCT m.problem_id, m.move FROM moves m JOIN sources s ON s.kind = 'move' AND s.item_id = m.id WHERE m.status = 'approved' AND s.state = 'changed'");
  return Object.fromEntries([...Map.groupBy(rows, (r) => r.problem_id)].map(([id, list]) => [id, list.map((r) => r.move)]));
}
