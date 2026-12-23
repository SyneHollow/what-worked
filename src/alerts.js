// Early warning: notices when reports of one problem rise unusually fast.
// A report is one browser saying "this is happening to me", or starting to try a method.
export const RULES = {
  windowDays: 7,
  minReporters: 5,     // at least this many different browsers in the window
  minDaysSeen: 2,      // spread over at least two days, so one burst does not count
  times: 3,            // at least three times the usual week
  chance: 0.01,        // and less than a 1% chance of happening by luck
  baselineWeeks: 8,
  minHistoryWeeks: 2,  // a page needs this much history before it can warn
  quietDays: 7,        // after you decide, the same problem stays quiet
  showDays: 14,        // how long followers see a warning
  repeatDays: 30,      // one report per browser per problem in this time
};

const DAY = 86400000;

// Probability of seeing `k` or more in a week when `usual` is normal (Poisson).
export function chanceOfAtLeast(k, usual) {
  let term = Math.exp(-usual);
  let below = 0;
  for (let i = 0; i < k; i++) {
    below += term;
    term *= usual / (i + 1);
  }
  return Math.max(0, 1 - below);
}

// weeks: reports in each earlier week. otherRecent/otherUsual: the rest of the site,
// so a busier site as a whole does not look like one problem spiking.
export function assess({ recent, daysSeen, weeks, otherRecent = 0, otherUsual = 0 }) {
  if (weeks.length < RULES.minHistoryWeeks) return { alarm: false, why: 'history' };
  const usual = weeks.reduce((sum, n) => sum + n, 0) / weeks.length;
  const growth = Math.max(1, otherRecent / Math.max(otherUsual, 5));
  const expected = Math.max(usual, 1) * growth;
  const no = (why) => ({ alarm: false, why, usual, expected });
  if (recent < RULES.minReporters) return no('few');
  if (daysSeen < RULES.minDaysSeen) return no('burst');
  if (recent < RULES.times * expected) return no('level');
  if (chanceOfAtLeast(recent, expected) >= RULES.chance) return no('chance');
  return { alarm: true, usual, expected };
}

const before = (now, days) => new Date(now.getTime() - days * DAY).toISOString();

function measure(db, problem) {
  const now = db.now();
  const from = before(now, RULES.windowDays);
  const published = Date.parse(problem.published_at ?? problem.created_at);
  const fullWeeks = Math.floor((now.getTime() - published) / DAY / 7) - 1; // not counting this week
  const count = Math.max(0, Math.min(fullWeeks, RULES.baselineWeeks));
  const oldest = before(now, RULES.windowDays * (count + 1));

  const recent = db.get('SELECT COUNT(DISTINCT owner_hash) AS people, COUNT(DISTINCT substr(at, 1, 10)) AS days FROM reports WHERE problem_id = ? AND at > ?', problem.id, from);
  const weeks = Array.from({ length: count }, (_, i) => db.get('SELECT COUNT(*) AS n FROM reports WHERE problem_id = ? AND at > ? AND at <= ?',
    problem.id, before(now, 7 * (i + 2)), before(now, 7 * (i + 1))).n);
  const otherRecent = db.get('SELECT COUNT(*) AS n FROM reports WHERE problem_id <> ? AND at > ?', problem.id, from).n;
  const otherEarlier = db.get('SELECT COUNT(*) AS n FROM reports WHERE problem_id <> ? AND at > ? AND at <= ?', problem.id, oldest, from).n;

  return { recent: recent.people, daysSeen: recent.days, weeks, otherRecent, otherUsual: count ? otherEarlier / count : 0 };
}

// Puts a warning in the review list if the rules are met. It is not shown until approved.
export function evaluate(db, problemId) {
  const problem = db.get("SELECT * FROM problems WHERE id = ? AND status = 'approved' AND hidden = 0", problemId);
  if (!problem) return false;
  const now = db.now();
  db.run("UPDATE alerts SET status = 'expired' WHERE status = 'pending' AND created_at <= ?", before(now, RULES.windowDays));
  const busy = db.get(`SELECT 1 AS yes FROM alerts WHERE problem_id = ? AND (status = 'pending'
    OR (status = 'live' AND decided_at > ?) OR (status = 'dismissed' AND decided_at > ?))`,
    problemId, before(now, RULES.showDays), before(now, RULES.quietDays));
  if (busy) return false;

  const measured = measure(db, problem);
  const result = assess(measured);
  if (!result.alarm) return false;
  db.run("INSERT INTO alerts (problem_id, status, recent, usual, created_at) VALUES (?,'pending',?,?,?)",
    problemId, measured.recent, result.usual, db.stamp());
  db.audit('system', 'alert.raise', `problem ${problemId}`);
  return true;
}

// Counts a browser once per problem per month.
export function recordReport(db, problemId, ownerHash) {
  const seen = db.get('SELECT 1 AS yes FROM reports WHERE problem_id = ? AND owner_hash = ? AND at > ?',
    problemId, ownerHash, before(db.now(), RULES.repeatDays));
  if (seen) return false;
  db.run('INSERT INTO reports (problem_id, owner_hash, at) VALUES (?,?,?)', problemId, ownerHash, db.stamp());
  evaluate(db, problemId);
  return true;
}

export function liveAlerts(db) {
  return db.all(`SELECT a.id, a.problem_id, a.decided_at, p.title, p.service FROM alerts a JOIN problems p ON p.id = a.problem_id
    WHERE a.status = 'live' AND a.decided_at > ? ORDER BY a.decided_at DESC`, before(db.now(), RULES.showDays));
}
