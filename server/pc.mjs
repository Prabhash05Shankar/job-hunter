// Using Job Hunter on the PC itself: starting it, its window in Chrome, Windows notifications, icons and starting with Windows.
import net from 'node:net';
import path from 'node:path';
import os from 'node:os';
import { execFile, spawn } from 'node:child_process';
import { promisify } from 'node:util';
import { existsSync, mkdirSync, openSync, closeSync, rmSync, writeFileSync } from 'node:fs';

export const PORT = Number(process.env.JH_PORT || 4717), HERE = import.meta.dirname, DATA = path.resolve(process.env.JH_DATA || path.join(HERE, '..', 'data'));
export const RUN = 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Run', exec = promisify(execFile), wait = ms => new Promise(r => setTimeout(r, ms));
// Tests use another name, so they never touch the real icons.
const NAME = process.env.JH_PC_NAME || 'Job Hunter', ID = NAME.replace(/\s/g, ''), LINK = ID.toLowerCase() + '-pc', APP = `HKCU\\Software\\Classes\\AppUserModelId\\${ID}`, PROTO = `HKCU\\Software\\Classes\\${LINK}`, MARK = path.join(DATA, 'pc.json');
const HOME = `http://127.0.0.1:${PORT}/`, hidden = { windowsHide: true };
// conhost --headless runs it without a window.
const command = what => `conhost.exe --headless "${process.execPath}" "${path.join(HERE, 'open.mjs')}" ${what}`;
// When started from inside Claude Code, that session's own settings must not reach the sessions Job Hunter starts.
export const cleanEnv = () => Object.fromEntries(Object.entries(process.env).filter(([k]) => !process.env.CLAUDECODE || !/^(CLAUDE|AI_AGENT$)/i.test(k)));

export const open = port => new Promise(ok => { const s = net.connect(port, '127.0.0.1'), end = v => { s.destroy(); ok(v); }; s.once('connect', () => end(true)); s.once('error', () => end(false)); s.setTimeout(2000, () => end(false)); });
export async function start() {
  if (await open(PORT)) return true;
  mkdirSync(DATA, { recursive: true }); const log = openSync(path.join(DATA, 'server.log'), 'a'); let ended = false;
  // Detached, so the server keeps running when whatever started it closes.
  const child = spawn(process.execPath, [path.join(HERE, 'main.mjs')], { cwd: path.join(HERE, '..'), detached: true, windowsHide: true, stdio: ['ignore', log, log], env: cleanEnv() });
  closeSync(log); child.once('exit', () => { ended = true; }); child.once('error', e => { console.error(e); ended = true; }); child.unref();
  for (let i = 0; i < 60 && !ended; i++) { await wait(500); if (await open(PORT)) return true; }
  return open(PORT);
}

// Text reaches PowerShell only through the environment, so it can never run as a command.
const powershell = (script, env = {}) => exec('powershell.exe', ['-NoProfile', '-NonInteractive', '-EncodedCommand', Buffer.from("$ProgressPreference='SilentlyContinue';$ErrorActionPreference='Stop';" + script, 'utf16le').toString('base64')], { ...hidden, timeout: 60e3, env: { ...process.env, ...env } }).then(r => r.stdout.trim());
const xml = s => String(s).replace(/[^\P{C}\n]/gu, ' ').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
export const toast = (title, text) => `<toast activationType="protocol" launch="${LINK}:question"><visual><binding template="ToastGeneric"><text>${xml(title)}</text><text>${xml(text)}</text></binding></visual></toast>`;
export const installed = () => existsSync(MARK);
export const notify = (title, text) => powershell(`[void][Windows.UI.Notifications.ToastNotificationManager,Windows.UI.Notifications,ContentType=WindowsRuntime];[void][Windows.Data.Xml.Dom.XmlDocument,Windows.Data.Xml.Dom,ContentType=WindowsRuntime]
$x=New-Object Windows.Data.Xml.Dom.XmlDocument;$x.LoadXml($env:JH_TOAST);[Windows.UI.Notifications.ToastNotificationManager]::CreateToastNotifier($env:JH_ID).Show([Windows.UI.Notifications.ToastNotification]::new($x))`, { JH_TOAST: toast(title, text), JH_ID: ID });
export const alertBox = text => powershell("[void](New-Object -ComObject WScript.Shell).Popup($env:JH_TEXT,0,'Job Hunter',48)", { JH_TEXT: text }).catch(() => {});

const chromeExe = () => process.env.JH_CHROME || [process.env.ProgramFiles, process.env['ProgramFiles(x86)'], process.env.LOCALAPPDATA].filter(Boolean).map(d => path.join(d, 'Google', 'Chrome', 'Application', 'chrome.exe')).find(existsSync);
export const chromeOn = () => { const name = path.basename(process.env.JH_CHROME || 'chrome.exe'); return exec('tasklist', ['/FI', 'IMAGENAME eq ' + name, '/NH', '/FO', 'CSV'], { ...hidden, timeout: 10e3 }).then(r => r.stdout.toLowerCase().includes(`"${name.toLowerCase()}"`), () => false); };
export function openChrome(...args) {
  const exe = chromeExe(); if (!exe) return false;
  spawn(exe, args, { detached: true, stdio: 'ignore', env: cleanEnv() }).on('error', e => console.error(e)).unref(); return true;
}
// Brings the Job Hunter window forward. Windows may refuse that, and then minimising and restoring it works. A normal tab's window has a longer title, so it is never mistaken for it.
const focus = () => powershell(`Add-Type -Name W -Namespace JH -MemberDefinition '[DllImport("user32.dll",CharSet=CharSet.Unicode)] public static extern IntPtr FindWindow(string c,string t);[DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();[DllImport("user32.dll")] public static extern bool IsIconic(IntPtr h);[DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr h,int n);[DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr h);[DllImport("user32.dll")] public static extern void keybd_event(byte k,byte s,uint f,UIntPtr e);'
$h=[JH.W]::FindWindow('Chrome_WidgetWin_1','Job Hunter');if($h -eq [IntPtr]::Zero){'no'}else{if([JH.W]::IsIconic($h)){[void][JH.W]::ShowWindow($h,9)};[JH.W]::keybd_event(18,0,0,[UIntPtr]::Zero);[JH.W]::keybd_event(18,0,2,[UIntPtr]::Zero);[void][JH.W]::SetForegroundWindow($h);Start-Sleep -Milliseconds 150;if([JH.W]::GetForegroundWindow() -ne $h){[void][JH.W]::ShowWindow($h,6);[void][JH.W]::ShowWindow($h,9)};'yes'}`).then(r => r === 'yes', () => false);
export async function openWindow(question) {
  // An open window moves to the questions by itself; a new one starts there.
  if (question) await fetch(`http://127.0.0.1:${PORT + 1}/show`, { method: 'POST', headers: { 'x-job-hunter': '1' } }).catch(() => {});
  if (await focus()) return true;
  return openChrome('--app=' + HOME + (question ? '#sessions' : ''));
}

const claudeExe = process.env.JH_CLAUDE || path.join(os.homedir(), '.local', 'bin', 'claude.exe');
let seen = { at: 0, claude: '' };
export async function claude() { // 'in', 'out' or 'missing'
  if (Date.now() - seen.at > 60e3) {
    const out = await new Promise(ok => execFile(claudeExe, ['auth', 'status', '--json'], { ...hidden, timeout: 15e3, env: cleanEnv() }, (e, text) => ok(e?.code === 'ENOENT' ? null : text || '')));
    let on = false; try { on = JSON.parse(out).loggedIn === true; } catch {} seen = { at: Date.now(), claude: out === null ? 'missing' : on ? 'in' : 'out' };
  }
  return seen.claude;
}
export const autostart = () => exec('reg', ['query', RUN, '/v', ID], hidden).then(() => true, () => false);
export const setAutostart = on => on ? exec('reg', ['add', RUN, '/v', ID, '/t', 'REG_SZ', '/d', command('start'), '/f'], hidden) : exec('reg', ['delete', RUN, '/v', ID, '/f'], hidden).catch(() => {});

const reg = (key, name, value) => exec('reg', ['add', key, ...(name ? ['/v', name] : ['/ve']), '/t', 'REG_SZ', '/d', value, '/f'], hidden);
const ICONS = "$s=New-Object -ComObject WScript.Shell;foreach($d in 'Desktop','Programs'){$p=Join-Path ([Environment]::GetFolderPath($d)) ($env:JH_NAME+'.lnk');";
export async function install() {
  mkdirSync(DATA, { recursive: true }); const icon = path.join(HERE, 'icon.ico');
  await powershell(ICONS + "$l=$s.CreateShortcut($p);$l.TargetPath=Join-Path $env:SystemRoot 'System32\\conhost.exe';$l.Arguments=$env:JH_ARGS;$l.WorkingDirectory=$env:JH_DIR;$l.IconLocation=$env:JH_ICON;$l.Description='Open Job Hunter';$l.Save()}",
    { JH_NAME: NAME, JH_ARGS: command('open').replace(/^conhost\.exe /, ''), JH_DIR: path.join(HERE, '..'), JH_ICON: icon + ',0' });
  await reg(APP, 'DisplayName', NAME); await reg(APP, 'IconUri', path.join(HERE, '..', 'web', 'icon-180.png'));
  await reg(PROTO, '', 'URL:' + NAME); await reg(PROTO, 'URL Protocol', ''); await reg(PROTO + '\\shell\\open\\command', '', command('"%1"'));
  await setAutostart(true); writeFileSync(MARK, '{}');
}
export async function uninstall() {
  await powershell(ICONS + 'if(Test-Path -LiteralPath $p){Remove-Item -LiteralPath $p}}', { JH_NAME: NAME });
  for (const k of [APP, PROTO]) await exec('reg', ['delete', k, '/f'], hidden).catch(() => {});
  await setAutostart(false); rmSync(MARK, { force: true });
}
