# Job Hunter

Job Hunter looks for jobs for you and applies to them. Your PC does the work, and you control it on that same PC or from your phone.

There are three ways to use it, with the same screens. You can use them at the same time:

- **On the PC itself**, from a desktop icon. No phone and no Tailscale needed. See [Use it on this PC only](#use-it-on-this-pc-only).
- The **Android app**.
- The **web version** on an iPhone, iPad or another computer.

**How it works, in short:**

1. On your phone, you say what job you want, such as "Android Developer".
2. Your PC opens Chrome, and Claude (an AI assistant) searches the job site using your account.
3. The jobs appear on your phone, each with a score showing how well it fits your resume.
4. Claude applies to them. If you prefer, you can choose which ones first.
5. If Claude needs to know something, such as your notice period, it asks you on your phone.

## What it can do today

| Feature | Naukri | LinkedIn | Indeed |
|---|---|---|---|
| Search for jobs | Yes | Yes (new) | Yes (new) |
| Apply to jobs, on the site or the company's website | Yes | Yes (new, start with a few jobs) | Yes (new, start with a few jobs) |
| Connect with HR and managers, and ask for referrals | No | Yes (new, off until you turn it on) | No |
| Check notifications, connection requests and messages | Yes (new) | Yes (new) | New, not tried yet |

Not ready yet: writing emails to HR.

## Before you start: please read

- **Your account could be restricted.** Job sites do not like automated tools. LinkedIn does not allow them, and Indeed does not allow automated applying and may disable accounts that do it. Use this at your own risk and do not apply to hundreds of jobs at once.
- **Use your own Claude account.** Claude's rules do not allow sharing one account between people.
- **Your PC must stay on.** If it is off or asleep, nothing runs.

## What you need

- A Windows PC with Google Chrome
- Optional: an Android phone, an iPhone or another computer. The web version has not been tried on a real iPhone yet.
- A paid Claude plan
- A Naukri, LinkedIn or Indeed account
- Your resume as a PDF. It must be a normal PDF, not a photo or scan.

## Use it on this PC only

**Set it up once:**

1. Do steps 1, 3 and 6 below. Skip Tailscale, the phone, and steps 2, 4 and 5.
2. In PowerShell, in the job-hunter folder, type:

   ```
   npm.cmd run pc-setup
   ```

   This adds a **Job Hunter** icon to your desktop and Start menu, turns on Windows notifications, and starts Job Hunter by itself when you sign in to Windows.
3. Double-click **Job Hunter**. A short guide asks for your resume, your details, your Chrome and your first search.

**Every day:**

- **Open it** with the icon. It connects by itself, with no code. Keep Chrome open, and leave the tabs Claude is using alone. You can use the PC for other things.
- **Questions:** Windows shows a notification when Claude needs you. Click it to go to the question.
- **Closing the window does not stop Claude.** To stop everything, open **Setup** and choose **Turn off Job Hunter**.
- If a saved search is due and Chrome is closed, Job Hunter opens Chrome.
- The PC must be awake. Nothing runs while it is asleep.

To stop it starting with Windows, open **Setup** and look under **This PC**. To remove the icons and notifications, type `npm.cmd run pc-setup:remove`. Run `pc-setup` again if you move the job-hunter folder.

You can add a phone later with steps 2, 4 and 5.

## Set it up (one time only)

### Step 1: Install these on your PC

1. **Node.js**, which runs the app: https://nodejs.org (version 24 or newer)
2. **Git**, which downloads the app: https://git-scm.com
3. **Claude Code**: https://code.claude.com. Open it once and sign in.
4. **Claude in Chrome**, a Chrome extension: https://claude.com/chrome. Sign in with the **same** Claude account.
5. **Tailscale**, which lets your phone reach your PC privately from anywhere: https://tailscale.com/download. Sign in.

### Step 2: Set up your phone

1. Install **Tailscale** from the app store, sign in with the **same** Tailscale account, and turn it on.
2. Android only: install the **Job Hunter app**. Ask the owner for the file `app-release.apk`, open it on your phone and allow the install. On an iPhone or iPad there is nothing more to install: you will use the web version.

### Step 3: Download Job Hunter

Open **PowerShell** on your PC (press the Windows key, type `powershell`, press Enter). Type these lines one at a time:

```
git clone https://github.com/Prabhash05Shankar/job-hunter.git
cd job-hunter
npm.cmd install
```

This is a private project, so GitHub may ask you to sign in. The owner must have given you access.

### Step 4: Connect your PC to your phone

1. Open https://login.tailscale.com/admin/dns, scroll down to **HTTPS Certificates**, and turn it on.
2. In PowerShell, type:

   ```
   tailscale serve --bg 4717
   ```

   If it shows a link, open it, approve, and run the line again. If it offers **Funnel**, leave that off, because it would make your app public.

### Step 5: Let your phone turn on Job Hunter (optional)

In PowerShell, in the job-hunter folder, type:

```
npm.cmd run phone-start
```

This adds a small helper that starts by itself when you sign in to Windows. All it can do is turn on Job Hunter, and only for devices you have paired. Run the line again if you move the job-hunter folder. To remove the helper, type `npm.cmd run phone-start:remove`.

### Step 6: Sign in to the job sites

Open Naukri, LinkedIn or Indeed in Chrome on your PC and sign in yourself. If a site shows a pop-up about new terms, read and answer it yourself. Job Hunter never asks for your password and never saves it.

## Start it

If you did `pc-setup`, Job Hunter starts by itself when you sign in to Windows. Otherwise, do this each time you restart your PC.

**From your phone,** if you did step 5: sign in to Windows on the PC, then open Job Hunter. If it is off, the **Status** screen opens. Tap **Turn on Job Hunter**, then **Work from phone** (**Open Job Hunter** in the web version). Chrome must also be open on the PC. The phone cannot wake a PC that is off or asleep.

**On the PC:**

1. Open PowerShell, go to the job-hunter folder, and type:

   ```
   npm.cmd start
   ```

   Leave this window open. Closing it stops the app.
2. Open Chrome and leave it open.

**The first time only,** connect your Android phone:

1. On the PC, open http://127.0.0.1:4718. You will see a QR code.
2. Open the Job Hunter app and tap **Scan QR code**. Do this within 2 minutes.
3. When you see "Connected to" and your PC's name, it worked. Allow notifications so the app can tell you when Claude has a question.

**On an iPhone or iPad:**

1. On the PC, open http://127.0.0.1:4718. Below the QR code you will see an address and a code to type.
2. Open that address in **Safari**. Tap **Share**, then **Add to Home Screen**.
3. Open **Job Hunter** from your Home Screen and type the code. If it has expired, reload the page on the PC for a new one.

Do these in this order. The Home Screen app is separate from Safari, so connecting in Safari first does not count for it.

**On a computer:** on the PC that runs Job Hunter, open http://127.0.0.1:4718 and click **Open Job Hunter on this PC**. On another computer, install Tailscale with the same account, open the address in a browser and type the code.

You only connect each device once.

## Use it

### 1. Fill in Setup

Open the **Setup** tab on your phone.

- **Add a resume PDF:** choose your resume. On the PC you can also drag it in.
- **My details:** tap **Common details** to fill in the usual questions in one form, or **Add another detail**. Add things your resume may not say, such as notice period, current salary, expected salary and total experience. This means fewer questions later.
  Answers are kept separately for each email found in your resumes. If you add a resume with a different email, Claude asks again and does not use the old answers.
- **Find browsers:** tap it and wait about 20 seconds. Your Chrome appears in the list. Tap **Edit** to give it a name you will recognise.

### 2. Search for jobs

1. Open **Searches** and tap **New search**.
2. Fill in the job you want. Under **Platforms**, tick one or more, and check the account email for each. Work mode and location are optional.
3. Tap **Save and start**. For your first try, set **Most jobs per platform** to 5.

Each platform runs as its own session, up to three at a time. If the same job turns up on two platforms, automatic applying uses only one of them.

Open **Sessions** to watch. Tap a card to see what Claude is doing right now.

### 3. Apply

New searches apply by themselves. Up to three Claude sessions share the work at the same time, and each has its own card:

1. **The search** finds jobs and gives each one a first score.
2. **Check matches** opens each good job, reads the full posting and scores it again. Poor matches and closed jobs are left out, and the card says why. It also asks you for missing details, such as notice period, before they are needed.
3. **Apply to matches** applies to each job as soon as it passes. It does not wait for the search to end.

Only one session applies on each account at a time. Indeed skips step 2, because opening many job pages there brings up its security check. If you stop one of these sessions, it is not started again by itself, and you can still apply to its jobs.

To choose the jobs yourself instead:

1. When the search says **Done**, tap its card.
2. Tick the jobs you want, or tap **Select all**.
3. Tap **Apply to ... selected**, or **Apply** on a single job. Try just one job the first time, then check on Naukri that it worked.

| What it says | What it means |
|---|---|
| Applied | Sent. The site's own confirmation is shown below it. |
| Finish on company site | Claude could not finish there, for example because the site needs an account or a CAPTCHA. The card says why. Tap **Open job** to finish it yourself. |
| Waiting to be checked, Being checked | Claude is reading the full posting before it decides. |
| Waiting for your answer | Claude set this job aside. Answer the question and it applies by itself. |
| No longer open | The job has closed. |
| Not applied | It did not work. The reason is shown. |
| Check on the site | It was interrupted. Look on Naukri to see if it was sent. |

### 4. Answer questions

If you see **Claude needs an answer**, tap a choice or type your reply. Keep **Remember for next time** ticked and it will not ask again. If you do not answer within about 2 minutes, Claude sets that job aside and goes on with the others. When you answer, it applies to that job by itself.

Some company forms need you to agree to a privacy policy. Claude asks you each time, unless you set **Required consent boxes on company forms** to **Tick them for me** in the search.

The Android app sends you a notification, and so does Windows if you did `pc-setup`. The web version on other devices does not: open it to see questions. A phone notification can take a few minutes to arrive, and up to about 15 minutes or longer for scheduled sessions.

### 5. Run it by itself (optional)

Edit a saved search to change these:

- **Schedule:** every few hours, or every day at a time you pick, such as 9 PM.
- **After searching:** new searches **apply automatically** to every job where it is possible. To apply only to good matches, raise **Skip jobs below this match**, for example to 70. To choose the jobs yourself, pick **Show me the jobs first**.

### 6. Check your messages

Open **Look up** and choose an account to check. It collects notifications, connection requests, messages and job invites. Checking only reads. It never replies or accepts anything.

### Ask for referrals on LinkedIn (optional)

Some jobs cannot be applied to, either on LinkedIn or on the company's website. For those, Claude can ask people at the company for help:

1. It sends a connection request to one HR person and one team lead or manager there.
2. Once a day, and each time you check LinkedIn in **Look up**, it sees who accepted.
3. It sends each person who accepted **one** message with your resume, asking for a referral and other openings.

This is **off** until you turn it on. Save a LinkedIn search first. Then open **Setup**, find **Connections and referrals**, tap **Edit**, read the message and change it if you like, and choose **On, automatically**.

- Nobody is contacted twice. Claude does not reply to answers; you do that yourself.
- It sends at most 10 requests and 10 messages a day. You can change this, up to 20. Keep it low: LinkedIn can restrict accounts that send many.
- **People contacted** in **Look up** shows everyone and what happened.

## If something goes wrong

| Problem | What to do |
|---|---|
| The app does not open on your phone | The **Status** screen shows which part is off: Tailscale on the phone, the PC, or Job Hunter. You can also open it with the **Status** button at the top of the app. |
| The **Job Hunter** icon says it did not start | Look at the end of `data/server.log` in the job-hunter folder. |
| No Windows notifications | In Windows **Settings**, open **System**, then **Notifications**. Turn on Job Hunter there, and turn off Do not disturb. |
| **Turn on Job Hunter** does not work | On the PC, look at the end of `data/server.log` in the job-hunter folder. |
| "No connected Chrome was found" | Open Chrome on the PC and check that the Claude extension is signed in. |
| "Needs you" | Open the card and read the message. Usually you need to sign in or solve a CAPTCHA on the PC. Then tap **Continue**. |
| It says the wrong account is signed in | Choose that account, or sign in to the right one on the PC and tap **Continue**. |
| A session is stuck | Tap **Stop**, then **Run again**. |
| "No text found in this PDF" | Your resume is a scan. Save it as a PDF from Word or Google Docs. |
| The web version asks for a code again | The browser cleared its saved data. Open http://127.0.0.1:4718 on the PC and type the new code. |
| You lost your phone | On the PC, open http://127.0.0.1:4718 and tap **Remove** next to it. |

## Your privacy

- Your resume, answers and job list are saved in the `data` folder on your PC. They are not uploaded to GitHub.
- Claude reads your resume and the job pages to do its work, so that information goes to your Claude account's service.
- Only devices you have paired can use the app.
- Never save passwords, OTPs, or ID and bank numbers in the app.
- To keep a backup, stop the app and copy the `data` folder somewhere safe.

## For developers

- How it is designed: [docs/WORKFLOW.md](docs/WORKFLOW.md)
- Android app: `cd android`, then `gradlew.bat assembleRelease`. The file is `android/app/build/outputs/apk/release/app-release.apk`. It is signed with the debug key of the PC that built it, so always build updates on the same PC.
- `npm test`: quick rule checks
- `node test/starter.mjs`: turning on the server from a phone, without Claude
- `node test/pc.mjs`: using it on the PC itself, without Claude. It adds test icons and removes them again.
- `node test/web.mjs`: pairing and serving the web version, without Claude
- `node test/pipeline.mjs`: finding, checking and applying at the same time, with a stand-in for Claude
- `node test/multi.mjs`: one search on several platforms, without Claude
- `node test/edit.mjs`: editing and deleting, without Claude
- `node test/e2e.mjs` and `node test/apply.mjs`: full runs with real Claude and Chrome on a fake job site. `apply.mjs` and `control.mjs` contain a browser ID that you must change to your own.
- Settings (environment variables): `JH_MAX` for sessions at once (default 3), `JH_PORT` for the port (default 4717), `JH_CLAUDE` if Claude Code is not at `%USERPROFILE%\.local\bin\claude.exe`
- `node server/main.mjs --lan` serves the app on local Wi-Fi without encryption. Tailscale is safer.
