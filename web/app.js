const $ = s => document.querySelector(s), main = $('#main');
const inApp = navigator.userAgent.includes('JobHunterApp/2'); // the Android app, with its own status screen
const ios = /iPhone|iPad/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1), onPc = location.hostname === '127.0.0.1';
let token = localStorage.token, state = null, last = '', busy = false;
// Builds elements with text only, so page text from job sites can never become HTML.
const h = (tag, props = {}, ...kids) => {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) if (v !== undefined && v !== false) k.startsWith('on') ? e.addEventListener(k.slice(2), v) : k in e && k !== 'list' ? (e[k] = v) : e.setAttribute(k, v === true ? '' : v);
  e.append(...kids.flat().filter(k => k !== null && k !== undefined && k !== false)); return e;
};
const say = t => { $('#notice').textContent = t || ''; $('#notice').hidden = !t; };
async function api(path, method = 'GET', data, headers = {}) {
  let r; try { r = await fetch('/api' + path, { method, signal: method === 'GET' ? AbortSignal.timeout(15000) : undefined, headers: { authorization: 'Bearer ' + token, ...headers }, body: data instanceof Blob ? data : data && JSON.stringify(data) }); }
  catch { throw new Error('The PC cannot be reached. Check that it is on and connected.'); }
  const j = await r.json().catch(() => ({}));
  if (r.status === 401 && path !== '/pair') { localStorage.removeItem('token'); token = null; last = ''; view(); }
  if (r.status >= 502 && !j.error) throw new Error('Job Hunter is not running on the PC. Open Status to turn it on.');
  if (!r.ok) throw new Error(j.error || 'Something went wrong'); return j;
}
const act = (label, fn, cls = '') => h('button', { className: cls, type: 'button', onclick: async e => { const b = e.currentTarget; b.disabled = true; try { say(''); await fn(); document.activeElement?.blur(); last = ''; await refresh(); } catch (x) { say(x.message); } finally { b.disabled = false; } } }, label);
// Deleting needs a second tap within 4 seconds.
const armed = {};
const del = (key, label, fn) => { const on = armed[key] > Date.now(); const b = act(on ? 'Tap again to delete' : label, async () => { if (armed[key] > Date.now()) { delete armed[key]; return fn(); } armed[key] = Date.now() + 4000; setTimeout(() => { last = ''; view().catch(() => {}); }, 4100); }, 'bad'); return b; };
const edit = (kind, id) => h('a', { className: 'btn', href: `#change/${kind}/${id}` }, 'Edit');
const names = { queued: 'Queued', running: 'Running', needs_you: 'Needs you', done: 'Done', stopped: 'Stopped', failed: 'Failed' };
const when = t => t ? new Date(t).toLocaleString([], { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }) : '';
const active = s => s.status === 'running' || s.status === 'queued';
const counts = s => s.kind === 'followup' ? `${s.jobs} messaged` : s.kind === 'lookup' ? `${s.jobs} new` : s.kind === 'apply' ? `${s.jobs} applied` : s.kind === 'check' ? `${s.jobs} checked` : `${s.jobs} job${s.jobs === 1 ? '' : 's'}`;
const sessionCard = s => h('div', { className: 'card tap', onclick: e => { if (!e.target.closest('button,a,input,label')) location.hash = 'session/' + s.id; } }, h('div', { className: 'top' }, h('h3', {}, h('a', { href: '#session/' + s.id }, s.title)), h('span', { className: 'status ' + s.status }, names[s.status])),
  h('p', {}, s.step), h('p', { className: 'dim' }, `${when(s.created)} · ${counts(s)}${{ schedule: ' · scheduled', auto: ' · automatic' }[s.trigger] || ''}`), sessionButtons(s));
const sessionButtons = s => h('div', { className: 'row' }, active(s) ? act('Stop', () => api(`/sessions/${s.id}/stop`, 'POST'), 'bad') : null, s.status === 'needs_you' ? act('Continue', () => api(`/sessions/${s.id}/continue`, 'POST'), 'go') : null,
  s.kind === 'search' && state.searches.some(x => x.id === s.search_id && x.accounts.some(a => a.platform === s.platform)) ? act(active(s) ? 'Start another' : 'Run again', async () => { await api(`/searches/${s.search_id}/start`, 'POST', { platform: s.platform }); location.hash = 'sessions'; }) : null, edit('session', s.id),
  active(s) ? null : del('s' + s.id, 'Delete', async () => { await api('/sessions/' + s.id, 'DELETE'); if (location.hash.startsWith('#session/')) location.hash = 'sessions'; }));
const sched = s => s.sched_kind === 'every' ? `Every ${s.sched_value} hours, next ${when(s.next_run)}` : s.sched_kind === 'daily' ? `Daily at ${s.sched_value}, next ${when(s.next_run)}` : 'No schedule';

// Whose saved answers these are: the email in the resume, or the resume's name when it has no email.
const ownerName = o => o.startsWith('resume:') ? state.resumes.find(r => r.owner === o)?.name || 'A resume without an email' : o;
const owners = () => [...new Set(state.resumes.map(r => r.owner).filter(Boolean))];
const detailGroups = () => [...new Set([...owners(), ...state.details.map(d => d.owner || '')])].map(o => [o, state.details.filter(d => (d.owner || '') === o)]).filter(([, l]) => l.length);
const drafts = {}; // half-typed answers survive the live refresh
const questionCard = q => {
  const reply = (a, keep) => api(`/questions/${q.id}/answer`, 'POST', { answer: a, remember: keep }), keep = h('input', { type: 'checkbox', checked: drafts['k' + q.id] ?? true, onchange: e => { drafts['k' + q.id] = e.target.checked; } });
  const box = h('input', { id: 'q' + q.id, value: drafts[q.id] || '', placeholder: 'Your answer', oninput: e => { drafts[q.id] = e.target.value; } });
  const form = h('form', { onsubmit: e => e.preventDefault() }, box, h('div', { className: 'row' }, act('Send', () => reply(box.value, keep.checked), 'go'))); form.querySelector('button').type = 'submit';
  return h('div', { className: 'card ask' }, h('p', { className: 'dim' }, q.title), h('label', { htmlFor: 'q' + q.id }, q.question), h('p', { className: 'dim' }, q.why), q.options.length ? h('div', { className: 'row' }, q.options.map(o => act(o, () => reply(o, q.kind === 'detail' && keep.checked)))) : null,
    q.kind === 'detail' ? [form, h('div', { className: 'checks' }, h('label', {}, keep, 'Remember for next time'))] : null);
};
const questions = list => list.length ? [h('h2', {}, 'Claude needs an answer'), list.map(questionCard)] : [];
const platformName = id => state.platforms.find(p => p.id === id)?.name || id;
// Status, for browsers. The Android app has its own.
let link = null, starting = false, pcNow = {}, shown = 0; // link: 'on', 'off' (can be turned on from here), 'manual' (off, no helper) or 'away'
const onStatus = () => location.hash === '#status';
async function check() {
  const ask = p => fetch(p, { headers: { authorization: 'Bearer ' + token }, signal: AbortSignal.timeout(8000) });
  try {
    const r = await ask('/api/alerts?since=' + Date.now());
    if (r.status === 401) { localStorage.removeItem('token'); token = null; last = ''; }
    else if (r.status < 502) { link = 'on'; if (onPc && r.ok) { goTo((await r.json()).show); pcNow = await ask('/api/pc').then(x => x.ok ? x.json() : {}).catch(() => ({})); } }
    else link = await ask('/starter/status').then(async x => x.ok && (await x.json()).starter ? 'off' : 'manual').catch(() => 'manual');
  } catch { link = onPc ? 'manual' : 'away'; }
  if (onStatus()) await view();
}
async function turnOn() {
  starting = true; last = ''; view();
  try {
    const r = await fetch('/starter/start', { method: 'POST', headers: { authorization: 'Bearer ' + token }, body: '{}' }).catch(() => { throw new Error('The PC cannot be reached. Check that it is on and connected.'); });
    if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error || 'Job Hunter did not start. Start it on the PC.');
  } finally { starting = false; last = ''; }
}
// A clicked Windows notification brings an open window to the questions.
const goTo = at => { if (at && at !== shown) { shown = at; location.hash = 'sessions'; } };
const pcStatus = () => {
  const row = (name, text, cls, help) => h('div', { className: 'card' }, h('p', { className: 'dim' }, name), h('p', { className: 'state ' + cls }, text), help ? h('p', {}, help) : null), on = link === 'on', { chrome, claude } = pcNow;
  return [h('h2', {}, 'Status'), row('Job Hunter', !link ? 'Checking' : on ? 'On' : 'Off', !link ? 'dim' : on ? 'running' : 'failed', link && !on ? 'Double-click the Job Hunter icon on your desktop to turn it on.' : null),
    on ? [row('Chrome', chrome === undefined ? 'Checking' : chrome ? 'Open' : 'Closed', chrome === undefined ? 'dim' : chrome ? 'running' : 'failed', chrome === false ? 'Open Chrome and leave it open. Claude works in it.' : null),
      row('Claude', { in: 'Signed in', out: 'Not signed in', missing: 'Not found' }[claude] || 'Checking', claude === 'in' ? 'running' : claude ? 'failed' : 'dim', { out: 'Open Claude Code on this PC and sign in.', missing: 'Install Claude Code on this PC and sign in.' }[claude]),
      h('div', { className: 'row' }, h('a', { className: 'btn go', href: '#sessions' }, 'Open Job Hunter'))] : null].flat();
};
const statusView = () => {
  if (onPc) return pcStatus();
  const row = (name, text, cls) => h('div', { className: 'card' }, h('p', { className: 'dim' }, name), h('p', { className: 'state ' + cls }, text));
  return [h('h2', {}, 'Status'), row('Your PC', !link ? 'Checking' : link === 'away' ? 'Cannot be reached' : 'On and connected', !link ? 'dim' : link === 'away' ? 'failed' : 'running'),
    row('Job Hunter on the PC', starting ? 'Turning on' : { on: 'On', off: 'Off', manual: 'Off', away: 'Not known' }[link] || 'Checking', starting || !link || link === 'away' ? 'dim' : link === 'on' ? 'running' : 'failed'),
    link === 'away' ? h('p', {}, 'Check that Tailscale is on, on this device and on the PC, and that the PC is awake.') : null, link === 'manual' ? h('p', {}, 'Start it on the PC: open PowerShell in the job-hunter folder and type npm.cmd start.') : null,
    h('div', { className: 'row' }, link === 'off' && !starting ? act('Turn on Job Hunter', turnOn, 'go') : null, link === 'on' && !starting ? h('a', { className: 'btn go', href: '#sessions' }, 'Open Job Hunter') : null)];
};
// A home screen app on iPhone does not share Safari's pairing, and a computer has no QR scanner, so the code can also be typed.
const connectPc = () => location.replace(`http://127.0.0.1:${+location.port + 1}/open`); // gives this PC its own code and comes back
const pairView = () => {
  if (onPc) return [h('h2', {}, 'Connect this PC'), h('div', { className: 'row', id: 'code' }, h('button', { className: 'go', type: 'button', onclick: connectPc }, 'Connect'))];
  const box = h('input', { id: 'code', autocomplete: 'off', autocapitalize: 'characters', spellcheck: false, placeholder: 'ABCD-EFGH' });
  const go = h('form', { onsubmit: e => { e.preventDefault(); const v = box.value.trim(); if (v) pair(/#pair=(\w+)/.exec(v)?.[1] || v); } }, h('label', { htmlFor: 'code' }, 'Code from the PC'), box, h('div', { className: 'row' }, h('button', { className: 'go', type: 'submit' }, 'Connect')));
  return [h('h2', {}, 'Connect to your PC'), ios && !navigator.standalone ? h('p', {}, 'On iPhone and iPad, first add this page to your Home Screen: tap Share, then Add to Home Screen. Open it from there, then type the code.') : null,
    h('p', {}, 'On the PC, open http://127.0.0.1:4718 and type the code it shows.'), go];
};
// Resumes can be dropped anywhere on the page that shows this box.
const addResumes = async files => {
  let bad = ''; say('');
  for (const f of files) try { await api('/resumes', 'POST', f, { 'x-name': encodeURIComponent(f.name) }); } catch (x) { bad = files.length > 1 ? `${f.name}: ${x.message}` : x.message; }
  last = ''; await refresh().catch(() => {}); await view(true); if (bad) say(bad);
};
const addPdf = () => [h('label', { htmlFor: 'pdf' }, 'Add a resume PDF'), h('div', { className: 'drop' }, h('input', { id: 'pdf', type: 'file', accept: 'application/pdf', multiple: true, onchange: e => addResumes([...e.target.files]) }), onPc ? h('p', { className: 'dim' }, 'Or drag it here from a folder.') : null)];
for (const t of ['dragover', 'dragleave', 'drop']) addEventListener(t, e => {
  if (t !== 'dragleave') e.preventDefault(); // otherwise Chrome leaves this page to show the PDF
  const box = $('.drop'); box?.classList.toggle('over', t === 'dragover'); if (t === 'drop' && box && e.dataTransfer.files.length) addResumes([...e.dataTransfer.files]);
});
// The details most forms ask for. An answer Claude already saved in other words is shown and changed instead of asking twice.
const COMMON = [['What is your notice period?', '30 days', /^(what is|how long is) your (current |official )?notice period/i], ['What is your current salary (CTC) per year?', '6 lakhs', /\bcurrent\b.*\b(ctc|salary|compensation)\b/i], ['What is your expected salary (CTC) per year?', '9 lakhs', /\bexpected\b.*\b(ctc|salary|compensation)\b/i],
  ['How many years of total work experience do you have?', '3 years', /\btotal\b.*\bexperience\b(?!.*\b(with|in)\b)/i], ['Which city do you live in now?', 'Pune', /^(what is your current (location|city)|(which|what) city do you (currently )?live in|where (do you live|are you (currently )?(located|based)))/i], ['Are you willing to relocate?', 'Yes, anywhere in India', /\bwilling to relocate\W*$/i]];
const commonForm = (after, label) => {
  const list = owners(), who = h('select', { id: 'owner' }, list.map(o => h('option', { value: o }, ownerName(o)))), box = h('div', {});
  let rows = [];
  const fill = () => {
    const mine = state.details.filter(d => d.owner === who.value);
    rows = COMMON.map(([q, eg, like], i) => { const d = mine.find(x => x.question === q) || mine.find(x => like.test(x.question)); return { q, d, el: h('input', { id: 'c' + i, value: d?.answer || '', placeholder: 'Such as ' + eg, maxLength: 100 }) }; });
    box.replaceChildren(...rows.flatMap(r => [h('label', { htmlFor: r.el.id }, r.d?.question || r.q), r.el]));
  };
  who.onchange = fill; fill();
  const form = h('form', { onsubmit: e => e.preventDefault() }, list.length > 1 ? [h('label', { htmlFor: 'owner' }, 'For'), who] : null, box, h('div', { className: 'row' }, act(label, async () => {
    const owner = who.value;
    for (const { q, d, el } of rows) { const v = el.value.trim(); if (v === (d?.answer || '')) continue;
      await (!v ? api('/details/' + d.id, 'DELETE') : d ? api('/details/' + d.id, 'PUT', { question: d.question, answer: v }) : api('/details', 'POST', { owner, question: q, answer: v })); }
    location.hash = after;
  }, 'go'), h('a', { className: 'btn', href: '#' + after }, after === 'setup' ? 'Cancel' : 'Skip')));
  form.querySelector('button').type = 'submit'; return form;
};
// The first-time guide, in the order things are needed. It opens by itself on the PC until there is a saved search.
const ready = () => [state.resumes.length > 0, true, state.browsers.length > 0, state.searches.length > 0];
function guide(id) {
  const n = Math.min(4, Math.max(1, +id || 1)), next = (off, why) => h('div', { className: 'row' }, h('a', { className: 'btn go', href: '#guide/' + (n + 1), hidden: off }, 'Next'), off ? h('span', { className: 'dim' }, why) : null);
  const steps = [
    () => ['Your resume', h('p', {}, 'Claude compares jobs with your resume and sends it when applying.'), state.resumes.map(r => h('div', { className: 'card top' }, h('span', {}, r.name), h('span', { className: 'status running' }, 'Added'))), addPdf(), next(!state.resumes.length, 'Add a resume to go on.')],
    () => ['Your details', h('p', {}, 'Forms often ask for these. Fill in what you like. Claude asks for the rest only when a job needs it.'), owners().length ? commonForm('guide/3', 'Save and go on') : h('p', { className: 'needs_you' }, 'First add a resume.')],
    () => ['Your browser', h('p', {}, 'Claude works in Google Chrome on this PC, with the job sites you are signed in to. Open Chrome, check that the Claude extension is signed in, and sign in to Naukri, LinkedIn or Indeed there yourself.'), state.browsers.map(b => h('div', { className: 'card top' }, b.name, edit('browser', b.id))),
      h('div', { className: 'row' }, act(state.browsers.length ? 'Find again' : 'Find my Chrome', () => api('/browsers/refresh', 'POST'), state.browsers.length ? '' : 'go'), h('span', { className: 'dim' }, 'Takes about 20 seconds')), next(!state.browsers.length, 'Find your Chrome to go on.')],
    () => ['Your first search', views.edit('new')],
  ];
  const [title, ...rest] = steps[n - 1]();
  return [h('p', { className: 'dim' }, `Step ${n} of 4`), h('h2', { className: 'first' }, title), rest, h('p', {}, n > 1 ? [h('a', { href: '#guide/' + (n - 1) }, 'Back'), ' · '] : null, h('a', { href: '#sessions' }, 'Finish this later'))];
}
let offAsk = 0;
const thisPc = () => {
  const a = state.pc_app || {}, n = state.sessions.filter(active).length, sure = offAsk > Date.now();
  return [h('h2', {}, 'This PC'), a.installed ? h('div', { className: 'card top' }, h('div', {}, 'Start with Windows: ' + (a.autostart ? 'On' : 'Off'), h('p', { className: 'dim' }, 'When on, saved searches run on time without you opening Job Hunter.')), act(a.autostart ? 'Turn off' : 'Turn on', () => api('/pc', 'PUT', { autostart: !a.autostart })))
    : h('p', { className: 'dim' }, 'For a desktop icon and Windows notifications, type npm.cmd run pc-setup in PowerShell, in the job-hunter folder.'),
    h('div', { className: 'card top' }, h('div', {}, 'Phone or another computer', h('p', { className: 'dim' }, 'Optional. Needs Tailscale; see docs/PHONE.md.')), h('a', { className: 'btn', href: `http://127.0.0.1:${+location.port + 1}/`, target: '_blank', rel: 'noreferrer' }, 'Connect')),
    h('p', { className: 'dim' }, 'Closing this window does not stop Claude. Turning off does, and saved searches wait until Job Hunter is on again.'), sure && n ? h('p', { className: 'needs_you' }, `Claude is working in ${n} session${n === 1 ? '' : 's'}. Turning off stops ${n === 1 ? 'it' : 'them'}. A job being applied to right now will say Check on the site.`) : null,
    h('div', { className: 'row' }, act(sure && n ? 'Stop and turn off' : 'Turn off Job Hunter', async () => {
      if (n && !(offAsk > Date.now())) { offAsk = Date.now() + 10e3; setTimeout(redraw, 10100); return; }
      offAsk = 0; await api('/pc/off', 'POST', { stop: n > 0 }); link = null; location.hash = 'status';
    }, 'bad'))];
};
const views = {
  sessions() {
    const on = state.sessions.filter(s => active(s) || s.status === 'needs_you'), off = state.sessions.filter(s => !on.includes(s));
    return [...questions(state.questions), h('h2', {}, 'Now'), on.length ? on.map(sessionCard) : h('p', { className: 'dim' }, 'Nothing is running. Start a saved search.'), state.applied ? h('p', {}, h('a', { href: '#applied' }, `Applied jobs (${state.applied})`)) : null, off.length ? [h('h2', {}, 'Earlier'), off.map(sessionCard)] : null];
  },
  lookup() {
    const kinds = [['connection', 'Connection requests'], ['message', 'Messages'], ['invite', 'Job invites'], ['notification', 'Notifications']], nm = p => state.platforms.find(x => x.id === p)?.name || p;
    const can = state.platforms.filter(p => p.lookup), check = o => api('/lookup', 'POST', o), pick = (id, list, v) => h('select', { id, value: v, onchange: e => { drafts[id] = e.target.value; } }, list.map(([a, b]) => h('option', { value: a, selected: a === v }, b)));
    const plat = pick('lp', can.map(p => [p.id, p.name]), drafts.lp ?? 'linkedin'), br = pick('lb', state.browsers.map(b => [b.id, b.name]), drafts.lb ?? state.accounts[0]?.browser_id), mail = h('input', { id: 'le', type: 'email', value: drafts.le ?? state.accounts[0]?.email ?? '', oninput: e => { drafts.le = e.target.value; } });
    return [state.sessions.filter(s => s.kind === 'lookup' && (active(s) || s.status === 'needs_you')).map(sessionCard), h('div', { className: 'row' }, state.accounts.map(a => act(`Check ${nm(a.platform)} (${a.email})`, () => check(a), 'go'))),
      kinds.map(([k, t]) => { const list = state.items.filter(i => i.kind === k); return list.length ? [h('h2', {}, `${t} (${list.length})`), list.map(i => itemCard(i, nm(i.platform)))] : null; }), state.items.length ? null : h('p', { className: 'dim' }, 'Nothing here yet. Check an account to collect its notifications, connection requests and messages.'),
      state.contacts.length ? [h('h2', {}, `People contacted (${state.contacts.length})`), state.contacts.map(contactCard)] : null,
      h('h2', {}, 'Check another account'), h('label', { htmlFor: 'lp' }, 'Platform'), plat, h('label', { htmlFor: 'le' }, 'Account email'), mail, h('label', { htmlFor: 'lb' }, 'Browser'), br, h('div', { className: 'row' }, act('Check', () => check({ platform: plat.value, email: mail.value, browser_id: br.value }))),
      h('p', { className: 'dim' }, 'Checking is read only: Claude does not reply, accept or delete. If you turned on referral requests in Setup, it then messages people who accepted your connection request. Opening these pages may clear the site’s own unread badges.')];
  },
  searches: () => [h('div', { className: 'row' }, h('a', { className: 'btn go', href: '#edit/new' }, 'New search')), state.searches.length ? state.searches.map(s => h('div', { className: 'card' }, h('h3', {}, s.domain),
    h('p', {}, [s.accounts.map(a => platformName(a.platform)).join(', '), s.modes.join(', '), s.location].filter(Boolean).join(' · ')), h('p', { className: 'dim' }, `${[...new Set(s.accounts.map(a => a.email))].join(', ')} · ${s.browser_name} · ${s.resume_name}`), h('p', { className: 'dim' }, sched(s) + (s.auto_apply ? (s.auto_apply > 1 ? ` · applies automatically from ${s.auto_apply}%` : ' · applies automatically') : '')),
    h('div', { className: 'row' }, act('Start', async () => { await api(`/searches/${s.id}/start`, 'POST'); location.hash = 'sessions'; }, 'go'), h('a', { className: 'btn', href: '#edit/' + s.id }, 'Edit')))) : h('p', { className: 'dim' }, 'No saved searches yet.')],
  setup: () => [ios && !navigator.standalone && !inApp ? h('p', { className: 'dim' }, 'To use this like an app, tap Share, then Add to Home Screen. Open it from there and type a new code from the PC.') : null, h('h2', {}, 'Resumes'), state.resumes.map(r => h('div', { className: 'card top' }, h('span', {}, r.name), edit('resume', r.id))),
    addPdf(),
    h('h2', {}, 'My details'), h('p', { className: 'dim' }, 'Used when your resume does not have the answer, such as notice period or expected salary. They are kept separately for each email found in your resumes.'),
    detailGroups().map(([o, list]) => [h('h3', { className: 'group' }, ownerName(o)), owners().includes(o) ? null : h('p', { className: 'dim' }, 'Not in use: no resume has this email now.'), list.map(d => h('div', { className: 'card top' }, h('div', {}, d.question, h('p', { className: 'dim' }, d.answer)), edit('detail', d.id)))]),
    h('div', { className: 'row' }, owners().length ? h('a', { className: 'btn', href: '#change/common/0' }, 'Common details') : null, h('a', { className: 'btn', href: '#change/detail/new' }, 'Add another detail')),
    state.outreach.length ? [h('h2', {}, 'Connections and referrals'), h('p', { className: 'dim' }, 'When a job cannot be applied to, Claude connects with one HR person and one manager there. When they accept, it sends your message and resume, once.'),
      state.outreach.map(o => h('div', { className: 'card top' }, h('div', {}, `${state.platforms.find(p => p.id === o.platform)?.name}: ${o.enabled ? 'On' : 'Off'}`, h('p', { className: 'dim' }, `${o.email} · up to ${o.daily} a day${o.blocked_until > Date.now() ? ' · paused by the site’s limit until ' + when(o.blocked_until) : ''}`)), edit('outreach', o.platform + '~' + encodeURIComponent(o.email))))] : null,
    h('h2', {}, 'Browsers on the PC'), h('p', { className: 'dim' }, 'Each session uses one of these. A session stops if its browser is not on this PC.'), state.browsers.map(b => h('div', { className: 'card top' }, h('div', {}, b.name, h('p', { className: 'dim' }, 'Last found ' + when(b.seen))), edit('browser', b.id))),
    h('div', { className: 'row' }, act('Find browsers', () => api('/browsers/refresh', 'POST')), h('span', { className: 'dim' }, 'Takes about 20 seconds')), onPc ? thisPc() : null],
  guide,
  edit(id) {
    const s = state.searches.find(x => x.id === +id) || { modes: [], max_jobs: 20, sched_kind: 'none', accounts: [{ platform: 'naukri' }], auto_apply: 1 };
    const field = (name, label, el) => [h('label', { htmlFor: name }, label), Object.assign(el, { id: name, name })];
    const opt = (list, v) => list.map(([a, b, off]) => h('option', { value: a, selected: String(a) === String(v ?? ''), disabled: !!off }, b));
    const hours = h('div', {}, field('hours', 'Repeat every (hours)', h('input', { type: 'number', min: 1, max: 168, value: s.sched_kind === 'every' ? s.sched_value : 4 }))), time = h('div', {}, field('time', 'Time', h('input', { type: 'time', value: s.sched_kind === 'daily' ? s.sched_value : '21:00' })));
    const kind = h('select', {}, opt([['none', 'Only when I start it'], ['every', 'Every few hours'], ['daily', 'Every day at a time']], s.sched_kind)), show = () => { hours.hidden = kind.value !== 'every'; time.hidden = kind.value !== 'daily'; };
    const min = h('div', {}, field('min', 'Skip jobs below this match (%)', h('input', { type: 'number', min: 1, max: 100, value: s.auto_apply || 1 })), h('p', { className: 'dim' }, '1 applies to every job that suits your resume at all. Set 70 to apply only to good matches. On Naukri and LinkedIn, Claude reads the full posting before deciding.')), auto = h('select', {}, opt([['1', 'Apply automatically'], ['0', 'Show me the jobs first']], s.auto_apply ? '1' : '0'));
    auto.onchange = () => { min.hidden = auto.value !== '1'; }; auto.onchange();
    kind.onchange = show; show();
    const save = async start => {
      const f = new FormData(form), o = Object.fromEntries(f); o.modes = f.getAll('modes'); o.sched_value = o.sched_kind === 'every' ? o.hours : o.sched_kind === 'daily' ? o.time : ''; o.auto_apply = o.auto === '1' ? o.min : 0;
      o.accounts = plats.filter(p => p.on.checked).map(p => ({ platform: p.id, email: p.mail.value })); if (!o.accounts.length) throw new Error('Choose at least one platform');
      const r = await api(s.id ? '/searches/' + s.id : '/searches', s.id ? 'PUT' : 'POST', o); if (start) await api(`/searches/${r.id}/start`, 'POST'); location.hash = start ? 'sessions' : 'searches';
    };
    const resume = h('select', {}, opt(state.resumes.map(r => [r.id, r.name]), s.resume_id));
    // Each ticked platform has its own account email: the saved one, else one used there before, else the one in the resume.
    const plats = state.platforms.map(p => {
      const saved = s.accounts.find(a => a.platform === p.id), known = saved?.email || state.accounts.find(a => a.platform === p.id)?.email, x = { id: p.id, typed: !!known };
      x.on = h('input', { type: 'checkbox', checked: !!saved, disabled: !p.ready, onchange: () => { x.box.hidden = !x.on.checked; } });
      x.mail = h('input', { id: 'mail-' + p.id, type: 'email', value: known || (state.resumes.find(r => r.id === s.resume_id) || state.resumes[0])?.email || '', autocomplete: 'email', oninput: () => { x.typed = true; } });
      x.label = h('label', {}, x.on, p.name + (p.ready ? '' : ' (not ready yet)')); x.box = h('div', { hidden: !saved }, h('label', { htmlFor: x.mail.id }, `Account email on ${p.name}`), x.mail); return x;
    });
    resume.onchange = () => { for (const p of plats) if (!p.typed) p.mail.value = state.resumes.find(r => r.id === +resume.value)?.email || ''; };
    const form = h('form', { onsubmit: e => e.preventDefault() }, field('domain', 'Domain', h('input', { value: s.domain || '', placeholder: 'Android Developer', required: true })),
      h('fieldset', {}, h('legend', {}, 'Platforms'), h('div', { className: 'checks' }, plats.map(p => p.label)), h('p', { className: 'dim' }, 'Choose one or more. Each platform runs as its own session.'), plats.map(p => p.box)),
      field('browser_id', 'Browser', h('select', {}, opt(state.browsers.map(b => [b.id, b.name]), s.browser_id))), field('resume_id', 'Resume', resume),
      h('label', {}, 'Work mode (optional)'), h('div', { className: 'checks' }, ['remote', 'hybrid', 'on-site'].map(m => h('label', {}, h('input', { type: 'checkbox', name: 'modes', value: m, checked: s.modes.includes(m) }), m))),
      field('location', 'Location (optional)', h('input', { value: s.location || '' })), field('max_jobs', 'Most jobs per platform', h('input', { type: 'number', min: 1, max: 50, value: s.max_jobs })), field('auto', 'After searching', auto), min, field('consent', 'Required consent boxes on company forms', h('select', {}, opt([['0', 'Ask me each time'], ['1', 'Tick them for me']], s.consent ? '1' : '0'))), h('p', { className: 'dim' }, 'Such as agreeing to a company\u2019s privacy policy, when the form cannot be sent without it. Newsletters are never ticked.'), field('sched_kind', 'Schedule', kind), hours, time,
      h('div', { className: 'row' }, act('Save and start', () => save(true), 'go'), act('Save', () => save(false)), s.id ? act('Delete', async () => { await api('/searches/' + s.id, 'DELETE'); location.hash = 'searches'; }, 'bad') : null));
    return [!state.browsers.length || !state.resumes.length ? h('p', { className: 'needs_you' }, 'First add a resume and find browsers in Setup.') : null, form];
  },
};
const picked = new Set(), redraw = () => { last = ''; view().catch(e => say(e.message)); };
const itemCard = (i, platform) => h('div', { className: 'card' }, h('div', { className: 'top' }, h('h3', {}, i.who || platform), h('span', { className: 'status' + (i.unread ? ' running' : '') }, i.unread ? 'New' : '')), h('p', {}, i.text), h('p', { className: 'dim' }, [platform, i.when_text].filter(Boolean).join(' · ')),
  h('div', { className: 'row' }, i.url ? h('a', { className: 'btn', href: i.url, target: '_blank', rel: 'noreferrer' }, 'Open') : null, act('Dismiss', () => api('/items/' + i.id, 'DELETE'))));
const contactNames = { inviting: 'Sending request', invited: 'Request sent', connected: 'Accepted, message next', messaging: 'Messaging now', messaged: 'Asked for a referral', known: 'Already connected, message them yourself', failed: 'Could not contact', check: 'Check on the site' };
const contactCard = c => h('div', { className: 'card' }, h('div', { className: 'top' }, h('h3', {}, c.name), h('span', { className: 'status' + (c.status === 'messaged' ? ' running' : '') }, contactNames[c.status] || c.status)), h('p', {}, [c.title, c.company].filter(Boolean).join(' · ')), h('p', { className: 'dim' }, `For ${c.job_title} · ${when(c.messaged_at || c.created)}`), c.note ? h('p', { className: 'dim' }, c.note) : null,
  h('div', { className: 'row' }, h('a', { className: 'btn', href: c.url, target: '_blank', rel: 'noreferrer' }, 'Open profile'), act('Remove', () => api('/contacts/' + c.id, 'DELETE'))));
const applyNames = { review: 'Waiting to be checked', reviewing: 'Being checked', queued: 'Waiting to apply', applying: 'Applying now', applied: 'Applied', external: 'Finish on company site', waiting: 'Waiting for your answer', closed: 'No longer open', failed: 'Not applied', check: 'Check on the site' };
const canPick = j => ['', 'failed', 'check', 'external', 'waiting'].includes(j.apply_status);
const jobCard = (j, pick) => h('div', { className: 'card' }, h('div', { className: 'top' }, pick && canPick(j) ? h('label', { className: 'pick' }, h('input', { type: 'checkbox', checked: picked.has(j.id), onchange: e => { e.target.checked ? picked.add(j.id) : picked.delete(j.id); redraw(); } }), h('h3', {}, j.title)) : h('h3', {}, j.title), h('span', { className: 'status' }, j.score + '% match')),
  j.apply_status ? h('p', { className: 'status ' + ({ applied: 'running', applying: 'running', review: '', reviewing: 'running', queued: '', failed: 'failed' }[j.apply_status] ?? 'needs_you') }, applyNames[j.apply_status] + (j.applied_at ? ' · ' + when(j.applied_at) : '')) : null, j.apply_note ? h('p', { className: 'dim' }, j.apply_note) : null,
  h('p', {}, [j.company, j.location, j.mode].filter(Boolean).join(' · ')), h('p', { className: 'dim' }, j.why), j.hr_email ? h('p', {}, 'HR: ' + j.hr_email) : null, h('div', { className: 'row' }, h('a', { className: 'btn' + (j.apply_status === 'external' ? ' go' : ''), href: j.url, target: '_blank', rel: 'noreferrer' }, 'Open job'), pick && canPick(j) ? act('Apply', async () => { const r = await api(`/sessions/${pick}/apply`, 'POST', { jobs: [j.id] }); picked.delete(j.id); location.hash = 'session/' + r.id; }) : null, edit('job', j.id)));
const sessionView = s => {
  const open = s.can_apply && !active(s) ? s.jobs.filter(canPick) : [], fresh = open.filter(j => j.apply_status !== 'external'), chosen = open.filter(j => picked.has(j.id));
  const activity = [h('h2', {}, 'Activity'), h('ul', {}, s.events.map(e => h('li', {}, h('span', { className: 'dim' }, when(e.at) + ' '), e.text)))];
  const bar = open.length ? h('div', { className: 'row bar' }, act(`Apply to ${chosen.length} selected`, async () => { if (!chosen.length) throw new Error('Tick at least one job first'); const r = await api(`/sessions/${s.id}/apply`, 'POST', { jobs: chosen.map(j => j.id) }); picked.clear(); location.hash = 'session/' + r.id; }, 'go'),
    h('button', { type: 'button', onclick: () => { chosen.length ? open.forEach(j => picked.delete(j.id)) : (fresh.length ? fresh : open).forEach(j => picked.add(j.id)); redraw(); } }, chosen.length ? 'Clear all' : `Select all (${(fresh.length ? fresh : open).length})`)) : null;
  const people = s.contacts.length ? [h('h2', {}, `People (${s.contacts.length})`), s.contacts.map(contactCard)] : [];
  const found = s.kind === 'followup' ? [people.length ? people : h('p', { className: 'dim' }, 'Nobody new has accepted yet.')] : s.kind === 'lookup' ? [h('h2', {}, `Found (${s.items.length})`), s.items.map(i => itemCard(i, state.platforms.find(p => p.id === i.platform)?.name))] : [h('h2', {}, s.kind === 'apply' || s.kind === 'check' ? `Jobs (${s.jobs.length})` : `Jobs found (${s.jobs.length})`), bar, s.jobs.map(j => jobCard(j, open.length ? s.id : 0)), people];
  return [h('h2', {}, s.title), h('p', { className: 'status ' + s.status }, names[s.status]), h('p', {}, s.step), ...questions(state.questions.filter(q => q.session_id === s.id)), sessionButtons(s), ...(active(s) ? [...activity, ...found] : [...found, ...activity])];
};

// One edit screen for resumes, browsers, sessions and jobs. Saved searches have their own form.
async function changeView(kind, id) {
  const input = (name, label, value, props = {}) => [h('label', { htmlFor: name }, label), h('input', { id: name, name, ...props, ...(props.type === 'file' ? {} : { value: value ?? '' }) })];
  const page = (title, fields, save, remove, back, note) => {
    const form = h('form', { onsubmit: e => { e.preventDefault(); } }, fields.flat(2), h('div', { className: 'row' }, act('Save', async () => { await save(Object.fromEntries(new FormData(form))); location.hash = back; }, 'go'),
      h('a', { className: 'btn', href: '#' + back }, 'Cancel'), remove ? act(remove[0], async () => { await api(remove[1], 'DELETE'); location.hash = remove[2] || back; }, 'bad') : null));
    form.querySelector('button.go').type = 'submit'; // lets the keyboard's Enter key save
    return [h('h2', {}, title), form, note ? h('p', { className: 'dim' }, note) : null];
  };
  const missing = [h('p', {}, 'This item no longer exists.')];
  if (kind === 'resume') {
    const r = state.resumes.find(x => x.id === +id); if (!r) return missing;
    return page('Edit resume', [input('name', 'Name', r.name), input('newpdf', 'Replace the PDF (optional)', undefined, { type: 'file', accept: 'application/pdf' })], async o => {
      const f = $('#newpdf').files[0]; if (f) await api(`/resumes/${id}/file`, 'PUT', f, { 'x-name': encodeURIComponent(f.name) });
      await api('/resumes/' + id, 'PUT', { name: f && o.name === r.name ? f.name : o.name });
    }, ['Delete', '/resumes/' + id], 'setup', 'Saved searches that use this resume will use the new version from their next run.');
  }
  if (kind === 'detail') {
    const d = id === 'new' ? {} : state.details.find(x => x.id === +id); if (!d) return missing;
    const who = d.id ? h('p', { className: 'dim' }, 'For ' + ownerName(d.owner)) : [h('label', { htmlFor: 'owner' }, 'For'), h('select', { id: 'owner', name: 'owner' }, owners().map(o => h('option', { value: o }, ownerName(o))))];
    return page(d.id ? 'Edit detail' : 'Add a detail', [who, input('question', 'Detail', d.question, { placeholder: 'What is your notice period?' }), input('answer', 'Your answer', d.answer, { placeholder: '30 days' })],
      o => api(d.id ? '/details/' + d.id : '/details', d.id ? 'PUT' : 'POST', o), d.id ? ['Delete', '/details/' + d.id] : null, 'setup', 'Never save passwords, codes or ID and bank numbers here.');
  }
  if (kind === 'common') return [h('h2', {}, 'Common details'), owners().length ? commonForm('setup', 'Save') : h('p', {}, 'First add a resume.'), h('p', { className: 'dim' }, 'Clear an answer to delete it. Never save passwords, codes or ID and bank numbers here.')];
  if (kind === 'outreach') {
    const [p, mail] = id.split('~'), o = state.outreach.find(x => x.platform === p && x.email === decodeURIComponent(mail)); if (!o) return missing;
    return page('Connections and referrals', [h('p', { className: 'dim' }, 'For ' + o.email), h('label', { htmlFor: 'enabled' }, 'Connect and ask for referrals'), h('select', { id: 'enabled', name: 'enabled' }, [['1', 'On, automatically'], ['0', 'Off']].map(([v, t]) => h('option', { value: v, selected: v === String(o.enabled) }, t))),
      h('label', { htmlFor: 'message' }, 'Message to people who accept'), h('textarea', { id: 'message', name: 'message', rows: 9, value: o.message }), h('p', { className: 'dim' }, '{name}, {role} and {company} are filled in. Your resume is attached.'), input('daily', 'Most requests a day, and most messages a day', o.daily, { type: 'number', min: 1, max: 20 })],
      v => api('/outreach', 'PUT', { ...v, platform: o.platform, email: o.email }), null, 'setup', 'Each person is contacted once. Sending many requests can make the site restrict the account, so keep this number low.');
  }
  if (kind === 'browser') {
    const b = state.browsers.find(x => x.id === id); if (!b) return missing;
    return page('Edit browser', [input('name', 'Name', b.name)], o => api('/browsers/' + id, 'PUT', o), ['Remove', '/browsers/' + id], onPc && ready().includes(false) ? 'guide/3' : 'setup', 'Give it a name you will recognise, such as the account signed in there. Find browsers adds a removed one again.');
  }
  if (kind === 'session') {
    const s = await api('/sessions/' + Number(id));
    return page('Edit session', [input('title', 'Name', s.title)], o => api('/sessions/' + id, 'PUT', o), ['Delete', '/sessions/' + id, 'sessions'], 'session/' + id, 'To change what it searches for, edit its saved search. Deleting a session also deletes its jobs, and later searches may find them again. Jobs you applied to are kept.');
  }
  if (kind === 'job') {
    const j = await api('/jobs/' + Number(id)), modes = h('select', { id: 'mode', name: 'mode' }, [['', 'Not known'], ['remote', 'remote'], ['hybrid', 'hybrid'], ['on-site', 'on-site']].map(([v, t]) => h('option', { value: v, selected: v === j.mode }, t)));
    return page('Edit job', [input('title', 'Title', j.title), input('company', 'Company', j.company), input('location', 'Location', j.location), [h('label', { htmlFor: 'mode' }, 'Work mode'), modes], input('hr_email', 'HR email', j.hr_email, { type: 'email' }),
      input('score', 'Match (0 to 100)', j.score, { type: 'number', min: 0, max: 100 }), input('why', 'Note', j.why), input('url', 'Link', j.url, { type: 'url' })], o => api('/jobs/' + id, 'PUT', o), ['Remove', '/jobs/' + id], j.session_id ? 'session/' + j.session_id : 'applied', 'A removed job will not come back in later searches.');
  }
  return missing;
}
async function view(force) {
  $('#nav').hidden = $('#status').hidden = !token;
  if (!token) {
    if (navigator.userAgent.includes('JobHunterApp')) return main.replaceChildren(h('p', {}, 'Open the pairing page on the PC and scan its QR code with this phone.'), h('div', { className: 'row' }, h('a', { className: 'btn go', href: 'jobhunter://connect' }, 'Connect again')));
    if (!$('#code')) main.replaceChildren(...pairView().filter(Boolean)); return; // keeps a half-typed code
  }
  if (onStatus()) {
    for (const a of $('#nav').children) a.removeAttribute('aria-current');
    const now = 'status' + link + starting + JSON.stringify(pcNow); if (now !== last) { last = now; main.replaceChildren(...statusView().filter(Boolean)); } return;
  }
  if (!state) return main.replaceChildren(h('p', { className: 'dim' }, 'Loading from the PC'));
  const at = location.hash, [name, id, key] = (location.hash.slice(1) || 'sessions').split('/');
  for (const a of $('#nav').children) { const on = a.hash.slice(1) === ({ session: 'sessions', edit: 'searches', applied: 'sessions', change: { resume: 'setup', outreach: 'setup', browser: 'setup', detail: 'setup', common: 'setup' }[id] || 'sessions' }[name] || name); on ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current'); }
  $('#pc').textContent = 'Connected to ' + state.pc;
  let s = null; if (name === 'session') s = { contacts: [], ...await api('/sessions/' + Number(id)) };
  if ((name === 'edit' || name === 'change' || name === 'guide') && !force && last) return; // do not redraw over what someone is typing
  let done = null; if (name === 'applied') done = await api('/applied');
  if (at !== location.hash) return; // moved to another page while loading
  if (name === 'change') { const el = await changeView(id, key); if (at !== location.hash) return; last = 'change'; return main.replaceChildren(...el.filter(Boolean)); }
  $('#nav').firstChild.textContent = 'Sessions' + (state.questions.length ? ` (${state.questions.length})` : '');
  if (!force && last && main.contains(document.activeElement) && (/^(q\d|le$)/.test(document.activeElement.id) || document.activeElement.tagName === 'SELECT')) return;
  const now = JSON.stringify([name, id, s || done || state, s && state.questions, picked.size, Object.keys(armed).filter(k => armed[k] > Date.now()), offAsk > Date.now()]); if (now === last) return; last = now;
  main.replaceChildren(...[s ? sessionView(s) : done ? [h('h2', {}, `Applied jobs (${done.length})`), done.map(j => jobCard(j))] : (views[name] || views.sessions)(id)].flat(Infinity).filter(Boolean));
}
async function refresh() {
  if (!token || busy) return; busy = true;
  try {
    if (onStatus()) { if (!starting) await check(); return; }
    try { state = { contacts: [], outreach: [], ...await api('/state') }; } catch (e) { if (state || !token || inApp) throw e; location.hash = 'status'; return; } // nothing to show yet: say what is off
    if (onPc && !state.pc_app) state.pc_app = {}; goTo(state.show); delete state.show;
    if (onPc && !location.hash && ready().includes(false)) { location.hash = 'guide/' + (ready().indexOf(false) + 1); return; }
    await view();
  } finally { busy = false; }
}
const poll = async () => { if (!document.hidden) try { await refresh(); if ($('#notice').dataset.net) { say(''); delete $('#notice').dataset.net; } } catch (e) { say(e.message); $('#notice').dataset.net = 1; } setTimeout(poll, 3000); };
addEventListener('hashchange', async () => { const c = /^#pair=(\w+)$/.exec(location.hash); if (c) return pair(c[1]); last = ''; link = null; say(''); scrollTo(0, 0); await view(true).catch(e => say(e.message)); refresh().catch(() => {}); });
const deviceName = () => {
  const ua = navigator.userAgent, kind = /Android[^;)]*(; [^;)]+)?/.exec(ua)?.[0] || /iPhone/.exec(ua)?.[0] || (ios ? 'iPad' : /Windows/.test(ua) ? 'Windows' : /Macintosh/.test(ua) ? 'Mac' : 'Device');
  return `${kind}, ${navigator.standalone ? 'Home Screen' : /Edg/.test(ua) ? 'Edge' : /Firefox|FxiOS/.test(ua) ? 'Firefox' : /Chrome|CriOS/.test(ua) ? 'Chrome' : /Safari/.test(ua) ? 'Safari' : 'browser'}`;
};
async function pair(code) {
  say(''); history.replaceState(null, '', '/');
  try { const r = await api('/pair', 'POST', { code, name: deviceName() }); token = localStorage.token = r.token; last = ''; view(); await refresh(); } catch (e) { say(e.message); view(); }
}
if (inApp) $('#status').href = 'jobhunter://status';
else navigator.serviceWorker?.register('/sw.js').catch(() => {}); // not in the Android app, which watches for the PC's own error
const c = /^#pair=(\w+)$/.exec(location.hash); if (c) await pair(c[1]); else if (onPc && !token) connectPc(); else view(); poll();
