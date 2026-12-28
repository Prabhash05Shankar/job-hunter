import { DatabaseSync } from 'node:sqlite';
import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { ownerOf } from './logic.mjs';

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
CREATE TABLE IF NOT EXISTS details(id INTEGER PRIMARY KEY, owner TEXT NOT NULL, question TEXT, key TEXT, answer TEXT, updated INTEGER, UNIQUE(owner, key));
CREATE TABLE IF NOT EXISTS questions(id INTEGER PRIMARY KEY, session_id INTEGER REFERENCES sessions(id) ON DELETE CASCADE, kind TEXT, question TEXT, why TEXT, options TEXT,
  data TEXT, status TEXT DEFAULT 'open', answer TEXT, created INTEGER, answered INTEGER);
`);
db.exec(`CREATE TABLE IF NOT EXISTS items(id INTEGER PRIMARY KEY, session_id INTEGER, platform TEXT, email TEXT, kind TEXT, who TEXT, text TEXT, when_text TEXT, url TEXT, unread INTEGER,
  hidden INTEGER DEFAULT 0, found INTEGER, UNIQUE(platform, email, kind, who, text))`);
const add = (table, col, def) => { if (!db.prepare('SELECT 1 FROM pragma_table_info(?) WHERE name=?').get(table, col)) db.exec(`ALTER TABLE ${table} ADD COLUMN ${col} ${def}`); };
if (!db.prepare("SELECT 1 FROM pragma_table_info('details') WHERE name='owner'").get()) {
  // Answers saved before they were kept per person: they came from the resume in use then.
  const r = db.prepare('SELECT r.text FROM resumes r LEFT JOIN searches s ON s.resume_id=r.id ORDER BY s.id IS NULL, s.id DESC, r.id DESC LIMIT 1').get();
  db.exec(`BEGIN; ALTER TABLE details RENAME TO details_old;
    CREATE TABLE details(id INTEGER PRIMARY KEY, owner TEXT NOT NULL, question TEXT, key TEXT, answer TEXT, updated INTEGER, UNIQUE(owner, key));`);
  db.prepare('INSERT INTO details SELECT id,?,question,key,answer,updated FROM details_old').run(ownerOf(r?.text));
  db.exec('DROP TABLE details_old; COMMIT');
}
add('sessions', 'kind', "TEXT DEFAULT 'search'"); add('searches', 'auto_apply', 'INTEGER DEFAULT 0'); add('searches', 'consent', 'INTEGER DEFAULT 0');
add('searches', 'accounts', 'TEXT');
// One row per platform of each saved search. Searches saved before they could have several use their single platform.
db.exec(`CREATE TEMP VIEW search_accounts AS SELECT s.id search_id, s.browser_id, a.value->>'platform' platform, a.value->>'email' email
  FROM searches s, json_each(coalesce(s.accounts, json_array(json_object('platform', s.platform, 'email', s.email)))) a`);
add('jobs', 'apply_status', "TEXT DEFAULT ''"); add('jobs', 'apply_note', "TEXT DEFAULT ''"); add('jobs', 'apply_session', 'INTEGER'); add('jobs', 'applied_at', 'INTEGER'); add('jobs', 'review_session', 'INTEGER'); // the session that took a closer look; 0 when that session was deleted
if (!db.prepare("SELECT 1 FROM pragma_table_info('jobs') WHERE name='hidden'").get()) db.exec('ALTER TABLE jobs ADD COLUMN hidden INTEGER DEFAULT 0');
// People at a company the user asked to connect with. A person is contacted once per account, ever.
db.exec(`CREATE TABLE IF NOT EXISTS contacts(id INTEGER PRIMARY KEY, platform TEXT, email TEXT, url TEXT, name TEXT, role TEXT, title TEXT, company TEXT, job_id INTEGER, job_title TEXT, resume_id INTEGER, browser_id TEXT,
    status TEXT, note TEXT DEFAULT '', session_id INTEGER, message_session INTEGER, created INTEGER, messaged_at INTEGER, hidden INTEGER DEFAULT 0, UNIQUE(platform, email, url));
  CREATE TABLE IF NOT EXISTS outreach(platform TEXT, email TEXT, enabled INTEGER DEFAULT 0, message TEXT, daily INTEGER DEFAULT 10, blocked_until INTEGER DEFAULT 0, checked INTEGER DEFAULT 0, PRIMARY KEY(platform, email))`);
// Repairs jobs still linked to a deleted session whose number was used again.
db.exec('UPDATE jobs SET apply_session=NULL WHERE apply_session IS NOT NULL AND NOT EXISTS(SELECT 1 FROM sessions s WHERE s.id=apply_session AND (applied_at IS NULL OR applied_at>=s.created))');
export const saveDetail = (owner, question, key, answer) => db.prepare('INSERT INTO details(owner,question,key,answer,updated) VALUES(?,?,?,?,?) ON CONFLICT(owner,key) DO UPDATE SET answer=excluded.answer, updated=excluded.updated').run(owner, question, key, answer, Date.now());
export const all = (q, ...a) => db.prepare(q).all(...a);
export const get = (q, ...a) => db.prepare(q).get(...a);
export const run = (q, ...a) => db.prepare(q).run(...a);
