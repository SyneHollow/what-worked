export const MIN_RESULTS = 5;
const Z = 1.96; // 95% confidence

// Wilson lower bound: the success rate we can safely believe given this many results.
export function carefulScore(successes, total) {
  if (total === 0) return 0;
  const p = successes / total;
  const z2 = Z * Z;
  const centre = p + z2 / (2 * total);
  const margin = Z * Math.sqrt((p * (1 - p)) / total + z2 / (4 * total * total));
  return (centre - margin) / (1 + z2 / total);
}

function median(values) {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : Math.round((sorted[mid - 1] + sorted[mid]) / 2);
}

// results: approved results only, as { outcome: 'worked' | 'partly' | 'failed', days }
export function summarise(results) {
  const tried = results.length;
  const worked = results.filter((r) => r.outcome === 'worked').length;
  const partly = results.filter((r) => r.outcome === 'partly').length;
  const days = median(results.filter((r) => r.outcome === 'worked' && r.days !== null).map((r) => r.days));
  return {
    tried, worked, partly, days,
    enough: tried >= MIN_RESULTS,
    score: carefulScore(worked + partly / 2, tried),
  };
}

// The value given by more than half of at least MIN_RESULTS answers, or null.
function mostCommon(values) {
  if (values.length < MIN_RESULTS) return null;
  const counts = Map.groupBy(values, (v) => v);
  const [value, list] = [...counts].sort((a, b) => b[1].length - a[1].length)[0];
  return list.length > values.length / 2 ? value : null;
}

// Which step solved it, and how much money came back. Only people it worked or partly worked for are counted.
export function whatHelped(results) {
  const good = results.filter((r) => r.outcome !== 'failed');
  return {
    step: mostCommon(good.map((r) => r.step).filter(Boolean)),
    money: mostCommon(good.map((r) => r.money).filter(Boolean)),
  };
}

// Methods with enough results come first, best careful score first.
// The rest keep the order they were added: their score is not shown, so it does not sort them.
// Within each group, a method that may have stopped working goes below the others.
export function rankMethods(methods) {
  return [...methods].sort((a, b) => {
    if (a.stats.enough !== b.stats.enough) return a.stats.enough ? -1 : 1;
    if (Boolean(a.flag) !== Boolean(b.flag)) return a.flag ? 1 : -1;
    if (a.stats.enough) {
      return b.stats.score - a.stats.score || b.stats.tried - a.stats.tried || a.id - b.id;
    }
    return a.id - b.id;
  });
}

// Keeps a method and its versions together, placed where the best of them ranks.
export function groupVersions(ranked) {
  const ids = new Set(ranked.map((m) => m.id));
  const groups = new Map();
  for (const m of ranked) {
    const key = m.parent_id && ids.has(m.parent_id) ? m.parent_id : m.id;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(m);
  }
  return [...groups.values()];
}
