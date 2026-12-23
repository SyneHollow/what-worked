// What the site keeps on this device: the person's cases, and the private details found in their text.
// Nothing in this file talks to the server.
import { clean, findAmounts } from '/clean.js';
import t from '/text/en.js';

const CASES = 'cases';
const FOUND = 'found';
const TEXT = 'text';

const read = (box, key, otherwise) => {
  try { return JSON.parse(box.getItem(key)) ?? otherwise; } catch { return otherwise; }
};
const write = (box, key, value) => {
  try { box.setItem(key, JSON.stringify(value)); return true; } catch { return false; }
};

export const allCases = () => read(localStorage, CASES, []);
export const oneCase = (id) => allCases().find((c) => c.id === id) ?? null;
export const saveCase = (c) => write(localStorage, CASES, [c, ...allCases().filter((other) => other.id !== c.id)]);
export const deleteCase = (id) => write(localStorage, CASES, allCases().filter((c) => c.id !== id));

// Removes private details, and remembers them in this tab so they can fill in the person's own message.
// remember: false when checking text that was already cleaned, which would replace the details with less.
export function cleanHere(raw, remember = true) {
  const result = clean(raw, t.tokens);
  const values = (...types) => [...new Set(result.details.filter((d) => types.includes(d.type)).map((d) => d.value))].slice(0, 4);
  const found = { names: values('name'), accounts: [...values('account'), ...values('phone')].slice(0, 4), amounts: findAmounts(raw).slice(0, 4) };
  if (!remember) return { text: result.text, found: result.found };
  if (found.names.length || found.accounts.length || found.amounts.length) write(sessionStorage, FOUND, found);
  return { text: result.text, found: result.found };
}
export const foundDetails = () => read(sessionStorage, FOUND, { names: [], accounts: [], amounts: [] });
export const forgetFound = () => { try { sessionStorage.removeItem(FOUND); } catch { /* nothing was kept */ } };

// Hands typed text from the home page to the checking page, in this tab only.
export const passText = (text) => write(sessionStorage, TEXT, text);
export function takeText() {
  const text = read(sessionStorage, TEXT, '');
  try { sessionStorage.removeItem(TEXT); } catch { /* nothing was kept */ }
  return text;
}

// Dates are plain days, such as 2026-01-08, in the person's own time zone.
export const day = (date = new Date()) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
export const addDays = (from, n) => { const [y, m, d] = from.split('-').map(Number); return day(new Date(y, m - 1, d + n)); };
export const showDay = (value, language = 'en-GB') => { const [y, m, d] = value.split('-').map(Number); return new Date(y, m - 1, d).toLocaleDateString(language, { day: 'numeric', month: 'long', ...(y !== new Date().getFullYear() && { year: 'numeric' }) }); };

// The clock has run out: the day named has passed.
export const isLate = (c) => !c.solved && Boolean(c.due) && day() > c.due;
export const dueCase = () => allCases().filter(isLate).sort((a, b) => a.due.localeCompare(b.due))[0] ?? null;

// A small helper that builds page parts from text only, so nothing typed can become page code.
export function el(tag, props = {}, ...children) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(props)) {
    if (value === null || value === undefined || value === false) continue;
    if (key.startsWith('on')) node.addEventListener(key.slice(2), value);
    else if (key in node && key !== 'list') node[key] = value;
    else node.setAttribute(key, value);
  }
  node.append(...children.flat().filter((c) => c !== null && c !== undefined && c !== false));
  return node;
}
