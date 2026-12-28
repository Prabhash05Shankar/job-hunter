// Pairing a browser and serving the web version. No Claude or browser; own data folder and ports.
import { spawn } from 'node:child_process'; import { mkdtempSync } from 'node:fs'; import os from 'node:os'; import path from 'node:path';
const base = 'http://127.0.0.1:4937', admin = 'http://127.0.0.1:4938', env = { ...process.env, JH_PORT: 4937, JH_URL: base, JH_DATA: mkdtempSync(path.join(os.tmpdir(), 'jh-')) };
const ok = (n, v) => { console.log(v ? 'ok  ' : 'FAIL', n); if (!v) process.exitCode = 1; };
const server = spawn(process.execPath, ['--no-warnings', 'server/main.mjs'], { env, stdio: ['ignore', 'pipe', 'inherit'] }); await new Promise(r => server.stdout.once('data', r));
const pair = code => fetch(base + '/api/pair', { method: 'POST', body: JSON.stringify({ code, name: 'Test' }) }).then(r => r.status);
const offer = async () => { const t = await (await fetch(admin)).text(); return { link: /#pair=([0-9a-f]{32})/.exec(t)[1], typed: />([A-Z2-9]{4}-[A-Z2-9]{4})</.exec(t)[1] }; };
try {
  const files = await Promise.all(['/', '/app.js', '/style.css', '/sw.js', '/icon.svg', '/icon-180.png', '/icon-512.png', '/manifest.webmanifest'].map(p => fetch(base + p))); ok('every page file is served', files.every(r => r.status === 200));
  let o = await offer(); ok('typed code works in small letters without the dash', await pair(o.typed.toLowerCase().replace('-', '')) === 200);
  ok('typed code works once and ends its QR code', await pair(o.typed) === 401 && await pair(o.link) === 401);
  o = await offer(); ok('QR code works once and ends its typed code', await pair(o.link) === 200 && await pair(o.link) === 401 && await pair(o.typed) === 401);
  ok('wrong and empty codes are refused', await pair('AAAA-AAAA') === 401 && await pair('') === 401 && await pair(undefined) === 401);
} finally { server.kill(); }
