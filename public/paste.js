// Cleans the pasted or scanned text on this device. Only the cleaned box belongs to a form.
import { cleanHere, takeText } from '/store.js';
import t from '/text/en.js';

const raw = document.getElementById('raw');
const form = document.getElementById('sendForm');
const box = document.getElementById('text');
const note = document.getElementById('note');
const removed = document.getElementById('removed');
const file = document.getElementById('file');
const reading = document.getElementById('reading');
const progress = document.getElementById('progress');
const readNote = document.getElementById('readNote');
const query = new URLSearchParams(location.search);

const tell = (target, message) => { target.textContent = message; target.hidden = !message; };
const stepItems = document.querySelectorAll('.steps li');
const showStep = (n) => stepItems.forEach((li, i) => li.classList.toggle('now', i === n));

// Says what was taken out, so the person knows what to look for.
const summary = (found) => {
  const counts = {};
  for (const type of found) counts[type] = (counts[type] ?? 0) + 1;
  return t.start.removed(Object.entries(counts).map(([type, n]) => t.start.kinds[type](n)));
};

function showCleaned() {
  const result = cleanHere(raw.value.trim());
  box.value = result.text;
  form.hidden = false;
  removed.textContent = result.text ? summary(result.found) : '';
  showStep(1);
  tell(note, result.text ? '' : t.start.nothing);
  form.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
}
document.getElementById('cleanButton').addEventListener('click', showCleaned);

// If the person changes the original, hide the old cleaned copy so it is cleaned again.
raw.addEventListener('input', () => { form.hidden = true; showStep(0); });

form.addEventListener('submit', (event) => {
  const result = cleanHere(box.value.trim(), false);
  if (!result.text) {
    event.preventDefault();
    tell(note, t.start.nothing);
  } else if (result.found.length) {
    event.preventDefault();
    box.value = result.text;
    tell(note, t.start.again);
  }
});

async function readFile(chosen) {
  if (!chosen) return;
  form.hidden = true;
  if (chosen.size > 20 * 1024 * 1024) return tell(readNote, t.start.readBig);
  if (!/^image\/|^application\/pdf$/.test(chosen.type)) return tell(readNote, t.start.readType);
  tell(readNote, t.start.readLoading);
  progress.removeAttribute('value');
  reading.hidden = false;
  try {
    const { readDocument } = await import('/reader.js');
    const text = await readDocument(chosen, document.getElementById('readerPath').dataset.path, (message, percent) => {
      tell(readNote, message);
      if (percent !== undefined) progress.value = percent;
    });
    if (!text) return tell(readNote, t.start.readNothing);
    raw.value = text.slice(0, raw.maxLength);
    tell(readNote, t.start.readDone);
    showCleaned();
  } catch (error) {
    console.error('Reading failed:', error.message);
    tell(readNote, t.start.readFailed);
  } finally {
    reading.hidden = true;
  }
}
file.addEventListener('change', () => readFile(file.files[0]));

// Something shared from another app. offline support kept it on this device; take it once, then forget it.
async function takeShared() {
  const kept = await caches.open('shared');
  const [sharedFile, sharedText] = await Promise.all([kept.match('/shared/file'), kept.match('/shared/text')]);
  await caches.delete('shared');
  if (sharedText) raw.value = (await sharedText.text()).slice(0, raw.maxLength);
  if (sharedFile) await readFile(await sharedFile.blob());
  else if (raw.value.trim()) showCleaned();
}

if (query.get('share') === 'yes') takeShared().catch(() => tell(readNote, t.start.shareRetry));
else if (query.get('from') === 'home') { raw.value = takeText(); if (raw.value.trim()) showCleaned(); }
else if (query.has('pick')) file.focus();
else if (query.has('paste')) raw.focus();
