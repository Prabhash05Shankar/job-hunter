// A small helper that is always on, so a paired phone can turn on Job Hunter while it is off. It can start the server and nothing else.
//   node server/starter.mjs            run it
//   node server/starter.mjs install    run it now and at every Windows sign-in, and let the phone reach it
//   node server/starter.mjs uninstall  undo that
import http from 'node:http';
import net from 'node:net';
import path from 'node:path';
import { execFile, spawn } from 'node:child_process';
import { promisify } from 'node:util';
import { createHash } from 'node:crypto';
import { mkdirSync, openSync, closeSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';

const PORT = Number(process.env.JH_PORT || 4717), STARTER = PORT - 1, HERE = import.meta.dirname, DATA = path.resolve(process.env.JH_DATA || path.join(HERE, '..', 'data'));
const TAILSCALE = process.env.JH_TAILSCALE || 'C:/Program Files/Tailscale/tailscale.exe', RUN = 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Run', NAME = 'JobHunterStarter';
const wait = ms => new Promise(r => setTimeout(r, ms));
const open = port => new Promise(ok => { const s = net.connect(port, '127.0.0.1'), end = v => { s.destroy(); ok(v); }; s.once('connect', () => end(true)); s.once('error', () => end(false)); s.setTimeout(2000, () => end(false)); });

function paired(header) {
  const token = /^Bearer (.+)$/.exec(header || '')?.[1]; if (!token) return false;
  let db; try { db = new DatabaseSync(path.join(DATA, 'jobhunter.db'), { readOnly: true }); return !!db.prepare('SELECT 1 FROM devices WHERE token_hash=?').get(createHash('sha256').update(token).digest('hex')); }
  catch (e) { console.error(e); return false; } finally { db?.close(); }
}
let starting = null;
async function start() {
  if (await open(PORT)) return true;
  const log = openSync(path.join(DATA, 'server.log'), 'a'); let ended = false;
  // Detached, so the server keeps running if this helper is closed.
  const child = spawn(process.execPath, [path.join(HERE, 'main.mjs')], { cwd: path.join(HERE, '..'), detached: true, windowsHide: true, stdio: ['ignore', log, log] });
  closeSync(log); child.once('exit', () => { ended = true; }); child.once('error', e => { console.error(e); ended = true; }); child.unref();
  for (let i = 0; i < 60 && !ended; i++) { await wait(500); if (await open(PORT)) return true; }
  return open(PORT);
}
async function handle(req, res) {
  const send = (status, data) => { res.writeHead(status, { 'content-type': 'application/json', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' }); res.end(JSON.stringify(data)); };
  const p = new URL(req.url, 'http://x').pathname.replace(/^\/starter(?=\/)/, '');
  if (!paired(req.headers.authorization)) return send(401, { error: 'This phone is not paired' });
  if (req.method === 'GET' && p === '/status') return send(200, { starter: true, running: await open(PORT), starting: !!starting });
  if (req.method === 'POST' && p === '/start') {
    starting ??= start().finally(() => { starting = null; });
    return await starting ? send(200, { running: true }) : send(500, { error: 'Job Hunter did not start. The reason is in data/server.log on the PC.' });
  }
  send(404, { error: 'Not found' });
}

const run = promisify(execFile), cmd = process.argv[2];
if (cmd === 'install') {
  mkdirSync(DATA, { recursive: true });
  try { await run(TAILSCALE, ['serve', '--bg', '--set-path=/starter', `http://127.0.0.1:${STARTER}`], { windowsHide: true, timeout: 30e3 }); }
  catch (e) { console.error('Tailscale could not be set up. Do step 4 of the README first, then run this again.\n' + (e.stderr || e.message)); process.exit(1); }
  // conhost --headless runs it without a window.
  const me = path.join(HERE, 'starter.mjs'); await run('reg', ['add', RUN, '/v', NAME, '/t', 'REG_SZ', '/d', `conhost.exe --headless "${process.execPath}" "${me}"`, '/f'], { windowsHide: true });
  // When installed from inside Claude Code, that session's own settings must not reach the sessions Job Hunter starts.
  const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => !process.env.CLAUDECODE || !/^(CLAUDE|AI_AGENT$)/i.test(k)));
  if (!await open(STARTER)) spawn(process.execPath, [me], { detached: true, windowsHide: true, stdio: 'ignore', env }).unref();
  for (let i = 0; i < 20 && !await open(STARTER); i++) await wait(250);
  console.log(await open(STARTER) ? 'Done. Your phone can now turn on Job Hunter, also after you restart the PC and sign in.' : 'It was installed but is not running. Sign out of Windows and in again.');
} else if (cmd === 'uninstall') {
  await run('reg', ['delete', RUN, '/v', NAME, '/f'], { windowsHide: true }).catch(() => {});
  await run(TAILSCALE, ['serve', '--set-path=/starter', 'off'], { windowsHide: true, timeout: 30e3 }).catch(e => console.error(e.stderr || e.message));
  console.log('Removed. The helper stops when you next sign out or restart the PC.');
} else {
  http.createServer((req, res) => handle(req, res).catch(e => { console.error(e); if (!res.headersSent) res.writeHead(500); res.end(); }))
    .on('error', e => { console.error(e.code === 'EADDRINUSE' ? 'The helper is already running.' : e); process.exit(e.code === 'EADDRINUSE' ? 0 : 1); })
    .listen(STARTER, '127.0.0.1', () => console.log('Job Hunter helper is running.'));
}
