// "My case" runs in the browser. Here the real browser files run with a pretend browser that records everything sent.
// The person and every number are TEST DATA.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { site, withPage } from './helpers.js';
import t from '../src/text/en.js';
import { parseSteps, nextStep, firstStep, methodName } from '../src/steps.js';

// Addresses such as /store.js mean files of this site.
const FILES = { '/steps.js': '../src/steps.js', '/text/en.js': '../src/text/en.js' };
registerHooks({ resolve: (name, context, next) => (name.startsWith('/') && name.endsWith('.js')
  ? { url: new URL(FILES[name] ?? `../public${name}`, import.meta.url).href, shortCircuit: true } : next(name, context)) });

const box = () => { const m = new Map(); return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) }; };
const PRIVATE = ['Omar', 'Testwala', '7719', '3380', '0501234567', 'omar.test', '180.86'];
const BILL = 'Dear Omar Testwala,\nAccount number: 7719 3380 42\nCall 0501234567 or omar.test@example.com\nRoaming package charge AED 180.86\nTotal due AED 180.86';

test('PRIVACY: starting a case fills it on the device, and no private detail reaches the server', async () => {
  const s = site();
  withPage(s);
  const visitor = s.browser();
  const sent = [];
  globalThis.localStorage = box();
  globalThis.sessionStorage = box();
  const listeners = {};
  const caseData = JSON.parse(visitor.get('/p/1').body.match(/data-case="([^"]+)"/)[1].replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&'));
  const form = { dataset: { case: JSON.stringify(caseData) }, querySelector: () => ({}), addEventListener: (name, fn) => { listeners[name] = fn; } };
  globalThis.document = { querySelectorAll: () => [form], querySelector: () => null };
  globalThis.location = { hash: '', href: '' };
  globalThis.fetch = async (url, { body }) => {
    sent.push(`${url} ${body}`);
    const res = visitor.post(url, [...body]);
    return { ok: res.status === 200, json: async () => JSON.parse(res.body) };
  };

  const { cleanHere, allCases } = await import('/store.js');
  const cleaned = cleanHere(BILL).text; // what the person agrees to send
  for (const secret of PRIVATE.slice(0, -1)) assert.ok(!cleaned.includes(secret), secret);
  cleanHere(cleaned, false); // checking it again must not lose the details

  await import('/start-case.js');
  await listeners.submit({ preventDefault() {} });

  const [kept] = allCases();
  assert.deepEqual(kept.details, { name: 'Omar Testwala', account: '7719 3380 42', amount: kept.details.amount });
  assert.match(kept.details.amount, /180\.86/);
  assert.match(location.href, /^\/case#[0-9a-f]{16}$/);
  assert.equal(sent.length, 1);
  assert.equal(sent[0], '/try method=1&case=yes');
  const stored = JSON.stringify(['attempts', 'reports', 'audit_log', 'problems', 'methods'].map((table) => s.db.all(`SELECT * FROM ${table}`)));
  for (const secret of PRIVATE) assert.ok(!sent.join().includes(secret) && !stored.includes(secret), secret);
});

test('PRIVACY: only four browser files can talk to the server, and the case page is not one of them', () => {
  const talks = readdirSync(new URL('../public/', import.meta.url)).filter((f) => f.endsWith('.js'))
    .filter((f) => /\bfetch\(|XMLHttpRequest|sendBeacon|WebSocket|EventSource/.test(readFileSync(new URL(`../public/${f}`, import.meta.url), 'utf8')));
  assert.deepEqual(talks.sort(), ['search.js', 'send-result.js', 'start-case.js', 'sw.js']);
  const body = site().browser().get('/case').body;
  assert.doesNotMatch(body, /<form/);
});

test('SHARE FROM AN APP: if the browser did not keep it, the server looks at nothing and stores nothing', () => {
  const s = site();
  const before = s.count('audit_log');
  const res = s.browser().post('/share-in', { text: 'Omar Testwala 0501234567' }, { origin: 'null' });
  assert.equal(res.status, 303);
  assert.equal(res.location, '/start?share=retry');
  assert.equal(s.count('audit_log'), before);
});

test('CLOCK: late only after the day named, and not when solved', async () => {
  const { isLate, day, addDays } = await import('/store.js');
  assert.equal(addDays('2026-12-25', 14), '2027-01-08');
  assert.equal(addDays('2028-02-28', 1), '2028-02-29');
  assert.equal(isLate({ due: day() }), false);
  assert.equal(isLate({ due: addDays(day(), -1) }), true);
  assert.equal(isLate({ due: addDays(day(), -1), solved: day() }), false);
  assert.equal(isLate({ due: null }), false);
});

test('STEPS: marks are read, never shown, and "check" steps do not wait for the clock', () => {
  const steps = parseSteps('Keep the bill. [check]\nWrite to them. [wait 14 days] [write]\nRead this too. [check]\nGo to the office.');
  assert.deepEqual(steps.map((x) => x.text), ['Keep the bill.', 'Write to them.', 'Read this too.', 'Go to the office.']);
  assert.equal(steps[1].wait, 14);
  assert.equal(firstStep(steps, true), 1);
  assert.equal(nextStep(steps, 1), 3);
  assert.equal(nextStep(steps, 3), steps.length);
  assert.equal(firstStep(parseSteps('Go to the office.'), true), -1); // the person writes to the business first
  assert.equal(methodName({ name: '', steps: 'Ask in writing. [wait 5 days]' }), 'Ask in writing');
});

test('MESSAGE: the next step is written from the person, not to them', () => {
  assert.match(t.case.write.next('Apply to TDRA with your UAE Pass.'), /Apply to TDRA with my UAE Pass\.$/);
});
