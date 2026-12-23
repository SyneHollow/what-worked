// Whole-site checks. Every name, company and message here is TEST DATA.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, rmSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { site, PROBLEM, METHOD, PASSWORD, DAY, withPage } from './helpers.js';

test('a new site has no problems and no methods', () => {
  const s = site();
  assert.equal(s.count('problems') + s.count('methods') + s.count('results'), 0);
});

test('nothing is accepted without agreement or with private details, and matching saves nothing', () => {
  const s = site();
  withPage(s);
  const visitor = s.browser();
  const before = s.count('audit_log');
  assert.equal(visitor.post('/match', { text: 'roaming charge on my mobile bill' }).status, 400);
  assert.equal(visitor.post('/match', { text: 'roaming charge, call 050 123 4567', agreed: 'yes' }).status, 400);
  const found = visitor.post('/match', { text: 'roaming package charge on my mobile bill, I did not travel', agreed: 'yes' });
  assert.equal(found.status, 200);
  assert.match(found.body, /href="\/p\/1"/);
  assert.equal(s.count('problems'), 1);
  assert.equal(s.count('audit_log'), before);
});

test('a visitor submission stays private until the admin approves it', () => {
  const s = site();
  const visitor = s.browser();
  const sent = visitor.post('/problems', { text: 'deposit not returned by landlord', agreed: 'yes', ...METHOD, service: 'landlord', title: 'Deposit not returned', recognise: 'You moved out and the deposit is not back.' });
  assert.equal(sent.status, 200);
  assert.equal(visitor.get('/p/1').status, 404);
  assert.doesNotMatch(visitor.get('/').body, /Deposit not returned/);

  const admin = s.admin();
  assert.match(admin.get('/admin/edit/problem/1').body, /deposit not returned by landlord/);
  assert.match(admin.publish('/admin/edit/method/1', METHOD).body, /Approve its problem first/);
  assert.equal(admin.publish('/admin/edit/problem/1', { service: 'landlord', title: 'Deposit not returned', recognise: 'You moved out and the deposit is not back.' }).status, 303);
  assert.equal(admin.publish('/admin/edit/method/1', METHOD).status, 303);
  const page = visitor.get('/p/1');
  assert.equal(page.status, 200);
  assert.doesNotMatch(page.body, /by landlord/); // the pasted text is never public
  assert.equal(s.db.get('SELECT review_text FROM problems').review_text, null);
});

test('private details and insults are refused in visitor submissions', () => {
  const s = site();
  const visitor = s.browser();
  const base = { text: 'a charge', agreed: 'yes', ...PROBLEM };
  assert.equal(visitor.post('/problems', { ...base, title: 'Call Ahmed on 0501234567' }).status, 400);
  const insult = visitor.post('/problems', { ...base, recognise: 'These thieves charged me.' });
  assert.equal(insult.status, 400);
  assert.match(insult.body, /without insults or accusations/);
  assert.equal(s.count('problems'), 0);
});

test('COMPANY: a name on the blocked list cannot be published', () => {
  const s = site();
  const admin = s.admin();
  admin.post('/admin/names', { csrf: admin.csrf, name: 'Testcorp' });
  for (const title of ['Testcorp charged me twice', 'charged by testcorp twice']) {
    const res = admin.publish('/admin/edit/problem/new', { ...PROBLEM, title });
    assert.equal(res.status, 400);
    assert.match(res.body, /Cannot be published/);
  }
  assert.equal(s.count('problems'), 0);
});

test('COMPANY: an unlisted name raises a warning that must be ticked', () => {
  const s = site();
  const admin = s.admin();
  const values = { ...PROBLEM, recognise: 'Your bill from Zorblat shows a roaming charge.' };
  const res = admin.publish('/admin/edit/problem/new', values, { tick: false });
  assert.equal(res.status, 400);
  assert.match(res.body, /name="ack" value="capital\|recognise\|Zorblat"/);
  assert.equal(s.count('problems'), 0);
});

test('COMPANY: a name in small letters still cannot pass without the warning and confirmation', () => {
  const s = site();
  const admin = s.admin();
  const values = { ...PROBLEM, recognise: 'Your bill from zorblat shows a roaming charge.' };
  const res = admin.publish('/admin/edit/problem/new', values, { confirm: false });
  assert.equal(res.status, 400);
  assert.match(res.body, /Check for company, shop and person names/);
  assert.equal(s.count('problems'), 0);
});

test('COMPANY: text changed after checking has to be checked again', () => {
  const s = site();
  const admin = s.admin();
  const shown = admin.post('/admin/edit/problem/new', { csrf: admin.csrf, action: 'check', ...PROBLEM }).body;
  const seen = shown.match(/name="seen" value="([0-9a-f]+)"/)[1];
  const res = admin.post('/admin/edit/problem/new', { csrf: admin.csrf, action: 'publish', seen, confirmed: 'yes', ...PROBLEM, title: 'Zorblat roaming charge' });
  assert.equal(res.status, 400);
  assert.match(res.body, /Zorblat/);
  assert.equal(s.count('problems'), 0);
});

test('COMPANY: calling the server directly does not skip the check', () => {
  const s = site();
  const admin = s.admin();
  const forged = { action: 'publish', confirmed: 'yes', ...PROBLEM, title: 'Zorblat roaming charge' };
  assert.equal(s.browser().post('/admin/edit/problem/new', forged).status, 403);
  assert.equal(admin.post('/admin/edit/problem/new', forged).status, 403); // no form token
  assert.equal(admin.post('/admin/edit/problem/new', { csrf: admin.csrf, ...forged }).status, 400); // never saw the warning
  assert.equal(s.count('problems'), 0);
});

test('COMPANY: a name added to the list later hides the page', () => {
  const s = site();
  const admin = s.admin();
  admin.publish('/admin/edit/problem/new', { ...PROBLEM, title: 'zorblat roaming charge' });
  assert.equal(s.browser().get('/p/1').status, 200);
  admin.post('/admin/names', { csrf: admin.csrf, name: 'Zorblat' });
  assert.equal(s.browser().get('/p/1').status, 404);
  assert.doesNotMatch(s.browser().get('/').body, /zorblat/);
});

test('a warning on multi-line text can be ticked', () => {
  const s = site();
  const admin = withPage(s);
  const values = { ...METHOD, steps: 'Call 800 1234567.\nAsk for a reference.' };
  assert.equal(admin.publish('/admin/edit/method/new?problem=1', values).status, 303);
});

test('try, report, approve, and only then do the counts change', () => {
  const s = site();
  const admin = withPage(s);
  const outcomes = ['worked', 'worked', 'worked', 'worked', 'failed'];
  const people = outcomes.map((outcome) => {
    const b = s.browser();
    assert.equal(b.post('/try', { method: 1 }).status, 303);
    return { b, outcome };
  });
  assert.equal(people[0].b.post('/try', { method: 1 }).location, '/mine/1');
  assert.equal(s.count('attempts'), 5);

  people.forEach(({ b, outcome }, i) => {
    assert.equal(b.post(`/mine/${i + 1}/result`, { outcome, days: outcome === 'worked' ? 4 : '', different: '' }).status, 303);
  });
  people[0].b.post('/mine/1/result', { outcome: 'failed', days: '' });
  assert.equal(s.count('results'), 5);
  assert.match(s.browser().get('/p/1').body, /Nobody has reported a result yet/);

  for (let id = 1; id <= 4; id++) admin.post(`/admin/result/${id}`, { csrf: admin.csrf, decision: 'approve' });
  assert.match(s.browser().get('/p/1').body, /Not enough results yet/);
  admin.post('/admin/result/5', { csrf: admin.csrf, decision: 'approve' });
  assert.match(s.browser().get('/p/1').body, /Tried by 5, worked for 4, usually 4 days/);
});

test('the site asks how it went from 3 days later', () => {
  const s = site();
  withPage(s);
  const b = s.browser();
  b.post('/try', { method: 1 });
  s.clock.time += 2 * DAY;
  assert.doesNotMatch(b.get('/').body, /How did it go/);
  s.clock.time += 2 * DAY;
  assert.match(b.get('/').body, /How did it go/);
  assert.doesNotMatch(s.browser().get('/').body, /How did it go/);
});

test('strangers cannot read private pages or change anything', () => {
  const s = site();
  withPage(s);
  const owner = s.browser();
  owner.post('/try', { method: 1 });
  const link = owner.get('/mine/1').body.match(/href="(\/a\/[^"]+)"/)[1];
  const stranger = s.browser();

  for (const url of ['/admin', '/admin/log', '/admin/names', '/admin/edit/problem/1']) {
    assert.equal(stranger.get(url).location, '/admin/login', url);
  }
  for (const url of ['/admin/names', '/admin/reject/problem/1', '/admin/result/1', '/admin/edit/problem/1']) {
    assert.equal(stranger.post(url, { decision: 'approve', name: 'x' }).status, 403, url);
  }
  assert.equal(stranger.get('/mine/1').status, 404);
  assert.equal(stranger.post('/mine/1/result', { outcome: 'worked', days: 1 }).status, 404);
  assert.equal(stranger.get('/a/1.wrong').status, 404);
  assert.equal(stranger.get(link).status, 200); // the private link itself works elsewhere
  assert.equal(owner.post('/try', { method: 1 }, { origin: 'http://evil.example' }).status, 403);
  assert.equal(owner.get('/', { host: 'evil.example' }).status, 403);
  assert.equal(s.count('results'), 0);
});

test('five wrong passwords lock the login for a while', () => {
  const s = site();
  const b = s.browser();
  for (let i = 0; i < 5; i++) assert.equal(b.post('/admin/login', { password: 'nope' }).status, 401);
  assert.equal(b.post('/admin/login', { password: PASSWORD }).status, 429);
  s.clock.time += 16 * 60000;
  assert.equal(b.post('/admin/login', { password: PASSWORD }).status, 303);
});

test('cleaned text is gone from the database file after approve and after reject', () => {
  const path = fileURLToPath(new URL('../data/test-deletion.db', import.meta.url));
  rmSync(path, { force: true });
  const s = site(path);
  const marker = 'zebrafish pineapple marker';
  const holds = () => readFileSync(path).includes(marker);
  // Each needs its own title, because an identical copy is not stored.
  const submit = (title = PROBLEM.title) => s.browser().post('/problems', { text: marker, agreed: 'yes', ...PROBLEM, title });
  const admin = s.admin();

  submit();
  assert.ok(holds(), 'the check itself must be able to see the text');
  admin.publish('/admin/edit/problem/1', PROBLEM);
  assert.ok(!holds(), 'still there after approve');

  submit('A second charge');
  assert.ok(holds());
  admin.post('/admin/reject/problem/2', { csrf: admin.csrf });
  assert.ok(!holds(), 'still there after reject');

  s.db.close();
  rmSync(path, { force: true });
});

test('the audit log records actions without content', () => {
  const s = site();
  s.browser().post('/problems', { text: 'private marker words', agreed: 'yes', ...PROBLEM });
  const log = JSON.stringify(s.db.all('SELECT * FROM audit_log'));
  assert.match(log, /problem\.submit/);
  assert.doesNotMatch(log, /marker|roaming/i);
});

test('text typed by people is never treated as page code', () => {
  const s = site();
  const admin = s.admin();
  admin.publish('/admin/edit/problem/new', { ...PROBLEM, title: '<script>alert(1)</script>' });
  const page = s.browser().get('/p/1').body;
  assert.ok(!page.includes('<script>alert'));
  assert.ok(page.includes('&lt;script&gt;alert'));
});
