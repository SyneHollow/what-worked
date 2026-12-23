// Every problem and message here is TEST DATA.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { findMatches } from '../src/match.js';

const problems = [
  { id: 1, text: 'TEST roaming charge on mobile bill without travelling. Roaming package you did not order. Mobile provider' },
  { id: 2, text: 'TEST security deposit not returned after moving out. Landlord keeps the deposit. Landlord or property agent' },
  { id: 3, text: 'TEST parcel marked delivered but never arrived. Delivery service' },
  { id: 4, text: 'TEST رسوم تجوال على فاتورة الجوال بدون سفر. مزود الجوال' },
];
const ids = (query) => findMatches(query, problems).map((p) => p.id);

test('TEST DATA: a bill message finds the roaming problem', () => {
  assert.equal(ids('My mobile bill shows a roaming package charge but I did not travel')[0], 1);
});

test('TEST DATA: a different wording finds the deposit problem', () => {
  assert.equal(ids('I moved out and the landlord has not returned my deposit')[0], 2);
});

test('TEST DATA: Arabic finds the Arabic page', () => {
  assert.equal(ids('ظهرت رسوم التجوال في فاتورة الجوال')[0], 4);
});

test('TEST DATA: an unrelated message matches nothing', () => {
  assert.deepEqual(ids('My school bus is always late in the morning'), []);
});

test('TEST DATA: one shared word is not enough', () => {
  assert.deepEqual(ids('bill'), []);
});
