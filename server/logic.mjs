import { createHash } from 'node:crypto';
// Pure rules, kept apart so they can be tested without a browser.
export const PLATFORMS = {
  naukri: { name: 'Naukri', hosts: ['naukri.com'], profile: 'https://www.naukri.com/mnjuser/profile', ready: true, apply: true, lookup: true,
    inbox: 'Start at https://www.naukri.com/mnjuser/homepage. Find and open the links for notifications, recruiter messages, invites (NVites) and application status updates.' },
  linkedin: { name: 'LinkedIn', hosts: ['linkedin.com'], profile: 'https://www.linkedin.com/mypreferences/d/manage-email-addresses', ready: true, apply: true, lookup: true,
    search: 'Use https://www.linkedin.com/jobs/search/?keywords=...&location=...&sortBy=DD (f_WT=1 on-site, 2 remote, 3 hybrid). Report each job as https://www.linkedin.com/jobs/view/<id>/.',
    applyHint: '"Easy Apply" is a form in steps on LinkedIn: go through Next, Review and Submit, attach the resume given below, and untick "Follow company". A plain "Apply" button opens the company site; a "Continue applying" pop-up may come first.',
    reach: { person: /^\/in\/([^/]+)/, open: /^\/(search\/results\/people|company|in)\//, act: /^\/preload\//, chat: /^\/messaging\//, connections: 'https://www.linkedin.com/mynetwork/invite-connect/connections/', find: 'https://www.linkedin.com/search/results/people/?keywords=' },
    inbox: 'Open https://www.linkedin.com/notifications/ , then https://www.linkedin.com/mynetwork/invitation-manager/received/ for connection requests, then https://www.linkedin.com/messaging/ for the message list.' },
  indeed: { name: 'Indeed', hosts: ['indeed.com'], profile: 'https://profile.indeed.com/', ready: true, apply: true, lookup: true, noCheck: true, // opening many job pages brings up its security check
    search: 'Use https://in.indeed.com/jobs?q=...&l=...&sort=date (l=remote for remote jobs, empty for anywhere; start=10, 20 for more pages). Report each job as https://in.indeed.com/viewjob?jk=<id>, with the jk from its link in the results.',
    applyHint: '"Easily apply" or "Apply now" opens a form in steps on smartapply.indeed.com: go through Continue, choose the resume given below, review and submit. "Apply on company site" opens the company site. Never open Indeed\'s account settings; they ask for a code.',
    inbox: 'Open https://messages.indeed.com/conversations for the message list, then https://in.indeed.com/notifications . Never accept updated terms; if a pop-up about them hides the page, call report_needs_user.' },
};
export const C = 'mcp__claude-in-chrome__';
// No clicking, typing or scripting tools: a search session can only open pages and read them.
export const BROWSER_TOOLS = ['list_connected_browsers', 'select_browser', 'tabs_context_mcp', 'tabs_create_mcp', 'navigate', 'get_page_text', 'read_page', 'find', 'tabs_close_mcp'];

// Applying may also click and type, but only in a tab that is on the platform.
export const ACT_TOOLS = ['computer', 'form_input', 'file_upload'];
// Company sites: only the site a job's own button led to, never sign-in, social, chat or other job accounts.
const BLOCKED = ['google.com', 'facebook.com', 'instagram.com', 'linkedin.com', 'indeed.com', 'naukri.com', 'twitter.com', 'x.com', 'whatsapp.com', 'wa.me', 't.me', 'telegram.org', 'microsoftonline.com', 'live.com', 'apple.com', 'paypal.com', 'razorpay.com', 'paytm.com', 'bit.ly', 'tinyurl.com'];
export function siteOf(url, test) {
  let u; try { u = new URL(url); } catch { return null; }
  if (test) return u.hostname === '127.0.0.1' ? u.host : null;
  if (u.protocol !== 'https:' || u.username || u.port || /^[\d.]+$|:/.test(u.hostname)) return null;
  const p = u.hostname.toLowerCase().split('.'); if (p.length < 2) return null;
  const site = p.slice(p.length > 2 && p.at(-1).length === 2 && /^(co|com|org|net|gov|ac|edu|gen|firm|ind)$/.test(p.at(-2)) ? -3 : -2).join('.');
  return BLOCKED.includes(site) ? null : site;
}
const onSite = (url, state) => !!state.site && siteOf(url, state.platform.test) === state.site;
// The company site must be a tab that really opened, not an address read from a page.
export function openSite(state, url) {
  const norm = v => { try { return new URL(v).href; } catch { return ''; } };
  if (!norm(url) || !Object.values(state.tabs).some(t => norm(t) === norm(url))) return 'No open tab has this address. Call tabs_context_mcp and use the exact address of the tab that opened.';
  if (onPlatform(url, state.platform)) return 'This page is still on the job platform.';
  const site = siteOf(url, state.platform.test); if (!site) return 'This site cannot be used for applying. Report external.';
  if (state.hops >= 4) return 'Too many different sites. Report external.';
  state.site = site; state.hops++; return null;
}
// Every browser result lists its tabs; this keeps the latest address of each one.
export function noteTabs(state, response) {
  const texts = []; const walk = v => { if (typeof v === 'string') texts.push(v); else if (v && typeof v === 'object') Object.values(v).forEach(walk); }; walk(response);
  for (const t of texts) {
    for (const m of t.matchAll(/tabId (\d+): .*\("([^"\n]*)"\)\s*$/gm)) state.tabs[m[1]] = m[2];
    if (t.trim().startsWith('{"availableTabs"')) try { for (const x of JSON.parse(t.trim()).availableTabs) state.tabs[x.tabId] = x.url; } catch {}
  }
}

// Outreach: one person's page, as a clean link. Anything else gives null.
export function personUrl(url, platform) {
  let u; try { u = new URL(url, platform.origin || platform.profile); } catch { return null; }
  const m = platform.reach && onPlatform(u.href, platform) && platform.reach.person.exec(u.pathname); if (!m) return null;
  if (platform === PLATFORMS.linkedin) u.hostname = 'www.linkedin.com'; // in.linkedin.com is the same person
  try { return u.origin + m[0].slice(0, -m[1].length) + encodeURIComponent(decodeURIComponent(m[1]).toLowerCase()); } catch { return null; }
}
const pathOn = (url, platform, re) => { try { return onPlatform(url, platform) && re.test(new URL(url).pathname); } catch { return false; } };
export const DEFAULT_MESSAGE = "Hi {name}, thanks for connecting. I'm interested in the {role} opening at {company}. If you're comfortable with it, could you refer me, or point me to the right person? I'd also be glad to hear about other openings that fit my profile. I've attached my resume. Thank you for your time.";
// The server writes the message, so page text can only ever fill in a short name.
export function fillMessage(template, c) {
  const plain = (v, n) => String(v || '').replace(/https?:\S*|www\.\S*/gi, '').replace(/[^\p{L}\p{N} .,&'()+#/-]+/gu, ' ').replace(/\s+/g, ' ').trim().slice(0, n), first = plain(c.name, 60).split(' ').find(w => w.replace(/\W/g, '').length > 1 && !/^(dr|mr|mrs|ms|er|ca)\.?$/i.test(w)) || 'there';
  return template.replaceAll('{name}', () => first).replaceAll('{role}', () => plain(c.job_title, 80) || 'current').replaceAll('{company}', () => plain(c.company, 60) || 'your company');
}
export function onPlatform(url, platform) {
  let u; try { u = new URL(url); } catch { return false; }
  const h = u.hostname.toLowerCase();
  if (platform.test) return u.origin === platform.origin;
  return u.protocol === 'https:' && !u.username && platform.hosts.some(d => h === d || h.endsWith('.' + d));
}
// null = allowed; a string = the reason it is blocked.
const ACTING = ['apply', 'followup'];
const sameFile = (a, b) => { const n = v => String(v).replace(/\\/g, '/').toLowerCase(); return !!b && n(a) === n(b); };
export function guard(state, tool, input) {
  if (tool === 'Read') return ACTING.includes(state.kind) && sameFile(input.file_path, state.resumeFile) ? null : 'Only the resume file may be read'; // uploading needs read access
  if (tool === 'ToolSearch' || REPORT_TOOLS.some(t => tool === R + t.name)) return null;
  if (!tool.startsWith(C)) return 'Tool not allowed';
  const t = tool.slice(C.length);
  const acting = ACT_TOOLS.includes(t);
  if (!BROWSER_TOOLS.includes(t) && !(acting && ACTING.includes(state.kind))) return 'Tool not allowed in this session';
  if (t === 'list_connected_browsers') return null;
  if (t === 'select_browser') return input.deviceId === state.browserId ? (state.selected = true, null) : 'Wrong browser for this session';
  if (!state.selected) return `First call select_browser with deviceId ${state.browserId}`;
  if (acting) {
    const at = state.tabs[input.tabId], p = state.person, reach = state.platform.reach;
    if (state.kind === 'followup' || state.reach) {
      if (!state.account || !p) return state.reach ? 'First call add_contact for this person' : 'First confirm the account, then call next_contact';
      if (personUrl(at, state.platform) !== p.url && !pathOn(at, state.platform, state.kind === 'followup' ? reach.chat : reach.act)) return `Act only on this person's page: ${p.url}`;
      if (t === 'file_upload') return state.kind === 'followup' && Array.isArray(input.paths) && input.paths.length === 1 && sameFile(input.paths[0], state.resumeFile) ? null : 'Only the resume file may be uploaded, and only to a connected person';
      return null;
    }
    if (!state.account || !state.job) return 'First confirm the account, then call next_job';
    if (!onPlatform(at, state.platform) && !onSite(at, state)) return 'This tab is on another site. If the Apply button of this job opened it, call open_company_site first';
    if (t === 'file_upload') return Array.isArray(input.paths) && input.paths.length === 1 && sameFile(input.paths[0], state.resumeFile) ? null : 'Only the resume file may be uploaded';
    return null;
  }
  if (t === 'navigate') {
    if (input.url === state.checkUrl) return null;
    if (!state.verified) return `First open ${state.checkUrl} to prove this browser is on this PC`;
    if (state.kind === 'followup') return [state.platform.profile, state.platform.reach.connections, state.person?.url].includes(input.url) ? null : 'Only the profile page, the connections list and the current person may be opened';
    if (state.reach) return pathOn(input.url, state.platform, state.platform.reach.open) ? null : 'Now only people search, company and profile pages may be opened';
    if (state.kind === 'apply' || state.kind === 'check') return input.url === state.platform.profile || (state.job && (input.url === state.job.url || onSite(input.url, state))) ? null : 'Only the profile page, the current job and its company site may be opened';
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
  if (platform === PLATFORMS.linkedin) { // one link per job, however it was reached
    const id = /^\d+$/.exec(u.searchParams.get('currentJobId') || '')?.[0] || /^\/jobs\/view\/(?:[^/]*-)?(\d+)\/?$/.exec(u.pathname)?.[1]; if (!id) return null;
    u.hostname = 'www.linkedin.com'; u.pathname = `/jobs/view/${id}/`; u.search = '';
  }
  if (platform === PLATFORMS.indeed) {
    const id = /^[0-9a-f]{16}$/i.exec(u.searchParams.get('jk') || u.searchParams.get('vjk') || '')?.[0]; if (!id) return null;
    if (!/^[a-z]{2}\.indeed\.com$/.test(u.hostname)) u.hostname = 'in.indeed.com';
    u.pathname = '/viewjob'; u.search = '?jk=' + id.toLowerCase();
  }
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
export const CHECK_RESULTS = ['open', 'closed', 'already_applied'];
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
  { name: 'next_job', description: 'Apply and check sessions: get the next job. It waits while others are still being found; if it says none is ready yet, call it again.', inputSchema: obj({}, []) },
  { name: 'report_check', description: 'Check sessions: record what the full job page says about the current job.', inputSchema: obj({ result: { type: 'string', enum: CHECK_RESULTS }, score: { type: 'number', description: '0-100 fit of the full posting against the resume' }, why: { type: 'string', description: 'One short sentence' } }, ['result', 'score', 'why']) },
  { name: 'open_company_site', description: "Apply sessions: after this job's own button opened the company's site in a tab, call this with that tab's exact address to be allowed to work there. Call again if the site moves you to another domain.", inputSchema: obj({ url: str }, ['url']) },
  { name: 'report_application', description: 'Apply sessions: record the result for the current job. applied needs the confirmation words shown on the page. external = the user must finish it on the company site, for example because it needs an account or a CAPTCHA.', inputSchema: obj({ result: { type: 'string', enum: APPLY_RESULTS }, note: { type: 'string', description: 'For applied, the exact confirmation text. Otherwise the reason.' } }, ['result', 'note']) },
  { name: 'add_contact', description: 'Apply sessions, only after report_application asks for it: choose one person at this company to connect with. Call before clicking anything on their page.', inputSchema: obj({ name: str, url: { type: 'string', description: 'Their profile link' }, role: { type: 'string', enum: ['hr', 'manager'] }, title: { type: 'string', description: 'Their job title as shown' } }, ['name', 'url', 'role', 'title']) },
  { name: 'report_invite', description: 'Result for the person from add_contact. limit = the site says no more invitations can be sent now.', inputSchema: obj({ result: { type: 'string', enum: ['invited', 'already_pending', 'already_connected', 'not_possible', 'limit'] }, note: str }, ['result']) },
  { name: 'report_connected', description: 'Followup sessions: a waiting person appears in the connections list, so they accepted.', inputSchema: obj({ url: { type: 'string', description: 'Their profile link' } }, ['url']) },
  { name: 'next_contact', description: 'Followup sessions: get the next connected person and the exact message to send.', inputSchema: obj({}, []) },
  { name: 'report_message', description: 'Result for the person from next_contact. sent only when the message shows in the conversation.', inputSchema: obj({ result: { type: 'string', enum: ['sent', 'already_talking', 'not_possible'] }, note: str }, ['result']) },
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
