// How often does the early warning fire when it should not? Made-up TEST DATA only.
import { fileURLToPath } from 'node:url';
import { assess, RULES } from '../src/alerts.js';

// A fixed starting number, so every run gives the same answer.
function random(seed) {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let x = Math.imul(a ^ (a >>> 15), 1 | a);
    x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x;
    return ((x ^ (x >>> 14)) >>> 0) / 4294967296;
  };
}

function poisson(mean, next) {
  let n = 0;
  for (let t = -Math.log(1 - next()); t < mean; t -= Math.log(1 - next())) n++;
  return n;
}

export const SCENARIOS = [
  { name: 'Quiet problem, about 1 report a fortnight', usual: 0.5, now: 0.5, real: false },
  { name: 'Ordinary problem, about 3 a week', usual: 3, now: 3, real: false },
  { name: 'Busy problem, about 20 a week', usual: 20, now: 20, real: false },
  { name: 'Whole site 4 times busier, this problem too', usual: 3, now: 12, real: false, siteGrowth: 4 },
  { name: '8 reports all on one day (for example one shared post)', usual: 0.5, now: 8, real: false, oneDay: true },
  { name: 'Real rise from 2 a week to 15', usual: 2, now: 15, real: true },
  { name: 'Real rise from almost nothing to 10', usual: 0.3, now: 10, real: true },
  { name: 'Smaller real rise from 3 a week to 9', usual: 3, now: 9, real: true },
];

export function simulate(scenario, trials = 20000, seed = 1) {
  const next = random(seed);
  let alarms = 0;
  let simple = 0;
  for (let i = 0; i < trials; i++) {
    const weeks = Array.from({ length: RULES.baselineWeeks }, () => poisson(scenario.usual, next));
    const recent = poisson(scenario.now, next);
    const days = new Set(Array.from({ length: recent }, () => (scenario.oneDay ? 0 : Math.floor(next() * 7))));
    const other = 30;
    const result = assess({
      recent, daysSeen: days.size, weeks,
      otherUsual: other, otherRecent: poisson(other * (scenario.siteGrowth ?? 1), next),
    });
    if (result.alarm) alarms++;
    if (recent > 2 * weeks[0]) simple++; // the naive rule: more than double last week
  }
  return { alarms: (100 * alarms) / trials, simple: (100 * simple) / trials };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  console.log('TEST DATA. 20,000 made-up weeks per row. "Simple rule" means: more than double last week.\n');
  for (const [i, s] of SCENARIOS.entries()) {
    const r = simulate(s);
    console.log(`${s.real ? 'SHOULD WARN    ' : 'SHOULD NOT WARN'}  ${s.name}`);
    console.log(`                 this site's rules: ${r.alarms.toFixed(1)}% of weeks   simple rule: ${r.simple.toFixed(1)}%\n`);
  }
  console.log('Every warning also waits for your approval before anyone sees it.');
}
