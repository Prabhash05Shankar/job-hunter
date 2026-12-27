// Search that applies by itself, with real Claude on the fake site. --other: the resume has a different email, so saved answers must not be used.
import { spawn } from 'node:child_process'; import { mkdtempSync } from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import { DatabaseSync } from 'node:sqlite';
const DIR = mkdtempSync(path.join(os.tmpdir(), 'jh-')), OTHER = process.argv.includes('--other'), P = OTHER ? 5217 : 5117, base = `http://127.0.0.1:${P}`, adm = `http://127.0.0.1:${P + 1}`, B = process.env.JH_BROWSER || '5738d731-09ca-4041-9c72-dea79d52ea98';
const srv = spawn(process.execPath, ['--no-warnings', 'server/main.mjs'], { env: { ...process.env, JH_PORT: P, JH_URL: base, JH_TEST: '1', JH_DATA: DIR }, stdio: ['ignore', 'pipe', 'inherit'] });
await new Promise(r => srv.stdout.once('data', r));
const token = (await fetch(base + '/api/pair', { method: 'POST', body: JSON.stringify({ code: /#pair=(\w+)/.exec(await fetch(adm).then(r => r.text()))[1] }) }).then(r => r.json())).token;
const api = (p, method = 'GET', b) => fetch(base + '/api' + p, { method, headers: { authorization: 'Bearer ' + token }, body: b && JSON.stringify(b) }).then(r => r.json());
const ok = (n, v) => { console.log(v ? 'ok  ' : 'FAIL', n); if (!v) process.exitCode = 1; }, db = new DatabaseSync(path.join(DIR, 'jobhunter.db'));
db.prepare('INSERT INTO browsers VALUES(?,?,1)').run(B, 'Browser'); db.exec("INSERT INTO details(owner,question,key,answer,updated) VALUES('me@mail.com','What is your notice period?','what is your notice period','30 days',1),('me@mail.com','What is your expected salary in LPA?','what is your expected salary in lpa','12',1); INSERT INTO resumes(id,name,file,text) VALUES(1,'cv','x','Android developer, 3 years Kotlin. Lives in Pune. " + (OTHER ? 'other' : 'me') + "@mail.com')");
try {
  const s = await api('/searches', 'POST', { domain: 'Android Developer', platform: 'test', email: 'tester@example.com', browser_id: B, resume_id: 1, max_jobs: 5, auto_apply: 1 });
  await api(`/searches/${s.id}/start`, 'POST'); const end = Date.now() + 240e3; let st, a;
  do { await new Promise(r => setTimeout(r, 800)); st = await api('/state'); a = st.sessions.find(x => x.kind === 'apply'); } while (!(a && !['queued', 'running'].includes(a.status)) && !st.questions.length && Date.now() < end);
  const sent = await fetch(adm + '/mock/sent').then(r => r.json()); console.log(st.sessions.map(x => `${x.title} | ${x.trigger} | ${x.status} | ${x.step}`).join('\n'), '\n', JSON.stringify(sent));
  if (OTHER) ok('a resume with another email is asked again', st.questions.length === 1 && sent.length === 0); else {
  ok('applying started by itself and finished', a?.trigger === 'auto' && a.status === 'done'); ok('one real application, none for the accountant job', sent.length === 1 && sent[0].id === '1'); ok('no question for saved details', st.questions.length === 0); }
} catch (e) { console.error(e); process.exitCode = 1; } finally { srv.kill(); }
