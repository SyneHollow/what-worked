// Every number in this file is TEST DATA, made up to check the arithmetic.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { carefulScore, summarise, rankMethods, MIN_RESULTS } from '../src/rank.js';

const results = (worked, partly, failed, days = 4) => [
  ...Array.from({ length: worked }, () => ({ outcome: 'worked', days })),
  ...Array.from({ length: partly }, () => ({ outcome: 'partly', days })),
  ...Array.from({ length: failed }, () => ({ outcome: 'failed', days: null })),
];
const method = (id, ...counts) => ({ id, stats: summarise(results(...counts)) });
const order = (methods) => rankMethods(methods).map((m) => m.id);
const rounded = (x) => Math.round(x * 100);

test('TEST DATA: careful score matches the two rows in the plan', () => {
  assert.equal(rounded(carefulScore(3, 3)), 44);
  assert.equal(rounded(carefulScore(22, 31)), 53);
});

test('TEST DATA: no results scores zero and everything failed stays at zero', () => {
  assert.equal(carefulScore(0, 0), 0);
  assert.ok(Math.abs(carefulScore(0, 20)) < 1e-9);
});

test('TEST DATA: the same share is trusted more when more people tried', () => {
  assert.ok(carefulScore(50, 100) > carefulScore(5, 10));
  assert.ok(carefulScore(100, 100) > carefulScore(5, 5));
});

test('TEST DATA: partly counts as half', () => {
  assert.equal(summarise(results(0, 10, 0)).score, carefulScore(5, 10));
});

test('TEST DATA: fewer than 5 results is not enough', () => {
  assert.equal(MIN_RESULTS, 5);
  assert.equal(summarise(results(4, 0, 0)).enough, false);
  assert.equal(summarise(results(5, 0, 0)).enough, true);
});

test('TEST DATA: usual days is the middle value among those it worked for', () => {
  const stats = summarise([
    { outcome: 'worked', days: 2 }, { outcome: 'worked', days: 4 }, { outcome: 'worked', days: 90 },
    { outcome: 'partly', days: 50 }, { outcome: 'failed', days: null },
  ]);
  assert.equal(stats.days, 4);
  assert.equal(summarise(results(0, 0, 6)).days, null);
});

test('TEST DATA: a long record beats a short perfect one', () => {
  assert.deepEqual(order([method(1, 5, 0, 0), method(2, 90, 0, 10)]), [2, 1]);
});

test('TEST DATA: methods with too few results sit below, in the order added', () => {
  assert.deepEqual(order([method(1, 1, 0, 0), method(2, 4, 0, 0), method(3, 1, 0, 5)]), [3, 1, 2]);
});

test('TEST DATA: equal records keep the older method first', () => {
  assert.deepEqual(order([method(8, 6, 0, 2), method(3, 6, 0, 2)]), [3, 8]);
});
