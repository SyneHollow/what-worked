import { DatabaseSync } from 'node:sqlite';
import { createHash, createHmac, randomBytes } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';

const SCHEMA = `
CREATE TABLE IF NOT EXISTS problems (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  service TEXT NOT NULL,
  title TEXT NOT NULL,
  recognise TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('pending','approved')),
  review_text TEXT,               -- cleaned paste, private, cleared on review
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS methods (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  problem_id INTEGER NOT NULL REFERENCES problems(id) ON DELETE CASCADE,
  steps TEXT NOT NULL,
  say TEXT NOT NULL DEFAULT '',
  prepare TEXT NOT NULL DEFAULT '',
  deadline TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL CHECK (status IN ('pending','approved')),
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS attempts (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  method_id INTEGER NOT NULL REFERENCES methods(id) ON DELETE CASCADE,
  owner_hash TEXT NOT NULL,
  created_at TEXT NOT NULL,
  UNIQUE (method_id, owner_hash)
);
CREATE TABLE IF NOT EXISTS results (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  attempt_id INTEGER NOT NULL UNIQUE REFERENCES attempts(id) ON DELETE CASCADE,
  outcome TEXT NOT NULL CHECK (outcome IN ('worked','partly','failed')),
  days INTEGER,
  different TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL CHECK (status IN ('pending','approved','rejected')),
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS admin_sessions (
  token_hash TEXT PRIMARY KEY,
  csrf TEXT NOT NULL,
  expires_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS blocked_names (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL UNIQUE
);
CREATE TABLE IF NOT EXISTS audit_log (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  at TEXT NOT NULL,
  actor TEXT NOT NULL,
  action TEXT NOT NULL,
  target TEXT NOT NULL DEFAULT ''
);
CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS dismissed_splits (
  method_id INTEGER NOT NULL REFERENCES methods(id) ON DELETE CASCADE,
  phrase TEXT NOT NULL,
  PRIMARY KEY (method_id, phrase)
);
CREATE TABLE IF NOT EXISTS reports (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  problem_id INTEGER NOT NULL REFERENCES problems(id) ON DELETE CASCADE,
  owner_hash TEXT NOT NULL,
  at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS reports_by_problem ON reports (problem_id, at);
CREATE TABLE IF NOT EXISTS follows (
  owner_hash TEXT NOT NULL,
  service TEXT NOT NULL,
  PRIMARY KEY (owner_hash, service)
);
CREATE TABLE IF NOT EXISTS alerts (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  problem_id INTEGER NOT NULL REFERENCES problems(id) ON DELETE CASCADE,
  status TEXT NOT NULL CHECK (status IN ('pending','live','dismissed','expired')),
  recent INTEGER NOT NULL,
  usual REAL NOT NULL,
  created_at TEXT NOT NULL,
  decided_at TEXT
);
CREATE TABLE IF NOT EXISTS offices (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  key TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  emirates TEXT NOT NULL DEFAULT 'all',
  services TEXT NOT NULL DEFAULT '',   -- types of problem it handles, for the finder
  handles TEXT NOT NULL DEFAULT '',
  not_accept TEXT NOT NULL DEFAULT '',
  wait_first TEXT NOT NULL DEFAULT '',
  contact TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL CHECK (status IN ('pending','approved')),
  hidden INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  published_at TEXT
);
-- The messages of the game: one for each reply they may give. ar_checked: a native speaker has read the Arabic.
CREATE TABLE IF NOT EXISTS moves (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  problem_id INTEGER NOT NULL REFERENCES problems(id) ON DELETE CASCADE,
  move TEXT NOT NULL,
  en TEXT NOT NULL,
  ar TEXT NOT NULL,
  ar_checked INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL CHECK (status IN ('pending','approved')),
  UNIQUE (problem_id, move)
);
-- Finished cases that people agreed to share. No person, no text, no amount and no exact date.
CREATE TABLE IF NOT EXISTS plays (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  problem_id INTEGER NOT NULL REFERENCES problems(id) ON DELETE CASCADE,
  answers TEXT NOT NULL,
  replies TEXT NOT NULL,
  result TEXT NOT NULL CHECK (result IN ('worked','partly','failed')),
  days INTEGER NOT NULL,
  month TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('pending','approved'))
);
-- Where each official statement was read. The monthly check looks for the quote again.
CREATE TABLE IF NOT EXISTS sources (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  kind TEXT NOT NULL CHECK (kind IN ('method','office','move')),
  item_id INTEGER NOT NULL,
  about TEXT NOT NULL,
  url TEXT NOT NULL,
  quote TEXT NOT NULL,
  read_on TEXT NOT NULL,
  state TEXT NOT NULL DEFAULT 'ok' CHECK (state IN ('ok','changed','unreachable')),
  checked_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS sources_by_item ON sources (kind, item_id);
CREATE TRIGGER IF NOT EXISTS method_sources_gone AFTER DELETE ON methods
  BEGIN DELETE FROM sources WHERE kind = 'method' AND item_id = old.id; END;
CREATE TRIGGER IF NOT EXISTS office_sources_gone AFTER DELETE ON offices
  BEGIN DELETE FROM sources WHERE kind = 'office' AND item_id = old.id; END;
CREATE TRIGGER IF NOT EXISTS move_sources_gone AFTER DELETE ON moves
  BEGIN DELETE FROM sources WHERE kind = 'move' AND item_id = old.id; END;
`;

// Columns added after Stage 1, so an existing database keeps its data.
const ADDED_COLUMNS = [
  ['methods', 'parent_id', 'INTEGER REFERENCES methods(id) ON DELETE SET NULL'],
  ['methods', 'label', "TEXT NOT NULL DEFAULT ''"],
  ['methods', 'published_at', 'TEXT'],
  ['problems', 'published_at', 'TEXT'],
  ['problems', 'hidden', 'INTEGER NOT NULL DEFAULT 0'],
  ['methods', 'hidden', 'INTEGER NOT NULL DEFAULT 0'],
  ['problems', 'emirates', "TEXT NOT NULL DEFAULT 'all'"],
  ['problems', 'phrases', "TEXT NOT NULL DEFAULT ''"],   // everyday wordings used only for search, never shown
  ['methods', 'name', "TEXT NOT NULL DEFAULT ''"],
  ['methods', 'emirates', "TEXT NOT NULL DEFAULT 'all'"],
  ['methods', 'official', 'INTEGER NOT NULL DEFAULT 0'],
  ['methods', 'office', "TEXT NOT NULL DEFAULT ''"],
  ['results', 'step', 'INTEGER'],
  ['results', 'money', "TEXT NOT NULL DEFAULT ''"],
];

// A database from before the game accepts only two kinds of source. SQLite cannot change such a rule, so the table is copied.
function widenSources(sql) {
  const made = sql.prepare("SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'sources'").get().sql;
  if (made.includes("'move'")) return;
  sql.exec(`BEGIN;
    DROP TRIGGER IF EXISTS method_sources_gone; DROP TRIGGER IF EXISTS office_sources_gone; DROP TRIGGER IF EXISTS move_sources_gone;
    DROP INDEX IF EXISTS sources_by_item;
    ALTER TABLE sources RENAME TO sources_before;
    ${SCHEMA}
    INSERT INTO sources (id, kind, item_id, about, url, quote, read_on, state, checked_at)
      SELECT id, kind, item_id, about, url, quote, read_on, state, checked_at FROM sources_before;
    DROP TABLE sources_before;
    COMMIT;`);
}

export const sha256 = (s) => createHash('sha256').update(s).digest('hex');
export const randomToken = () => randomBytes(24).toString('base64url');

export function openDb(path, now = () => new Date()) {
  if (path !== ':memory:') mkdirSync(dirname(path), { recursive: true });
  const sql = new DatabaseSync(path);
  // secure_delete overwrites removed text with zeros, so deleted pastes do not linger in the file.
  sql.exec('PRAGMA foreign_keys = ON; PRAGMA secure_delete = ON; PRAGMA journal_mode = DELETE; PRAGMA busy_timeout = 3000;');
  sql.exec(SCHEMA);
  widenSources(sql);
  for (const [table, column, type] of ADDED_COLUMNS) {
    if (!sql.prepare(`PRAGMA table_info(${table})`).all().some((c) => c.name === column)) {
      sql.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${type}`);
    }
  }

  const db = {
    now,
    stamp: () => now().toISOString(),
    all: (q, ...p) => sql.prepare(q).all(...p),
    get: (q, ...p) => sql.prepare(q).get(...p),
    run: (q, ...p) => sql.prepare(q).run(...p),
    audit(actor, action, target = '', at = db.stamp()) {
      db.run('INSERT INTO audit_log (at, actor, action, target) VALUES (?,?,?,?)', at, actor, action, target);
    },
    meta: (key) => db.get('SELECT value FROM meta WHERE key = ?', key)?.value,
    setMeta: (key, value) => db.run('INSERT INTO meta (key, value) VALUES (?,?) ON CONFLICT(key) DO UPDATE SET value = excluded.value', key, value),
    blockedNames: () => db.all('SELECT name FROM blocked_names ORDER BY name').map((r) => r.name),
    // Private link for an attempt: its number plus a signature only this server can make.
    attemptToken(id) {
      return `${id}.${createHmac('sha256', db.meta('secret')).update(`attempt:${id}`).digest('base64url').slice(0, 32)}`;
    },
    // All of it is saved, or none of it. fn returns false to undo.
    together(fn) {
      sql.exec('BEGIN');
      try {
        const result = fn();
        sql.exec(result === false ? 'ROLLBACK' : 'COMMIT');
        return result;
      } catch (error) {
        sql.exec('ROLLBACK');
        throw error;
      }
    },
    close: () => sql.close(),
  };
  if (!db.meta('secret')) db.setMeta('secret', randomToken());
  return db;
}
