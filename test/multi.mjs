// One search on several platforms. No Claude or browser: sessions are created and then fail to start. --keep leaves the server up for a look.
import { spawn } from 'node:child_process'; import { mkdtempSync } from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import { DatabaseSync } from 'node:sqlite';
const DIR = process.env.JH_DATA = mkdtempSync(path.join(os.tmpdir(), 'jh-')), base = 'http://127.0.0.1:4947';
const srv = spawn(process.execPath, ['--no-warnings', 'server/main.mjs'], { env: { ...process.env, JH_PORT: 4947, JH_URL: base, JH_CLAUDE: 'no-such-program' }, stdio: ['ignore', 'pipe', 'inherit'] });
await new Promise(r => srv.stdout.once('data', r));
const code = async () => /#pair=(\w+)/.exec(await fetch('http://127.0.0.1:4948/').then(r => r.text()))[1];
const token = (await fetch(base + '/api/pair', { method: 'POST', body: JSON.stringify({ code: await code() }) }).then(r => r.json())).token;
const api = async (p, method = 'GET', b) => { const r = await fetch(base + '/api' + p, { method, headers: { authorization: 'Bearer ' + token }, body: b && JSON.stringify(b) }); return { s: r.status, j: await r.json() }; };
const ok = (n, v) => { console.log(v ? 'ok  ' : 'FAIL', n); if (!v) process.exitCode = 1; }, state = async () => (await api('/state')).j;
try {
  const db = new DatabaseSync(path.join(DIR, 'jobhunter.db'));
  db.exec("INSERT INTO browsers VALUES('b-1','Browser 1',1); INSERT INTO resumes(id,name,file,text) VALUES(1,'cv','x','Dev me@mail.com'); INSERT INTO searches(id,domain,platform,email,browser_id,resume_id) VALUES(1,'Old','naukri','old@mail.com','b-1',1)");
  const both = [{ platform: 'naukri', email: 'n@mail.com' }, { platform: 'indeed', email: 'i@mail.com' }], o = { domain: 'Android', browser_id: 'b-1', resume_id: 1, accounts: both };
  ok('a search saved before this still has its platform', JSON.stringify((await state()).searches[0].accounts) === '[{"platform":"naukri","email":"old@mail.com"}]');
  ok('no platform, or one without an email, is refused', (await api('/searches', 'POST', { ...o, accounts: [] })).s === 400 && /Indeed/.test((await api('/searches', 'POST', { ...o, accounts: [both[0], { platform: 'indeed', email: '' }] })).j.error));
  const id = (await api('/searches', 'POST', o)).j.id, of = async () => (await state()).sessions.filter(s => s.search_id === id);
  await api(`/searches/${id}/start`, 'POST'); let l = await of(); ok('starting it makes one session per platform', l.map(s => s.platform).sort().join() === 'indeed,naukri');
  ok('each session has its own account', db.prepare("SELECT group_concat(json_extract(config,'$.email')) e FROM (SELECT * FROM sessions WHERE search_id=? ORDER BY id)").get(id).e === 'n@mail.com,i@mail.com'); ok('both accounts can be looked up', (await state()).accounts.filter(a => /^[ni]@/.test(a.email)).length === 2);
  await api(`/searches/${id}/start`, 'POST', { platform: 'indeed' }); l = await of(); ok('run again uses only that platform', l.length === 3 && l[0].platform === 'indeed');
  await api('/searches/' + id, 'PUT', { ...o, accounts: [both[1]] }); ok('platforms can be changed', (await state()).searches.find(s => s.id === id).accounts.length === 1 && (await api(`/searches/${id}/start`, 'POST', { platform: 'naukri' })).s === 400);
  await api('/searches/' + id, 'PUT', o);
  db.exec("INSERT INTO sessions(id,kind,title,status) VALUES(90,'search','x','done'),(91,'search','y','done'); INSERT INTO jobs(id,session_id,platform,url,title,company,score,apply_status) VALUES(1,90,'naukri','https://n/1','Android Dev','Acme',90,'applied'),(2,91,'indeed','https://i/1','android dev ','ACME',90,''),(3,91,'indeed','https://i/2','Android Dev','Other',80,''),(4,91,'indeed','https://i/3','Android Dev','Low',20,'')");
  const { autoJobs } = await import('../server/worker.mjs'); ok('the same job is not applied to on two platforms', autoJobs(91, 50).join() === '3' && /Naukri/.test(db.prepare('SELECT apply_note n FROM jobs WHERE id=2').get().n));
  db.prepare("INSERT INTO sessions(kind,search_id,title,config,status) VALUES('search',?,'busy','{\"platform\":\"naukri\"}','running')").run(id); db.prepare("UPDATE searches SET sched_kind='every', sched_value='4', next_run=1 WHERE id=?").run(id);
  if (process.argv.includes('--keep')) { console.log('OPEN', `${base}/#pair=${await code()}`); await new Promise(r => setTimeout(r, 90e3)); }
  let auto; for (let i = 0; i < 20 && !auto?.length; i++) { await new Promise(r => setTimeout(r, 1000)); auto = (await of()).filter(s => s.trigger === 'schedule'); }
  ok('a schedule skips only the platform still running', auto.length === 1 && auto[0].platform === 'indeed');
} catch (e) { console.error(e); process.exitCode = 1; } finally { srv.kill(); }
