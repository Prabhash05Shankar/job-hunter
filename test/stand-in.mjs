// Plays Claude's part for test/pipeline.mjs: talks to the server like a real session, without a browser.
const args = process.argv.slice(2), mcp = JSON.parse(args[args.indexOf('--mcp-config') + 1]).mcpServers.jobhunter.url, wait = ms => new Promise(r => setTimeout(r, ms));
let p = ''; for await (const d of process.stdin) p += d;
const guard = (tool_name, tool_input) => fetch(process.env.JH_GUARD, { method: 'POST', body: JSON.stringify({ hook_event_name: 'PreToolUse', tool_name: 'mcp__claude-in-chrome__' + tool_name, tool_input }) }).then(r => r.json());
const call = async (name, a = {}) => (await fetch(mcp, { method: 'POST', body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: a } }) }).then(r => r.json())).result.content[0].text;
await guard('select_browser', { deviceId: /deviceId ([\w-]+)/.exec(p)[1] }); await fetch(/http:\S+\/check\/\w+/.exec(p)[0]); await call('report_account', { email: 'tester@example.com' });
const site = /indeed/.test(p.split('<resume>')[0]) ? 'https://in.indeed.com/viewjob?jk=000000000000000' : new URL('/mock/job/', mcp).href, SALARY = 'What is your expected salary?', next = async () => { let t; do t = await call('next_job'); while (/^None is ready/.test(t)); return t[0] === '{' ? JSON.parse(t) : null; };
if (/one read-only job search/.test(p)) {
  const job = (n, company) => call('report_job', { url: site + n, title: 'Android Developer', company, score: 80, why: 'Looks right' });
  await job(1, 'Good'); await wait(3500); for (const [n, c] of [[2, 'Poor'], [3, 'Salary'], [4, 'Closed']]) await job(n, c + (site.includes('indeed') ? ' I' : '')); await wait(500);
} else if (/read-only check of jobs/.test(p)) {
  await wait(Number(process.env.JH_LATE_ASK) || 0); await call('ask_user', { question: SALARY, why: 'Forms ask for it', kind: 'detail' }); await call('ask_user', { question: 'what is your expected salary', why: 'Again', kind: 'detail' });
  if (/Do not wait/.test(await call('wait_for_answer')) === false) process.exit(1);
  if (process.env.JH_SLOW_CHECK) await wait(60e3);
  for (let j; (j = await next());) { const no = (await guard('navigate', { url: new URL('/mock/people', mcp).href })).block, yes = (await guard('navigate', { url: j.url })).block, click = (await guard('computer', { tabId: 1 })).block;
    await call('report_check', { result: j.company === 'Closed' ? 'closed' : 'open', score: !no || yes || !click ? 1 : j.company === 'Poor' ? 30 : 85, why: 'Read in full' }); }
} else for (let j; (j = await next());) {
  let note = 'Sent'; if (j.company.startsWith('Salary')) { const t = await call('ask_user', { question: j.already_asked?.[0] || SALARY, why: 'Form', kind: 'detail' }); let a = t; if (/^Asked/.test(t)) do a = await call('wait_for_answer'); while (/^Still/.test(a)); if (/set aside/.test(a)) continue; note = a; }
  await wait(300); await call('report_application', { result: 'applied', note });
}
await call('report_done', { summary: 'Done', count: 0 });
