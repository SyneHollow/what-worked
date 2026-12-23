// Decides whether a method "may have stopped working".
export const STALE_DAYS = 90;
export const RECENT = 6;          // the newest results compared with the older ones
export const MIN_EARLIER = 6;
export const MIN_DROP = 0.3;      // the success rate must fall by at least 30 points
export const MAX_CHANCE = 0.05;   // and a fall this big must be unlikely to be bad luck

const DAY = 86400000;
const value = (r) => (r.outcome === 'worked' ? 1 : r.outcome === 'partly' ? 0.5 : 0);

// Probability of `k` successes or fewer out of `n`, if each succeeds with probability `p`.
function chanceOfAtMost(k, n, p) {
  let total = 0;
  let ways = 1;
  for (let i = 0; i <= k; i++) {
    total += ways * p ** i * (1 - p) ** (n - i);
    ways = (ways * (n - i)) / (i + 1);
  }
  return total;
}

// results: approved results as { outcome, at }. checkedAt: when the admin last published the method.
// Returns 'dropped', 'stale' or null.
export function freshness({ checkedAt, results }, now) {
  const ordered = [...results].sort((a, b) => a.at.localeCompare(b.at));

  if (ordered.length >= RECENT + MIN_EARLIER) {
    const recent = ordered.slice(-RECENT);
    const earlier = ordered.slice(0, -RECENT);
    const sum = (list) => list.reduce((total, r) => total + value(r), 0);
    const recentSum = sum(recent);
    const drop = sum(earlier) / earlier.length - recentSum / RECENT;
    // One imaginary success and failure, so a short perfect record is not treated as certain.
    const usual = (sum(earlier) + 1) / (earlier.length + 2);
    if (drop >= MIN_DROP && chanceOfAtMost(Math.floor(recentSum), RECENT, usual) < MAX_CHANCE) return 'dropped';
  }

  // "Confirmed" means someone reported it worked, or the admin checked and published it.
  const confirmed = ordered.filter((r) => r.outcome === 'worked').map((r) => r.at);
  const last = [checkedAt, ...confirmed].sort().at(-1);
  return now.getTime() - Date.parse(last) > STALE_DAYS * DAY ? 'stale' : null;
}
