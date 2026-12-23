// Limits repeat submissions from one computer. Kept in memory only, so no address is ever stored.
const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;

export const LIMITS = {
  send: { perHour: 10, sameItemPerDay: 3 },   // new problems, methods and results
  tap: { perHour: 30, sameItemPerDay: 3 },    // "I'm trying this" and saved choices
  search: { perHour: 900 },                   // searches as a person types
  report: { perHour: 30, sameItemPerDay: 3 }, // reports counted for early warnings
};

export function createLimiter(now) {
  const seen = new Map(); // key -> times

  const recent = (key, window) => (seen.get(key) ?? []).filter((at) => at > now() - window);

  // True and counted, or false and not counted.
  return function allow(client, kind, item = null) {
    const rule = LIMITS[kind];
    const checks = [[`${client} ${kind}`, rule.perHour, HOUR]];
    if (item) checks.push([`${client} ${kind} ${item}`, rule.sameItemPerDay, DAY]);
    if (checks.some(([key, max, window]) => recent(key, window).length >= max)) return false;
    if (seen.size > 5000) {
      for (const key of seen.keys()) if (!recent(key, DAY).length) seen.delete(key);
    }
    for (const [key, , window] of checks) seen.set(key, [...recent(key, window), now()]);
    return true;
  };
}
