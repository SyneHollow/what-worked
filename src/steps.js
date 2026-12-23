// Steps are written one per line. A line may end with marks in square brackets:
//   [wait 5 days]  how long to allow for a reply
//   [check]        something to know or do at once, so the clock skips it
//   [write]        a message to the business itself, before any office
const MARK = /\s*\[(?:wait (\d{1,3}) days?|(check|write))\]\s*$/i;

export function parseSteps(text) {
  return String(text ?? '').split('\n').map((line) => line.trim()).filter(Boolean).map((line) => {
    const step = { text: line, wait: null, kind: '' };
    for (let mark; (mark = step.text.match(MARK)); step.text = step.text.replace(MARK, '')) {
      if (mark[1]) step.wait = Number(mark[1]);
      else step.kind = mark[2].toLowerCase();
    }
    return step;
  }).filter((step) => step.text);
}

// The next step that needs the clock, after position i. Equal to the number of steps when there is none.
export function nextStep(steps, i) {
  let n = i + 1;
  while (n < steps.length && steps[n].kind === 'check') n += 1;
  return n;
}

// Where a new case begins. An official route that starts at an office begins just before it,
// because the person writes to the business first.
export function firstStep(steps, official) {
  const first = Math.min(nextStep(steps, -1), steps.length - 1);
  return official && steps[first]?.kind !== 'write' ? first - 1 : first;
}

// The short name of a method, or the start of its first step when it has none.
export function methodName(method) {
  if (method.name) return method.name;
  const first = parseSteps(method.steps)[0]?.text ?? '';
  return first.length <= 60 ? first.replace(/\.$/, '') : `${first.slice(0, 57).replace(/\s+\S*$/, '')}…`;
}
