// "Start my case": the person's details stay here. The game sends nothing at all.
// Other methods tell the server only that somebody is trying them.
import { allCases, saveCase, foundDetails, forgetFound, day } from '/store.js';
import { firstStep } from '/steps.js';

for (const form of document.querySelectorAll('form[data-case]')) {
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    const method = JSON.parse(form.dataset.case);
    const already = allCases().find((c) => c.method === method.method && !c.solved);
    if (already) { location.href = `/case#${already.id}`; return; }
    form.querySelector('button').disabled = true;

    let link = '';
    if (!method.game) try {
      const answer = await fetch('/try', { method: 'POST', body: new URLSearchParams({ method: method.method, case: 'yes' }) });
      if (answer.ok) ({ link } = await answer.json());
    } catch { /* offline: the case still works, only the result link is missing */ }

    const found = foundDetails();
    const id = Array.from(crypto.getRandomValues(new Uint8Array(8)), (b) => b.toString(16).padStart(2, '0')).join('');
    const kept = saveCase({
      ...method, id, link, found, step: firstStep(method.steps, method.official), sent: [], due: null, solved: null, ticked: [],
      details: { name: found.names[0] ?? '', account: found.accounts[0] ?? '', amount: found.amounts[0] ?? '' },
      events: [{ on: day(), what: 'started' }], ...(method.game && { turns: [] }),
    });
    forgetFound();
    location.href = kept ? `/case#${id}` : '/case#no-storage';
  });
}
// A link such as /p/3#m7 opens that method.
const target = location.hash && document.querySelector(`details${CSS.escape ? `#${CSS.escape(location.hash.slice(1))}` : ''}`);
if (target) target.open = true;
