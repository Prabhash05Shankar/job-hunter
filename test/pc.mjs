// Using it on the PC itself: connecting, turning off, notifications and icons. No Claude or browser; own data folder, ports and icon name.
import { spawn, execFileSync } from 'node:child_process'; import { mkdtempSync, existsSync, copyFileSync, writeFileSync, readFileSync } from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import http from 'node:http'; import { DatabaseSync } from 'node:sqlite';
const DIR = mkdtempSync(path.join(os.tmpdir(), 'jh-')), P = 4957, base = `http://127.0.0.1:${P}`, admin = `http://127.0.0.1:${P + 1}`, NAME = 'Job Hunter Test';
Object.assign(process.env, { JH_PORT: P, JH_URL: 'http://phone.test', JH_DATA: DIR, JH_CLAUDE: 'no-such-program', JH_PC_NAME: NAME, JH_CHROME: 'no-such-program', JH_TICK: 60e3 });
const pc = await import('../server/pc.mjs');
const ok = (n, v) => { console.log(v ? 'ok  ' : 'FAIL', n); if (!v) process.exitCode = 1; };
const sql = (q, ...a) => { const db = new DatabaseSync(path.join(DIR, 'jobhunter.db')); try { return db.prepare(q)[q.startsWith('SELECT') ? 'get' : 'run'](...a); } finally { db.close(); } };
const node = (...a) => new Promise(r => spawn(process.execPath, ['--no-warnings', ...a], { stdio: 'inherit' }).once('exit', r));
const code = async () => /#pair=(\w+)/.exec((await fetch(admin + '/open', { redirect: 'manual' })).headers.get('location'))?.[1];
const reg = key => { try { return execFileSync('reg', ['query', 'HKCU\\Software\\' + key, '/s'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }); } catch { return ''; } };
const icons = ['Desktop', 'Programs'].map(d => path.join(execFileSync('powershell', ['-NoProfile', '-Command', `[Environment]::GetFolderPath('${d}')`], { encoding: 'utf8' }).trim(), NAME + '.lnk'));
let token; const call = (p, method = 'GET', body, host) => new Promise((yes, no) => { const r = http.request(base + p, { method, headers: { authorization: 'Bearer ' + token, ...(host ? { host } : {}) } }, a => { let t = ''; a.on('data', d => { t += d; }); a.on('end', () => yes({ s: a.statusCode, j: JSON.parse(t) })); }); r.on('error', no); r.end(body && JSON.stringify(body)); });
const off = async () => { for (let i = 0; i < 50 && await pc.open(P); i++) await pc.wait(100); await pc.wait(1700); return !await pc.open(P) && !await pc.open(P + 1); };
try {
  ok('the icon starts it when it is off', await node('server/open.mjs', 'start') === 0 && await pc.open(P));
  const c = await code(); let r = await fetch(base + '/api/pair', { method: 'POST', body: JSON.stringify({ code: c, name: 'Windows, Chrome' }) }); token = (await r.json()).token; ok('this PC connects itself', r.status === 200 && !!token);
  ok('its code works once', (await fetch(base + '/api/pair', { method: 'POST', body: JSON.stringify({ code: c }) })).status === 401);
  const strange = await new Promise(y => http.get(admin + '/open', { headers: { host: 'evil.test:4958' } }, a => { a.resume(); y(a.statusCode); })); ok('another address cannot get a code', strange === 403);
  ok('PC page only offers its own link for the PC', /href="\/open"/.test(await (await fetch(admin)).text()));
  r = await call('/api/pc'); ok('status names what is missing', r.s === 200 && r.j.claude === 'missing' && typeof r.j.chrome === 'boolean');
  ok('a phone cannot turn it off here', (await call('/api/pc/off', 'POST', { stop: true }, 'pc.tail.ts.net')).s === 403 && !('pc_app' in (await call('/api/state', 'GET', null, 'pc.tail.ts.net')).j));
  ok('only the icon can move the page', (await fetch(admin + '/show', { method: 'POST' })).status === 403 && !(await call('/api/state')).j.show);
  await fetch(admin + '/show', { method: 'POST', headers: { 'x-job-hunter': '1' } }); ok('a clicked notification moves the PC page, not the phone', (await call('/api/state')).j.show > 0 && !(await call('/api/state', 'GET', null, 'pc.tail.ts.net')).j.show);
  sql("INSERT INTO sessions(id,title,config,status,step,created) VALUES(1,'Waiting','{}','queued','Waiting',1),(2,'Busy','{}','running','Working',1)");
  ok('it warns before stopping work', (await call('/api/pc/off', 'POST', {})).s === 409 && await pc.open(P));
  ok('turning off stops waiting and running sessions', (await call('/api/pc/off', 'POST', { stop: true })).s === 200 && await off() && sql("SELECT count(*) n FROM sessions WHERE status='stopped'").n === 2);
  ok('it starts again', await node('server/open.mjs', 'start') === 0 && (await call('/api/state')).s === 200);

  const t = pc.toast('A <b>', `"x" & 'y' \u0007$(calc)`); ok('notification text cannot become markup', !/<b>|"x"|\u0007/.test(t) && t.includes('$(calc)'));
  ok('nothing is installed yet', !pc.installed() && !await pc.autostart());
  ok('installing', await node('server/open.mjs', 'install') === 0 && icons.every(existsSync) && pc.installed());
  const run = reg('Microsoft\\Windows\\CurrentVersion\\Run'); ok('starts with Windows, beside the phone helper', /JobHunterTest\s+REG_SZ\s+conhost\.exe --headless .*open\.mjs" start/.test(run));
  ok('notification link opens the icon', /open\.mjs" "%1"/.test(reg('Classes\\jobhuntertest-pc')));
  await call('/api/pc', 'PUT', { autostart: false }); ok('starting with Windows can be turned off', !await pc.autostart() && (await call('/api/state')).j.pc_app.autostart === false);
  await call('/api/pc', 'PUT', { autostart: true }); ok('and on again', await pc.autostart());
  let shown = true; await pc.notify('Job Hunter test', 'You can ignore this.').catch(e => { console.log(e.message.slice(0, 600)); shown = false; }); ok('Windows accepts a notification', shown);
  ok('removing leaves nothing but the data', await node('server/open.mjs', 'uninstall') === 0 && !icons.some(existsSync) && !pc.installed() && !await pc.autostart() && !reg('Classes\\jobhuntertest-pc') && !reg('Classes\\AppUserModelId\\JobHunterTest') && existsSync(path.join(DIR, 'jobhunter.db')));

  // A due search opens Chrome first when it is closed, and starts a round later. The stand-in notes each start and ends.
  await call('/api/pc/off', 'POST', { stop: true }); await off();
  const chrome = path.join(DIR, 'jh-chrome.exe'), note = path.join(DIR, 'opened.txt'), hook = path.join(DIR, 'note.cjs'); copyFileSync(process.execPath, chrome); writeFileSync(note, ''); writeFileSync(path.join(DIR, 'pc.json'), '{}');
  writeFileSync(hook, "if (/jh-chrome/.test(process.execPath)) { require('fs').appendFileSync(process.env.JH_DATA + '/opened.txt', (Date.now() - process.uptime() * 1000).toFixed() + ' '); process.exit(); }");
  sql("INSERT INTO resumes(id,name,text) VALUES(1,'R','a@b.co')"); sql("INSERT INTO searches(id,domain,platform,email,browser_id,resume_id,sched_kind,sched_value,next_run) VALUES(1,'Dev','naukri','a@b.co','x',1,'every','4',1)");
  const sessions = () => sql("SELECT count(*) n FROM sessions WHERE trigger='schedule'").n;
  Object.assign(process.env, { JH_CHROME: chrome, JH_TICK: 2500, NODE_OPTIONS: '--require ' + JSON.stringify(hook.replaceAll('\\', '/')) }); await pc.start();
  for (let i = 0; i < 150 && !(sessions() && readFileSync(note, 'utf8')); i++) await pc.wait(100);
  const at = readFileSync(note, 'utf8').trim().split(' ').map(Number), made = sql("SELECT created n FROM sessions WHERE trigger='schedule'")?.n; console.log('     session', made - at[0], 'ms after Chrome');
  ok('a due search opens Chrome once, then starts a round later', at.length === 1 && at[0] > 0 && sessions() === 1 && made - at[0] > 1000);
} finally { delete process.env.NODE_OPTIONS; if (await pc.open(P)) await call('/api/pc/off', 'POST', { stop: true }).catch(() => {}); await node('server/open.mjs', 'uninstall'); }
