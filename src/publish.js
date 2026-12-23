// The only code that makes a problem, a method or an office public.
import { checkPublic, containsName } from './safety.js';
import { sha256 } from './db.js';
import t from './text/en.js';

// fields: what the admin edits and the seal covers. readable: what a visitor will read, so it is checked for names.
export const KINDS = {
  problem: { table: 'problems', fields: ['service', 'title', 'recognise', 'emirates', 'phrases'], readable: ['title', 'recognise'] },
  method: { table: 'methods', fields: ['label', 'name', 'emirates', 'steps', 'say', 'prepare', 'deadline'], readable: ['label', 'name', 'steps', 'say', 'prepare', 'deadline'] },
  office: { table: 'offices', fields: ['name', 'emirates', 'services', 'handles', 'not_accept', 'wait_first', 'contact'], readable: ['name', 'handles', 'not_accept', 'wait_first', 'contact'] },
};
export const VISITOR_PROBLEM_FIELDS = ['service', 'title', 'recognise'];
// What a visitor may send. A version label is only ever written by the admin.
export const VISITOR_METHOD_FIELDS = ['name', 'steps', 'say', 'prepare', 'deadline'];

const readable = (kind, values) => Object.fromEntries(KINDS[kind].readable.map((f) => [f, values[f] ?? '']));

export const contentHash = (kind, values) => sha256(JSON.stringify(KINDS[kind].fields.map((f) => values[f] ?? '')));

// "Long Name of an Authority (LNA)" may be written either way.
const spellings = (name) => {
  const short = name.match(/\(([^)]+)\)/)?.[1];
  return [name, name.replace(/\s*\([^)]*\)/g, '').trim(), short].filter(Boolean);
};
export const officeNames = (db) =>
  db.all("SELECT name FROM offices WHERE status = 'approved' AND hidden = 0").flatMap((o) => spellings(o.name));

export function review(db, kind, values) {
  const allowed = officeNames(db);
  // An office being reviewed is naming itself.
  if (kind === 'office' && values.name) allowed.push(...spellings(values.name));
  return checkPublic(readable(kind, values), db.blockedNames(), allowed);
}

const REQUIRED = {
  problem: (v) => Object.hasOwn(t.services, v.service) && v.title && v.recognise,
  method: (v) => v.steps,
  office: (v) => v.name && v.handles,
};

// seenHash: hash of the text the admin was shown with its warnings. acks: warnings they ticked.
export function publish(db, { kind, id, problemId, parentId = null, values, seenHash, acks, confirmed }) {
  const { table, fields } = KINDS[kind];
  const check = review(db, kind, values);
  const isVersion = kind === 'method' && Boolean(parentId || (id && db.get('SELECT parent_id FROM methods WHERE id = ?', id)?.parent_id));
  if (!REQUIRED[kind](values) || (isVersion && !values.label)) return { ok: false, reason: 'missing', check };
  if (kind === 'method') {
    const problem = db.get('SELECT status FROM problems WHERE id = ?', problemId);
    if (!problem) return { ok: false, reason: 'notFound', check };
    if (problem.status !== 'approved') return { ok: false, reason: 'problemFirst', check };
  }
  if (check.blocked.length) return { ok: false, reason: 'blocked', check };
  if (seenHash !== contentHash(kind, values)) return { ok: false, reason: 'changed', check };
  if (!confirmed || !check.warnings.every((w) => acks.includes(w.key))) return { ok: false, reason: 'tickAll', check };

  const args = fields.map((f) => values[f] || (f === 'emirates' ? 'all' : ''));
  let savedId = id;
  if (id) {
    // Publishing a method or office again means the admin has checked it, so the date is renewed.
    const date = kind === 'problem' ? 'COALESCE(published_at, ?)' : '?';
    db.run(`UPDATE ${table} SET ${fields.map((f) => `${f} = ?`).join(', ')}, status = 'approved', hidden = 0, published_at = ${date}
      ${kind === 'problem' ? ', review_text = NULL' : ''} WHERE id = ?`, ...args, db.stamp(), id);
  } else {
    const more = kind === 'method' ? { problem_id: problemId, parent_id: parentId } : kind === 'office' ? { key: `office-${sha256(values.name).slice(0, 12)}` } : {};
    const columns = [...fields, ...Object.keys(more), 'created_at', 'published_at'];
    savedId = Number(db.run(`INSERT INTO ${table} (${columns.join(', ')}, status) VALUES (${columns.map(() => '?').join(',')}, 'approved')`,
      ...args, ...Object.values(more), db.stamp(), db.stamp()).lastInsertRowid);
  }
  db.audit('admin', `${kind}.publish`, `${kind} ${savedId}`);
  return { ok: true, id: savedId, check };
}

// Last safety net: a name added to the list after publishing hides the item at once.
export function visible(db, kind, row) {
  const names = db.blockedNames();
  return Object.values(readable(kind, row)).every((text) => names.every((n) => !containsName(text, n)));
}

export function publicProblems(db) {
  return db.all("SELECT * FROM problems WHERE status = 'approved' AND hidden = 0 ORDER BY id DESC").filter((p) => visible(db, 'problem', p));
}

export function publicProblem(db, id) {
  const row = db.get("SELECT * FROM problems WHERE id = ? AND status = 'approved' AND hidden = 0", id);
  return row && visible(db, 'problem', row) ? row : null;
}

export function publicMethods(db, problemId) {
  return db.all("SELECT * FROM methods WHERE problem_id = ? AND status = 'approved' AND hidden = 0 ORDER BY id", problemId)
    .filter((m) => visible(db, 'method', m));
}

export function publicOffices(db) {
  return db.all("SELECT * FROM offices WHERE status = 'approved' AND hidden = 0 ORDER BY id").filter((o) => visible(db, 'office', o));
}

export const sourcesOf = (db, kind, id) => db.all('SELECT * FROM sources WHERE kind = ? AND item_id = ? ORDER BY id', kind, id);
