// Shared by the whole-site tests. The site is called directly, so no port is opened.
import assert from 'node:assert/strict';
import { openDb } from '../src/db.js';
import { createApp } from '../src/app.js';
import { hashPassword } from '../src/routes/admin.js';

const HOST = '127.0.0.1:3103';
export const PASSWORD = 'test-password-only';
export const DAY = 86400000;

const decode = (s) => s.replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');

export function site(path = ':memory:', options = {}) {
  const clock = { time: Date.parse('2026-01-01T00:00:00Z') };
  const db = openDb(path, () => new Date(clock.time));
  db.setMeta('admin_password', hashPassword(PASSWORD));
  const handle = createApp(db, options);
  let computers = 0;

  // A browser keeps its own cookies.
  function browser(ip = `10.0.0.${++computers}`) {
    const jar = {};
    const send = (method, url, form, headers = {}) => {
      // Real browsers send CR LF for line breaks.
      const body = form ? new URLSearchParams(form.map(([k, v]) => [k, String(v).replace(/\n/g, '\r\n')])).toString() : '';
      const res = handle({
        method, url, body, ip,
        headers: { host: HOST, origin: `http://${HOST}`, cookie: Object.entries(jar).map(([k, v]) => `${k}=${v}`).join('; '), ...headers },
      });
      const finish = (r) => {
        const raw = r.headers['set-cookie'];
        const cookie = raw?.split(';')[0].split('=');
        if (cookie) jar[cookie[0]] = cookie[1];
        return { status: r.status, location: r.headers.location, cookie: raw, body: String(r.body) };
      };
      return res instanceof Promise ? res.then(finish) : finish(res); // a promise only when searching by meaning
    };
    return {
      get: (url, headers) => send('GET', url, null, headers),
      post: (url, data = {}, headers) => send('POST', url, Array.isArray(data) ? data : Object.entries(data), headers),
    };
  }

  function admin() {
    const b = browser();
    assert.equal(b.post('/admin/login', { password: PASSWORD }).status, 303);
    b.csrf = db.get('SELECT csrf FROM admin_sessions ORDER BY rowid DESC LIMIT 1').csrf;
    // Open the editor, then publish exactly as a person would: tick what is shown.
    b.publish = (url, values, { tick = true, confirm = true } = {}) => {
      const shown = b.post(url, { csrf: b.csrf, action: 'check', ...values }).body;
      const seen = shown.match(/name="seen" value="([0-9a-f]+)"/)[1];
      const acks = [...shown.matchAll(/name="ack" value="([^"]*)"/g)].map((m) => ['ack', decode(m[1])]);
      return b.post(url, [
        ['csrf', b.csrf], ['action', 'publish'], ['seen', seen], ...Object.entries(values),
        ...(tick ? acks : []), ...(confirm ? [['confirmed', 'yes']] : []),
      ]);
    };
    return b;
  }

  return { db, clock, browser, admin, ready: handle.ready, count: (table) => db.get(`SELECT COUNT(*) AS n FROM ${table}`).n };
}

export const PROBLEM = { service: 'mobile', title: 'Charged for roaming without travelling', recognise: 'Your mobile bill shows a roaming package charge but you did not travel.' };
export const METHOD = { steps: 'Ask for the order record.\nAsk for the charge to be reversed.', say: 'I did not order this package.', prepare: 'The bill', deadline: '' };

export function withPage(s) {
  const admin = s.admin();
  assert.equal(admin.publish('/admin/edit/problem/new', PROBLEM).status, 303);
  assert.equal(admin.publish('/admin/edit/method/new?problem=1', METHOD).status, 303);
  return admin;
}
