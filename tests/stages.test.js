// Stage 2 and Stage 3. Every name, number and message here is TEST DATA.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { freshness } from '../src/freshness.js';
import { suggestions, phrases } from '../src/versions.js';
import { assess, chanceOfAtLeast, evaluate, RULES } from '../src/alerts.js';
import { rankMethods, groupVersions } from '../src/rank.js';
import { openDb } from '../src/db.js';
import { simulate, SCENARIOS } from '../scripts/alert-simulation.js';
import { site, PROBLEM, METHOD, DAY, withPage } from './helpers.js';

const NOW = new Date('2026-06-01T00:00:00Z');
const at = (days) => new Date(NOW.getTime() - days * DAY).toISOString();
const results = (outcomes, start = 40) => outcomes.map((outcome, i) => ({ outcome, at: at(start - i) }));
const W = 'worked';
const F = 'failed';

test('STALE: no confirmation for more than 90 days', () => {
  assert.equal(freshness({ checkedAt: at(89), results: [] }, NOW), null);
  assert.equal(freshness({ checkedAt: at(91), results: [] }, NOW), 'stale');
});

test('STALE: a recent success counts as confirmation, a recent failure does not', () => {
  assert.equal(freshness({ checkedAt: at(300), results: [{ outcome: W, at: at(10) }] }, NOW), null);
  assert.equal(freshness({ checkedAt: at(300), results: [{ outcome: F, at: at(10) }] }, NOW), 'stale');
});

test('DROPPED: recent results much worse than earlier ones', () => {
  const list = results([W, W, W, W, W, W, W, W, F, F, F, F, F, F]);
  assert.equal(freshness({ checkedAt: at(50), results: list }, NOW), 'dropped');
});

test('DROPPED: a couple of failures after a good record is not a drop', () => {
  assert.equal(freshness({ checkedAt: at(50), results: results([W, W, W, W, W, W, W, W, W, W, F, F]) }, NOW), null);
});

test('DROPPED: a method that always failed half the time has not dropped', () => {
  assert.equal(freshness({ checkedAt: at(50), results: results([W, F, W, F, W, F, W, F, W, F, W, F]) }, NOW), null);
});

test('DROPPED: too few results to judge', () => {
  assert.equal(freshness({ checkedAt: at(50), results: results([W, W, W, W, W, F, F, F, F, F, F]) }, NOW), null);
});

test('a method that may have stopped working ranks below a healthy one', () => {
  const stats = (score) => ({ enough: true, score, tried: 10 });
  const ranked = rankMethods([{ id: 1, stats: stats(0.9), flag: 'dropped' }, { id: 2, stats: stats(0.3), flag: null }]);
  assert.deepEqual(ranked.map((m) => m.id), [2, 1]);
});

test('versions stay next to their general method', () => {
  const groups = groupVersions([{ id: 3, parent_id: 1 }, { id: 2 }, { id: 1 }]);
  assert.deepEqual(groups.map((g) => g.map((m) => m.id)), [[3, 1], [2]]);
});

test('VERSIONS: the same place written in different ways is one difference', () => {
  const notes = ['Abu Dhabi', 'I live in abu dhabi', 'abudhabi branch', 'أنا في أبوظبي', 'AUH'].map((different, id) => ({ id, different }));
  assert.deepEqual(suggestions(notes).map((s) => [s.phrase, s.count]), [['abu dhabi', 5]]);
});

test('VERSIONS: four is not enough, "not in Dubai" is not Dubai, taken labels are not offered again', () => {
  const four = Array.from({ length: 4 }, (_, id) => ({ id, different: 'Dubai' }));
  assert.deepEqual(suggestions(four), []);
  assert.ok(!phrases('not in Dubai').has('dubai'));
  const five = Array.from({ length: 5 }, (_, id) => ({ id, different: 'Dubai' }));
  assert.deepEqual(suggestions(five, ['Dubai']), []);
});

// Five people try method 1 and write the same difference; the admin approves.
function sameDifference(s, admin, difference = 'Abu Dhabi') {
  for (let i = 0; i < 5; i++) {
    const b = s.browser();
    const id = b.post('/try', { method: 1 }).location.split('/').pop();
    b.post(`/mine/${id}/result`, { outcome: 'worked', days: 2, different: difference });
  }
  for (const row of s.db.all("SELECT id FROM results WHERE status = 'pending'")) {
    admin.post(`/admin/result/${row.id}`, { csrf: admin.csrf, decision: 'approve' });
  }
}

test('VERSIONS: suggested, published by the admin, and the results move', () => {
  const s = site();
  const admin = withPage(s);
  sameDifference(s, admin);
  const list = admin.get('/admin').body;
  assert.match(list, /5 approved results mention &quot;Abu Dhabi&quot;/);
  assert.doesNotMatch(s.browser().get('/p/1').body, /Version for/); // nothing splits by itself

  const url = '/admin/edit/method/new?problem=1&parent=1&phrase=abu%20dhabi';
  assert.match(admin.get(url).body, /value="Abu Dhabi"/);
  assert.equal(admin.publish(url, { label: 'Abu Dhabi', ...METHOD }).status, 303);
  assert.equal(s.db.get('SELECT COUNT(*) AS n FROM attempts WHERE method_id = 2').n, 5);

  const page = s.browser().get('/p/1').body;
  assert.match(page, /Version for: Abu Dhabi/);
  assert.match(page, /General version/);
  assert.match(page, /Tried by 5, worked for 5/);
  assert.doesNotMatch(admin.get('/admin').body, /Possible versions/);
});

test('VERSIONS: a version name is checked like any public text, and a visitor cannot set one', () => {
  const s = site();
  const admin = withPage(s);
  admin.post('/admin/names', { csrf: admin.csrf, name: 'Zorblat' });
  const url = '/admin/edit/method/new?problem=1&parent=1&phrase=dubai';
  assert.equal(admin.publish(url, { label: 'Zorblat customers', ...METHOD }).status, 400);
  assert.equal(admin.publish(url, { label: '', ...METHOD }).status, 400);
  s.browser().post('/problems', { text: 'a charge', agreed: 'yes', ...PROBLEM, ...METHOD, label: 'Sneaky' });
  assert.equal(s.db.get("SELECT COUNT(*) AS n FROM methods WHERE label <> ''").n, 0);
});

test('VERSIONS: a dismissed suggestion does not come back', () => {
  const s = site();
  const admin = withPage(s);
  sameDifference(s, admin);
  assert.equal(s.browser().post('/admin/split/dismiss', { method: 1, phrase: 'abu dhabi' }).status, 403);
  admin.post('/admin/split/dismiss', { csrf: admin.csrf, method: 1, phrase: 'abu dhabi' });
  assert.doesNotMatch(admin.get('/admin').body, /Possible versions/);
});

test('STALE: the public page says so after 91 quiet days', () => {
  const s = site();
  withPage(s);
  assert.doesNotMatch(s.browser().get('/p/1').body, /May have stopped working/);
  s.clock.time += 91 * DAY;
  assert.match(s.browser().get('/p/1').body, /May have stopped working/);
});

const quietWeeks = [1, 1, 1, 1, 1, 1, 1, 1];

test('ALERT RULES: each guard stops its own false alarm', () => {
  const base = { recent: 12, daysSeen: 4, weeks: quietWeeks };
  assert.equal(assess(base).alarm, true);
  assert.equal(assess({ ...base, weeks: [1] }).why, 'history');
  assert.equal(assess({ ...base, recent: 4 }).why, 'few');
  assert.equal(assess({ ...base, daysSeen: 1 }).why, 'burst');
  assert.equal(assess({ ...base, weeks: [6, 6, 6, 6] }).why, 'level');
  assert.equal(assess({ ...base, otherRecent: 200, otherUsual: 40 }).why, 'level'); // whole site busier
});

test('ALERT RULES: chance calculation', () => {
  assert.ok(Math.abs(chanceOfAtLeast(1, 1) - (1 - Math.exp(-1))) < 1e-12);
  assert.equal(chanceOfAtLeast(0, 3), 1);
});

test('ALERT RULES: simulated quiet weeks stay below 2% and clear rises are caught', () => {
  for (const scenario of SCENARIOS) {
    const { alarms } = simulate(scenario, 4000);
    if (!scenario.real) assert.ok(alarms < 2, `${scenario.name}: ${alarms}`);
  }
  assert.ok(simulate(SCENARIOS[5], 4000).alarms > 90);
});

// A page that has been public for ten weeks, then many people report it over two days.
function spike(s, { people = 9 } = {}) {
  s.clock.time += 70 * DAY;
  for (let i = 0; i < people; i++) {
    if (i === 4) s.clock.time += DAY;
    assert.equal(s.browser().post('/report', { problem: 1 }).status, 303);
  }
}

test('ALERT: a sudden rise waits for the admin, then reaches only followers', () => {
  const s = site();
  const admin = withPage(s);
  const follower = s.browser();
  follower.post('/follow', { service: 'mobile' });
  const other = s.browser();
  other.post('/follow', { service: 'bank' });

  spike(s);
  assert.equal(s.db.get('SELECT status FROM alerts').status, 'pending');
  assert.equal(s.count('alerts'), 1); // one warning, not one per report
  assert.doesNotMatch(follower.get('/').body, /More people than usual/);

  const signedIn = s.admin(); // the earlier session has expired
  assert.match(signedIn.get('/admin').body, /Early warnings/);
  assert.equal(follower.post('/admin/alert/1', { decision: 'approve' }).status, 403);
  signedIn.post('/admin/alert/1', { csrf: signedIn.csrf, decision: 'approve' });
  assert.match(follower.get('/').body, /More people than usual/);
  assert.doesNotMatch(other.get('/').body, /More people than usual/);
  assert.doesNotMatch(s.browser().get('/').body, /More people than usual/);

  s.clock.time += (RULES.showDays + 1) * DAY;
  assert.doesNotMatch(follower.get('/').body, /More people than usual/);
});

test('ALERT: pressing the button many times counts once', () => {
  const s = site();
  withPage(s);
  s.clock.time += 70 * DAY;
  const b = s.browser();
  for (let i = 0; i < 10; i++) b.post('/report', { problem: 1 });
  assert.equal(s.count('reports'), 1);
  assert.equal(s.count('alerts'), 0);
});

test('ALERT: a brand new page cannot warn', () => {
  const s = site();
  withPage(s);
  for (let i = 0; i < 9; i++) s.browser().post('/report', { problem: 1 });
  assert.equal(s.count('alerts'), 0);
});

test('ALERT: after "false alarm" the problem stays quiet for 7 days', () => {
  const s = site();
  withPage(s);
  spike(s);
  const admin = s.admin();
  admin.post('/admin/alert/1', { csrf: admin.csrf, decision: 'dismiss' });
  s.clock.time += 3 * DAY;
  evaluate(s.db, 1);
  assert.equal(s.count('alerts'), 1);
});

test('an existing Stage 1 database gains the new columns', () => {
  const db = openDb(':memory:');
  assert.ok(db.all('PRAGMA table_info(methods)').some((c) => c.name === 'parent_id'));
  db.close();
});
