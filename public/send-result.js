// The only thing a finished case can send, and only after the person agrees: five facts, without the cookie.
const DAY = 86400000;

export function toShare(c) {
  const keys = (who) => c.turns.filter((x) => x.who === who).map((x) => x.key).join();
  const first = c.turns.find((x) => x.who === 'me').on;
  const days = Math.max(0, Math.min(365, Math.round((Date.parse(c.solved) - Date.parse(first)) / DAY)));
  return { problem: c.problem, answers: keys('me'), replies: keys('them'), result: c.result, days };
}

// true: accepted. false: refused. Throws when there is no connection.
export async function sendResult(c) {
  const answer = await fetch('/result', { method: 'POST', credentials: 'omit', body: new URLSearchParams(toShare(c)) });
  return answer.ok;
}
