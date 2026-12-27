// Edit and delete checks. No Claude or browser; own data folder and ports. Pass --keep to leave the server up for a look.
import { spawn } from 'node:child_process'; import { mkdtempSync, readdirSync } from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import { DatabaseSync } from 'node:sqlite';
const DIR = mkdtempSync(path.join(os.tmpdir(), 'jh-')), base = 'http://127.0.0.1:4917';
const srv = spawn(process.execPath, ['--no-warnings', 'server/main.mjs'], { env: { ...process.env, JH_PORT: 4917, JH_URL: base, JH_DATA: DIR }, stdio: ['ignore', 'pipe', 'inherit'] });
await new Promise(r => srv.stdout.once('data', r));
const code = async () => /#pair=(\w+)/.exec(await fetch('http://127.0.0.1:4918/').then(r => r.text()))[1];
const token = (await fetch(base + '/api/pair', { method: 'POST', body: JSON.stringify({ code: await code() }) }).then(r => r.json())).token;
const api = async (p, method = 'GET', b, hd = {}) => { const r = await fetch(base + '/api' + p, { method, headers: { authorization: 'Bearer ' + token, ...hd }, body: b instanceof Buffer ? b : b && JSON.stringify(b) }); const j = await r.json(); return { s: r.status, j }; };
const ok = (n, v) => { console.log(v ? 'ok  ' : 'FAIL', n); if (!v) process.exitCode = 1; };
function pdf(t) { const s = `BT /F1 12 Tf 40 700 Td (${t}) Tj ET`, o = ['<</Type/Catalog/Pages 2 0 R>>', '<</Type/Pages/Kids[3 0 R]/Count 1>>', '<</Type/Page/Parent 2 0 R/MediaBox[0 0 612 792]/Contents 4 0 R/Resources<</Font<</F1 5 0 R>>>>>>', `<</Length ${s.length}>>stream\n${s}\nendstream`, '<</Type/Font/Subtype/Type1/BaseFont/Helvetica>>']; let b = '%PDF-1.4\n', x = []; o.forEach((v, i) => { x.push(b.length); b += `${i + 1} 0 obj${v}endobj\n`; }); const at = b.length; return Buffer.from(b + `xref\n0 6\n0000000000 65535 f \n${x.map(n => String(n).padStart(10, '0') + ' 00000 n \n').join('')}trailer<</Size 6/Root 1 0 R>>\nstartxref\n${at}\n%%EOF`); }
const db = new DatabaseSync(path.join(DIR, 'jobhunter.db')), files = () => readdirSync(path.join(DIR, 'resumes')).length;
db.exec("INSERT INTO browsers VALUES('b-1','Browser 1',1),('b-2','Browser 2',1)");
const r = (await api('/resumes', 'POST', pdf('Android developer with three years of Kotlin and Compose experience.'), { 'x-name': 'old.pdf' })).j.id;
await api('/searches', 'POST', { domain: 'Android', platform: 'naukri', email: 'a@b.co', browser_id: 'b-1', resume_id: r });
db.exec("INSERT INTO sessions(id,search_id,title,status,step,created) VALUES(1,1,'Android · Naukri','done','Finished',1),(2,1,'Busy','running','Working',1); INSERT INTO jobs(id,session_id,platform,url,title,company,score,hr_email,mode) VALUES(1,1,'naukri','https://www.naukri.com/a','Dev','Acme',80,'','remote'),(2,1,'naukri','https://www.naukri.com/b','Dev 2','Beta',70,'','')");
await api('/resumes/' + r, 'PUT', { name: 'Main CV' }); ok('rename resume', (await api('/state')).j.resumes[0].name === 'Main CV');
ok('replace resume PDF', (await api(`/resumes/${r}/file`, 'PUT', pdf('Full stack developer with five years of Node and React experience.'), { 'x-name': 'new.pdf' })).s === 200 && db.prepare('SELECT text FROM resumes').get().text.includes('Full stack') && files() === 1);
ok('bad PDF keeps the old one', (await api(`/resumes/${r}/file`, 'PUT', Buffer.from('nope'))).s === 400 && files() === 1);
ok('resume in use is not deleted', (await api('/resumes/' + r, 'DELETE')).s === 409);
await api('/browsers/b-1', 'PUT', { name: 'Naukri' }); ok('rename browser', (await api('/state')).j.browsers.some(b => b.name === 'Naukri'));
ok('browser in use kept, unused removed', (await api('/browsers/b-1', 'DELETE')).s === 409 && (await api('/browsers/b-2', 'DELETE')).s === 200);
ok('edit job', (await api('/jobs/1', 'PUT', { title: 'Lead Dev', company: 'Acme', hr_email: 'hr@acme.com', score: 95, url: 'https://www.naukri.com/a' })).s === 200 && (await api('/jobs/1')).j.hr_email === 'hr@acme.com');
ok('bad job edits refused', (await api('/jobs/1', 'PUT', { hr_email: 'x' })).s === 400 && (await api('/jobs/1', 'PUT', { url: 'https://evil.com' })).s === 400 && (await api('/jobs/1', 'PUT', { url: 'https://www.naukri.com/b' })).s === 409 && (await api('/jobs/1', 'PUT', { title: '' })).s === 400);
await api('/jobs/2', 'DELETE'); ok('removed job hidden but remembered', (await api('/sessions/1')).j.jobs.length === 1 && db.prepare('SELECT count(*) n FROM jobs').get().n === 2);
await api('/sessions/1', 'PUT', { title: 'My run' }); ok('rename session', (await api('/sessions/1')).j.title === 'My run'); ok('empty name refused', (await api('/sessions/1', 'PUT', { title: ' ' })).s === 400);
ok('running session is not deleted', (await api('/sessions/2', 'DELETE')).s === 409);
db.exec("INSERT INTO questions(id,session_id,kind,question,why,options,created) VALUES(1,2,'detail','What is your notice period?','Job forms ask for it.','[\"Immediate\",\"30 days\"]',1),(2,2,'confirm','Apply in Pune too?','The job moved.','[\"Yes\",\"No\"]',1)");
ok('empty answer refused', (await api('/questions/1/answer', 'POST', { answer: ' ' })).s === 400); await api('/questions/2/answer', 'POST', { answer: 'Yes', remember: false });
await api('/details', 'POST', { question: 'Expected salary?', answer: '12 LPA' }); let ds = (await api('/state')).j.details; ok('add detail, unremembered answer not saved', ds.length === 1);
await api('/details/' + ds[0].id, 'PUT', { question: 'Expected salary?', answer: '15 LPA' }); ok('edit detail', (await api('/state')).j.details[0].answer === '15 LPA'); ok('password not storable', (await api('/details', 'POST', { question: 'Naukri password', answer: 'x' })).s === 400);
db.exec("UPDATE sessions SET config='{\"platform\":\"naukri\",\"email\":\"a@b.co\"}'; INSERT INTO jobs(id,session_id,platform,url,title,company,score,apply_status,apply_note,why) VALUES(3,1,'naukri','https://www.naukri.com/c','Kotlin Engineer','RideCo',75,'external','Only possible on the company site.','Good Kotlin fit'),(4,1,'naukri','https://www.naukri.com/d','Mobile Developer','Beta',70,'','','Some Android'); INSERT INTO items(platform,email,kind,who,text,when_text,unread) VALUES('linkedin','a@b.co','connection','Asha Rao','Wants to connect','1d',1)");
db.exec("INSERT INTO events(session_id,at,kind,text) VALUES(2,1,'step','Opening the job page')");
{ const n = (await api('/alerts?since=0')).j, later = (await api('/alerts?since=' + n.now)).j; ok('alerts list the open question and nothing old', n.active === 1 && n.questions.length === 1 && n.questions[0].id === '1' && later.sessions.length === 0); }
if (process.argv.includes('--keep')) { console.log('OPEN', `${base}/#pair=${await code()}`); await new Promise(r => setTimeout(r, 90e3)); }
ok('delete session', (await api('/sessions/1', 'DELETE')).s === 200 && (await api('/sessions/1')).s === 404); srv.kill();
