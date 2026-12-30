# Job Hunter

Job Hunter finds jobs that fit your resume and applies to them for you.

It runs on your Windows PC. Claude (an AI assistant) uses your Chrome to search **Naukri**, **LinkedIn** and **Indeed**.

> **Please read first:** job sites do not like automated tools. LinkedIn and Indeed do not allow automatic applying, and your account could be restricted. Start with a few jobs, and use it at your own risk.

## Set it up

You do this once. Follow the steps in order. After each one, check that you see what it says under **Worked?**

You need a Windows PC, a **paid Claude plan**, your **resume as a PDF**, and an account on Naukri, LinkedIn or Indeed.

### Step 1: Install five free programs

Open each link, download it and install it. If the installer asks questions, keep the choices it suggests.

1. **Google Chrome**, the browser Claude uses: https://www.google.com/chrome
2. **Node.js**, which runs Job Hunter (version 24 or newer): https://nodejs.org
3. **Git**, which downloads Job Hunter: https://git-scm.com
4. **Claude Code**, which does the work: https://code.claude.com. Open it once and sign in to Claude.
5. **Claude in Chrome**, which lets Claude use Chrome: https://claude.com/chrome. Open the link in Chrome, add the extension, and sign in with the **same** Claude account.

**Worked?** Claude Code and the Chrome extension both show that you are signed in.

### Step 2: Download Job Hunter

1. Press the **Windows key**, type `powershell` and press **Enter**. A window opens where you can type.
2. Copy the first line below, paste it there and press **Enter**. Wait until it finishes, then do the next line.

First line. This downloads Job Hunter. If GitHub asks you to sign in, do that. The project is private, so the owner must have given you access.

```
git clone https://github.com/Prabhash05Shankar/job-hunter.git
```

Second line. This goes into the new folder. It finishes at once and shows no message.

```
cd job-hunter
```

Third line. This gets the parts Job Hunter needs. It can take a minute.

```
npm.cmd install
```

Fourth line. This puts the icon on your desktop.

```
npm.cmd run pc-setup
```

**Worked?** The window says **Done**, and there is a **Job Hunter** icon on your desktop. You can close the window. You will not need it again.

### Step 3: Sign in to your job sites

In Chrome, open the job sites you want to use and sign in as you normally do: Naukri, LinkedIn or Indeed. Job Hunter uses these accounts, and never asks for their passwords.

**Worked?** When you open the site, you see your own profile.

### Step 4: Open Job Hunter

Double-click the **Job Hunter** icon. A guide with four short pages opens:

1. **Your resume:** drag your PDF into the box, then choose **Next**.
2. **Your details:** fill in what you know, such as notice period and salary. You can skip this.
3. **Your browser:** keep Chrome open and choose **Find my Chrome**. Wait about 20 seconds, then choose **Next**.
4. **Your first search:**
   - **Domain:** type the job you want, such as `Android Developer`.
   - **Platforms:** tick the job sites you signed in to.
   - **Most jobs per platform:** change it to `5` for the first try.
   - **After searching:** Job Hunter **applies by itself** unless you change this to **Show me the jobs first**.
   - Choose **Save and start**.

**Worked?** You see a card that says **Running**. That is Claude looking for jobs. Setup is finished.

From now on, Job Hunter starts by itself when you sign in to Windows. Double-click the icon whenever you want to see it.

## Use it every day

- **Keep the PC awake and Chrome open.** You can do other work, but leave Claude's tabs alone.
- **See what is happening:** open **Sessions**.
- **Answer questions:** Windows tells you when Claude needs an answer. Click the notification and reply.
- **Change your resume or details:** open **Setup**.
- **Apply only to good matches:** edit your search and set **Skip jobs below this match** to 70.
- **Search again by itself:** edit your search and choose a **Schedule**.
- **Stop everything:** open **Setup** and choose **Turn off Job Hunter**. Closing the window does not stop it.

## If something goes wrong

| You see | Do this |
|---|---|
| **Needs you** | Open the card and read it. Usually you must sign in or complete a check in Chrome. Then choose **Continue**. |
| **Finish on company site** | Claude could not finish this one. Choose **Open job** and apply yourself. |
| **Check on the site** | It was interrupted. Look on the job site to see if it was sent. |
| PowerShell says **git** or **npm.cmd** is **not recognized** | Install Git or Node.js from step 1. Then close PowerShell and open it again. If you had already downloaded Job Hunter, type `cd job-hunter` before you go on. |
| **No connected Chrome was found** | Open Chrome and check that the Claude extension is signed in. |
| **No text found in this PDF** | Your resume is a scan. Save it as a PDF from Word or Google Docs. |
| No Windows notifications | Turn them on for Job Hunter in Windows **Settings**, under **System**, then **Notifications**. |

## Your privacy

Your resume, answers and jobs are saved on your PC, in the `data` folder. Claude reads your resume and the job pages to do its work, so that goes to your Claude account's service. Never save passwords, OTPs, or ID and bank numbers in Job Hunter.

## More

- [Use it from your phone](docs/PHONE.md) (optional)
- [More features and help](docs/MORE.md): referrals, messages, how applying works
- [For developers](docs/DEVELOPERS.md)
