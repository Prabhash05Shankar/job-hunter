import { DatabaseSync } from 'node:sqlite';
import { mkdirSync } from 'node:fs';
import path from 'node:path';

export const DATA = path.resolve(process.env.JH_DATA || path.join(import.meta.dirname, '..', 'data'));
mkdirSync(path.join(DATA, 'resumes'), { recursive: true });
export const db = new DatabaseSync(path.join(DATA, 'jobhunter.db'));
db.exec(`
PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON;
CREATE TABLE IF NOT EXISTS devices(id INTEGER PRIMARY KEY, name TEXT, token_hash TEXT UNIQUE, created INTEGER, last_seen INTEGER);
CREATE TABLE IF NOT EXISTS browsers(id TEXT PRIMARY KEY, name TEXT, seen INTEGER);
CREATE TABLE IF NOT EXISTS resumes(id INTEGER PRIMARY KEY, name TEXT, file TEXT, text TEXT, created INTEGER);
CREATE TABLE IF NOT EXISTS searches(id INTEGER PRIMARY KEY, domain TEXT NOT NULL, platform TEXT NOT NULL, email TEXT NOT NULL,
  browser_id TEXT NOT NULL, resume_id INTEGER NOT NULL REFERENCES resumes(id), modes TEXT DEFAULT '[]', location TEXT DEFAULT '',
  max_jobs INTEGER DEFAULT 20, sched_kind TEXT DEFAULT 'none', sched_value TEXT DEFAULT '', next_run INTEGER, created INTEGER);
CREATE TABLE IF NOT EXISTS sessions(id INTEGER PRIMARY KEY, search_id INTEGER, title TEXT, config TEXT, status TEXT, step TEXT,
  trigger TEXT, created INTEGER, started INTEGER, ended INTEGER);
CREATE TABLE IF NOT EXISTS events(id INTEGER PRIMARY KEY, session_id INTEGER REFERENCES sessions(id) ON DELETE CASCADE, at INTEGER, kind TEXT, text TEXT);
CREATE TABLE IF NOT EXISTS jobs(id INTEGER PRIMARY KEY, session_id INTEGER REFERENCES sessions(id) ON DELETE CASCADE, platform TEXT, url TEXT, title TEXT,
  company TEXT, location TEXT, mode TEXT, score INTEGER, why TEXT, hr_email TEXT, found INTEGER, UNIQUE(platform, url));
CREATE TABLE IF NOT EXISTS details(id INTEGER PRIMARY KEY, question TEXT, key TEXT UNIQUE, answer TEXT, updated INTEGER);
CREATE TABLE IF NOT EXISTS questions(id INTEGER PRIMARY KEY, session_id INTEGER REFERENCES sessions(id) ON DELETE CASCADE, kind TEXT, question TEXT, why TEXT, options TEXT,
  data TEXT, status TEXT DEFAULT 'open', answer TEXT, created INTEGER, answered INTEGER);
`);
db.exec(`CREATE TABLE IF NOT EXISTS items(id INTEGER PRIMARY KEY, session_id INTEGER, platform TEXT, email TEXT, kind TEXT, who TEXT, text TEXT, when_text TEXT, url TEXT, unread INTEGER,
  hidden INTEGER DEFAULT 0, found INTEGER, UNIQUE(platform, email, kind, who, text))`);
const add = (table, col, def) => { if (!db.prepare('SELECT 1 FROM pragma_table_info(?) WHERE name=?').get(table, col)) db.exec(`ALTER TABLE ${table} ADD COLUMN ${col} ${def}`); };
add('sessions', 'kind', "TEXT DEFAULT 'search'"); add('searches', 'auto_apply', 'INTEGER DEFAULT 0');
add('jobs', 'apply_status', "TEXT DEFAULT ''"); add('jobs', 'apply_note', "TEXT DEFAULT ''"); add('jobs', 'apply_session', 'INTEGER'); add('jobs', 'applied_at', 'INTEGER');
if (!db.prepare("SELECT 1 FROM pragma_table_info('jobs') WHERE name='hidden'").get()) db.exec('ALTER TABLE jobs ADD COLUMN hidden INTEGER DEFAULT 0');
export const all = (q, ...a) => db.prepare(q).all(...a);
export const get = (q, ...a) => db.prepare(q).get(...a);
export const run = (q, ...a) => db.prepare(q).run(...a);
