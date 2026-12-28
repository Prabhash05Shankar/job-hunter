// Turning on the server from a phone. No Claude or browser; own data folder and ports.
import { spawn, execFileSync } from 'node:child_process'; import { mkdtempSync } from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import { DatabaseSync } from 'node:sqlite'; import { createHash } from 'node:crypto';
const DIR = mkdtempSync(path.join(os.tmpdir(), 'jh-')), env = { ...process.env, JH_PORT: 4927, JH_URL: 'http://127.0.0.1:4927', JH_DATA: DIR }, helper = 'http://127.0.0.1:4926', base = 'http://127.0.0.1:4927';
const ok = (n, v) => { console.log(v ? 'ok  ' : 'FAIL', n); if (!v) process.exitCode = 1; };
const node = (file, stdio) => spawn(process.execPath, ['--no-warnings', file], { env, stdio }), ended = c => new Promise(r => c.once('exit', r));
const call = (p, method = 'GET', token = 'phone') => fetch(helper + p, { method, headers: { authorization: 'Bearer ' + token } }).then(async r => ({ s: r.status, j: await r.json() }));
const pids = () => [...new Set(execFileSync('netstat', ['-ano', '-p', 'TCP'], { encoding: 'utf8' }).split('\n').filter(l => /127\.0\.0\.1:4927\s.*LISTENING/.test(l)).map(l => Number(l.trim().split(/\s+/).pop())))];
const stop = async () => { for (const p of pids()) process.kill(p); while (pids().length) await new Promise(r => setTimeout(r, 100)); };

// A first run makes the database; then the server is off, as after a restart.
const first = node('server/main.mjs', ['ignore', 'pipe', 'inherit']); await new Promise(r => first.stdout.once('data', r)); first.kill(); await ended(first);
const sql = (q, ...a) => { const db = new DatabaseSync(path.join(DIR, 'jobhunter.db')); try { return db.prepare(q)[q.startsWith('SELECT') ? 'get' : 'run'](...a); } finally { db.close(); } };
sql('INSERT INTO devices(name,token_hash,created,last_seen) VALUES(?,?,1,1)', 'Phone', createHash('sha256').update('phone').digest('hex'));
const starter = node('server/starter.mjs', ['ignore', 'pipe', 'inherit']); await new Promise(r => starter.stdout.once('data', r));
try {
  ok('other phones are refused', (await call('/status', 'GET', 'nope')).s === 401 && (await call('/start', 'POST', 'nope')).s === 401 && !pids().length);
  let r = await call('/status'); ok('server shown as off', r.s === 200 && r.j.starter && !r.j.running);
  ok('opening the start address does nothing', (await call('/start')).s === 404 && !pids().length);
  const two = await Promise.all([call('/start', 'POST'), call('/starter/start', 'POST')]); ok('two taps start one server', two.every(x => x.s === 200 && x.j.running) && pids().length === 1);
  ok('server works for the phone', (await fetch(base + '/api/state', { headers: { authorization: 'Bearer phone' } })).status === 200 && (await call('/status')).j.running);
  const pid = pids()[0]; ok('starting again keeps the same server', (await call('/start', 'POST')).s === 200 && pids()[0] === pid);
  sql("INSERT INTO sessions(id,title,config,status,step,created) VALUES(1,'Busy','{}','running','Working',1)");
  const second = node('server/main.mjs', 'ignore'); ok('a second server stops and leaves sessions alone', await ended(second) === 1 && sql('SELECT status FROM sessions').status === 'running');
  starter.kill(); await ended(starter); await new Promise(r => setTimeout(r, 500)); ok('server stays on without the helper', pids()[0] === pid);
} finally { starter.kill(); await stop(); }
