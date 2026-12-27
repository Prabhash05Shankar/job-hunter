import test from 'node:test';
import assert from 'node:assert/strict';
import { guard, noteTabs, nextRun, mcp, asksSecret, emailIn, ownerOf, cleanJob, onPlatform, PLATFORMS, C } from '../server/logic.mjs';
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
  assert.equal(await mcp({ method: 'notifications/initialized' }), null); assert.equal((await mcp({ id: 1, method: 'tools/list' })).result.tools.length, 10);
  assert.equal((await mcp({ id: 1, method: 'tools/call', params: { name: 'x' } }, () => ({ error: true, text: 'no' }))).result.isError, true);
});
