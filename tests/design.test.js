// The simple layout: one question on the home page, everything else one tap away.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { site, withPage } from './helpers.js';

test('SEARCH: one box on its own page, every tool named for screen readers, and the full list one tap away', () => {
  const s = site();
  withPage(s);
  const v = s.browser();
  const search = v.get('/search').body;
  assert.equal([...search.matchAll(/<textarea/g)].length, 1);
  assert.match(search, /<label for="ask"/);
  for (const [tag] of search.matchAll(/<(?:a|button)[^>]*class="round[^>]*>/g)) assert.match(tag, /aria-label="[^"]+"/);
  assert.match(search, /href="\/problems"/);
  assert.match(v.get('/problems').body, /href="\/p\/1"/);
  assert.match(v.get('/problems?service=mobile').body, /href="\/p\/1"/);
  assert.doesNotMatch(v.get('/problems?service=bank').body, /href="\/p\/1"/);
  assert.equal(v.get('/problems?service=constructor').status, 200);
});

const css = (name) => readFileSync(new URL(`../public/${name}.css`, import.meta.url), 'utf8');

test('LOOK: no gradients', () => {
  assert.doesNotMatch(css('style') + css('motion'), /gradient\(/);
});

test('MOTION: none without permission, none that loops, and the admin pages do not load it', () => {
  const s = site();
  withPage(s);
  const v = s.browser();
  assert.doesNotMatch(css('style') + css('motion'), /infinite/);
  // Outside the reduced-motion query there are only the named keyframes, which do nothing by themselves.
  const outside = css('motion').slice(css('motion').indexOf('@keyframes')).replace(/@keyframes \w+ \{.*\}\n/g, '');
  assert.equal(outside.trim(), '');
  assert.match(css('motion'), /^\/\*[\s\S]*?\*\/\n@media \(prefers-reduced-motion: no-preference\) \{/);
  assert.match(v.get('/').body, /motion\.css/);
  assert.match(v.get('/').body, /<script type="module" src="\/app\.js" blocking="render">/);
  assert.doesNotMatch(s.admin().get('/admin').body, /motion\.css/);
  assert.match(v.get('/').body, /<body class="opening">/);
  assert.doesNotMatch(v.get('/', { referer: 'http://127.0.0.1:3103/problems' }).body, /class="opening"/);
});
