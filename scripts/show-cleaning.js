// Prints each TEST DATA message before and after cleaning, so you can check by eye.
import { clean } from '../public/clean.js';
import t from '../src/text/en.js';
import samples from '../tests/samples.js';

samples.forEach((sample, i) => {
  console.log(`\n${i + 1}. BEFORE: ${sample.text.replace(/\n/g, ' / ')}`);
  console.log(`   AFTER:  ${clean(sample.text, t.tokens).text.replace(/\n/g, ' / ')}`);
});
