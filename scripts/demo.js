// Runs the site with made-up TEST DATA in its own database. The real database is not touched.
import { rmSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { openDb, randomToken } from '../src/db.js';
import { hashPassword } from '../src/routes/admin.js';
import { serve } from '../server.js';
import { evaluate } from '../src/alerts.js';
import { PORT } from '../src/app.js';
import { loadMeaning } from '../src/meaning.js';
import { addDrafts } from '../src/official.js';
import { contentHash, publish, review } from '../src/publish.js';
import { addMoves, movesHash, movesOf, publishMoves, reviewMoves } from '../src/play.js';

// Each port has its own demo database, so a second demo cannot delete one that is running.
const path = fileURLToPath(new URL(`../data/demo${PORT === 3103 ? '' : `-${PORT}`}.db`, import.meta.url));
rmSync(path, { force: true });
const db = openDb(path);

const password = randomToken().slice(0, 14);
db.setMeta('admin_password', hashPassword(password));

// The six problems of the launch with their messages, approved here through the same checks as the review page,
// so the demo can be played. In the real site they wait for you. The other 34 wait in the review list, as they do there.
addDrafts(db);
addMoves(db);
function approve(kind, row) {
  const done = publish(db, { kind, id: row.id, problemId: row.problem_id, values: row, seenHash: contentHash(kind, row),
    acks: review(db, kind, row).warnings.map((w) => w.key), confirmed: true });
  if (!done.ok) throw new Error(`${kind} ${row.id}: ${done.reason}`);
}
for (const row of db.all('SELECT * FROM offices')) approve('office', row);
for (const problem of db.all('SELECT * FROM problems WHERE id IN (SELECT problem_id FROM moves) ORDER BY id')) {
  approve('problem', problem);
  approve('method', db.get('SELECT * FROM methods WHERE problem_id = ?', problem.id));
  const moves = movesOf(db, problem.id).map((m) => ({ ...m, ar_checked: 1 })); // so the demo can show the Arabic
  const done = publishMoves(db, problem.id, moves, { seenHash: movesHash(moves), acks: reviewMoves(db, problem.id, moves).warnings.map((w) => w.key), confirmed: true });
  if (!done.ok) throw new Error(`messages ${problem.id}: ${done.reason}`);
}

// Only with "npm run demo -- tests": pages and numbers that are made up, all named TEST, to look at scores, versions and alerts.
if (process.argv.includes('tests')) {
  const ago = (days) => new Date(Date.now() - days * 86400000).toISOString();
  const problem = Number(db.run(
    "INSERT INTO problems (service, title, recognise, status, created_at) VALUES ('mobile', ?, ?, 'approved', ?)",
    'TEST: charged for a roaming package you did not buy',
    'TEST DATA. Your mobile bill shows a roaming package charge, but you did not travel or order it.',
    ago(30)).lastInsertRowid);

  // [name, steps, how many worked, partly, failed, days for the ones that worked, step that solved it, money back]
  const methods = [
    ['TEST: Ask in the app chat', 'TEST: Ask in the app chat for the order record of the package.\nTEST: Ask for the charge to be reversed.', 3, 0, 0, 2, 1, 'a'],
    ['TEST: Complaint number, then a written review', 'TEST: Call and ask for a complaint number. [write] [wait 5 days]\nTEST: Ask for a billing review in writing. [write] [wait 7 days]\nTEST: If there is no reply, ask the telecom regulator.', 22, 2, 7, 4, 2, 'b'],
    ['TEST: Visit a service counter', 'TEST: Visit a service counter with the bill.', 4, 1, 6, 9, 1, ''],
  ];

  let visitor = 0;
  const firstMethod = db.get('SELECT MAX(id) AS id FROM methods').id;
  for (const [name, steps, worked, partly, failed, days, step, money] of methods) {
    const method = Number(db.run(
      "INSERT INTO methods (problem_id, name, steps, say, prepare, deadline, status, created_at) VALUES (?,?,?,?,?,?,'approved',?)",
      problem, name, steps, 'TEST: "I did not order this package. Please show me the order record."', 'TEST: the bill', '', ago(30)).lastInsertRowid);
    // Spread each kind of outcome evenly over time, as real reports would be.
    const outcomes = [['worked', worked], ['partly', partly], ['failed', failed]]
      .flatMap(([outcome, n]) => Array.from({ length: n }, (_, k) => ({ outcome, when: (k + 0.5) / n })))
      .sort((a, b) => a.when - b.when);
    for (const { outcome, when } of outcomes) {
      const attempt = Number(db.run('INSERT INTO attempts (method_id, owner_hash, created_at) VALUES (?,?,?)',
        method, `test-visitor-${++visitor}`, ago(20)).lastInsertRowid);
      db.run("INSERT INTO results (attempt_id, outcome, days, step, money, status, created_at) VALUES (?,?,?,?,?,'approved',?)",
        attempt, outcome, outcome === 'failed' ? null : days, outcome === 'failed' ? null : step, outcome === 'failed' ? '' : money, ago(20 - 15 * when));
    }
  }

  // Five results from one place, so the review list suggests a version.
  const abuDhabi = db.all(`SELECT r.id FROM results r JOIN attempts a ON a.id = r.attempt_id
    WHERE r.outcome = 'worked' AND a.method_id = ? LIMIT 5`, firstMethod + 2);
  for (const row of abuDhabi) db.run("UPDATE results SET different = 'TEST: Abu Dhabi' WHERE id = ?", row.id);

  // An old method that nobody has confirmed for more than 90 days.
  db.run("INSERT INTO methods (problem_id, steps, status, created_at, published_at) VALUES (?, 'TEST: An old method, last checked long ago.', 'approved', ?, ?)",
    problem, ago(200), ago(200));

  // A second problem with a few reports a week, then a sudden rise.
  const second = Number(db.run(
    "INSERT INTO problems (service, title, recognise, status, created_at, published_at) VALUES ('delivery', ?, ?, 'approved', ?, ?)",
    'TEST: parcel marked delivered but nothing arrived',
    'TEST DATA. The tracking page says delivered, but you received nothing.', ago(90), ago(90)).lastInsertRowid);
  for (let week = 1; week <= 8; week++) {
    db.run('INSERT INTO reports (problem_id, owner_hash, at) VALUES (?,?,?)', second, `test-usual-${week}`, ago(week * 7 + 1));
  }
  for (let i = 0; i < 12; i++) {
    db.run('INSERT INTO reports (problem_id, owner_hash, at) VALUES (?,?,?)', second, `test-rise-${i}`, ago(i % 4));
  }
  evaluate(db, second);

  // Finished games, to show the line "Worked for 5 of 6 people who sent it". One more waits for review.
  for (let i = 0; i < 7; i++) {
    db.run("INSERT INTO plays (problem_id, answers, replies, result, days, month, status) VALUES (1, 'open,credit', ?, ?, 9, '2026-01', ?)",
      i === 5 ? 'credit,wait' : 'credit,yes', i === 5 ? 'failed' : 'worked', i === 6 ? 'pending' : 'approved');
  }
}

console.log(`TEST DATA ONLY. Admin page: http://127.0.0.1:${PORT}/admin`);
console.log(`Password for this demo run: ${password}`);
serve(db, { demo: true, meaning: await loadMeaning() });
