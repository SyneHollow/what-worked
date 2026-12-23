// "Their move. Your move." One message at a time: you send it, tap what they said, and the next one opens.
// The person taps every reply. This file never picks one, and it sends nothing to the server.
import { saveCase, day, addDays, showDay, isLate, el } from '/store.js';
import { nextMove, likely } from '/moves.js';
import { toShare, sendResult } from '/send-result.js';
import { SUGGESTED_DAYS, drawnTick, fold, goTo, dueTools, messageBox, detailFields, knownDetails, printedDetails, top, line, prepareFold, stepsFold, recordFold, removeButton } from '/case-parts.js';
import t from '/text/en.js';

const T = t.case;
const M = t.moves;
const root = document.getElementById('case');
// The same for everybody, sent with the page: results of each answer, and messages whose official page has changed.
const scores = JSON.parse(root.dataset.scores ?? '{}');
const changed = JSON.parse(root.dataset.changed ?? '{}');

const OFFICE_DAYS = 14;
const silent = (on) => ({ who: 'them', key: 'silent', on });
// How long to allow for an answer to this message. The first one follows the official time when there is one.
const waitFor = (c, key) => (key === 'complaint' ? OFFICE_DAYS : key === 'open' ? c.steps.find((s) => s.kind === 'write')?.wait ?? SUGGESTED_DAYS : SUGGESTED_DAYS);

// The move that is ready now. When the date has passed without a tap, that is the one for "no reply".
function current(c) {
  const late = isLate(c);
  const turns = late ? [...c.turns, silent(c.due)] : c.turns;
  return { late, turns, move: nextMove(turns) };
}
export const gameStatus = (c) => (c.solved ? M.finish[c.result] : current(c).move ? M.ready : M.waiting(showDay(c.due)));

export function writeMove(c, key, lang) {
  const W = lang === 'ar' ? T.writeAr : T.write;
  const show = (on) => showDay(on, lang === 'ar' ? 'ar-AE' : undefined);
  const mine = c.turns.filter((x) => x.who === 'me');
  const before = mine.findLast((x) => x.key === 'complaint');
  const wrote = mine.filter((x) => x.key !== 'complaint').map((x) => show(x.on));
  return [
    W.hello, '', c.game[key][lang], '',
    ...(key === 'complaint' ? [W.wrote([...new Set(wrote)].join(lang === 'ar' ? '، ' : ', ')), ...(before ? [W.again(show(before.on))] : []), ''] : []),
    ...(c.details.account ? [W.account(c.details.account)] : []),
    ...(c.details.amount ? [W.amount(c.details.amount)] : []),
    ...(c.details.account || c.details.amount ? [''] : []),
    key === 'complaint' ? W.help : W.reply(show(addDays(day(), waitFor(c, key)))), '',
    W.thanks, ...(c.details.name ? [c.details.name] : []),
  ].join('\n');
}

const heading = (id, eyebrow, title) => el('h2', { id, className: 'turn', tabIndex: -1 }, el('span', { className: 'eyebrow' }, eyebrow), ' ', title);

export function showGame(c, noStorage, focus = null) {
  const { late, turns, move } = current(c);
  const save = (changes, then = null) => { Object.assign(c, changes); if (saveCase(c)) showGame(c, noStorage, then); else noStorage(); };
  document.title = `${c.title} - ${t.siteName}`;

  // ----- Their move -----
  const reply = (key) => {
    const on = day();
    const next = { turns: [...c.turns, { who: 'them', key, on, due: c.due }], due: null, events: [...c.events, { on, what: 'reply', key }] };
    if (key === 'yes') end('worked', next);
    else save(next, 'mine');
  };
  const end = (result, more = {}) => save({ ...more, solved: day(), result, due: null, events: [...(more.events ?? c.events), { on: day(), what: result === 'worked' ? 'solved' : 'ended' }] }, 'finish');

  function replies(title) {
    const make = (key) => el('button', { type: 'button', className: key === 'yes' ? 'reply yes' : 'reply secondary', 'data-reply': key, onclick: () => reply(key) }, M.replies[key]);
    const group = el('div', { className: 'replies', role: 'group', 'aria-labelledby': 'theirs' });
    const note = el('p', { className: 'small', role: 'status' });
    const pasted = el('textarea', { id: 'pasted', rows: 3, dir: 'auto', autocomplete: 'off', maxLength: 4000 });
    // Only the order changes. Every button stays, and nothing is pressed.
    const order = () => {
      const { first, order: keys } = likely(pasted.value);
      group.replaceChildren(...keys.map(make));
      note.textContent = !pasted.value.trim() ? '' : first.length ? M.pasteLikely : M.pasteNone;
    };
    pasted.addEventListener('input', order);
    order();
    return el('section', { className: 'theirs no-print' }, title, el('p', { className: 'small mid' }, M.tapHelp), group,
      fold('paste', M.pasteTitle, el('label', { htmlFor: 'pasted' }, M.pasteLabel), pasted, note));
  }

  // ----- Your move -----
  function compose() {
    const words = c.game[move];
    let lang = words.ar && c.lang === 'ar' ? 'ar' : 'en';
    const box = messageBox({
      write: () => writeMove({ ...c, turns }, move, lang),
      subject: () => T.write.subject({ title: c.title, account: c.details.account }),
      onSent: (on, text) => {
        const n = c.sent.length + 1;
        // Sending the reminder is how the person confirms that no reply came.
        Object.assign(c, {
          turns: [...turns, { who: 'me', key: move, on }], sent: [...c.sent, on], due: addDays(on, waitFor(c, move)),
          events: [...c.events, ...(late ? [{ on: c.due, what: 'reply', key: 'silent' }] : []), { on, what: 'sent', n, text }],
        });
        if (saveCase(c)) return true;
        noStorage();
        return false;
      },
      then: () => showGame(c, noStorage, 'theirs'),
    });
    const pick = (value, label) => el('button', { type: 'button', className: 'secondary', lang: value, 'aria-pressed': String(lang === value), onclick: (e) => {
      lang = value; c.lang = value; saveCase(c); box.refresh();
      for (const b of e.currentTarget.parentElement.children) b.setAttribute('aria-pressed', String(b === e.currentTarget));
    } }, label);
    const score = scores[c.problem]?.[move];
    const office = move === 'complaint' && (c.office || c.steps.find((s) => !s.kind)?.text);
    const known = knownDetails(c);
    return { box, node: el('section', { className: 'yours no-print' },
      heading('mine', M.yourMove, M.sent[move]),
      el('p', { className: 'result mid' }, score ? M.worked(...score) : words.cite.length ? M.noResults : M.noResultsPolite),
      changed[c.problem]?.includes(move) && el('p', { className: 'warning' }, t.problem.sourceChanged),
      office && el('p', { className: 'notice' }, M.sendTo(office), ' ', el('a', { href: `/p/${c.problem}#m${c.method}` }, t.problem.steps)),
      words.ar && el('div', { className: 'switch', role: 'group', 'aria-label': M.languages }, pick('en', 'English'), pick('ar', 'العربية')),
      ...box.nodes,
      fold('details', known.length ? T.detailsFilled(known) : T.details, ...detailFields(c, box.refresh)),
      words.cite.length > 0 && fold('official', M.official, ...words.cite.map((s) => el('div', {}, el('blockquote', { lang: 'en', dir: 'ltr' }, s.quote),
        el('p', { className: 'small' }, el('a', { href: s.url, rel: 'noopener noreferrer', target: '_blank' }, new URL(s.url).hostname), ` ${t.problem.readOn(showDay(s.readOn))}`))))) };
  }

  // ----- The end -----
  function finish() {
    const mine = c.turns.filter((x) => x.who === 'me');
    const facts = mine.length > 0 && toShare(c);
    const names = (who, words) => c.turns.filter((x) => x.who === who).map((x) => words[x.key]).join(', ');
    const status = el('p', { className: 'mid', role: 'status', id: 'shared' }, c.shared === 'yes' ? M.shared : c.shared === 'no' ? M.notShared : '');
    const send = async () => {
      yes.disabled = true;
      try {
        if (await sendResult(c)) { save({ shared: 'yes' }, 'finish'); return; }
        status.textContent = M.shareTooMany;
      } catch { status.textContent = M.shareFailed; }
      yes.disabled = false;
    };
    const yes = el('button', { type: 'button', className: 'wide', onclick: send }, M.shareYes);
    const item = (key, value) => value !== '' && [el('dt', {}, M.shareItems[key]), el('dd', { dir: 'auto' }, value)];
    return el('section', { className: `finish ${c.result}${focus === 'finish' && !c.shared ? ' fresh' : ''} no-print`, id: 'finish', tabIndex: -1 },
      el('div', { className: 'medal' }, c.result === 'worked' && drawnTick()),
      el('h2', {}, M.finish[c.result]),
      facts && el('p', { className: 'mid' }, M.summary(mine.length, facts.days)),
      facts && el('p', { className: 'mid help' }, M.help),
      facts && !c.shared && el('div', { className: 'consent' }, el('p', {}, M.share),
        el('dl', {}, item('problem', c.title), item('replies', names('them', M.replies)), item('answers', names('me', M.sent)), item('result', M.ends[c.result]), item('days', String(facts.days))),
        el('p', { className: 'small' }, M.shareNever), yes,
        el('button', { type: 'button', className: 'secondary wide', onclick: () => save({ shared: 'no' }, 'finish') }, M.shareNo)),
      status);
  }
  // Back to before the last tap, with the date as it was.
  const undo = () => {
    const last = c.turns.at(-1);
    const popped = last?.who === 'them';
    const events = [...c.events];
    if (c.solved) events.pop();
    if (popped && events.at(-1)?.what === 'reply') events.pop();
    save({ turns: popped ? c.turns.slice(0, -1) : c.turns, due: popped ? last.due : c.sent.length ? addDays(c.sent.at(-1), waitFor(c, last.key)) : null, solved: null, result: null, events }, popped || !move ? 'theirs' : 'mine');
  };

  const mine = !c.solved && move ? compose() : null;
  const waiting = !c.solved && !move;
  root.replaceChildren(...[
    ...top(c),
    line(c.turns.map((x) => ({ who: x.who, on: x.on, text: x.who === 'me' ? M.sent[x.key] : M.replies[x.key] }))),
    late && el('section', { className: 'clock late no-print', id: 'clock' }, el('p', { className: 'when' }, M.late(showDay(c.due)))),
    c.solved && finish(),
    mine?.node,
    waiting && replies(heading('theirs', M.theirMove, M.ask)),
    late && replies(heading('theirs', M.theirMove, M.askLate)),
    waiting && el('section', { className: 'clock no-print', id: 'clock', 'aria-label': T.clock },
      el('p', { className: 'when' }, M.due(showDay(c.due))),
      el('p', { className: 'small' }, c.turns.at(-1).key === 'open' && waitFor(c, 'open') !== SUGGESTED_DAYS ? T.official(waitFor(c, 'open')) : M.suggested(waitFor(c, c.turns.at(-1).key))),
      ...dueTools(c, (due) => save({ due }, 'due'))),
    printedDetails(c),
    !c.solved && c.turns.at(-1)?.who === 'them' && el('p', { className: 'mid no-print' }, el('button', { type: 'button', className: 'link', onclick: undo }, M.undo)),
    el('div', { className: 'no-print' }, !c.solved && [prepareFold(c), stepsFold(c)]),
    recordFold(c, save),
    !c.solved && c.turns.length > 0 && el('div', { className: 'no-print' }, fold('end', M.end, el('p', { className: 'small' }, M.endHelp),
      el('div', { className: 'actions' }, Object.entries(M.ends).map(([key, label]) => el('button', { type: 'button', className: 'secondary', onclick: () => end(key) }, label))))),
    el('div', { className: 'more no-print' }, c.solved && !c.shared && el('button', { type: 'button', className: 'secondary', onclick: undo }, M.reopen), removeButton(c)),
  ].filter(Boolean));
  mine?.box.fit();
  if (focus) goTo(focus);
}
