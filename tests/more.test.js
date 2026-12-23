// Sharing a method, repeat limits, unpublishing, addresses and hosting. TEST DATA only.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { clean } from '../public/clean.js';
import t from '../src/text/en.js';
import { LIMITS } from '../src/limits.js';
import { site, withPage, PROBLEM, METHOD, PASSWORD, DAY } from './helpers.js';

const SHARE = { steps: 'Ask for a written review.', say: '', prepare: '', deadline: '' };

test('SHARE: a visitor method waits for review, then appears', () => {
  const s = site();
  const admin = withPage(s);
  assert.match(s.browser().get('/p/1').body, /href="\/p\/1\/share"/);
  assert.equal(s.browser().post('/p/1/share', SHARE).status, 200);
  assert.doesNotMatch(s.browser().get('/p/1').body, /written review/);
  assert.match(admin.get('/admin').body, /\/admin\/edit\/method\/2/);
  assert.equal(admin.publish('/admin/edit/method/2', { label: '', ...SHARE }).status, 303);
  assert.match(s.browser().get('/p/1').body, /written review/);
});

test('SHARE: private details, insults, empty steps and unknown problems are refused', () => {
  const s = site();
  withPage(s);
  const b = s.browser();
  assert.equal(b.post('/p/1/share', { ...SHARE, steps: 'Call Ahmed on 0501234567' }).status, 400);
  assert.equal(b.post('/p/1/share', { ...SHARE, steps: 'Tell those thieves to refund you' }).status, 400);
  assert.equal(b.post('/p/1/share', { ...SHARE, steps: '' }).status, 400);
  assert.equal(b.post('/p/99/share', SHARE).status, 404);
  assert.equal(s.count('methods'), 1);
});

test('LIMIT: identical copies are stored once', () => {
  const s = site();
  withPage(s);
  for (let i = 0; i < 4; i++) s.browser().post('/p/1/share', SHARE);
  assert.equal(s.count('methods'), 2);
  for (let i = 0; i < 4; i++) s.browser().post('/problems', { text: 'a charge', agreed: 'yes', ...PROBLEM, title: 'Another one' });
  assert.equal(s.count('problems'), 2);
});

test('LIMIT: one computer can send only so much in an hour, even with new cookies', () => {
  const s = site();
  withPage(s);
  const send = (i) => s.browser('203.0.113.9').post('/p/1/share', { ...SHARE, steps: `Way number ${i}.` }).status;
  for (let i = 0; i < LIMITS.send.perHour; i++) assert.equal(send(i), 200);
  assert.equal(send(98), 429);
  assert.equal(s.browser().post('/p/1/share', { ...SHARE, steps: 'From someone else.' }).status, 200);
  s.clock.time += 61 * 60000;
  assert.equal(send(99), 200);
});

test('LIMIT: clearing cookies cannot fake a sudden rise', () => {
  const s = site();
  withPage(s);
  s.clock.time += 70 * DAY;
  for (let i = 0; i < 20; i++) s.browser('203.0.113.9').post('/report', { problem: 1 });
  assert.equal(s.count('reports'), LIMITS.report.sameItemPerDay);
  assert.equal(s.count('alerts'), 0);
});

test('LIMIT: repeated tries and results for one method are held back', () => {
  const s = site();
  withPage(s);
  const statuses = Array.from({ length: 5 }, () => s.browser('203.0.113.9').post('/try', { method: 1 }).status);
  assert.deepEqual(statuses, [303, 303, 303, 429, 429]);
});

test('LIMIT: wrong passwords from a stranger do not lock the admin out', () => {
  const s = site();
  const stranger = s.browser('203.0.113.9');
  for (let i = 0; i < 6; i++) stranger.post('/admin/login', { password: 'nope' });
  assert.equal(stranger.post('/admin/login', { password: PASSWORD }).status, 429);
  assert.equal(s.browser().post('/admin/login', { password: PASSWORD }).status, 303);
});

test('UNPUBLISH: hidden from everyone, nothing lost, and it can come back', () => {
  const s = site();
  const admin = withPage(s);
  s.browser().post('/try', { method: 1 });
  const hide = (kind, hidden) => admin.post(`/admin/hide/${kind}/1`, { csrf: admin.csrf, hidden });
  assert.equal(s.browser().post('/admin/hide/problem/1', { hidden: 1 }).status, 403);

  hide('method', 1);
  assert.doesNotMatch(s.browser().get('/p/1').body, /order record/);
  assert.equal(s.browser().post('/try', { method: 1 }).status, 404);
  hide('method', 0);
  assert.match(s.browser().get('/p/1').body, /order record/);

  hide('problem', 1);
  assert.equal(s.browser().get('/p/1').status, 404);
  assert.doesNotMatch(s.browser().get('/').body, /roaming without/);
  assert.match(admin.get('/admin').body, /you unpublished it/);
  assert.equal(s.count('attempts'), 1);
  assert.equal(admin.publish('/admin/edit/problem/1', PROBLEM).status, 303);
  assert.equal(s.browser().get('/p/1').status, 200);
});

const ADDRESSES = [
  { text: 'Deliver to Flat 1204, Marina Heights, please.', hide: ['1204', 'Marina Heights'], keep: ['Deliver to'] },
  { text: 'I live in villa 23 on Al Wasl Road and was billed AED 300.', hide: ['villa 23', 'Wasl Road'], keep: ['AED 300'] },
  { text: 'Apt 5B, Sunrise Tower. P.O. Box 12345.', hide: ['5B', 'Sunrise Tower', '12345'], keep: [] },
  { text: 'العنوان: شقة 12 برج النخيل، شارع الوحدة', hide: ['12', 'النخيل', 'الوحدة'], keep: ['العنوان'] },
  { text: 'They charged a flat 200 AED fee for the building work.', hide: [], keep: ['flat 200 AED', 'building work'] },
];

test('ADDRESSES: flats, villas, buildings, streets and boxes are removed', () => {
  for (const sample of ADDRESSES) {
    const { text } = clean(sample.text, t.tokens);
    for (const secret of sample.hide) assert.ok(!text.includes(secret), `"${secret}" survived in: ${text}`);
    for (const fact of sample.keep) assert.ok(text.includes(fact), `"${fact}" was lost in: ${text}`);
    assert.deepEqual(clean(text, t.tokens).found, []);
  }
});

test('HOSTING: without the setting only this laptop is answered', () => {
  const s = site();
  assert.equal(s.browser().get('/', { host: 'methods.example' }).status, 403);
});

test('HOSTING: with it, the public address works with secure cookies and real visitor addresses', () => {
  const s = site(':memory:', { origin: 'https://methods.example' });
  withPage(s);
  const headers = (address) => ({ host: 'methods.example', origin: 'https://methods.example', 'x-forwarded-for': `1.2.3.4, ${address}` });
  const tried = s.browser('127.0.0.1').post('/try', { method: 1 }, headers('198.51.100.1'));
  assert.equal(tried.status, 303);
  assert.match(tried.cookie, /; Secure/);
  // Everyone arrives from the proxy, so the limit must follow the forwarded address.
  for (let i = 0; i < 3; i++) s.browser('127.0.0.1').post('/try', { method: 1 }, headers('198.51.100.2'));
  assert.equal(s.browser('127.0.0.1').post('/try', { method: 1 }, headers('198.51.100.2')).status, 429);
  assert.equal(s.browser('127.0.0.1').post('/try', { method: 1 }, headers('198.51.100.3')).status, 303);
  assert.equal(s.browser().post('/try', { method: 1 }, { ...headers('198.51.100.4'), origin: 'http://methods.example' }).status, 403);
});

test('FILES: every font in the stylesheet is served by this site', () => {
  const s = site();
  const css = s.browser().get('/style.css').body;
  const urls = [...css.matchAll(/url\("([^"]+)"\)/g)].map((m) => m[1]);
  assert.equal(urls.length, 6);
  for (const url of urls) {
    assert.match(url, /^\/fonts\//);
    assert.equal(s.browser().get(url).status, 200, url);
  }
  assert.doesNotMatch(css, /https?:\/\//);
});
