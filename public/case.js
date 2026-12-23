// My case. Built from what is kept on this device. This file sends nothing to the server.
// Problems with approved answers are played in game.js. Other methods, and older cases, use the messages below.
import { allCases, oneCase, saveCase, day, addDays, showDay, isLate, el } from '/store.js';
import { nextStep } from '/steps.js';
import { SUGGESTED_DAYS, fold, goTo, dueTools, messageBox, detailFields, knownDetails, printedDetails, top, line, prepareFold, stepsFold, recordFold, removeButton } from '/case-parts.js';
import { showGame, gameStatus } from '/game.js';
import t from '/text/en.js';

const root = document.getElementById('case');
const T = t.case;

// How long to allow for a reply after the current step.
const waitOf = (c) => c.steps[c.step]?.wait ?? SUGGESTED_DAYS;
// The first message is polite, the second is firmer, and later ones are a complaint.
const levelOf = (c) => Math.min(c.sent.length, 2);

export function writeMessage(c) {
  const W = T.write;
  const replyBy = showDay(addDays(day(), waitOf(c)));
  const d = { title: c.title.replace(/\.$/, ''), firstDate: c.sent[0] && showDay(c.sent[0]), dates: c.sent.map((on) => showDay(on)).join(', ') };
  const level = levelOf(c);
  // An office step that is due now is the "next step" we warn about; otherwise it is the one after.
  const at = c.steps[c.step]?.kind === 'write' || level === 0 ? nextStep(c.steps, c.step) : c.step;
  const next = c.steps[at]?.text.split(/[.?!](?:\s|$)/)[0];
  return [
    W.hello, '',
    [W.first, W.second, W.third][level](d),
    ...(c.say ? [level ? `${W.askAgain} ${c.say}` : c.say] : [W.ask]), '',
    ...(c.details.account ? [W.account(c.details.account)] : []),
    ...(c.details.amount ? [W.amount(c.details.amount)] : []),
    ...(c.details.account || c.details.amount ? [''] : []),
    level === 2 ? W.help : W.reply(replyBy),
    ...(level === 1 && next ? [W.next(`${next}.`)] : []), '',
    W.thanks, ...(c.details.name ? [c.details.name] : []),
  ].join('\n');
}

function list(message = null) {
  const cases = allCases();
  document.title = `${T.listTitle} - ${t.siteName}`;
  root.replaceChildren(...[
    el('h1', {}, T.listTitle),
    el('p', { className: 'small mid' }, T.device),
    message && el('p', { className: 'notice', role: 'status' }, message),
    cases.length
      ? el('ul', { className: 'rows' }, cases.map((c) => el('li', {}, el('a', { href: `#${c.id}` },
        el('span', { className: 'title', dir: 'auto' }, c.title),
        el('span', { className: 'meta' }, c.game ? gameStatus(c) : c.solved ? T.solvedNote : clockText(c) ?? T.timelineEmpty)))))
      : el('p', { className: 'empty' }, T.empty),
  ].filter(Boolean));
}

function clockText(c) {
  if (!c.due) return null;
  const next = nextStep(c.steps, c.step) + 1; // people count from 1
  const last = next > c.steps.length;
  if (isLate(c)) return last ? T.lateLast(showDay(c.due)) : T.late(showDay(c.due), next);
  return last ? T.waitingLast(showDay(c.due)) : T.waiting(showDay(c.due), next);
}

function show(c, focus = null) {
  // When the day has passed, move to the next step with its message ready.
  const late = isLate(c);
  const working = late ? { ...c, step: nextStep(c.steps, c.step) < c.steps.length ? nextStep(c.steps, c.step) : c.step } : c;
  const save = (changes, then = null) => { Object.assign(c, changes); if (saveCase(c)) show(c, then); else list(T.noStorage); };
  const waiting = Boolean(c.due) && !late && !c.solved;
  document.title = `${c.title} - ${t.siteName}`;

  const box = messageBox({
    write: () => writeMessage(working),
    subject: () => T.write.subject({ title: c.title, account: c.details.account }),
    onSent: (on, text) => {
      Object.assign(c, {
        step: working.step, sent: [...c.sent, on], due: addDays(on, waitOf(working)),
        events: [...c.events, { on, what: 'sent', n: c.sent.length + 1, text }],
      });
      if (saveCase(c)) return true;
      list(T.noStorage);
      return false;
    },
    then: () => show(c, 'clock'),
  });

  const official = c.official && c.steps[c.step]?.wait;
  const clock = (c.due && !c.solved) && el('section', { className: `clock no-print${late ? ' late' : ''}${focus === 'clock' ? ' fresh' : ''}`, id: 'clock', tabIndex: -1, 'aria-label': T.clock },
    el('p', { className: 'when' }, clockText(c)),
    late ? el('p', {}, T.ready) : [
      el('p', { className: 'small' }, official ? T.official(waitOf(c)) : T.suggested(waitOf(c))),
      ...dueTools(c, (due) => save({ due }, 'due')),
    ]);

  const known = knownDetails(c);
  const fields = detailFields(c, box.refresh);
  // Folded away once they are filled in, so the message comes first.
  const details = c.details.name && known.length > 1 ? [fold('mine', T.detailsFilled(known), ...fields)] : [el('h2', {}, T.details), ...fields];

  root.replaceChildren(...[
    ...top(c),
    line(c.sent.map((on, i) => ({ who: 'me', on, text: T.events.sent(i + 1) }))),
    c.solved && el('section', { className: 'clock no-print', id: 'clock', tabIndex: -1 }, el('p', { className: 'when' }, T.solvedNote), c.link && el('p', {}, el('a', { className: 'button wide', href: c.link }, T.report))),
    clock,
    printedDetails(c),
    el('div', { className: 'no-print' }, ...(c.solved ? [] : [
      ...(waiting ? [] : [...details, el('h2', {}, T.message[levelOf(c)]), ...box.nodes]),
      prepareFold(c),
      stepsFold(c, (i) => (i < working.step || (waiting && i === working.step) ? 'done' : i === working.step ? 'now' : '')),
    ])),
    recordFold(c, save),
    el('div', { className: 'more no-print' },
      !c.solved && el('button', { type: 'button', className: 'secondary', onclick: () => save({ solved: day(), events: [...c.events, { on: day(), what: 'solved' }] }, 'clock') }, T.solved),
      removeButton(c)),
  ].filter(Boolean));
  if (document.getElementById('message')) box.fit();
  if (focus) goTo(focus);
}

function open() {
  const id = location.hash.slice(1);
  if (!id) return list();
  if (id === 'no-storage') return list(T.noStorage);
  const c = oneCase(id);
  if (!c) return list(T.missing);
  return c.game ? showGame(c, () => list(T.noStorage)) : show(c);
}
addEventListener('hashchange', () => { open(); scrollTo(0, 0); });
open();
