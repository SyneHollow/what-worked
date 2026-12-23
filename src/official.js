// Puts the official routes drafted from government pages on the review list. Nothing here is public until the admin approves it.
import { readFileSync } from 'node:fs';

export const readDrafts = () => JSON.parse(readFileSync(new URL('./official/drafts.json', import.meta.url), 'utf8'));

const line = (s) => s.text + (s.wait ? ` [wait ${s.wait} days]` : '') + (s.kind ? ` [${s.kind}]` : '');

// Running it twice adds nothing twice. Returns how many were added.
export function addDrafts(db, drafts = readDrafts()) {
  const added = { offices: 0, problems: 0 };
  const source = (kind, id, about, { url, quote }) => db.run(
    'INSERT INTO sources (kind, item_id, about, url, quote, read_on, checked_at) VALUES (?,?,?,?,?,?,?)', kind, id, about, url, quote, drafts.readOn, `${drafts.readOn}T00:00:00.000Z`);
  db.together(() => {
    for (const o of drafts.offices) {
      if (db.get('SELECT 1 FROM offices WHERE key = ?', o.key)) continue;
      const id = Number(db.run(
        "INSERT INTO offices (key, name, emirates, services, handles, not_accept, wait_first, contact, status, created_at) VALUES (?,?,?,?,?,?,?,?,'pending',?)",
        o.key, o.name, o.emirates.join(','), o.services.join(','), o.handles.text, o.notAccept.map((n) => n.text).join('\n'), o.waitFirst?.text ?? '', o.contact?.text ?? '', db.stamp()).lastInsertRowid);
      for (const part of [o.handles, ...o.notAccept, o.waitFirst, o.contact]) if (part) source('office', id, part.text, part);
      added.offices += 1;
    }
    for (const p of drafts.problems) {
      if (db.get('SELECT 1 FROM problems WHERE title = ?', p.title)) continue;
      const emirates = p.emirates.join(',');
      const problem = Number(db.run(
        "INSERT INTO problems (service, title, recognise, emirates, phrases, status, created_at) VALUES (?,?,?,?,?,'pending',?)",
        p.service, p.title, p.recognise, emirates, p.phrases.join('\n'), db.stamp()).lastInsertRowid);
      const method = Number(db.run(
        "INSERT INTO methods (problem_id, name, emirates, official, office, steps, say, prepare, status, created_at) VALUES (?,?,?,1,?,?,?,?,'pending',?)",
        problem, p.name, emirates, p.office, p.steps.map(line).join('\n'), p.say, p.prepare.map((x) => x.text).join('\n'), db.stamp()).lastInsertRowid);
      for (const part of [...p.steps, ...p.prepare]) source('method', method, part.text, part);
      added.problems += 1;
    }
    if (added.offices || added.problems) db.audit('system', 'official.add', `${added.problems} routes, ${added.offices} offices`);
  });
  return added;
}
