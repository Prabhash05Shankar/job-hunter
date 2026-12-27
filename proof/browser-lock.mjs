// Proof test: N unattended Claude sessions in parallel, each must reach this PC from its own browser.
// Usage: node browser-lock.mjs <deviceId> [deviceId...]
import http from 'node:http';
import { spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';

const ids = process.argv.slice(2);
if (!ids.length || !ids.every(i => /^[0-9a-f-]{36}$/.test(i))) { console.error('Pass browser device IDs'); process.exit(1); }
const visits = new Map();
const server = http.createServer((req, res) => {
  const code = new URL(req.url, 'http://x').pathname.slice(1);
  if (visits.has(code)) visits.get(code).push({ at: Date.now(), ua: req.headers['user-agent'] });
  res.setHeader('content-type', 'text/html');
  res.end(visits.has(code) ? `<h1>Word: ${visits.get(code).word}</h1>` : 'unknown');
});
await new Promise(r => server.listen(0, '127.0.0.1', r));
const port = server.address().port;
const T = n => 'mcp__claude-in-chrome__' + n;
const tools = ['ToolSearch', ...['list_connected_browsers', 'select_browser', 'tabs_context_mcp', 'tabs_create_mcp', 'navigate', 'get_page_text', 'tabs_close_mcp'].map(T)];

const run = (id, n) => new Promise(done => {
  const code = randomBytes(8).toString('hex'), word = randomBytes(4).toString('hex');
  visits.set(code, Object.assign([], { word }));
  const prompt = `Automated browser test. Using Claude in Chrome: call select_browser with deviceId ${id} first. Never use any other browser. Create a new tab, open http://127.0.0.1:${port}/${code}, read the word on the page, then close only that tab. If a step fails, stop and quote the exact error. Final answer: the word, or the error.`;
  const start = Date.now();
  const p = spawn('claude', ['-p', '--chrome', '--output-format', 'json', '--allowedTools', tools.join(','), '--disallowedTools', [T('switch_browser'), T('browser_batch')].join(',')], { shell: true, stdio: ['pipe', 'pipe', 'pipe'] });
  let out = '', err = '';
  p.stdout.on('data', d => out += d); p.stderr.on('data', d => err += d);
  p.stdin.end(prompt);
  p.on('close', exit => {
    let r = {}; try { r = JSON.parse(out); if (Array.isArray(r)) r = r.at(-1); } catch {}
    done({ session: n + 1, browser: id, exit, seconds: Math.round((Date.now() - start) / 1000), reachedThisPC: visits.get(code).length > 0, readWord: String(r.result ?? '').includes(word), firstVisit: visits.get(code)[0]?.at, result: r.result ?? out.slice(-600), denied: r.permission_denials?.map(d => d.tool_name), err: err.slice(-400) });
  });
});
console.log(JSON.stringify(await Promise.all(ids.map(run)), null, 2));
server.close(); server.closeAllConnections();
