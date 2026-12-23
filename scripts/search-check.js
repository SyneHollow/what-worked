// Runs the frozen search test: 40 English and 20 Arabic descriptions and 20 unrelated messages, written by someone
// who had not seen the problem pages. Uses the real model and the drafted official routes.
// Never change the frozen files to make this pass. frozen-1 was the first set: it failed on unrelated messages (17 of 20),
// the settings were then made stricter on a separate practice set, and frozen-2 was written fresh to check them once.
// To run the first set again: node scripts/search-check.js 1
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { loadMeaning } from '../src/meaning.js';
import { readDrafts } from '../src/official.js';
import { createSearch, problemText } from '../src/search.js';
import t from '../src/text/en.js';

const set = `frozen-${process.argv[2] === '1' ? 1 : 2}`;
const file = (name) => readFileSync(new URL(`../tests/search/${name}`, import.meta.url));
if (createHash('sha256').update(file(`${set}.json`)).digest('hex') !== file(`${set}.sha256`).toString().trim()) {
  console.error(`tests/search/${set}.json has been changed. The result would mean nothing.`);
  process.exit(1);
}
const frozen = JSON.parse(file(`${set}.json`));

// Topic T1 is the first drafted route, T2 the second, and so on.
const problems = readDrafts().problems.map((p, i) => ({
  ...p, id: i + 1, emirates: p.emirates.join(','), phrases: p.phrases.join('\n'),
})).map((p) => ({ ...p, text: problemText(p, t.services[p.service]) }));

const check = async (search) => {
  const found = async (rows) => {
    const missed = [];
    for (const { topic, text } of rows) {
      const shown = await search(text, problems);
      if (!shown.some((p) => p.id === Number(topic.slice(1)))) missed.push(`${topic}: ${text}\n      shown: ${shown.map((p) => p.title).join(' | ') || 'nothing'}`);
    }
    return missed;
  };
  const english = await found(frozen.english);
  const arabic = await found(frozen.arabic);
  const loud = [];
  for (const text of frozen.unrelated) {
    const shown = await search(text, problems);
    if (shown.length) loud.push(`${text}\n      shown: ${shown.map((p) => p.title).join(' | ')}`);
  }
  return { english, arabic, loud };
};

const meaning = await loadMeaning();
if (!meaning) process.exit(1);
const pct = (missed, all) => `${all.length - missed.length} of ${all.length} (${Math.round(100 * (all.length - missed.length) / all.length)}%)`;
for (const [name, search] of [['Words only', createSearch(null)], ['Meaning and words', createSearch(meaning)]]) {
  const { english, arabic, loud } = await check(search);
  const all = [...frozen.english, ...frozen.arabic];
  console.log(`\n${name}\n  Right problem shown: ${pct([...english, ...arabic], all)}. English ${pct(english, frozen.english)}, Arabic ${pct(arabic, frozen.arabic)}`);
  console.log(`  Unrelated, nothing shown: ${pct(loud, frozen.unrelated)}`);
  if (name !== 'Words only') {
    for (const line of [...english, ...arabic]) console.log(`  missed ${line}`);
    for (const line of loud) console.log(`  wrongly answered ${line}`);
    process.exitCode = (english.length + arabic.length) / all.length <= 0.15 && loud.length / frozen.unrelated.length <= 0.1 ? 0 : 1;
  }
}
// The model can keep the program open after the last line.
process.exit();
