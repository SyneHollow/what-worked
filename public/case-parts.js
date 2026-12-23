// The parts that every case on this device is built from. This file sends nothing to the server.
import { saveCase, deleteCase, day, addDays, showDay, el } from '/store.js';
import t from '/text/en.js';

const T = t.case;
export const SUGGESTED_DAYS = 7;
export const calm = matchMedia('(prefers-reduced-motion: reduce)');

// A tick that draws itself.
export function drawnTick() {
  const make = (name, props) => { const node = document.createElementNS('http://www.w3.org/2000/svg', name); for (const [k, v] of Object.entries(props)) node.setAttribute(k, v); return node; };
  const svg = make('svg', { class: 'icon draw', viewBox: '0 0 24 24', 'aria-hidden': 'true' });
  svg.append(make('path', { d: 'M5 12l4 4 10-10', pathLength: '1' }));
  return svg;
}

// Parts that open with a tap. What the person opened stays open when the page is drawn again.
const opened = new Set();
export const fold = (id, title, ...content) => el('details', { className: 'part', id, open: opened.has(id), ontoggle: (e) => { if (e.target.open) opened.add(id); else opened.delete(id); } },
  el('summary', {}, el('span', { className: 'title', dir: 'auto' }, title)), ...content);
// A closed part would be missing from the saved PDF, so the record opens while printing.
addEventListener('beforeprint', () => { const record = document.getElementById('record'); if (record) record.open = true; });

export function goTo(id) {
  const target = document.getElementById(id);
  target?.focus();
  target?.scrollIntoView({ block: 'center' });
}

function calendarFile(c) {
  const plain = (s) => s.replace(/[\\;,]/g, (x) => `\\${x}`).replace(/\n/g, '\\n');
  const date = c.due.replaceAll('-', '');
  const stamp = new Date().toISOString().replace(/[-:]|\.\d+/g, '');
  // Calendars are often shared or copied to other services. Only the title of the public page goes in,
  // and a link with the random code of the case, which opens nothing on another device.
  const link = `${location.origin}/case#${c.id}`;
  const note = c.game ? t.moves.calendarNote(c.title.replace(/\.$/, '')) : c.title;
  // Lines longer than 75 bytes are folded, as the calendar format asks.
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//What Worked//EN', 'BEGIN:VEVENT', `UID:${c.id}-${date}@what-worked`, `DTSTAMP:${stamp}`,
    `DTSTART;VALUE=DATE:${date}`, `DTEND;VALUE=DATE:${addDays(c.due, 1).replaceAll('-', '')}`, `SUMMARY:${plain(T.calendarTitle)}`, `DESCRIPTION:${plain(`${note}\n${link}`)}`, `URL:${link}`,
    'BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${plain(T.calendarTitle)}`, 'TRIGGER:PT9H', 'END:VALARM', 'END:VEVENT', 'END:VCALENDAR'];
  return lines.map((line) => line.replace(/.{35}(?=.)/gu, '$&\r\n ')).join('\r\n') + '\r\n';
}

function download(name, type, text) {
  const link = el('a', { href: URL.createObjectURL(new Blob([text], { type })), download: name });
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(link.href), 10000);
}

// The date a reply is expected by: change it, or put it in the calendar.
export function dueTools(c, onChange) {
  const input = el('input', { id: 'due', type: 'date', value: c.due ?? '', min: c.sent.at(-1) ?? day() });
  input.addEventListener('change', () => { if (input.value) onChange(input.value); });
  return [el('label', { htmlFor: 'due' }, T.change), input,
    el('p', {}, el('button', { type: 'button', className: 'secondary wide', onclick: () => download('reminder.ics', 'text/calendar', calendarFile(c)) }, T.calendar))];
}

// The message with everything needed to send it. write() gives the text; onSent(day, text) saves it and says whether that worked.
export function messageBox({ write, subject, onSent, then }) {
  const box = el('textarea', { id: 'message', className: 'message', dir: 'auto', value: write() });
  const status = el('p', { className: 'removed', role: 'status' });
  // As tall as the message, so nothing is hidden inside a small box.
  const fit = () => { box.style.height = 'auto'; box.style.height = `${box.scrollHeight + 4}px`; };
  box.addEventListener('input', fit);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(box.value);
      status.className = 'unseen'; // seen on the button, heard from here
      status.textContent = T.copied;
      copyButton.replaceChildren(drawnTick(), T.copied);
      setTimeout(() => { copyButton.replaceChildren(T.copy); status.textContent = ''; }, 2000);
    } catch { box.select(); status.className = 'removed'; status.textContent = T.copyFailed; }
  };
  const copyButton = el('button', { type: 'button', className: 'secondary', onclick: copy }, T.copy);
  const share = () => navigator.share({ text: box.value }).catch(() => { /* the person closed the share window */ });
  const email = () => { location.href = `mailto:?subject=${encodeURIComponent(subject())}&body=${encodeURIComponent(box.value.replace(/\n/g, '\r\n'))}`; };

  const sentOn = el('input', { id: 'sentOn', type: 'date', value: day(), max: day() });
  // Saved at once. The page is drawn again after the tick, or straight away without movement.
  let done = false;
  const sent = () => {
    if (done) return;
    done = true;
    if (!onSent(sentOn.value && sentOn.value <= day() ? sentOn.value : day(), box.value)) return;
    sentButton.replaceChildren(drawnTick(), T.sentDone);
    setTimeout(() => { if (sentButton.isConnected) then(); }, calm.matches ? 0 : 620);
  };
  const sentButton = el('button', { type: 'button', className: 'wide big', onclick: sent }, T.sent);

  return {
    refresh: () => { box.value = write(); fit(); },
    fit,
    nodes: [
      el('label', { htmlFor: 'message', className: 'small' }, T.messageHelp), box,
      el('div', { className: 'actions row-of' }, copyButton,
        navigator.share && el('button', { type: 'button', className: 'secondary', onclick: share }, T.share),
        el('button', { type: 'button', className: 'secondary', onclick: email }, T.email)),
      status,
      el('div', { className: 'pair' }, el('div', {}, el('label', { htmlFor: 'sentOn' }, T.sentOn), sentOn)),
      el('p', {}, sentButton),
    ],
  };
}

// Name, reference and amount. They fill in the message and never leave the device.
export function detailFields(c, refresh) {
  const field = (key, choices) => {
    const input = el('input', { id: key, value: c.details[key], autocomplete: 'off', dir: 'auto', 'aria-describedby': 'detailsHelp' });
    const apply = () => {
      c.details[key] = input.value.trim();
      saveCase(c);
      refresh();
      document.querySelector(`[data-detail="${key}"]`).textContent = c.details[key];
    };
    input.addEventListener('input', apply);
    const others = choices.length > 1 || (choices.length === 1 && choices[0] !== c.details[key]);
    return el('div', {}, el('label', { htmlFor: key }, T[key]), input,
      others && el('div', { className: 'chips' }, T.found, choices.map((v) => el('button', { type: 'button', className: 'secondary', dir: 'auto', onclick: () => { input.value = v; apply(); } }, v))));
  };
  return [
    el('p', { className: 'small', id: 'detailsHelp' }, T.detailsHelp),
    field('name', c.found.names), el('div', { className: 'pair' }, field('account', c.found.accounts), field('amount', c.found.amounts)),
  ];
}
export const knownDetails = (c) => ['name', 'account', 'amount'].map((k) => c.details[k]).filter(Boolean);
export const printedDetails = (c) => el('dl', { className: 'only-print' }, ['name', 'account', 'amount'].flatMap((k) => [el('dt', {}, T[k]), el('dd', { 'data-detail': k }, c.details[k])]));

export const top = (c) => [
  el('p', { className: 'no-print' }, el('a', { href: '#' }, T.back)),
  el('p', { className: 'only-print' }, T.record),
  el('h1', { dir: 'auto' }, c.title),
  el('p', { className: 'small mid no-print' }, T.device),
];

// The line so far: theirs on one side, yours on the other. moves: { who, text, on }.
export const line = (moves) => moves.length > 0 && el('ol', { className: 'line no-print', 'aria-label': t.moves.line }, moves.map((m) => el('li', { className: m.who },
  el('span', { className: 'who' }, t.moves[m.who === 'me' ? 'you' : 'them']), el('span', { className: 'what' }, m.text), el('time', { dateTime: m.on }, showDay(m.on)))));

export const prepareFold = (c) => fold('prepare', T.prepare, ...[...c.prepare, T.keepReceipt].map((item, i) => el('label', { className: 'choice pick' },
  el('input', { type: 'checkbox', checked: c.ticked.includes(i), onchange: (e) => { c.ticked = e.target.checked ? [...c.ticked, i] : c.ticked.filter((x) => x !== i); saveCase(c); } }), el('span', { dir: 'auto' }, item))));

// state(i) says whether a step is done, now, or still to come.
export const stepsFold = (c, state = () => '') => fold('steps', T.steps,
  el('p', { className: 'small' }, c.name),
  el('ol', { className: 'stepper' }, c.steps.map((s, i) => el('li', { className: state(i), ...(state(i) === 'now' && { 'aria-current': 'step' }) },
    el('div', {}, el('p', { dir: 'auto' }, s.text), s.wait && el('p', { className: 'wait' }, t.problem.wait(s.wait)))))),
  c.office && el('p', { className: 'small' }, `${t.problem.office}: ${c.office}`),
  el('p', {}, el('a', { href: `/p/${c.problem}#m${c.method}` }, t.problem.sources)));

const eventName = (e) => (e.what === 'sent' ? T.events.sent(e.n) : e.what === 'reply' ? T.events.reply(t.moves.replies[e.key]) : T.events[e.what]);
// save(changes, focus) keeps the change and draws the page again.
export function recordFold(c, save) {
  const noteBox = el('input', { id: 'noteBox', dir: 'auto', maxLength: 300, autocomplete: 'off' });
  const addNote = () => { if (noteBox.value.trim()) save({ events: [...c.events, { on: day(), what: 'note', text: noteBox.value.trim() }] }, 'noteBox'); };
  return fold('record', T.timeline,
    el('ol', { className: 'timeline' }, c.events.map((e) => el('li', {}, el('time', { dateTime: e.on }, showDay(e.on)), el('span', {}, eventName(e)), e.text && el('pre', { dir: 'auto' }, e.text)))),
    el('div', { className: 'no-print' },
      el('label', { htmlFor: 'noteBox' }, T.addNote), noteBox,
      el('div', { className: 'actions' }, el('button', { type: 'button', className: 'secondary', onclick: addNote }, T.add),
        el('button', { type: 'button', className: 'secondary', onclick: () => print() }, T.save)),
      el('p', { className: 'small' }, T.saveHelp)));
}

export function removeButton(c) {
  let sure = false;
  const button = el('button', { type: 'button', className: 'danger', onclick: () => {
    if (!sure) { sure = true; button.textContent = T.removeSure; return; }
    deleteCase(c.id);
    location.hash = '';
  } }, T.remove);
  return button;
}
