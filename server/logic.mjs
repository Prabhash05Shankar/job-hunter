import { createHash } from 'node:crypto';
// Pure rules, kept apart so they can be tested without a browser.
export const PLATFORMS = {
  naukri: { name: 'Naukri', hosts: ['naukri.com'], profile: 'https://www.naukri.com/mnjuser/profile', ready: true, apply: true, lookup: true,
    inbox: 'Start at https://www.naukri.com/mnjuser/homepage. Find and open the links for notifications, recruiter messages, invites (NVites) and application status updates.' },
  linkedin: { name: 'LinkedIn', hosts: ['linkedin.com'], profile: 'https://www.linkedin.com/mypreferences/d/manage-email-addresses', ready: false, lookup: true,
    inbox: 'Open https://www.linkedin.com/notifications/ , then https://www.linkedin.com/mynetwork/invitation-manager/received/ for connection requests, then https://www.linkedin.com/messaging/ for the message list.' },
  indeed: { name: 'Indeed', hosts: ['indeed.com'], profile: 'https://profile.indeed.com/', ready: false },
};
export const C = 'mcp__claude-in-chrome__';
// No clicking, typing or scripting tools: a search session can only open pages and read them.
export const BROWSER_TOOLS = ['list_connected_browsers', 'select_browser', 'tabs_context_mcp', 'tabs_create_mcp', 'navigate', 'get_page_text', 'read_page', 'find', 'tabs_close_mcp'];

// Applying may also click and type, but only in a tab that is on the platform.
export const ACT_TOOLS = ['computer', 'form_input'];
// Every browser result lists its tabs; this keeps the latest address of each one.
export function noteTabs(state, response) {
  const texts = []; const walk = v => { if (typeof v === 'string') texts.push(v); else if (v && typeof v === 'object') Object.values(v).forEach(walk); }; walk(response);
  for (const t of texts) {
    for (const m of t.matchAll(/tabId (\d+): .*\("([^"\n]*)"\)\s*$/gm)) state.tabs[m[1]] = m[2];
    if (t.trim().startsWith('{"availableTabs"')) try { for (const x of JSON.parse(t.trim()).availableTabs) state.tabs[x.tabId] = x.url; } catch {}
  }
}

export function onPlatform(url, platform) {
  let u; try { u = new URL(url); } catch { return false; }
  const h = u.hostname.toLowerCase();
  if (platform.test) return u.origin === platform.origin;
  return u.protocol === 'https:' && !u.username && platform.hosts.some(d => h === d || h.endsWith('.' + d));
}
// null = allowed; a string = the reason it is blocked.
export function guard(state, tool, input) {
  if (tool === 'ToolSearch' || REPORT_TOOLS.some(t => tool === R + t.name)) return null;
  if (!tool.startsWith(C)) return 'Tool not allowed';
  const t = tool.slice(C.length);
  const acting = ACT_TOOLS.includes(t);
  if (!BROWSER_TOOLS.includes(t) && !(acting && state.kind === 'apply')) return 'Tool not allowed in this session';
  if (t === 'list_connected_browsers') return null;
  if (t === 'select_browser') return input.deviceId === state.browserId ? (state.selected = true, null) : 'Wrong browser for this session';
  if (!state.selected) return `First call select_browser with deviceId ${state.browserId}`;
  if (acting) {
    if (!state.account || !state.job) return 'First confirm the account, then call next_job';
    return onPlatform(state.tabs[input.tabId], state.platform) ? null : 'This tab is not on the platform. Do not act here; open the job link again';
  }
  if (t === 'navigate') {
    if (input.url === state.checkUrl) return null;
    if (!state.verified) return `First open ${state.checkUrl} to prove this browser is on this PC`;
    if (state.kind === 'apply') return input.url === state.platform.profile || (state.job && input.url === state.job.url) ? null : 'Only the profile page and the current job from next_job may be opened';
    return onPlatform(input.url, state.platform) ? null : 'This session may only open pages on its own platform';
  }
  return null;
}
export function nextRun(kind, value, from = Date.now()) {
  if (kind === 'every') { const h = Number(value); return h >= 1 && h <= 168 ? from + h * 3600e3 : null; }
  if (kind === 'daily') {
    const m = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(value); if (!m) return null;
    const d = new Date(from); d.setHours(+m[1], +m[2], 0, 0);
    if (d.getTime() <= from) d.setDate(d.getDate() + 1);
    return d.getTime();
  }
  return null;
}
export function cleanJob(j, platform) {
  if (!j || typeof j !== 'object' || typeof j.url !== 'string') return null;
  let full; try { full = new URL(j.url, platform.origin || platform.profile).href; } catch { return null; } // pages often use relative links
  if (!onPlatform(full, platform)) return null;
  const s = (v, n = 200) => (typeof v === 'string' ? v.trim().slice(0, n) : '');
  if (!s(j.title)) return null;
  const u = new URL(full); u.hash = '';
  for (const k of [...u.searchParams.keys()]) if (/^(src|sid|xp|px|utm_.*|ref|trk|from)$/i.test(k)) u.searchParams.delete(k);
  const email = s(j.hr_email);
  return { url: u.href, title: s(j.title), company: s(j.company), location: s(j.location), mode: s(j.mode, 40), why: s(j.why, 400),
    score: Math.max(0, Math.min(100, Math.round(Number(j.score)) || 0)), hr_email: /^[^\s@<>?&]+@[^\s@<>?&]+\.[a-z]{2,}$/i.test(email) ? email : '' };
}

export function cleanItem(a, platform) {
  const s = (v, n) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, n) : '');
  const text = s(a.text, 400); if (!text) return null;
  let url = ''; try { const u = new URL(a.url, platform.origin || platform.profile).href; if (s(a.url, 2000) && onPlatform(u, platform)) url = u; } catch {}
  return { kind: ['notification', 'connection', 'message', 'invite'].includes(a.kind) ? a.kind : 'notification', who: s(a.who, 120), text, when_text: s(a.when, 40), url, unread: a.unread === true ? 1 : 0 };
}
export const APPLY_RESULTS = ['applied', 'already_applied', 'external', 'closed', 'failed'];

export const R = 'mcp__jobhunter__';
const str = { type: 'string' }, obj = (properties, required) => ({ type: 'object', properties, required });
export const REPORT_TOOLS = [
  { name: 'report_step', description: 'Tell the user in one short sentence what you are doing now.', inputSchema: obj({ text: str }, ['text']) },
  { name: 'report_account', description: 'Report the exact email shown for the signed-in account. Required before any job.', inputSchema: obj({ email: str }, ['email']) },
  { name: 'report_job', description: 'Save one relevant opening. Call once per job.', inputSchema: obj({ url: str, title: str, company: str, location: str, mode: { type: 'string', enum: ['remote', 'hybrid', 'on-site', ''] },
    score: { type: 'number', description: '0-100 fit against the resume' }, why: { type: 'string', description: 'One short sentence' }, hr_email: { type: 'string', description: 'Only if printed in the post, else empty' } }, ['url', 'title', 'company', 'score', 'why']) },
  { name: 'report_item', description: 'Lookup sessions: save one notification, connection request, message or job invite. Call once per item.', inputSchema: obj({ kind: { type: 'string', enum: ['notification', 'connection', 'message', 'invite'] }, who: { type: 'string', description: 'Person or company' },
    text: { type: 'string', description: 'What it says, short' }, when: { type: 'string', description: 'Time as shown' }, url: { type: 'string', description: 'Its link on the platform, if any' }, unread: { type: 'boolean' } }, ['kind', 'who', 'text', 'unread']) },
  { name: 'next_job', description: 'Apply sessions: get the next job the user approved.', inputSchema: obj({}, []) },
  { name: 'report_application', description: 'Apply sessions: record the result for the current job. applied needs the confirmation words shown on the page. external = only possible on the company site.', inputSchema: obj({ result: { type: 'string', enum: APPLY_RESULTS }, note: { type: 'string', description: 'For applied, the exact confirmation text. Otherwise the reason.' } }, ['result', 'note']) },
  { name: 'ask_user', description: "Ask the user one short question on their phone. Only for something missing from both the resume and the saved details, or a choice that needs the user's confirmation. Then call wait_for_answer.",
    inputSchema: obj({ question: { type: 'string', description: 'Short and reusable, such as "What is your notice period?"' }, why: { type: 'string', description: 'One short sentence on why it is needed' }, kind: { type: 'string', enum: ['detail', 'confirm'] },
      options: { type: 'array', items: str, description: 'Up to 5 short choices, if it has obvious ones' } }, ['question', 'why', 'kind']) },
  { name: 'wait_for_answer', description: 'Wait for the open question. If it says still waiting, call it again.', inputSchema: obj({}, []) },
  { name: 'report_needs_user', description: 'Stop the session because the user must do something.', inputSchema: obj({ what: str }, ['what']) },
  { name: 'report_done', description: 'Finish. count is how many jobs or items you found; each must already be saved with its report tool.', inputSchema: obj({ summary: str, count: { type: 'number' } }, ['summary', 'count']) },
];
// Minimal MCP server: returns the JSON-RPC reply, or null for notifications.
export const questionKey = q => String(q).toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
// Secrets are never asked for or stored; the user enters those on the site itself.
export const asksSecret = q => /pass\s?(word|code)|\botp\b|one[- ]time|verification code|\bcvv\b|\bpin\b|card number|account number|aadha?ar|\bpan\b|passport n/i.test(q);
export const emailIn = t => /[^\s@<>(),;:|]+@[^\s@<>(),;:|]+\.[a-z]{2,}/i.exec(t || '')?.[0].toLowerCase() || '';
// Saved answers belong to the person in the resume: its email, or the exact resume when it has none.
export const ownerOf = text => !text ? '' : emailIn(text) || 'resume:' + createHash('sha256').update(text).digest('hex').slice(0, 16);
export async function mcp(msg, call) {
  if (msg.id === undefined) return null;
  const reply = result => ({ jsonrpc: '2.0', id: msg.id, result });
  if (msg.method === 'initialize') return reply({ protocolVersion: msg.params?.protocolVersion || '2025-06-18', capabilities: { tools: {} }, serverInfo: { name: 'jobhunter', version: '1' } });
  if (msg.method === 'ping') return reply({});
  if (msg.method === 'tools/list') return reply({ tools: REPORT_TOOLS });
  if (msg.method === 'tools/call') { const r = await call(msg.params?.name, msg.params?.arguments || {}); return reply({ content: [{ type: 'text', text: r.text }], isError: !!r.error }); }
  return { jsonrpc: '2.0', id: msg.id, error: { code: -32601, message: 'Method not found' } };
}
