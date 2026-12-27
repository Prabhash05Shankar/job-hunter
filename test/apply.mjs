// Applying and lookup with real Claude against the fake site. Own data folder and ports.
import { spawn } from 'node:child_process'; import { mkdtempSync } from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import { DatabaseSync } from 'node:sqlite';
const DIR = mkdtempSync(path.join(os.tmpdir(), 'jh-')), base = 'http://127.0.0.1:5017', adm = 'http://127.0.0.1:5018', B = '5738d731-09ca-4041-9c72-dea79d52ea98';
const srv = spawn(process.execPath, ['--no-warnings', 'server/main.mjs'], { env: { ...process.env, JH_PORT: 5017, JH_URL: base, JH_TEST: '1', JH_DATA: DIR }, stdio: ['ignore', 'pipe', 'inherit'] });
await new Promise(r => srv.stdout.once('data', r));
const token = (await fetch(base + '/api/pair', { method: 'POST', body: JSON.stringify({ code: /#pair=(\w+)/.exec(await fetch(adm).then(r => r.text()))[1] }) }).then(r => r.json())).token;
const api = async (p, method = 'GET', b) => { const r = await fetch(base + '/api' + p, { method, headers: { authorization: 'Bearer ' + token }, body: b && JSON.stringify(b) }); return { s: r.status, j: await r.json() }; };
const ok = (n, v) => { console.log(v ? 'ok  ' : 'FAIL', n); if (!v) process.exitCode = 1; }, db = new DatabaseSync(path.join(DIR, 'jobhunter.db'));
db.prepare('INSERT INTO browsers VALUES(?,?,1)').run(B, 'Browser 2'); db.exec("INSERT INTO details(owner,question,key,answer,updated) VALUES('me@mail.com','What is your notice period?','what is your notice period','30 days',1)");
const cfg = JSON.stringify({ domain: 'Android', platform: 'test', email: 'tester@example.com', browser_id: B, modes: [], location: '', max_jobs: 5, resume: 'Android developer, 3 years Kotlin. Lives in Pune. me@mail.com' });
db.prepare("INSERT INTO sessions(id,kind,title,config,status,step,created) VALUES(1,'search','Android · Test',?,'done','Found 3',1)").run(cfg);
const add = db.prepare("INSERT INTO jobs(id,session_id,platform,url,title,company,score) VALUES(?,1,'test',?,?,?,?)"); add.run(1, adm + '/mock/job/1', 'Android Developer', 'Acme Apps', 90); add.run(2, adm + '/mock/job/2', 'Senior Accountant', 'Ledger Co', 10); add.run(3, adm + '/mock/job/3', 'Kotlin Engineer', 'RideCo', 80);
try {
  ok('nothing selected is refused', (await api('/sessions/1/apply', 'POST', { jobs: [] })).s === 400);
  const a = (await api('/sessions/1/apply', 'POST', { jobs: [1, 3] })).j.id, l = (await api('/lookup', 'POST', { platform: 'test', email: 'tester@example.com', browser_id: B })).j.id;
  ok('same jobs cannot be queued twice', (await api('/sessions/1/apply', 'POST', { jobs: [1, 3] })).s === 400);
  const end = Date.now() + 200e3; let st, A, L; do {
    await new Promise(r => setTimeout(r, 700)); st = (await api('/state')).j; A = st.sessions.find(s => s.id === a); L = st.sessions.find(s => s.id === l);
    for (const q of st.questions) { console.log('     asked:', q.question); await api(`/questions/${q.id}/answer`, 'POST', { answer: '12', remember: true }); }
  } while ([A, L].some(s => ['queued', 'running'].includes(s.status)) && Date.now() < end);
  const jobs = (await api('/sessions/' + a)).j, sent = JSON.parse(await fetch(adm + '/mock/sent').then(r => r.text()));
  console.log(JSON.stringify({ A: [A.status, A.step], log: jobs.events.map(e => e.text).reverse(), jobs: jobs.jobs.map(j => [j.title, j.apply_status, j.apply_note]), sent, L: [L.status, L.step], items: st.items.map(i => [i.kind, i.who, i.text, i.unread]) }, null, 1));
  ok('apply session finishes', A.status === 'done'); ok('site received exactly one application, for the approved job', sent.length === 1 && sent[0].id === '1'); ok('answers were right', /30/.test(sent[0]?.notice) && /12/.test(sent[0]?.salary));
  ok('company-site job left for the user', jobs.jobs.find(j => j.id === 3).apply_status === 'external'); ok('unticked job untouched', db.prepare('SELECT apply_status s FROM jobs WHERE id=2').get().s === '');
  ok('lookup finishes with all three', L.status === 'done' && ['notification', 'connection', 'message'].every(k => st.items.some(i => i.kind === k)));
  await api('/sessions/1', 'DELETE'); await api('/sessions/' + a, 'DELETE'); ok('applied job is remembered after deleting', (await api('/applied')).j.length === 1);
} catch (e) { console.error(e); process.exitCode = 1; } finally { srv.kill(); }
