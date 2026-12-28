// Full run with real Claude against a local fake job site. Uses its own data folder and ports.
import { spawn } from 'node:child_process';
import { mkdtempSync } from 'node:fs';
import os from 'node:os'; import path from 'node:path';
const PORT = 4817, base = `http://127.0.0.1:${PORT}`, adm = `http://127.0.0.1:${PORT + 1}`;
const DIR = mkdtempSync(path.join(os.tmpdir(), 'jh-'));
const srv = spawn(process.execPath, ['server/main.mjs'], { env: { ...process.env, JH_PORT: PORT, JH_TEST: '1', JH_MAX: 2, JH_WAIT: 6000, JH_NOTE: "For this run, before searching you need the user's notice period and their current city to judge fit. Mention both in the report_done summary.", JH_URL: base, JH_DATA: DIR }, stdio: ['ignore', 'pipe', 'inherit'] });
await new Promise(r => srv.stdout.once('data', r));
let token; const api = async (p, method = 'GET', b, hd = {}) => { const r = await fetch(base + '/api' + p, { method, headers: { authorization: 'Bearer ' + token, ...hd }, body: b instanceof Buffer ? b : b && JSON.stringify(b) }); return { ...(await r.json()), status: r.status }; };
const ok = (n, v) => { console.log(v ? 'ok  ' : 'FAIL', n); if (!v) process.exitCode = 1; };
// Smallest PDF with real text.
function pdf(t) { const o = ['<</Type/Catalog/Pages 2 0 R>>', '<</Type/Pages/Kids[3 0 R]/Count 1>>', '<</Type/Page/Parent 2 0 R/MediaBox[0 0 612 792]/Contents 4 0 R/Resources<</Font<</F1 5 0 R>>>>>>', null, '<</Type/Font/Subtype/Type1/BaseFont/Helvetica>>']; const s = `BT /F1 12 Tf 40 700 Td (${t}) Tj ET`; o[3] = `<</Length ${s.length}>>stream\n${s}\nendstream`; let b = '%PDF-1.4\n', x = []; o.forEach((v, i) => { x.push(b.length); b += `${i + 1} 0 obj${v}endobj\n`; }); const at = b.length; b += `xref\n0 6\n0000000000 65535 f \n${x.map(n => String(n).padStart(10, '0') + ' 00000 n \n').join('')}trailer<</Size 6/Root 1 0 R>>\nstartxref\n${at}\n%%EOF`; return Buffer.from(b); }
try {
  ok('unpaired phone refused', (await api('/state')).status === 401);
  ok('wrong code refused', (await api('/pair', 'POST', { code: 'x' })).status === 401);
  const page = await fetch(adm + '/').then(r => r.text()), code = /#pair=(\w+)/.exec(page)?.[1];
  const paired = await api('/pair', 'POST', { code, name: 'Test phone' }); token = paired.token;
  ok('QR code pairs a phone', page.includes('<svg') && !!token); ok('code works only once', (await api('/pair', 'POST', { code })).status === 401);
  const [br, rs] = await Promise.all([fetch(base + '/api/browsers/refresh', { method: 'POST', headers: { authorization: 'Bearer ' + token } }).then(r => r.json()), api('/resumes', 'POST', pdf('Android developer, 3 years of Kotlin, Jetpack Compose, Bluetooth and MVVM apps. Lives in Pune.'), { 'x-name': 'cv.pdf' })]);
  ok('browsers found', Array.isArray(br) && br.length > 0); ok('resume read', rs.id > 0);
  const mk = email => api('/searches', 'POST', { domain: 'Android Developer', platform: 'test', email, browser_id: br.at(-1).id, resume_id: rs.id, max_jobs: 5, sched_kind: 'every', sched_value: 4 });
  const good = await mk('tester@example.com'), bad = await mk('other@example.com');
  const a = await api(`/searches/${good.id}/start`, 'POST'), b = await api(`/searches/${bad.id}/start`, 'POST'), q = await api(`/searches/${good.id}/start`, 'POST');
  ok('third session queues', (await api('/state')).sessions.find(s => s.id === q.id).status === 'queued');
  await api(`/sessions/${q.id}/stop`, 'POST');
  const end = Date.now() + 110e3, asked = new Set(); let A, B, pausedB = false;
  do {
    await new Promise(r => setTimeout(r, 700)); const st = await api('/state'); A = st.sessions.find(s => s.id === a.id); B = st.sessions.find(s => s.id === b.id);
    for (const x of st.questions) {
      const own = x.session_id === b.id; if (!asked.has(x.id)) console.log('     asked:', own ? 'B' : 'A', '|', x.question, x.options); asked.add(x.id);
      if (x.kind === 'account') { if (B.status !== 'needs_you') continue; pausedB = true; await api(`/questions/${x.id}/answer`, 'POST', { answer: x.options[0] }); } // answer only after it has paused
      else await api(`/questions/${x.id}/answer`, 'POST', { answer: '30 days', remember: true });
    }
  } while ([A, B].some(s => ['running', 'queued', 'needs_you'].includes(s.status)) && Date.now() < end);
  const full = await api('/sessions/' + a.id), st = await api('/state'), qs = new (await import('node:sqlite')).DatabaseSync(path.join(DIR, 'jobhunter.db')).prepare('SELECT session_id,kind,question FROM questions').all();
  console.log(JSON.stringify({ A: [A.status, A.step], jobs: full.jobs.map(j => [j.title, j.score, j.hr_email]), B: [B.status, B.step], details: st.details }, null, 1));
  ok('right account finishes', A.status === 'done'); ok('answer reached Claude', /30/.test(A.step)); ok('city came from the resume, not a question', /pune/i.test(A.step) && !qs.some(q => /city|location|live/i.test(q.question)));
  ok('answer remembered', st.details.some(d => d.answer === '30 days')); ok('finds both Android jobs', st.sessions.filter(s => [a.id, b.id].includes(s.id)).reduce((n, s) => n + s.jobs, 0) === 2);
  ok('wrong account asks, pauses, then continues after the answer', pausedB && B.status === 'done');
} catch (e) { console.error(e); process.exitCode = 1; } finally { srv.kill(); setTimeout(() => process.exit(), 500); }
