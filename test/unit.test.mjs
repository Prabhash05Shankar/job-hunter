import test from 'node:test';
import assert from 'node:assert/strict';
import { guard, noteTabs, nextRun, mcp, personUrl, fillMessage, DEFAULT_MESSAGE, openSite, siteOf, asksSecret, emailIn, ownerOf, cleanJob, onPlatform, PLATFORMS, C } from '../server/logic.mjs';
const st = () => ({ browserId: 'A', checkUrl: 'http://127.0.0.1:1/check/x', platform: PLATFORMS.naukri, selected: false, verified: false });
test('guard enforces browser, PC check, platform, then allows', () => {
  const s = st(), nav = url => guard(s, C + 'navigate', { url });
  assert.ok(nav('https://www.naukri.com/')); assert.ok(guard(s, C + 'select_browser', { deviceId: 'B' })); assert.equal(s.selected, false);
  assert.equal(guard(s, C + 'select_browser', { deviceId: 'A' }), null); assert.ok(nav('https://www.naukri.com/')); assert.equal(nav(s.checkUrl), null);
  s.verified = true; assert.equal(nav('https://www.naukri.com/x'), null); assert.ok(nav('https://evil.com')); assert.ok(nav('back'));
  for (const t of ['computer', 'form_input', 'browser_batch', 'switch_browser', 'javascript_tool']) assert.ok(guard(s, C + t, {})); assert.ok(guard(s, 'Bash', {}));
});
test('apply sessions act only on the approved job and on the platform', () => {
  const s = { ...st(), kind: 'apply', tabs: {}, job: null, selected: true, verified: true, account: true }, go = (t, i) => guard(s, C + t, i), url = 'https://www.naukri.com/job-listings-a';
  assert.ok(go('computer', { tabId: 5 })); assert.ok(go('navigate', { url })); s.job = { url };
  assert.equal(go('navigate', { url }), null); assert.ok(go('navigate', { url: 'https://www.naukri.com/other' })); assert.ok(go('computer', { tabId: 5 }));
  noteTabs(s, [{ type: 'text', text: 'Tab Context:\n- Available tabs:\n  • tabId 5: "Job (x) (\"https://evil.com\")" ("https://www.naukri.com/job-listings-a")' }]); assert.equal(go('computer', { tabId: 5 }), null); assert.equal(go('form_input', { tabId: 5 }), null); assert.ok(go('file_upload', { tabId: 5 }));
  noteTabs(s, { content: '  • tabId 5: "Careers" ("https://company.example/apply")' }); assert.ok(go('computer', { tabId: 5 }));
  assert.ok(guard({ ...s, kind: 'lookup' }, C + 'computer', { tabId: 5 }));
});
test('company sites open only through a real tab, and only the resume can be uploaded', () => {
  const s = { ...st(), kind: 'apply', tabs: { 5: 'https://www.naukri.com/j', 6: 'https://careers.acme.co.in/job/1', 7: 'https://accounts.google.com/x' }, job: { url: 'https://www.naukri.com/j' }, hops: 0, selected: true, verified: true, account: true, resumeFile: 'C:\\w\\cv.pdf' }, go = (t, i) => guard(s, C + t, i);
  assert.ok(go('computer', { tabId: 6 })); assert.ok(openSite(s, 'https://evil.com/a')); assert.ok(openSite(s, 'https://accounts.google.com/x')); assert.ok(openSite(s, 'https://www.naukri.com/j'));
  assert.equal(openSite(s, 'https://careers.acme.co.in/job/1'), null); assert.equal(s.site, 'acme.co.in'); assert.equal(go('computer', { tabId: 6 }), null); assert.equal(go('navigate', { url: 'https://jobs.acme.co.in/apply' }), null); assert.ok(go('navigate', { url: 'https://other.co.in/' })); assert.ok(go('computer', { tabId: 7 }));
  assert.equal(go('file_upload', { tabId: 6, paths: ['C:/w/cv.pdf'] }), null); assert.ok(go('file_upload', { tabId: 6, paths: ['C:/w/other.txt'] })); assert.ok(go('file_upload', { tabId: 6, paths: ['C:/w/cv.pdf', 'C:/x'] }));
  assert.equal(guard(s, 'Read', { file_path: 'C:/w/cv.pdf' }), null); assert.ok(guard(s, 'Read', { file_path: 'C:/w/../x.txt' })); assert.ok(guard({ ...s, kind: 'search' }, 'Read', { file_path: 'C:/w/cv.pdf' })); assert.ok(guard({ ...s, resumeFile: null }, 'Read', {}));
  assert.equal(siteOf('http://acme.com'), null); assert.equal(siteOf('https://10.0.0.1/'), null); assert.equal(siteOf('https://boards.greenhouse.io/a'), 'greenhouse.io');
});
test('outreach acts only on the chosen person', () => {
  const L = PLATFORMS.linkedin, W = 'https://www.linkedin.com', url = W + '/in/asha-rao-1', s = { ...st(), platform: L, kind: 'apply', selected: true, verified: true, account: true, job: null, reach: { roles: [] }, person: null, resumeFile: 'C:/w/cv.pdf', tabs: { 1: url + '/?x=1', 2: W + '/in/other/', 3: W + '/feed/', 4: W + '/messaging/thread/1/' } }, go = (t, i) => guard(s, C + t, i);
  assert.ok(go('computer', { tabId: 1 })); assert.equal(go('navigate', { url: W + '/search/results/people/?keywords=x' }), null); assert.ok(go('navigate', { url: W + '/feed/' })); assert.ok(go('navigate', { url: 'https://evil.com/in/a' }));
  s.person = { url }; assert.equal(go('computer', { tabId: 1 }), null); for (const t of [2, 3, 4]) assert.ok(go('computer', { tabId: t })); assert.ok(go('file_upload', { tabId: 1, paths: ['C:/w/cv.pdf'] }));
  s.reach = null; s.kind = 'followup'; assert.equal(go('computer', { tabId: 4 }), null); assert.ok(go('computer', { tabId: 2 })); assert.equal(go('file_upload', { tabId: 1, paths: ['C:/w/cv.pdf'] }), null); assert.ok(go('file_upload', { tabId: 1, paths: ['C:/w/x'] }));
  assert.equal(go('navigate', { url }), null); assert.ok(go('navigate', { url: W + '/in/other/' })); s.person = null; assert.ok(go('computer', { tabId: 4 })); assert.equal(go('navigate', { url: L.reach.connections }), null);
  assert.equal(personUrl('https://in.linkedin.com/in/Asha-Rao-1/details?x=1', L), url); assert.equal(personUrl('/in/asha-rao-1', L), url); assert.equal(personUrl(W + '/company/x', L), null); assert.equal(personUrl('https://evil.com/in/a', L), null);
});
test('messages come from the template, and pages cannot add links', () => {
  const m = fillMessage(DEFAULT_MESSAGE, { name: 'Dr. Asha Rao', job_title: 'Lead https://evil.com <b>', company: 'Net {role} Co' }); assert.match(m, /^Hi Asha, /); assert.ok(!/evil|[<>{}]/.test(m)); assert.match(fillMessage('{name}', { name: '' }), /there/);
});
test('LinkedIn job links are cleaned', () => { for (const u of ['https://www.linkedin.com/jobs/search/?currentJobId=42&x=1', 'https://in.linkedin.com/jobs/view/dev-at-acme-42?trk=a', '/jobs/view/42/']) assert.equal(cleanJob({ url: u, title: 'x' }, PLATFORMS.linkedin).url, 'https://www.linkedin.com/jobs/view/42/'); assert.equal(cleanJob({ url: 'https://www.linkedin.com/feed/', title: 'x' }, PLATFORMS.linkedin), null); });
test('Indeed job links are cleaned', () => {
  const I = PLATFORMS.indeed, id = '70ed0b4c622b88ee', link = u => cleanJob({ url: u, title: 'x' }, I)?.url;
  for (const u of [`/rc/clk?jk=${id}&bb=x&vjs=3`, `https://in.indeed.com/jobs?q=a&vjk=${id}`, `https://www.indeed.com/viewjob?jk=${id}&from=serp`]) assert.equal(link(u), 'https://in.indeed.com/viewjob?jk=' + id);
  assert.equal(link(`https://uk.indeed.com/viewjob?jk=${id}`), 'https://uk.indeed.com/viewjob?jk=' + id); for (const u of ['https://in.indeed.com/jobs?q=a', 'https://in.indeed.com/viewjob?jk=1', `https://indeed.com.evil.com/viewjob?jk=${id}`]) assert.equal(link(u), undefined);
});
test('look-alike hosts are refused', () => { for (const u of ['https://naukri.com.evil.com', 'https://evilnaukri.com', 'http://naukri.com', 'https://a@naukri.com', 'javascript:1']) assert.equal(onPlatform(u, PLATFORMS.naukri), false); });
test('schedules', () => {
  const t = new Date(2026, 11, 27, 20, 0).getTime();
  assert.equal(nextRun('every', '4', t), t + 4 * 3600e3); assert.equal(nextRun('daily', '21:00', t), new Date(2026, 11, 27, 21, 0).getTime());
  assert.equal(nextRun('daily', '20:00', t), new Date(2026, 11, 28, 20, 0).getTime()); assert.equal(nextRun('daily', '25:00', t), null); assert.equal(nextRun('every', '0', t), null);
});
test('job cleaning', () => {
  const N = PLATFORMS.naukri, j = cleanJob({ url: 'https://www.naukri.com/j?src=x&id=1', title: 'Dev', score: 140, hr_email: 'a@b.com?bcc=x@y.com' }, N);
  assert.equal(j.url, 'https://www.naukri.com/j?id=1'); assert.equal(j.score, 100); assert.equal(j.hr_email, '');
  assert.equal(cleanJob({ url: '/j?id=2', title: 'x' }, N).url, 'https://www.naukri.com/j?id=2'); assert.equal(cleanJob({ url: 'https://evil.com', title: 'x' }, N), null);
});
test('saved answers follow the email in the resume', () => {
  assert.equal(ownerOf('Old CV me@mail.com'), ownerOf('New CV, more text, Me@Mail.com')); assert.notEqual(ownerOf('me@mail.com'), ownerOf('other@mail.com'));
  assert.equal(ownerOf('no email'), ownerOf('no email')); assert.notEqual(ownerOf('no email'), ownerOf('no email, changed')); assert.equal(ownerOf(''), '');
});
test('secrets are never asked, emails are read from resumes', () => {
  for (const q of ['What is your Naukri password?', 'Enter the OTP', 'Aadhaar number?', 'Your PAN?']) assert.ok(asksSecret(q)); for (const q of ['What is your notice period?', 'Which company are you with?', 'Expected salary?']) assert.ok(!asksSecret(q));
  assert.equal(emailIn('Name | Dev.One@Mail.com | +91'), 'dev.one@mail.com'); assert.equal(emailIn('none'), '');
});
test('reporting tools', async () => {
  assert.equal(await mcp({ method: 'notifications/initialized' }), null); assert.equal((await mcp({ id: 1, method: 'tools/list' })).result.tools.length, 17);
  assert.equal((await mcp({ id: 1, method: 'tools/call', params: { name: 'x' } }, () => ({ error: true, text: 'no' }))).result.isError, true);
});
test('check session', () => {
  const job = { url: 'https://www.naukri.com/job-1' }, st = { kind: 'check', browserId: 'b', platform: PLATFORMS.naukri, tabs: { 1: job.url }, selected: true, verified: true, account: true, checkUrl: 'x', job };
  const go = url => guard(st, C + 'navigate', { url });
  assert.equal(go(job.url), null); assert.equal(go(PLATFORMS.naukri.profile), null); assert.ok(go('https://www.naukri.com/job-2')); assert.ok(go('https://example.com'));
  for (const t of ['computer', 'form_input', 'file_upload']) assert.ok(guard(st, C + t, { tabId: 1 })); assert.ok(guard(st, 'Read', { file_path: 'cv.pdf' }));
});
