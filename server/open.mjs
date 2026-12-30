// What the Job Hunter icon runs.
//   node server/open.mjs            start Job Hunter if it is off, then show its window
//   node server/open.mjs start      only start it (at Windows sign-in)
//   node server/open.mjs install    add the icons, notifications and starting with Windows
//   node server/open.mjs uninstall  undo that
import * as pc from './pc.mjs';

const what = process.argv[2] || 'open';
if (what === 'install') {
  await pc.install();
  console.log('Done. Double-click Job Hunter on your desktop to open it. It also starts by itself when you sign in to Windows; you can turn that off in Setup.');
} else if (what === 'uninstall') {
  await pc.uninstall(); console.log('Removed the icons, notifications and starting with Windows. Your jobs and answers are kept.');
} else if (!await pc.start()) {
  if (what !== 'start') await pc.alertBox('Job Hunter did not start. The reason is at the end of data\\server.log in the job-hunter folder.');
  process.exitCode = 1;
} else if (what !== 'start' && !await pc.openWindow(/^[\w-]+:question\/?$/.test(what))) await pc.alertBox('Google Chrome was not found. Install it, then open Job Hunter again.');
