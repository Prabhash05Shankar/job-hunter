// Finding, checking and applying at the same time, with a stand-in for Claude. No browser; own data folder and ports.
import { spawn } from 'node:child_process'; import { mkdtempSync } from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import { DatabaseSync } from 'node:sqlite';
const ok = (n, v) => { console.log(v ? 'ok  ' : 'FAIL', n); if (!v) process.exitCode = 1; }, sleep = ms => new Promise(r => setTimeout(r, ms));
async function world(P, env, platforms, min, fn) {
  const DIR = mkdtempSync(path.join(os.tmpdir(), 'jh-')), base = `http://127.0.0.1:${P}`, adm = `http://127.0.0.1:${P + 1}`;
  const srv = spawn(process.execPath, ['--no-warnings', 'server/main.mjs'], { env: { ...process.env, JH_PORT: P, JH_URL: base, JH_TEST: '1', JH_WAIT: 1500, JH_DATA: DIR, JH_AGENT: path.join(import.meta.dirname, 'stand-in.mjs'), ...env }, stdio: ['ignore', 'pipe', 'inherit'] });
  await new Promise(r => srv.stdout.once('data', r));
  try {
    const token = (await fetch(base + '/api/pair', { method: 'POST', body: JSON.stringify({ code: /#pair=(\w+)/.exec(await fetch(adm).then(r => r.text()))[1] }) }).then(r => r.json())).token;
    const api = (p, method = 'GET', b) => fetch(base + '/api' + p, { method, headers: { authorization: 'Bearer ' + token }, body: b && JSON.stringify(b) }).then(r => r.json()), db = new DatabaseSync(path.join(DIR, 'jobhunter.db'));
    db.exec("INSERT INTO browsers VALUES('b-1','Browser',1); INSERT INTO resumes(id,name,file,text) VALUES(1,'cv','x','Android developer. me@mail.com')");
    const s = await api('/searches', 'POST', { domain: 'Android', accounts: platforms.map(platform => ({ platform, email: 'tester@example.com' })), browser_id: 'b-1', resume_id: 1, auto_apply: min }); await api(`/searches/${s.id}/start`, 'POST');
    const until = async (f, ms = 25e3) => { for (const end = Date.now() + ms; Date.now() < end; await sleep(150)) { const st = await api('/state'); if (f(st)) return st; } return api('/state'); };
    await fn({ api, db, until, idle: st => st.sessions.every(x => !['queued', 'running'].includes(x.status)), job: (c, p = 'test') => db.prepare('SELECT * FROM jobs WHERE company=? AND platform=?').get(c, p) });
  } finally { srv.kill(); }
}
const both = (P, name, env) => world(P, env, ['test', 'indeed'], 1, async ({ db, until, idle, job, api }) => {
  const st = await until(x => x.sessions.length === 5 && idle(x), 45e3); ok(name + ': Indeed goes straight to applying', st.sessions.filter(s => s.platform === 'indeed').map(s => s.kind).sort().join() === 'apply,search');
  ok(name + ': two platforms share one question', st.questions.length === 1 && job('Salary').apply_status === 'waiting' && job('Salary I', 'indeed').apply_status === 'waiting');
  ok(name + ': the same job is sent once', db.prepare("SELECT count(*) n FROM jobs WHERE company='Good' AND apply_status='applied'").get().n === 1);
  await api(`/questions/${st.questions[0].id}/answer`, 'POST', { answer: '18 LPA', remember: true }); await until(x => x.sessions.length === 7 && idle(x)); ok(name + ': one answer applies on both', job('Salary').apply_status === 'applied' && job('Salary I', 'indeed').apply_status === 'applied');
});
await Promise.all([
  world(5617, {}, ['test'], 70, async ({ api, db, until, idle, job }) => {
    let st = await until(x => x.sessions.length === 3 && x.sessions.every(s => s.status === 'running')); ok('finding, checking and applying run at the same time', st.sessions.map(s => s.kind).join() === 'apply,check,search' && st.sessions.every(s => s.status === 'running'));
    st = await until(idle); const by = k => st.sessions.find(s => s.kind === k); ok('one session of each kind, all finished', st.sessions.length === 3 && st.sessions.every(s => s.status === 'done'));
    ok('the first match was sent before the search ended', job('Good').apply_status === 'applied' && job('Good').applied_at < by('search').ended);
    ok('a poor match is left out with its new score', job('Poor').apply_status === '' && job('Poor').score === 30 && /30%/.test(job('Poor').apply_note)); ok('a closed job is not applied to', job('Closed').apply_status === 'closed');
    ok('the missing detail is asked once and holds only its job', st.questions.length === 1 && job('Salary').apply_status === 'waiting'); ok('counts are right', by('check').jobs === 4 && by('apply').jobs === 1);
    ok('checking may open only the current job and never click', job('Good').score === 85);
    const alerts = await api('/alerts?since=1'); ok('no alert for a finished check', !alerts.sessions.some(s => s.id === by('check').id) && alerts.sessions.length === 2);
    await api(`/questions/${st.questions[0].id}/answer`, 'POST', { answer: '18 LPA', remember: false }); await until(x => x.sessions.length === 4 && idle(x)); ok('answering applies to the job that waited', job('Salary').apply_status === 'applied' && /18 LPA/.test(job('Salary').apply_note));
    await api('/sessions/' + by('check').id, 'DELETE'); ok('deleting the check keeps the jobs', job('Poor').review_session === 0 && job('Good').apply_status === 'applied');
  }),
  both(5627, 'asked early', {}), both(5647, 'asked while the other waits', { JH_LATE_ASK: '5500', JH_WAIT: 6000 }),
  world(5637, { JH_SLOW_CHECK: '1' }, ['test'], 70, async ({ api, until, idle, job }) => {
    let st = await until(x => x.sessions.some(s => s.kind === 'check' && s.status === 'running')); await sleep(500); await api(`/sessions/${st.sessions.find(s => s.kind === 'check').id}/stop`, 'POST');
    st = await until(x => idle(x) && x.sessions.some(s => s.kind === 'search' && s.status === 'done')); ok('a stopped check stays stopped and nothing is sent', st.sessions.length === 2 && ['Good', 'Poor', 'Salary', 'Closed'].every(c => job(c).apply_status === '' && job(c).apply_note));
    const good = job('Good'); await api(`/sessions/${st.sessions.find(s => s.kind === 'search').id}/apply`, 'POST', { jobs: [good.id] }); await until(idle); ok('it can still be applied to by hand', job('Good').apply_status === 'applied');
  }),
]);
