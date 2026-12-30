import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { randomBytes, randomInt, createHash } from 'node:crypto';
import { readFileSync, writeFileSync, unlinkSync } from 'node:fs';
import QRCode from 'qrcode';
import { extractText, getDocumentProxy } from 'unpdf';
import { DATA, all, get, run, saveDetail } from './db.mjs';
import { guard, noteTabs, nextRun, mcp, cleanJob, questionKey, asksSecret, emailIn, ownerOf, DEFAULT_MESSAGE } from './logic.mjs';
import * as W from './worker.mjs';
import * as PC from './pc.mjs';

const PORT = Number(process.env.JH_PORT || 4717), ADMIN = PORT + 1, LAN = process.argv.includes('--lan');
const adminBase = `http://127.0.0.1:${ADMIN}`;
W.setAdminBase(adminBase);
if (process.env.JH_TEST) W.platforms.test = { name: 'Test site', test: true, origin: adminBase, profile: `${adminBase}/mock/profile`, ready: true, apply: true, lookup: true, inbox: `Open ${adminBase}/mock/inbox`,
  reach: { person: /^\/mock\/in\/([^/]+)/, open: /^\/mock\/(people|in)/, act: /^\/mock\/invite/, chat: /^\/mock\/chat/, connections: `${adminBase}/mock/connections`, find: `${adminBase}/mock/people?keywords=` } };
const hash = t => createHash('sha256').update(t).digest('hex');
const fail = (status, message) => { throw Object.assign(new Error(message), { status }); };
const codes = new Map(); // pairing code -> { until, all }. The QR code and the short code for typing are one offer: using either ends both.
let refreshing = null, show = 0, auto = { at: 0 };
const local = req => req.headers.host === `127.0.0.1:${PORT}`; // opened on this PC, not from a phone
const showing = req => local(req) && Date.now() - show < 15e3 ? show : undefined; // a notification was clicked: go to the questions
const pcApp = async () => { if (Date.now() - auto.at > 30e3) auto = { at: Date.now(), installed: PC.installed(), autostart: await PC.autostart() }; return { installed: auto.installed, autostart: auto.autostart }; };
function offer() {
  const code = randomBytes(16).toString('hex'), short = Array.from({ length: 8 }, () => 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'[randomInt(31)]).join(''), o = { until: Date.now() + 120e3, all: [code, short] };
  for (const [k, x] of codes) if (x.until < Date.now()) codes.delete(k); for (const c of o.all) codes.set(c, o); return { code, short };
}

const body = (req, max = 1e6) => new Promise((ok, no) => {
  const parts = []; let n = 0;
  req.on('data', d => { n += d.length; if (n > max) { no(Object.assign(new Error('File is too large'), { status: 413 })); req.destroy(); } else parts.push(d); });
  req.on('end', () => ok(Buffer.concat(parts))); req.on('error', no);
});
const json = async (req, max) => { try { return JSON.parse((await body(req, max)).toString() || '{}'); } catch (e) { throw e.status ? e : Object.assign(new Error('Invalid request'), { status: 400 }); } };
const send = (res, status, data, type = 'application/json') => {
  res.writeHead(status, { 'content-type': type, 'cache-control': 'no-store', 'x-content-type-options': 'nosniff', 'x-frame-options': 'DENY', 'referrer-policy': 'no-referrer' });
  res.end(type === 'application/json' ? JSON.stringify(data) : data);
};
const serve = fn => (req, res) => fn(req, res).catch(e => { if (!e.status) console.error(e); if (!res.headersSent) send(res, e.status || 500, { error: e.status ? e.message : 'Something went wrong on the PC' }); });

function searchInput(b) {
  const s = (v, n = 120) => (typeof v === 'string' ? v.trim().slice(0, n) : '');
  const accounts = (Array.isArray(b.accounts) ? b.accounts : [b]).map(a => ({ platform: s(a?.platform), email: s(a?.email) })).filter((a, i, l) => l.findIndex(x => x.platform === a.platform) === i);
  const o = { domain: s(b.domain), ...accounts[0], accounts: JSON.stringify(accounts), browser_id: s(b.browser_id), resume_id: Number(b.resume_id), location: s(b.location),
    modes: (Array.isArray(b.modes) ? b.modes : []).filter(m => ['remote', 'hybrid', 'on-site'].includes(m)), max_jobs: Math.max(1, Math.min(50, Math.round(Number(b.max_jobs)) || 20)),
    sched_kind: ['every', 'daily'].includes(b.sched_kind) ? b.sched_kind : 'none', sched_value: s(String(b.sched_value ?? ''), 5), auto_apply: Math.max(0, Math.min(100, Math.round(Number(b.auto_apply)) || 0)), consent: Number(b.consent) === 1 ? 1 : 0 };
  if (!o.domain) fail(400, 'Enter a domain, such as Android Developer');
  if (!accounts.length) fail(400, 'Choose at least one platform');
  for (const a of accounts) {
    if (!W.platforms[a.platform]?.ready) fail(400, 'That platform is not available yet');
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(a.email)) fail(400, `Enter the account email for ${W.platforms[a.platform].name}`);
  }
  if (!get('SELECT 1 FROM browsers WHERE id=?', o.browser_id)) fail(400, 'Choose a browser');
  if (!get('SELECT 1 FROM resumes WHERE id=?', o.resume_id)) fail(400, 'Choose a resume');
  o.next_run = nextRun(o.sched_kind, o.sched_value);
  if (o.sched_kind !== 'none' && !o.next_run) fail(400, 'Check the schedule');
  return o;
}
const pub = path.join(import.meta.dirname, '..', 'web');

async function api(req, res) {
  const url = new URL(req.url, 'http://x'), p = url.pathname, m = req.method;
  if (m === 'GET' && p === '/') {
    res.setHeader('content-security-policy', "default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self'; manifest-src 'self'; img-src 'self'; base-uri 'none'; form-action 'none'");
    return send(res, 200, readFileSync(path.join(pub, 'index.html')), 'text/html; charset=utf-8');
  }
  const files = { '/app.js': 'text/javascript', '/style.css': 'text/css', '/manifest.webmanifest': 'application/manifest+json', '/icon.svg': 'image/svg+xml', '/icon-180.png': 'image/png', '/icon-512.png': 'image/png', '/sw.js': 'text/javascript' };
  if (m === 'GET' && files[p]) return send(res, 200, readFileSync(path.join(pub, p)), files[p]);
  if (m === 'POST' && p === '/api/pair') {
    const b = await json(req), typed = String(b.code || ''), offer = codes.get(typed) || codes.get(typed.toUpperCase().replace(/[^A-Z0-9]/g, '')); for (const c of offer?.all || []) codes.delete(c);
    if (!offer || offer.until < Date.now()) fail(401, 'This code is wrong or has expired. Reload the page on the PC for a new one.');
    const token = randomBytes(32).toString('base64url');
    run('INSERT INTO devices(name,token_hash,created,last_seen) VALUES(?,?,?,?)', String(b.name || 'Phone').slice(0, 60), hash(token), Date.now(), Date.now());
    return send(res, 200, { token, pc: os.hostname() });
  }
  const token = /^Bearer (.+)$/.exec(req.headers.authorization || '')?.[1];
  if (!token || !run('UPDATE devices SET last_seen=? WHERE token_hash=?', Date.now(), hash(token)).changes) fail(401, 'This device is not paired');

  if (p === '/api/pc' || p === '/api/pc/off') {
    if (!local(req)) fail(403, 'Open this on the PC');
    if (m === 'GET' && p === '/api/pc') { const [chrome, claude] = await Promise.all([PC.chromeOn(), PC.claude()]); return send(res, 200, { chrome, claude }); }
    if (m === 'PUT' && p === '/api/pc') { await PC.setAutostart((await json(req)).autostart === true); auto.at = 0; return send(res, 200, {}); }
    if (m === 'POST' && p === '/api/pc/off') {
      const n = get("SELECT count(*) n FROM sessions WHERE status IN ('queued','running')").n;
      if (n && (await json(req)).stop !== true) fail(409, 'Claude is working. Turning off stops it.');
      send(res, 200, {}); return res.on('finish', turnOff);
    }
  }
  if (m === 'GET' && p === '/api/state') return send(res, 200, {
    show: showing(req), pc_app: local(req) ? await pcApp() : undefined,
    pc: os.hostname(), platforms: Object.entries(W.platforms).map(([id, x]) => ({ id, name: x.name, ready: !!x.ready, apply: !!x.apply, lookup: !!x.lookup, reach: !!x.reach })),
    searches: all('SELECT s.*, r.name resume_name, b.name browser_name FROM searches s LEFT JOIN resumes r ON r.id=s.resume_id LEFT JOIN browsers b ON b.id=s.browser_id ORDER BY s.id DESC').map(s => ({ ...s, modes: JSON.parse(s.modes), accounts: s.accounts ? JSON.parse(s.accounts) : [{ platform: s.platform, email: s.email }] })),
    sessions: all(`SELECT id,kind,search_id,json_extract(config,'$.platform') platform,title,status,step,trigger,created,started,ended,CASE kind WHEN 'followup' THEN (SELECT count(*) FROM contacts c WHERE c.message_session=sessions.id AND c.status='messaged') WHEN 'lookup' THEN (SELECT count(*) FROM items i WHERE i.session_id=sessions.id) WHEN 'apply' THEN (SELECT count(*) FROM jobs j WHERE j.apply_session=sessions.id AND j.apply_status='applied') WHEN 'check' THEN (SELECT count(*) FROM jobs j WHERE j.review_session=sessions.id AND j.apply_status NOT IN ('review','reviewing')) ELSE (SELECT count(*) FROM jobs j WHERE j.session_id=sessions.id AND j.hidden=0) END jobs FROM sessions ORDER BY id DESC LIMIT 50`),
    questions: all("SELECT q.id,q.session_id,q.kind,q.question,q.why,q.options,s.title FROM questions q JOIN sessions s ON s.id=q.session_id WHERE q.status IN ('open','held') ORDER BY q.id").map(q => ({ ...q, options: JSON.parse(q.options) })),
    items: all('SELECT * FROM items WHERE hidden=0 ORDER BY id DESC LIMIT 150'), applied: get("SELECT count(*) n FROM jobs WHERE apply_status='applied'").n,
    accounts: all("SELECT platform,email,browser_id FROM search_accounts UNION SELECT json_extract(config,'$.platform'),json_extract(config,'$.email'),json_extract(config,'$.browser_id') FROM sessions WHERE kind='lookup'").filter(a => W.platforms[a.platform]?.lookup),
    contacts: all('SELECT id,platform,name,url,role,title,company,job_title,status,note,created,messaged_at FROM contacts WHERE hidden=0 ORDER BY id DESC LIMIT 200'),
    outreach: all('SELECT DISTINCT s.platform,s.email,o.enabled,o.message,o.daily,o.blocked_until FROM search_accounts s LEFT JOIN outreach o ON o.platform=s.platform AND o.email=s.email').filter(o => W.platforms[o.platform]?.reach).map(o => ({ ...o, enabled: o.enabled || 0, daily: o.daily || 10, message: o.message || DEFAULT_MESSAGE })),
    details: all('SELECT id,owner,question,answer FROM details ORDER BY question'),
    resumes: all('SELECT id,name,created,text FROM resumes ORDER BY id DESC').map(({ text, ...r }) => ({ ...r, email: emailIn(text), owner: ownerOf(text) })), browsers: all('SELECT id,name,seen FROM browsers ORDER BY name') });
  if (m === 'POST' && p === '/api/browsers/refresh') {
    refreshing ??= W.refreshBrowsers().finally(() => { refreshing = null; });
    try { return send(res, 200, await refreshing); } catch (e) { fail(502, e.message); }
  }
  const pdfUpload = async () => {
    const name = path.basename(decodeURIComponent(String(req.headers['x-name'] || 'resume.pdf'))).slice(0, 100), pdf = await body(req, 8e6);
    if (pdf.subarray(0, 5).toString() !== '%PDF-') fail(400, 'Choose a PDF file');
    let text = ''; try { text = (await extractText(await getDocumentProxy(new Uint8Array(pdf)), { mergePages: true })).text.trim(); } catch { fail(400, 'This PDF could not be read'); }
    if (text.length < 50) fail(400, 'No text found in this PDF. Export it from Word or Docs instead of scanning it.');
    const file = randomBytes(12).toString('hex') + '.pdf'; writeFileSync(path.join(DATA, 'resumes', file), pdf);
    return { name, text, file };
  };
  const dropPdf = f => { try { unlinkSync(path.join(DATA, 'resumes', path.basename(f))); } catch {} };
  const label = v => { const s = typeof v === 'string' ? v.trim().slice(0, 100) : ''; return s || fail(400, 'Enter a name'); };
  if (m === 'POST' && p === '/api/resumes') {
    const { name, text, file } = await pdfUpload();
    return send(res, 200, { id: Number(run('INSERT INTO resumes(name,file,text,created) VALUES(?,?,?,?)', name, file, text, Date.now()).lastInsertRowid) });
  }
  if (m === 'GET' && p === '/api/alerts') { // small answer for the Android app's background checks
    const since = Number(url.searchParams.get('since')) || 0, now = Date.now(), label = { done: 'finished', failed: 'failed', needs_you: 'needs you' };
    return send(res, 200, { now, show: showing(req), active: get("SELECT count(*) n FROM sessions WHERE status IN ('queued','running')").n, questions: all("SELECT id,session_id,question FROM questions WHERE status IN ('open','held') ORDER BY id").map(q => ({ ...q, id: String(q.id) })),
      sessions: all("SELECT id,title,status,substr(step,1,300) step FROM sessions s WHERE ended>? AND ended<=? AND status IN ('done','failed','needs_you') AND NOT (kind='check' AND status='done') AND NOT EXISTS(SELECT 1 FROM questions q WHERE q.session_id=s.id AND q.status='open') ORDER BY id LIMIT 10", since, now).map(s => ({ ...s, label: label[s.status] })) });
  }
  if (m === 'GET' && p === '/api/applied') return send(res, 200, all("SELECT * FROM jobs WHERE apply_status='applied' ORDER BY applied_at DESC LIMIT 300"));
  if (m === 'POST' && p === '/api/lookup') {
    const b = await json(req), email = String(b.email || '').trim();
    if (!W.platforms[b.platform]?.lookup) fail(400, 'Choose a platform'); if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) fail(400, 'Enter the account email'); if (!get('SELECT 1 FROM browsers WHERE id=?', String(b.browser_id))) fail(400, 'Choose a browser');
    if (get("SELECT 1 FROM sessions WHERE kind='lookup' AND status IN ('queued','running') AND json_extract(config,'$.platform')=? AND json_extract(config,'$.email')=?", b.platform, email)) fail(409, 'This account is already being checked');
    return send(res, 200, { id: W.createLookup({ platform: b.platform, email, browser_id: b.browser_id }, 'you') });
  }
  if (m === 'PUT' && p === '/api/outreach') {
    const b = await json(req), msg = typeof b.message === 'string' ? b.message.trim().slice(0, 1500) : '', email = String(b.email || '');
    if (!W.platforms[b.platform]?.reach || !get('SELECT 1 FROM search_accounts WHERE platform=? AND email=?', b.platform, email)) fail(404, 'Save a search for this account first');
    if (msg.length < 20) fail(400, 'Write the message to send');
    run('INSERT INTO outreach(platform,email,enabled,message,daily) VALUES(?,?,?,?,?) ON CONFLICT(platform,email) DO UPDATE SET enabled=excluded.enabled, message=excluded.message, daily=excluded.daily', b.platform, email, Number(b.enabled) === 1 ? 1 : 0, msg, Math.max(1, Math.min(20, Math.round(Number(b.daily)) || 10)));
    return send(res, 200, {});
  }
  if (m === 'POST' && p === '/api/searches') {
    const o = searchInput(await json(req));
    const id = Number(run('INSERT INTO searches(domain,platform,email,accounts,browser_id,resume_id,modes,location,max_jobs,sched_kind,sched_value,next_run,auto_apply,consent,created) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)',
      o.domain, o.platform, o.email, o.accounts, o.browser_id, o.resume_id, JSON.stringify(o.modes), o.location, o.max_jobs, o.sched_kind, o.sched_value, o.next_run, o.auto_apply, o.consent, Date.now()).lastInsertRowid);
    return send(res, 200, { id });
  }
  const detail = b => {
    const o = { question: label(b.question), answer: label(b.answer) };
    if (asksSecret(o.question)) fail(400, 'Do not save passwords, codes or ID and bank numbers here'); return o;
  };
  if (m === 'POST' && p === '/api/details') {
    const b = await json(req), o = detail(b); if (!b.owner || !all('SELECT text FROM resumes').some(r => ownerOf(r.text) === b.owner)) fail(400, 'Choose whose detail this is. Add a resume first if the list is empty.');
    saveDetail(b.owner, o.question, questionKey(o.question), o.answer); return send(res, 200, {});
  }
  const br = /^\/api\/browsers\/([\w-]+)$/.exec(p);
  if (br && m === 'PUT') { const n = label((await json(req)).name); if (!run('UPDATE browsers SET name=? WHERE id=?', n, br[1]).changes) fail(404, 'Browser not found'); return send(res, 200, {}); }
  if (br && m === 'DELETE') { if (get('SELECT 1 FROM searches WHERE browser_id=?', br[1])) fail(409, 'A saved search uses this browser'); run('DELETE FROM browsers WHERE id=?', br[1]); return send(res, 200, {}); }
  const r = /^\/api\/(searches|sessions|resumes|jobs|details|questions|items|contacts)\/(\d+)(?:\/(\w+))?$/.exec(p); if (!r) fail(404, 'Not found');
  const [, kind, sid, act] = r, id = Number(sid);
  if (kind === 'searches') {
    if (!get('SELECT 1 FROM searches WHERE id=?', id)) fail(404, 'Search not found');
    if (m === 'POST' && act === 'start') return send(res, 200, { id: W.createSession(id, 'you', (await json(req)).platform) });
    if (m === 'PUT' && !act) {
      const o = searchInput(await json(req));
      run('UPDATE searches SET domain=?,platform=?,email=?,accounts=?,browser_id=?,resume_id=?,modes=?,location=?,max_jobs=?,sched_kind=?,sched_value=?,next_run=?,auto_apply=?,consent=? WHERE id=?',
        o.domain, o.platform, o.email, o.accounts, o.browser_id, o.resume_id, JSON.stringify(o.modes), o.location, o.max_jobs, o.sched_kind, o.sched_value, o.next_run, o.auto_apply, o.consent, id);
      return send(res, 200, { id });
    }
    if (m === 'DELETE' && !act) { run('DELETE FROM searches WHERE id=?', id); return send(res, 200, {}); }
  }
  if (kind === 'sessions') {
    if (m === 'GET' && !act) {
      const s = get('SELECT id,kind,config,search_id,title,status,step,trigger,created,started,ended FROM sessions WHERE id=?', id) || fail(404, 'Session not found');
      const cfg = JSON.parse(s.config || '{}'); delete s.config;
      return send(res, 200, { ...s, can_apply: !!W.platforms[cfg.platform]?.apply, items: all('SELECT * FROM items WHERE session_id=? AND hidden=0 ORDER BY id', id), contacts: all('SELECT * FROM contacts WHERE (session_id=? OR message_session=?) AND hidden=0 ORDER BY id', id, id), jobs: all('SELECT * FROM jobs WHERE (session_id=? OR apply_session=? OR review_session=?) AND hidden=0 ORDER BY score DESC, id', id, id, id), events: all('SELECT at,kind,text FROM events WHERE session_id=? ORDER BY id DESC LIMIT 100', id) });
    }
    if (m === 'PUT' && !act) { const t = label((await json(req)).title); if (!run('UPDATE sessions SET title=? WHERE id=?', t, id).changes) fail(404, 'Session not found'); return send(res, 200, {}); }
    if (m === 'DELETE' && !act) {
      if (get("SELECT 1 FROM sessions WHERE id=? AND status IN ('queued','running')", id)) fail(409, 'Stop this session first');
      W.deleteSession(id); return send(res, 200, {});
    }
    if (m === 'POST' && act === 'stop') return send(res, 200, { ok: W.stopSession(id) });
    if (m === 'POST' && act === 'apply') { const b = await json(req); return send(res, 200, { id: W.createApply(id, Array.isArray(b.jobs) ? b.jobs : [], 'you') }); }
    if (m === 'POST' && act === 'continue') return send(res, 200, { ok: W.resumeSession(id) });
  }
  if (kind === 'questions' && m === 'POST' && act === 'answer') {
    const b = await json(req), a = typeof b.answer === 'string' ? b.answer.trim().slice(0, 500) : ''; if (!a) fail(400, 'Enter an answer');
    if (!W.answerQuestion(id, a, b.remember === true)) fail(409, 'This question is no longer open'); return send(res, 200, {});
  }
  if (kind === 'contacts' && m === 'DELETE' && !act) { run("UPDATE contacts SET hidden=1, status=CASE WHEN status IN ('invited','connected') THEN 'dropped' ELSE status END WHERE id=? AND status NOT IN ('inviting','messaging')", id); return send(res, 200, {}); } // kept, so they are never contacted again
  if (kind === 'items' && m === 'DELETE' && !act) { run('UPDATE items SET hidden=1 WHERE id=?', id); return send(res, 200, {}); }
  if (kind === 'details' && !act) {
    const old = get('SELECT owner FROM details WHERE id=?', id); if (!old) fail(404, 'Detail not found');
    if (m === 'DELETE') { run('DELETE FROM details WHERE id=?', id); return send(res, 200, {}); }
    if (m === 'PUT') { const o = detail(await json(req)); if (get('SELECT 1 FROM details WHERE owner=? AND key=? AND id<>?', old.owner, questionKey(o.question), id)) fail(409, 'You already saved this detail');
      run('UPDATE details SET question=?,key=?,answer=?,updated=? WHERE id=?', o.question, questionKey(o.question), o.answer, Date.now(), id); return send(res, 200, {}); }
  }
  if (kind === 'jobs' && !act) {
    const j = get('SELECT * FROM jobs WHERE id=? AND hidden=0', id) || fail(404, 'Job not found');
    if (m === 'GET') return send(res, 200, j);
    if (m === 'DELETE') { run('UPDATE jobs SET hidden=1 WHERE id=?', id); return send(res, 200, {}); } // kept hidden so later searches do not bring it back
    if (m === 'PUT') {
      const b = await json(req), platform = W.platforms[j.platform], c = platform && cleanJob({ ...j, ...b }, platform);
      if (!c) fail(400, `Enter a title and a full link on ${platform?.name || 'the platform'}`);
      if (String(b.hr_email ?? '').trim() && !c.hr_email) fail(400, 'Check the HR email address');
      if (get('SELECT 1 FROM jobs WHERE platform=? AND url=? AND id<>?', j.platform, c.url, id)) fail(409, 'Another job already has this link');
      run('UPDATE jobs SET url=?,title=?,company=?,location=?,mode=?,score=?,why=?,hr_email=? WHERE id=?', c.url, c.title, c.company, c.location, c.mode, c.score, c.why, c.hr_email, id);
      return send(res, 200, {});
    }
  }
  if (kind === 'resumes' && m === 'PUT') {
    const old = get('SELECT file FROM resumes WHERE id=?', id) || fail(404, 'Resume not found');
    if (act === 'file') { const n = await pdfUpload(); run('UPDATE resumes SET name=?,file=?,text=? WHERE id=?', n.name, n.file, n.text, id); dropPdf(old.file); return send(res, 200, {}); }
    if (!act) { run('UPDATE resumes SET name=? WHERE id=?', label((await json(req)).name), id); return send(res, 200, {}); }
  }
  if (kind === 'resumes' && m === 'DELETE' && !act) {
    if (get('SELECT 1 FROM searches WHERE resume_id=?', id)) fail(409, 'A saved search uses this resume');
    const f = get('SELECT file FROM resumes WHERE id=?', id);
    if (f) { run('DELETE FROM resumes WHERE id=?', id); dropPdf(f.file); }
    return send(res, 200, {});
  }
  fail(404, 'Not found');
}

// The address a phone uses. Tailscale gives one that stays the same everywhere.
const tailscale = () => new Promise(ok => execFile(process.env.JH_TAILSCALE || 'C:/Program Files/Tailscale/tailscale.exe', ['status', '--json'], { windowsHide: true, timeout: 5000 }, (e, out) => {
  try { const d = JSON.parse(out); ok(d.BackendState === 'Running' && d.Self.DNSName ? 'https://' + d.Self.DNSName.replace(/\.$/, '') : null); } catch { ok(null); }
}));
async function phoneUrl() {
  if (process.env.JH_URL) return process.env.JH_URL.replace(/\/$/, '');
  const t = await tailscale(); if (t) return t;
  if (!LAN) return null;
  const ip = Object.values(os.networkInterfaces()).flat().find(i => i.family === 'IPv4' && !i.internal && /^(192\.168|10\.|172\.(1[6-9]|2\d|3[01]))/.test(i.address))?.address;
  return ip ? `http://${ip}:${PORT}` : null;
}
const esc = s => String(s).replace(/[&<>"]/g, c => `&#${c.charCodeAt(0)};`);

// PC-only port: pairing page, browser check and the action guard. Never forwarded to the internet or Wi-Fi.
async function admin(req, res) {
  if (req.headers.host !== `127.0.0.1:${ADMIN}`) fail(403, 'Open this on the PC');
  const p = new URL(req.url, 'http://x').pathname, m = req.method;
  let r;
  if (m === 'POST' && (r = /^\/guard\/(\w+)$/.exec(p))) {
    const st = W.guards.get(r[1]); if (!st) fail(403, 'Session ended');
    const b = await json(req, 2e7);
    if (b.hook_event_name === 'PostToolUse') { if (st.tabs) noteTabs(st, b.tool_response); return send(res, 200, { block: null }); }
    return send(res, 200, { block: guard(st, String(b.tool_name), b.tool_input || {}) });
  }
  if ((r = /^\/mcp\/(\w+)$/.exec(p))) {
    const st = W.guards.get(r[1]); if (!st?.report) fail(403, 'Session ended');
    if (m !== 'POST') fail(405, 'Not supported');
    const out = await mcp(await json(req), st.report);
    if (out) return send(res, 200, out); res.writeHead(202); return res.end();
  }
  if (m === 'GET' && (r = /^\/check\/(\w+)$/.exec(p))) {
    for (const st of W.guards.values()) if (st.check === r[1] && st.selected) { st.verified = true; return send(res, 200, '<h1>Browser confirmed on this PC</h1>', 'text/html'); }
    fail(404, 'Unknown check');
  }
  if (m === 'POST' && (r = /^\/remove\/(\d+)$/.exec(p))) {
    if (req.headers.origin !== adminBase) fail(403, 'Not allowed');
    run('DELETE FROM devices WHERE id=?', Number(r[1])); res.writeHead(303, { location: '/' }); return res.end();
  }
  // The page on this PC connects itself through here. Only this PC can reach this port, and other sites cannot read the answer.
  if (m === 'GET' && p === '/open') { res.writeHead(303, { location: `http://127.0.0.1:${PORT}/#pair=${offer().code}`, 'cache-control': 'no-store' }); return res.end(); }
  if (m === 'POST' && p === '/show') { if (!req.headers['x-job-hunter']) fail(403, 'Not allowed'); show = Date.now(); return send(res, 200, {}); }
  if (m === 'GET' && p === '/') {
    const base = await phoneUrl(), { code, short } = offer();
    let qr = `<p>No phone address yet. Set up Tailscale (see docs/PHONE.md), then reload.</p><p><a href="/open">Open Job Hunter on this PC</a></p>`;
    if (base) {
      qr = `<div style="width:280px" data-link="${esc(base)}/#pair=${code}">${await QRCode.toString(`${base}/#pair=${code}`, { type: 'svg' })}</div><p>Scan with the phone within 2 minutes. Reload for a new code.</p><h2>iPhone or another computer</h2><p>Open <b>${esc(base)}</b> in its browser and type this code:</p><p style="font:600 32px ui-monospace,Consolas,monospace">${short.slice(0, 4)}-${short.slice(4)}</p><p><a href="/open">Open Job Hunter on this PC</a></p>`; }
    const devs = all('SELECT * FROM devices ORDER BY id').map(d => `<li>${esc(d.name)}, last seen ${new Date(d.last_seen).toLocaleString()} <form method="post" action="/remove/${d.id}" style="display:inline"><button>Remove</button></form></li>`).join('');
    return send(res, 200, `<!doctype html><meta charset="utf-8"><title>Job Hunter: pair a device</title><body style="font:16px system-ui;max-width:560px;margin:40px auto"><h1>Pair a device with ${esc(os.hostname())}</h1>${qr}<h2>Paired devices</h2><ul>${devs || '<li>None</li>'}</ul>`, 'text/html; charset=utf-8');
  }
  if (process.env.JH_TEST && m === 'GET' && p.startsWith('/mock/')) { const { mock } = await import('../test/mock-site.mjs'); return send(res, 200, mock(new URL(req.url, 'http://x')), 'text/html'); }
  fail(404, 'Not found');
}
// Takes the port before touching any session, so a second start cannot disturb the one already running.
const busy = e => { console.error(e.code === 'EADDRINUSE' ? `Job Hunter is already running on this PC. Pair a phone: ${adminBase}` : e); process.exit(1); };
const web = http.createServer(serve(api)), side = http.createServer(serve(admin));
web.on('error', busy).listen(PORT, LAN ? '0.0.0.0' : '127.0.0.1', () => {
  W.recover();
  side.on('error', busy).listen(ADMIN, '127.0.0.1', () => { console.log(`Job Hunter is running. Pair a phone: ${adminBase}`); W.pump(); });
  let opened = 0; const round = Number(process.env.JH_TICK || 15e3);
  setInterval(async () => { try {
    // A scheduled search needs Chrome. If it is closed, open it and give it one full round to get ready.
    if (Date.now() - opened < round * 0.9) return;
    if (PC.installed() && Date.now() - opened > 10 * 60e3 && W.due() && !await PC.chromeOn() && PC.openChrome()) { opened = Date.now(); return; }
    W.tick();
  } catch (e) { console.error(e); } }, round);
  // Windows notifications for what needs the user. Only new things: a restart does not repeat old ones.
  let q = get('SELECT coalesce(max(id),0) n FROM questions').n, since = Date.now();
  setInterval(() => { try {
    const now = Date.now(), asked = all("SELECT id,question,status FROM questions WHERE id>? ORDER BY id", q), stuck = all("SELECT title,step FROM sessions s WHERE status='needs_you' AND ended>? AND ended<=? AND NOT EXISTS(SELECT 1 FROM questions x WHERE x.session_id=s.id AND x.status IN ('open','held'))", since, now);
    since = now; q = asked.at(-1)?.id ?? q; if (!PC.installed()) return;
    const waiting = asked.filter(x => ['open', 'held'].includes(x.status)), tell = (a, b) => PC.notify(a, b.slice(0, 200)).catch(e => console.error('No notification:', e.message));
    if (waiting.length) tell(waiting.length > 1 ? `Claude has ${waiting.length} questions` : 'Claude needs an answer', waiting[0].question);
    for (const s of stuck.slice(0, 3)) tell('Needs you: ' + s.title, s.step);
  } catch (e) { console.error(e); } }, 3000);
});
function turnOff() {
  web.close(); side.close(); web.closeAllConnections(); side.closeAllConnections();
  // Waiting sessions first, so none of them starts when a running one ends.
  for (const st of ['queued', 'running']) for (const s of all('SELECT id FROM sessions WHERE status=?', st)) W.stopSession(s.id);
  setTimeout(() => process.exit(0), 1500);
}
for (const s of ['SIGINT', 'SIGTERM']) process.on(s, () => { W.stopAll(); setTimeout(() => process.exit(0), 1500); });
