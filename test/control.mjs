// Stop and schedule checks against a server already running in test mode. Usage: node control.mjs <dataDir>
import { DatabaseSync } from 'node:sqlite'; import { execSync } from 'node:child_process'; import path from 'node:path';
const base = 'http://127.0.0.1:4817', page = await fetch('http://127.0.0.1:4818/').then(r => r.text());
let token = (await fetch(base + '/api/pair', { method: 'POST', body: JSON.stringify({ code: /#pair=(\w+)/.exec(page)[1], name: 'control' }) }).then(r => r.json())).token;
const api = (p, method = 'GET', b) => fetch(base + '/api' + p, { method, headers: { authorization: 'Bearer ' + token }, body: b && JSON.stringify(b) }).then(r => r.json());
const db = new DatabaseSync(path.join(process.argv[2], 'jobhunter.db')), wait = ms => new Promise(r => setTimeout(r, ms));
db.prepare('INSERT OR IGNORE INTO browsers VALUES(?,?,?)').run('5738d731-09ca-4041-9c72-dea79d52ea98', 'Browser 2', Date.now());
const rid = Number(db.prepare("INSERT INTO resumes(name,file,text,created) VALUES('Android resume.pdf','x','Android developer, 3 years Kotlin, Compose, Bluetooth',?)").run(Date.now()).lastInsertRowid);
const claudes = () => execSync('powershell -NoProfile -Command "@(Get-CimInstance Win32_Process -Filter \\"name=\'claude.exe\'\\" | Where-Object { $_.CommandLine -like \'*127.0.0.1:4818/mcp*\' }).Count"').toString().trim();
const ok = (n, v) => { console.log(v ? 'ok  ' : 'FAIL', n); if (!v) process.exitCode = 1; };
const s = await api('/searches', 'POST', { domain: 'Android Developer', platform: 'test', email: 'tester@example.com', browser_id: '5738d731-09ca-4041-9c72-dea79d52ea98', resume_id: rid, modes: ['remote', 'hybrid'], location: 'Bengaluru', max_jobs: 5, sched_kind: 'daily', sched_value: '21:00' });
const a = await api(`/searches/${s.id}/start`, 'POST'); await wait(7000); const before = claudes();
await api(`/sessions/${a.id}/stop`, 'POST'); await wait(2500);
const after = claudes(); ok(`stop ends its Claude process (before ${before}, after ${after})`, Number(before) === Number(after) + 1); ok('session shows stopped', (await api('/sessions/' + a.id)).status === 'stopped');
db.prepare('UPDATE searches SET next_run=1 WHERE id=?').run(s.id); let st; for (let i = 0; i < 18; i++) { await wait(1000); st = await api('/state'); if (st.sessions[0].trigger === 'schedule') break; }
ok('schedule starts a session', st.sessions[0].trigger === 'schedule'); ok('next run moved ahead', st.searches[0].next_run > Date.now());
