// Shows matching problems while the person types.
import { cleanHere, passText } from '/store.js';
import t from '/text/en.js';

const box = document.getElementById('ask');
const results = document.getElementById('results');
const long = document.getElementById('long');
const MAX = 200; // the server refuses more. Longer text is checked by the person first.
let pasted = false;
let timer = null;
let latest = 0;
let shown = '';
let last = '';

// Only words that stand for the problem are sent: no private details, no numbers, nothing with an @.
function safe(text) {
  return cleanHere(text).text.replace(/\[[a-z]+\]/g, ' ').replace(/\S*[@\d\u0660-\u0669]\S*/g, ' ').replace(/\s+/g, ' ').trim();
}

async function search(text) {
  const query = safe(text);
  if (query === shown) return;
  shown = query;
  const turn = ++latest;
  if (query.length < 3) { results.replaceChildren(); return; }
  try {
    const answer = await fetch('/search', { method: 'POST', body: new URLSearchParams({ text: query.slice(0, MAX) }) });
    if (turn !== latest) return; // the person has typed more since
    const page = await answer.text();
    if (turn !== latest) return;
    results.classList.toggle('quiet', results.childElementCount > 0); // only the first results arrive one by one
    if (page !== last || !results.childElementCount) results.innerHTML = page; // built and escaped by our own server
    last = page;
  } catch {
    if (turn === latest) results.textContent = t.search.offline;
  }
}

function update() {
  clearTimeout(timer);
  const text = box.value;
  if (!text.trim()) pasted = false;
  const check = pasted || text.length > MAX;
  long.hidden = !check;
  if (check) { latest++; shown = ''; results.replaceChildren(); return; }
  // Finished words first. The last word waits for a pause, so half a name is not sent.
  timer = setTimeout(() => {
    search(text.replace(/\S+$/, ''));
    timer = setTimeout(() => search(text), 600);
  }, 250);
}

box.addEventListener('paste', () => { pasted = true; });
box.addEventListener('input', update);
box.addEventListener('keydown', (event) => {
  if (event.key !== 'Enter' || event.shiftKey || !long.hidden) return;
  event.preventDefault();
  clearTimeout(timer);
  search(box.value);
});
document.getElementById('go').addEventListener('click', () => {
  if (!long.hidden) { passText(box.value); location.href = '/start?from=home'; return; }
  clearTimeout(timer);
  if (box.value.trim()) search(box.value); else box.focus();
});
// Links to the checking page carry the text along inside this tab, never in the address.
document.addEventListener('click', (event) => {
  if (event.target.closest?.('a[href="/start?from=home"]')) passText(box.value);
});
if (box.value) update();
