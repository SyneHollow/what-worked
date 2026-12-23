// Official routes, search by meaning (with a fake model), results by step, and the link check. All people here are TEST DATA.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { site, withPage, METHOD, DAY } from './helpers.js';
import { addDrafts, readDrafts } from '../src/official.js';
import { checkLinks, holdsQuote, openPage } from '../src/links.js';
import { review } from '../src/publish.js';
import { createSearch } from '../src/search.js';
import t from '../src/text/en.js';

const MONEY = t.attempt.ranges;

const drafts = readDrafts();

// A fake model: one number for each topic a text mentions, so no real model is needed.
const TOPICS = [/gym|fitness|نادي/i, /roaming|تجوال/i, /deposit|landlord/i];
const fakeModel = async (texts) => texts.map((text) => {
  const v = [...TOPICS.map((topic) => (topic.test(text) ? 1 : 0)), 0.2];
  const length = Math.hypot(...v);
  return v.map((n) => n / length);
});
const PAGES = [
  { id: 1, title: 'Gym keeps charging', recognise: 'You left.', phrases: '', text: 'Gym keeps charging You left.' },
  { id: 2, title: 'Roaming charge', recognise: 'You stayed home.', phrases: '', text: 'Roaming charge You stayed home.' },
];

test('DRAFTS: every statement has an https source, a quote and a reading date', () => {
  assert.equal(drafts.problems.length, 40);
  assert.match(drafts.readOn, /^\d{4}-\d{2}-\d{2}$/);
  const keys = new Set(drafts.offices.map((o) => o.key));
  const parts = [...drafts.problems.flatMap((p) => [...p.steps, ...p.prepare]),
    ...drafts.offices.flatMap((o) => [o.handles, ...o.notAccept, o.waitFirst, o.contact].filter(Boolean))];
  for (const part of parts) {
    assert.match(part.url, /^https:\/\//, part.text);
    assert.ok(part.quote.length > 5, part.text);
  }
  for (const p of drafts.problems) assert.ok(!p.office || keys.has(p.office), p.title);
});

test('DRAFTS: added once, all waiting, nothing public, no results', () => {
  const s = site();
  assert.deepEqual(addDrafts(s.db), { offices: 19, problems: 40 });
  assert.deepEqual(addDrafts(s.db), { offices: 0, problems: 0 });
  assert.equal(s.db.get("SELECT COUNT(*) AS n FROM problems WHERE status <> 'pending'").n, 0);
  assert.equal(s.db.get("SELECT COUNT(*) AS n FROM methods WHERE status <> 'pending' OR official <> 1").n, 0);
  assert.equal(s.db.get("SELECT COUNT(*) AS n FROM offices WHERE status <> 'pending'").n, 0);
  assert.equal(s.count('results') + s.count('attempts'), 0);
  const visitor = s.browser();
  assert.equal(visitor.get('/p/1').status, 404);
  assert.doesNotMatch(visitor.get('/').body, new RegExp(drafts.problems[0].title));
  assert.doesNotMatch(visitor.get('/who?service=mobile&emirate=dubai').body, /TDRA/);
  assert.equal(visitor.get('/admin/official/1').status, 303);
});

test('DRAFTS: none is blocked by the publishing rules once its offices are approved', () => {
  const s = site();
  addDrafts(s.db);
  s.db.run("UPDATE offices SET status = 'approved'");
  for (const [kind, table] of [['problem', 'problems'], ['method', 'methods'], ['office', 'offices']]) {
    for (const row of s.db.all(`SELECT * FROM ${table}`)) assert.deepEqual(review(s.db, kind, row).blocked, [], row.title ?? row.name);
  }
});

test('OFFICIAL: the admin approves the office, then the route, and it is labelled and never counted', () => {
  const s = site();
  addDrafts(s.db);
  const admin = s.admin();
  s.db.run("UPDATE offices SET status = 'approved' WHERE key = 'tdra'");
  const page = admin.get('/admin/official/1').body;
  assert.match(page, /Words on the official page/);
  const seals = Object.fromEntries([...page.matchAll(/name="(seen_\w+)" value="([0-9a-f]+)"/g)].map((m) => [m[1], m[2]]));
  const acks = [...page.matchAll(/name="ack" value="([^"]*)"/g)].map((m) => ['ack', m[1].replace(/&#39;/g, "'").replace(/&amp;/g, '&')]);
  const send = (extra) => admin.post('/admin/official/1', [['csrf', admin.csrf], ...Object.entries(seals), ...acks, ...extra]);

  assert.equal(send([]).status, 400); // not confirmed
  assert.equal(s.browser().get('/p/1').status, 404); // neither half was published
  assert.equal(send([['confirmed', 'yes']]).status, 303);
  const shown = s.browser().get('/p/1').body;
  assert.match(shown, /Official route/);
  assert.match(shown, /Nobody has reported a result yet/);
  assert.match(shown, /Read on 23 December 2026/);
  assert.doesNotMatch(shown, /class="score"/);
});

test('WHO: the type of problem and the emirate give the right office', () => {
  const s = site();
  addDrafts(s.db);
  s.db.run("UPDATE offices SET status = 'approved'");
  const v = s.browser();
  assert.match(v.get('/who?service=landlord&emirate=dubai').body, /Rental Disputes Center/);
  assert.doesNotMatch(v.get('/who?service=landlord&emirate=abu_dhabi').body, /Rental Disputes Center/);
  assert.match(v.get('/who?service=landlord&emirate=abu_dhabi').body, /Rent Dispute Settlement Committees/);
  assert.equal(v.get('/who?service=__proto__&emirate=constructor').status, 200);
});

test('OFFICES: an approved office may be named, a company still may not', () => {
  const s = site();
  addDrafts(s.db);
  const words = (steps) => review(s.db, 'method', { ...METHOD, steps }).warnings.map((w) => w.word).join(' ');
  assert.match(words('Apply to TDRA online.'), /TDRA/);
  s.db.run("UPDATE offices SET status = 'approved'");
  assert.doesNotMatch(words('Apply to TDRA online.'), /TDRA/);
  assert.match(words('Then call Testcorp online.'), /Testcorp/);
});

test('LINKS: checked only when due; a missing sentence is flagged to the admin and the reader', async () => {
  const s = site();
  addDrafts(s.db);
  s.db.run("UPDATE problems SET status = 'approved' WHERE id = 1");
  s.db.run("UPDATE methods SET status = 'approved' WHERE id = 1");
  const start = Date.parse(`${drafts.readOn}T00:00:00Z`);
  s.clock.time = start + 29 * DAY;
  const opened = [];
  const same = async (url) => { opened.push(url); return { text: s.db.all('SELECT quote FROM sources WHERE url = ?', url).map((r) => r.quote).join(' ') }; };
  assert.equal((await checkLinks(s.db, { open: same })).checked, 0);
  assert.equal(opened.length, 0);
  s.clock.time = start + 30 * DAY;
  const all = s.count('sources');
  assert.deepEqual(await checkLinks(s.db, { open: same }), { checked: all, changed: 0, unreachable: 0 });
  assert.equal(opened.length, new Set(opened).size); // each page is opened once

  s.clock.time += 30 * DAY;
  const result = await checkLinks(s.db, { open: async () => ({ text: 'A new page' }) });
  assert.equal(result.changed, all);
  assert.match(s.admin().get('/admin').body, /Official pages that changed/);
  assert.match(s.browser().get('/p/1').body, /has changed|changed since/i);
});

test('LINKS: spacing, quotes and page code are not a change; a closed site is not either', async () => {
  assert.ok(holdsQuote('<p>You must <b>wait&nbsp;14</b> days &ldquo;first&rdquo;.</p>', 'You must wait 14 days "first".'));
  assert.ok(!holdsQuote('<p>You must wait 30 days.</p>', 'You must wait 14 days.'));
  assert.deepEqual(await openPage('http://example.org/'), { gone: true });
  assert.equal(await openPage('https://example.org/', async () => { throw new Error('offline'); }), null);
  assert.deepEqual(await openPage('https://example.org/', async () => new Response('', { status: 404 })), { gone: true });
});

test('MEANING: finds the page without a shared word, and shows nothing for other subjects', async () => {
  const search = createSearch(fakeModel);
  assert.deepEqual((await search('I quit the fitness club', PAGES)).map((p) => p.id), [1]);
  assert.deepEqual((await search('النادي يخصم', PAGES)).map((p) => p.id), [1]);
  assert.deepEqual(await search('what is for dinner', PAGES), []);
});

test('MEANING: the line that matters is found inside a long bill', async () => {
  const bill = `${'Thank you for being a customer of this service.\n'.repeat(8)}Your fitness membership fee\n${'Please keep this page for later.\n'.repeat(4)}`;
  assert.equal((await createSearch(fakeModel)(bill, PAGES))[0].id, 1);
});

test('MEANING: words take over while pages are being read, and when the model fails', async () => {
  let release;
  const gate = new Promise((done) => { release = done; });
  const slow = createSearch(async (texts) => { await gate; return fakeModel(texts); });
  const ready = slow.prepare(PAGES);
  assert.equal(slow('roaming charge', PAGES)[0].id, 2); // at once, not a promise
  release();
  await ready;
  assert.ok(slow('roaming charge', PAGES) instanceof Promise);

  const log = console.error;
  console.error = () => {};
  const broken = await createSearch(async () => { throw new Error('test'); })('roaming charge', PAGES);
  console.error = log;
  assert.equal(broken[0].id, 2);
});

test('LIVE SEARCH: refuses private details and long text, saves nothing, and works with the model', async () => {
  const s = site(':memory:', { meaning: fakeModel });
  withPage(s);
  await s.ready;
  const v = s.browser();
  const before = [s.count('audit_log'), s.count('problems'), s.count('reports')];
  assert.equal(v.post('/search', { text: 'roaming, call 050 123 4567' }).status, 400);
  assert.equal(v.post('/search', { text: 'roaming '.repeat(26) }).status, 400);
  const found = await v.post('/search', { text: 'roaming on my bill' });
  assert.match(found.body, /href="\/p\/1"/);
  assert.match((await v.post('/search', { text: 'dinner ideas' })).body, /data-nothing/);
  assert.deepEqual([s.count('audit_log'), s.count('problems'), s.count('reports')], before);
});

test('STEPS: "most were solved at step 2" and the money range appear only from 5 results', () => {
  const s = site();
  const admin = withPage(s);
  const add = (n) => {
    const b = s.browser();
    b.post('/try', { method: 1 });
    assert.equal(b.post(`/mine/${n}/result`, { outcome: 'worked', days: 4, step: 2, money: Object.keys(MONEY)[0] }).status, 303);
    admin.post(`/admin/result/${n}`, { csrf: admin.csrf, decision: 'approve' });
  };
  for (let n = 1; n <= 4; n++) add(n);
  assert.doesNotMatch(s.browser().get('/p/1').body, /solved at step|Money back/);
  add(5);
  assert.match(s.browser().get('/p/1').body, /Most were solved at step 2/);
  assert.match(s.browser().get('/p/1').body, /Money back/);
});

test('STEPS: a step or amount that does not exist, or that comes with "did not work", is not kept', () => {
  const s = site();
  withPage(s);
  const send = (n, data) => { const b = s.browser(); b.post('/try', { method: 1 }); b.post(`/mine/${n}/result`, data); return s.db.get('SELECT step, money FROM results WHERE id = ?', n); };
  assert.deepEqual({ ...send(1, { outcome: 'worked', days: 1, step: 99, money: 'lots' }) }, { step: null, money: '' });
  assert.deepEqual({ ...send(2, { outcome: 'failed', days: '', step: 2, money: Object.keys(MONEY)[0] }) }, { step: null, money: '' });
});

test('BEST FIRST: only the best method is open; the rest are one line each', () => {
  const s = site();
  const admin = withPage(s);
  admin.publish('/admin/edit/method/new?problem=1', { ...METHOD, name: 'Visit a counter', steps: 'Go to the counter.' });
  const body = s.browser().get('/p/1').body;
  assert.doesNotMatch(body, /Method \d/);
  assert.equal([...body.matchAll(/<details id="m\d+"/g)].length, 1);
  assert.match(body, /<details id="m2">\s*<summary><span class="title" dir="auto">Visit a counter/);
});
