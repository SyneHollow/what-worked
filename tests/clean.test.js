// TEST DATA only.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { clean } from '../public/clean.js';
import t from '../src/text/en.js';
import samples from './samples.js';

test('TEST DATA: there are 23 sample messages', () => assert.equal(samples.length, 23));

samples.forEach((sample, i) => {
  test(`TEST DATA: message ${i + 1} loses its private details and keeps the rest`, () => {
    const { text } = clean(sample.text, t.tokens);
    for (const secret of sample.hide) assert.ok(!text.includes(secret), `"${secret}" survived in: ${text}`);
    for (const fact of sample.keep) assert.ok(text.includes(fact), `"${fact}" was lost in: ${text}`);
    // The server runs the cleaner again, so cleaned text must pass untouched.
    assert.deepEqual(clean(text, t.tokens).found, [], `second pass changed: ${text}`);
  });
});
