// "Their move. Your move." The rules of the line, the drafted messages, what may be published, and what may leave the device.
// All people, texts and results here are TEST DATA.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, readFileSync, readdirSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { site } from './helpers.js';
import { addDrafts } from '../src/official.js';
import { REPLIES, ANSWERS, nextMove, likely, possible, claimsRight } from '../src/moves.js';
import { readMoves, addMoves, gameOf, reviewMoves } from '../src/play.js';
import t from '../src/text/en.js';

const FILES = { '/steps.js': '../src/steps.js', '/moves.js': '../src/moves.js', '/text/en.js': '../src/text/en.js' };
registerHooks({ resolve: (name, context, next) => (name.startsWith('/') && name.endsWith('.js')
  ? { url: new URL(FILES[name] ?? `../public${name}`, import.meta.url).href, shortCircuit: true } : next(name, context)) });

const decode = (s) => s.replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
const me = (key) => ({ who: 'me', key });
const they = (key) => ({ who: 'them', key });
const drafts = readMoves();
const each = drafts.problems.flatMap((p) => ANSWERS.map((key) => ({ title: p.title, key, ...p.moves[key] })));

// The six problems with their route approved. Their messages still wait.
function launch() {
  const s = site();
  addDrafts(s.db);
  addMoves(s.db);
  s.db.run("UPDATE offices SET status = 'approved'");
  s.db.run("UPDATE problems SET status = 'approved' WHERE id IN (SELECT problem_id FROM moves)");
  s.db.run("UPDATE methods SET status = 'approved' WHERE problem_id IN (SELECT problem_id FROM moves)");
  return s;
}
// Reads the review page and sends it back as a person would. change edits what is sent.
function approveMoves(admin, id, change = () => {}) {
  const page = admin.get(`/admin/moves/${id}`).body;
  const form = new Map([['csrf', admin.csrf], ['action', 'publish'], ['confirmed', 'yes'], ['seen', page.match(/name="seen" value="([0-9a-f]+)"/)[1]]]);
  for (const [, name, text] of page.matchAll(/<textarea[^>]*name="((?:en|ar)_\w+)"[^>]*>([^<]*)<\/textarea>/g)) form.set(name, decode(text));
  const acks = [...page.matchAll(/name="ack" value="([^"]*)"/g)].map((m) => ['ack', decode(m[1])]);
  change(form);
  return admin.post(`/admin/moves/${id}`, [...form, ...acks]);
}
const caseData = (body) => JSON.parse(decode(body.match(/data-case="([^"]+)"/)[1]));
const RESULT = { problem: 1, answers: 'open,credit', replies: 'credit,yes', result: 'worked', days: 9 };

test('LINE: the first message, then one answer for each reply, and yes ends it', () => {
  assert.equal(nextMove([]), 'open');
  assert.equal(nextMove([me('open')]), null); // their move
  for (const reply of REPLIES) assert.equal(nextMove([me('open'), they(reply)]), reply === 'yes' ? 'won' : reply);
  assert.deepEqual([...REPLIES].sort(), ['closed', 'credit', 'fault', 'late', 'notus', 'part', 'policy', 'proof', 'silent', 'wait', 'yes']);
  assert.deepEqual([...ANSWERS].sort(), ['open', 'complaint', ...REPLIES.filter((r) => r !== 'yes')].sort());
});

test('LINE: the same reply twice, or "case closed" after an answer, leads to the official complaint', () => {
  assert.equal(nextMove([me('open'), they('wait'), me('wait'), they('wait')]), 'complaint');
  assert.equal(nextMove([me('open'), they('wait'), me('wait'), they('credit'), me('credit'), they('wait')]), 'complaint');
  assert.equal(nextMove([me('open'), they('wait'), me('wait'), they('closed')]), 'complaint');
  assert.equal(nextMove([me('open'), they('closed')]), 'closed');
  // No answer to the official complaint: follow up the complaint, not the shop.
  assert.equal(nextMove([me('open'), they('wait'), me('wait'), they('wait'), me('complaint'), they('silent')]), 'complaint');
});

test('LINE: however the replies fall, there is always a next move', () => {
  let seed = 7;
  const random = (n) => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed % n; };
  for (let game = 0; game < 300; game++) {
    const turns = [];
    for (let i = 0; i < 20; i++) {
      const move = nextMove(turns);
      if (move === 'won') break;
      assert.ok(ANSWERS.includes(move), JSON.stringify(turns));
      turns.push(me(move), they(REPLIES[random(REPLIES.length)]));
    }
  }
});

test('REPLIES: pasted words only change the order. All eleven stay, and none is ever chosen', () => {
  assert.deepEqual(likely('').order, REPLIES);
  assert.deepEqual(likely('').first, []);
  const cases = { credit: ['We can offer you a voucher for your next purchase', 'نقدر نعطيك قسيمة شراء'], policy: ['As per our policy, no refunds', 'حسب سياسة المتجر'],
    wait: ['Kindly allow 5 working days', 'يرجى الانتظار'], proof: ['Please send the receipt', 'الرجاء إرسال الفاتورة'], late: ['The return period has expired', 'انتهت المدة'],
    closed: ['Your ticket has been closed', 'تم إغلاق الشكوى'], fault: ['This is due to misuse', 'بسبب سوء الاستخدام'], notus: ['Please contact the manufacturer', 'ليست مسؤوليتنا'], part: ['We can give a partial refund', 'استرداد جزئي'], yes: ['Your refund has been approved', 'تمت الموافقة على الاسترداد'] };
  for (const [key, texts] of Object.entries(cases)) for (const text of texts) {
    const found = likely(text);
    assert.equal(found.order[0], key, text);
    assert.deepEqual([...found.order].sort(), [...REPLIES].sort());
    assert.ok(found.first.length <= 3);
  }
});

test('MODEL: nothing that shows or orders replies can reach the search model or the server', () => {
  for (const file of ['../public/game.js', '../public/case.js', '../public/case-parts.js', '../public/store.js', '../src/moves.js']) {
    const code = readFileSync(new URL(file, import.meta.url), 'utf8');
    assert.doesNotMatch(code, /fetch\(|XMLHttpRequest|sendBeacon|WebSocket|EventSource|meaning|\/search/, file);
  }
  const talks = readdirSync(new URL('../public/', import.meta.url)).filter((f) => f.endsWith('.js'))
    .filter((f) => /\bfetch\(|XMLHttpRequest|sendBeacon|WebSocket|EventSource/.test(readFileSync(new URL(`../public/${f}`, import.meta.url), 'utf8')));
  assert.deepEqual(talks.sort(), ['search.js', 'send-result.js', 'start-case.js', 'sw.js']);
});

test('DRAFTS: six problems, twelve messages each, in English and Arabic', () => {
  assert.equal(drafts.problems.length, 6);
  assert.equal(each.length, 72);
  for (const m of each) {
    assert.ok(m.en?.length > 40, `${m.title} ${m.key}`);
    assert.match(m.ar, /[\u0600-\u06FF]{3}/);
    assert.doesNotMatch(m.en, /[\u0600-\u06FF]/);
  }
});

test('RIGHTS: every message that mentions a right or a law has an official page and quote; the others claim nothing', () => {
  assert.ok(claimsRight('The law says you must refund me.') && claimsRight('ينص القانون على ذلك') && claimsRight('I am entitled to this.'));
  assert.ok(!claimsRight('Please put this right and send me the receipt.') && !claimsRight('أرجو إرسال الإيصال'));
  for (const m of each) {
    const claims = claimsRight(m.en) || claimsRight(m.ar);
    assert.equal(claimsRight(m.en), claimsRight(m.ar), `${m.title} ${m.key}: the two languages differ`);
    if (claims) assert.ok(m.cite.length, `${m.title} ${m.key}`);
    else assert.equal(m.cite.length, 0, `${m.title} ${m.key} has a quote but no claim`);
    for (const name of m.cite) {
      assert.match(drafts.sources[name].url, /^https:\/\/([\w-]+\.)*(moet|tdra|added)\.gov\.ae\//);
      assert.ok(drafts.sources[name].quote.length > 15);
    }
  }
});

test('DRAFTS: added once, all waiting, and no rule would block them', () => {
  const s = site();
  addDrafts(s.db);
  assert.equal(addMoves(s.db), 72);
  assert.equal(addMoves(s.db), 0);
  assert.equal(s.db.get("SELECT COUNT(*) AS n FROM moves WHERE status <> 'pending' OR ar_checked <> 0").n, 0);
  s.db.run("UPDATE offices SET status = 'approved'");
  for (const { id } of s.db.all('SELECT DISTINCT problem_id AS id FROM moves')) assert.deepEqual(reviewMoves(s.db, id).blocked, []);
});

test('LAUNCH: the six come first, the other 34 wait under Later, and nothing is public before approval', () => {
  const s = site();
  addDrafts(s.db);
  addMoves(s.db);
  assert.doesNotMatch(s.browser().get('/problems').body, /href="\/p\//);
  const page = s.admin().get('/admin').body;
  const [now, later] = page.split(t.admin.later);
  assert.equal([...now.matchAll(/href="\/admin\/moves\/\d+"/g)].length, 6);
  assert.equal([...now.matchAll(/href="\/admin\/official\/\d+"/g)].length, 6);
  assert.equal([...later.matchAll(/href="\/admin\/official\/\d+"/g)].length, 34);
});

test('APPROVAL: messages reach visitors only after the admin approves them, and only strangers with a login can', () => {
  const s = launch();
  const v = s.browser();
  assert.equal(caseData(v.get('/p/1').body).game, undefined);
  assert.equal(gameOf(s.db, 1), null);
  assert.equal(v.get('/admin/moves/1').status, 303);
  assert.equal(v.post('/admin/moves/1', { action: 'publish' }).status, 403);
  const admin = s.admin();
  assert.equal(approveMoves(admin, 1, (f) => f.delete('confirmed')).status, 400);
  assert.equal(gameOf(s.db, 1), null);
  assert.equal(approveMoves(admin, 1).status, 303);
  const game = caseData(v.get('/p/1').body).game;
  assert.deepEqual(Object.keys(game).sort(), [...ANSWERS].sort());
  assert.equal(gameOf(s.db, 5), null); // the other problems still wait
});

test('APPROVAL: a claim without a quote, a changed text, a name or an insult cannot be published', () => {
  const s = launch();
  const admin = s.admin();
  assert.equal(approveMoves(admin, 10, (f) => f.set('en_proof', 'The law says you must pay me back. Here is the proof you asked for.')).status, 400); // changed after the warnings were shown
  s.db.run("UPDATE moves SET en = 'The law says you must pay me back at once, so please do.' WHERE problem_id = 10 AND move = 'proof'");
  const res = approveMoves(admin, 10);
  assert.equal(res.status, 400);
  assert.match(res.body, new RegExp(t.admin.claimNoQuote));
  s.db.run("INSERT INTO blocked_names (name) VALUES ('Testcorp')");
  s.db.run("UPDATE moves SET en = 'Hello Testcorp, please send me the paper you mean.' WHERE problem_id = 10 AND move = 'proof'");
  assert.equal(approveMoves(admin, 10).status, 400);
  s.db.run("UPDATE moves SET en = 'You are a thief, so please send me my money back.' WHERE problem_id = 10 AND move = 'proof'");
  assert.equal(approveMoves(admin, 10).status, 400);
  assert.equal(gameOf(s.db, 10), null);
});

test('SAFETY NET: a name blocked after publishing takes the messages away at once', () => {
  const s = launch();
  approveMoves(s.admin(), 1);
  assert.ok(gameOf(s.db, 1));
  s.db.run("INSERT INTO blocked_names (name) VALUES ('number')");
  assert.equal(gameOf(s.db, 1), null);
});

test('ARABIC: a message no native speaker has checked is never sent to a visitor', () => {
  const s = launch();
  const admin = s.admin();
  approveMoves(admin, 1);
  assert.doesNotMatch(s.browser().get('/p/1').body.match(/data-case="([^"]+)"/)[1], /[\u0600-\u06FF]/);
  approveMoves(admin, 1, (f) => { f.set('checked_open', 'yes'); f.set('checked_wait', 'yes'); });
  const game = caseData(s.browser().get('/p/1').body).game;
  assert.deepEqual(ANSWERS.filter((k) => game[k].ar).sort(), ['open', 'wait']);
  approveMoves(admin, 1, (f) => { f.set('checked_open', 'yes'); });
  assert.deepEqual(ANSWERS.filter((k) => caseData(s.browser().get('/p/1').body).game[k].ar), ['open']);
});

test('LINKS: the monthly check covers the quotes behind the messages, and a deleted problem takes them along', async () => {
  const { checkLinks } = await import('../src/links.js');
  const s = launch();
  approveMoves(s.admin(), 1);
  s.clock.time = Date.parse('2027-03-01T00:00:00Z');
  const cited = s.db.get("SELECT COUNT(*) AS n FROM sources WHERE kind = 'move'").n;
  assert.ok(cited >= each.filter((m) => m.cite.length).length);
  await checkLinks(s.db, { open: async () => ({ text: 'A new page' }) });
  assert.match(s.admin().get('/admin').body, /href="\/admin\/moves\/1"/);
  assert.match(s.browser().get('/p/1').body, /changed since/i);
  s.db.run('DELETE FROM problems');
  assert.equal(s.db.get("SELECT COUNT(*) AS n FROM sources WHERE kind = 'move'").n, 0);
});

test('OLD DATABASE: sources from before the messages are kept, and the new kind is accepted', async () => {
  const { DatabaseSync } = await import('node:sqlite');
  const { openDb } = await import('../src/db.js');
  const { mkdtempSync, rmSync } = await import('node:fs');
  mkdirSync('data', { recursive: true }); // a fresh copy has no data folder yet
  const dir = mkdtempSync('data/test-');
  try {
    const old = new DatabaseSync(`${dir}/old.db`);
    old.exec(`CREATE TABLE sources (id INTEGER PRIMARY KEY AUTOINCREMENT, kind TEXT NOT NULL CHECK (kind IN ('method','office')), item_id INTEGER NOT NULL, about TEXT NOT NULL,
      url TEXT NOT NULL, quote TEXT NOT NULL, read_on TEXT NOT NULL, state TEXT NOT NULL DEFAULT 'ok' CHECK (state IN ('ok','changed','unreachable')), checked_at TEXT NOT NULL);
      INSERT INTO sources (kind, item_id, about, url, quote, read_on, checked_at) VALUES ('office', 3, 'a', 'https://x.test/', 'q', '2026-01-01', '2026-01-01');`);
    old.close();
    for (let i = 0; i < 2; i++) { // opening it twice changes nothing more
      const db = openDb(`${dir}/old.db`);
      assert.equal(db.get("SELECT COUNT(*) AS n FROM sources WHERE kind = 'office' AND item_id = 3").n, 1);
      if (!i) db.run("INSERT INTO sources (kind, item_id, about, url, quote, read_on, checked_at) VALUES ('move', 1, 'a', 'https://x.test/', 'q', '2026-01-01', '2026-01-01')");
      db.close();
    }
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('HOME: one question, two choices, and a small link to search', () => {
  const s = launch();
  const home = s.browser().get('/').body;
  assert.match(home, /<h1>What happened\?<\/h1>/);
  assert.equal([...home.matchAll(/<a class="door"/g)].length, 2);
  assert.doesNotMatch(home, /<textarea|class="topic|class="proof/);
  assert.match(home, /href="\/search"/);
  assert.match(s.browser().get('/search').body, /<textarea id="ask"/);
});

// ----- What may leave the device -----

const box = () => { const m = new Map(); return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) }; };
const PRIVATE = ['Omar', 'Testwala', '7719', '180.86', 'they called me', 'Edited by me', '2026-12-0'];
const played = {
  id: 'abc', problem: 1, game: {}, solved: '2026-12-10', result: 'worked',
  details: { name: 'Omar Testwala', account: '7719 3380 42', amount: 'AED 180.86' },
  turns: [{ who: 'me', key: 'open', on: '2026-12-01' }, { who: 'them', key: 'credit', on: '2026-12-04' }, { who: 'me', key: 'credit', on: '2026-12-04' }, { who: 'them', key: 'yes', on: '2026-12-10' }],
  events: [{ on: '2026-12-01', what: 'sent', n: 1, text: 'Edited by me, Omar' }, { on: '2026-12-02', what: 'note', text: 'they called me' }],
};

test('PRIVACY: starting the game sends nothing at all', async () => {
  const s = launch();
  approveMoves(s.admin(), 1);
  const sent = [];
  const listeners = {};
  globalThis.localStorage = box();
  globalThis.sessionStorage = box();
  const data = caseData(s.browser().get('/p/1').body);
  const form = { dataset: { case: JSON.stringify(data) }, querySelector: () => ({}), addEventListener: (name, fn) => { listeners[name] = fn; } };
  globalThis.document = { querySelectorAll: () => [form], querySelector: () => null };
  globalThis.location = { hash: '', href: '' };
  globalThis.fetch = async (...args) => { sent.push(args); return { ok: true, json: async () => ({}) }; };
  await import('/start-case.js');
  await listeners.submit({ preventDefault() {} });
  assert.deepEqual(sent, []);
  const [kept] = JSON.parse(localStorage.getItem('cases'));
  assert.deepEqual(kept.turns, []);
  assert.equal(Object.keys(kept.game).length, 12);
});

test('PRIVACY: a shared result holds the five agreed facts and nothing else, not even the cookie', async () => {
  const { toShare, sendResult } = await import('/send-result.js');
  assert.deepEqual(toShare(played), RESULT);
  const calls = [];
  globalThis.fetch = async (url, options) => { calls.push({ url, ...options }); return { ok: true }; };
  assert.equal(await sendResult(played), true);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, '/result');
  assert.equal(calls[0].credentials, 'omit');
  assert.deepEqual(Object.fromEntries(calls[0].body), Object.fromEntries(Object.entries(RESULT).map(([k, v]) => [k, String(v)])));
  for (const secret of PRIVATE) assert.ok(!String(calls[0].body).includes(secret), secret);
});

test('RESULTS: the server refuses anything more than the five facts, and any line that cannot happen', () => {
  const s = launch();
  approveMoves(s.admin(), 1);
  const v = s.browser();
  const bad = [{ ...RESULT, text: 'hello' }, { ...RESULT, name: 'Omar' }, { ...RESULT, date: '2026-12-10' }, { ...RESULT, amount: '180.86' },
    { ...RESULT, days: '2026-12-10' }, { ...RESULT, days: -1 }, { ...RESULT, days: 4000 }, { ...RESULT, days: '' }, { ...RESULT, result: 'great' },
    { ...RESULT, replies: 'credit,Omar' }, { ...RESULT, answers: 'open,policy' }, { ...RESULT, answers: 'credit' }, { ...RESULT, answers: '' }, { ...RESULT, replies: 'yes,credit' },
    { ...RESULT, problem: 5 }, { ...RESULT, problem: 999 }, { ...RESULT, result: 'failed' }];
  for (const data of bad) assert.ok(v.post('/result', data).status >= 400, JSON.stringify(data));
  assert.equal(v.post('/result', [...Object.entries(RESULT), ['days', '3']]).status, 400); // a field sent twice
  assert.equal(s.count('plays'), 0);
  const ok = v.post('/result', RESULT);
  assert.equal(ok.status, 200);
  assert.equal(ok.cookie, undefined);
  const row = s.db.get('SELECT * FROM plays');
  assert.deepEqual({ ...row }, { id: 1, problem_id: 1, answers: 'open,credit', replies: 'credit,yes', result: 'worked', days: 9, month: '2026-01', status: 'pending' });
  const log = s.db.get("SELECT * FROM audit_log WHERE action = 'play.submit'");
  assert.equal(log.at, '2026-01'); // no exact date, and no link to the row
  assert.equal(log.target, '');
  assert.ok(possible(['open'], []) && possible(['open', 'wait'], ['wait']) && !possible(['open', 'wait'], []));
});

test('RESULTS: repeats from one computer are limited', () => {
  const s = launch();
  approveMoves(s.admin(), 1);
  const v = s.browser();
  for (let i = 0; i < 3; i++) assert.equal(v.post('/result', RESULT).status, 200);
  assert.equal(v.post('/result', RESULT).status, 429);
});

test('NUMBERS: none below 5 approved results, then "worked for N of M", counting only the answer that won', () => {
  const s = launch();
  const admin = s.admin();
  approveMoves(admin, 1);
  const scores = () => JSON.parse(decode(s.browser().get('/case').body.match(/data-scores="([^"]*)"/)[1]))[1] ?? {};
  const add = (data) => { assert.equal(s.browser().post('/result', { ...RESULT, ...data }).status, 200); return s.count('plays'); };
  const approve = (id) => assert.equal(admin.post(`/admin/play/${id}`, { csrf: admin.csrf, decision: 'approve' }).status, 303);

  for (let i = 0; i < 4; i++) approve(add());
  assert.equal(scores().credit, undefined);
  assert.doesNotMatch(s.browser().get('/p/1').body, /class="score"/);
  const fifth = add();
  assert.equal(scores().credit, undefined); // waiting for review does not count
  approve(fifth);
  assert.deepEqual(scores().credit, [5, 5]);
  assert.deepEqual(scores().open, [0, 5]); // sent by 5, but the win came after the next answer
  approve(add({ answers: 'open,credit,policy', replies: 'credit,policy,yes' }));
  assert.deepEqual(scores().credit, [5, 6]);
  assert.equal(scores().policy, undefined); // used once
  approve(add({ result: 'failed', replies: 'credit,wait' }));
  approve(add({ result: 'partly', replies: 'credit,part' }));
  assert.deepEqual(scores().credit, [5, 8]);
  assert.match(s.browser().get('/p/1').body, /class="score"/);
  const rejected = add();
  admin.post(`/admin/play/${rejected}`, { csrf: admin.csrf, decision: 'reject' });
  assert.deepEqual(scores().credit, [5, 8]);
  assert.equal(s.db.get('SELECT COUNT(*) AS n FROM plays WHERE id = ?', rejected).n, 0);
});

test('NUMBERS: the real start has none', () => {
  const s = launch();
  for (const id of [1, 5, 6, 7, 9, 10]) approveMoves(s.admin(), id);
  assert.equal(s.count('plays'), 0);
  const all = JSON.parse(decode(s.browser().get('/case').body.match(/data-scores="([^"]*)"/)[1]));
  assert.deepEqual(all, {});
});

test('OFFLINE: every file the game needs is saved on the device', () => {
  const saved = JSON.parse(site().browser().get('/sw.js').body.match(/const SAVED = (\[.*?\]);/)[1]);
  const need = new Set(['/case.js']);
  for (const file of need) {
    const code = readFileSync(new URL(FILES[file] ?? `../public${file}`, import.meta.url), 'utf8');
    for (const [, next] of code.matchAll(/from '(\/[^']+)'/g)) need.add(next);
  }
  assert.ok(need.has('/game.js') && need.has('/moves.js'));
  for (const file of [...need, '/case']) assert.ok(saved.includes(file), file);
});

test('REVIEW: the drafts bring few warnings, so each one is worth reading', () => {
  const s = launch();
  const warnings = s.db.all('SELECT DISTINCT problem_id AS id FROM moves').flatMap(({ id }) => reviewMoves(s.db, id).warnings);
  assert.ok(warnings.length <= 3, JSON.stringify(warnings.map((w) => w.word)));
});
