# Job Hunter: workflow draft

Status 2026-12-27: proof test passed; step 1 (PC server + phone web app, Naukri search only) built and tested on a fake site. Not yet run on real Naukri. See README.

## Parts

```
 Android app                PC server (Node + SQLite)          One worker per session
 -----------                -------------------------          ----------------------
 searches, resumes   <-->   REST + live updates         -->    Claude Code
 live sessions              session manager, queue             + its own Chrome profile
 approvals, emails          resumes, results, logs             + Claude in Chrome extension
```

- The PC must be on, awake and signed in to Windows. Runs use the Claude plan's allowance.
- Phone and PC pair once by QR code (see "Multiple PCs"). Same Wi-Fi first; a private VPN such as Tailscale later for use away from home.

## On the PC itself

- `server/open.mjs` is what the desktop icon runs: it starts the server if it is off, then shows the page in its own Chrome window.
- The page at 127.0.0.1 gets its pairing code from the PC-only port, so nobody types one. Phones and other computers cannot reach that port.
- Notifications come from the server through Windows, so they work with the window closed.
- Turning off, and starting with Windows, can only be changed on the PC.

## Main flow

1. **Set up a search** in the app.
   - Required: domain (e.g. Android Developer), at least one platform, account, resume PDF.
   - Optional: work mode (remote / hybrid / on-site), location.
   - Start now, or save it and start it later with one tap.
2. **Start.** The server creates a session and opens the Chrome profile for that account.
3. **Check the account** on each platform by comparing the signed-in email with the chosen one.
   - Match: continue.
   - Signed out or a different ID: that platform pauses and the phone shows "Sign in needed". The user signs out/in on the PC, then taps Continue. Other platforms carry on.
4. **Search.** Collect openings, remove duplicates across platforms and past sessions, score against the resume.
5. **Shortlist to phone.** The user ticks the jobs to apply for (or "select all").
6. **Apply** to the ticked jobs, one at a time.
   - Find the company's own career page. If the same opening is there, apply there; otherwise apply on the platform. Never both, so the company does not get duplicates.
   - Form answers come from the saved profile and resume. An unknown question goes to the phone; answers are never invented.
   - CAPTCHA, or a career site that requires a new account: marked "Needs you", with the link.
7. **HR contact.** Save an HR email only if it is published in the post or on the company site. Never guess an address.
8. **Draft the email** for each contact and add it to the Emails list.
9. **Send from the phone.** Tapping a draft opens the email app with recipient, subject, body and resume attached. The user reviews and sends.

## Session states

```
queued -> checking account -> searching -> waiting for approval -> applying -> done
                 |                                                   |
                 +------------------> needs you <--------------------+
any state -> stopped | failed
```

Stop ends only that session's worker. Results are kept. An application interrupted mid-submit is marked "Check manually", never retried automatically.

## Parallel sessions

- Up to 3 sessions run at once; more wait in a queue.
- Automatic applying is a line of sessions: search, check (reads each full posting, collects missing details), apply. Each hands jobs on at once and the next one waits while the one before it still runs. Indeed has no check session, because many page views trigger its security check.
- Tested: sessions in different browsers, and two in the same browser and account, each in its own tab.
- Applying in parallel on one account is not tested; decide when applying is built.

## Questions to the user

Order: resume, then saved details ("My details"), then a question on the phone. Nothing is guessed.

- Applying: after 2 minutes the job is set aside, the session goes on with the next job, and answering later starts a new session for that job.
- Other questions: the session waits 5 minutes, then pauses and frees its slot. Answering later restarts it with the answer.
- Saved answers belong to the email in the resume. A new resume with the same email reuses them; one with a different email does not, and is asked again. A resume without an email has its own answers.
- Answers can be remembered for next time. Confirmations are never remembered.
- A different signed-in account is a yes/no question, for that session only.
- Passwords, codes and ID or bank numbers are never asked for or saved.

## Schedules

A saved search can repeat every N hours or daily at a set time. A run is skipped if that search is still running. A run missed while the PC was off happens once when it is back.

## Applying

- The user ticks jobs, or sets a saved search to apply automatically from a chosen match score (on for new searches since 2026-12-27, at the user's request).
- The server hands Claude one approved job at a time and lets it open only that job. Clicking and typing work only in a tab that is on the platform.
- Company sites: Claude clicks the job's own button, then may work only on the site that opened. It uploads only the resume. It never signs in, creates accounts or solves CAPTCHAs; those jobs are left for the user with the reason.
- Results: applied (with the site's confirmation text), finish on company site, waiting for an answer, closed, not applied, check on the site. An interrupted job is never retried by itself.
- Applied jobs are remembered even if their session is deleted. One applying session per account at a time.

## LinkedIn outreach

- Runs only for a job reported as `external` (no way to apply on the site or company site), and only after the user turned it on for that account.
- Up to two people per job: one HR, one team lead or manager. Connection requests have no note.
- `add_contact` reserves the person first. The guard then allows clicks only on that person's page. Daily limit counted by the server. If LinkedIn says its limit is reached, requests stop for 7 days.
- A `followup` session starts after a LinkedIn lookup, and once a day while someone is waiting. It messages only people the app invited and who accepted, once each. The server fills in the user's template, so page text cannot change the message.
- People who were already connections are listed but not messaged. An interrupted request or message is marked "Check on the site" and never retried.

## Lookup

Read-only check of notifications, connection requests, messages and invites. Conversations are not opened. Items can be dismissed.

## Android app

A small Kotlin app in `android/`. The screens come from the PC, so they always match the server. The app adds QR scanning, notifications, the file picker, and opening links in other apps. It asks the PC for news every 15 minutes, or about every minute while a session runs; Android may delay this to save battery.

## Read-only guard

Search sessions have no click, type or script tools. The server checks every browser action: right browser, on this PC, and only the chosen platform's pages.

## Multiple PCs: pairing by QR code

Each PC runs its own server. The phone controls only the PC whose QR it scanned.

```
Phone A --scan--> PC A server --> Claude on PC A --> Chrome on PC A
Phone B --scan--> PC B server --> Claude on PC B --> Chrome on PC B
```

1. The PC server shows a QR with the PC name, its address, its key fingerprint and a one-time code that expires in 2 minutes. No Claude login or password is in it.
2. The phone scans it, shows the PC name and signed-in Claude account, and the user confirms.
3. The PC issues that phone its own key. Each PC keeps its own sessions, resumes and results, and can remove a paired phone.
4. A phone may pair with several PCs and pick one per session.

**Browser lock.** Connected browsers are listed per Claude account, so with one account on two PCs, Claude on PC A may also see PC B's browsers. The pairing alone does not prevent a mix-up. So:

- Each PC stores the browser IDs registered on it, and a session may use only its assigned ID.
- Before each session, that browser opens a one-time page on 127.0.0.1. Only a browser on the same PC can reach that PC's server, so a missing visit means the wrong PC and the session stops.
- A hook blocks switching to any other browser during the session.

**Accounts.** One person using their own Claude account on several PCs fits this design. Different people need their own Claude accounts: Anthropic's consumer terms do not allow making an account available to anyone else. The flow is the same either way.

## App screens

| Screen | Contents |
|---|---|
| Home | Running sessions with live step and Stop; saved searches with Start |
| New search | Domain, platforms, account, resume, work mode, location; Start / Save |
| Session | Progress, shortlist, applied, needs you, log |
| Emails | Drafts by session; new / opened / marked sent |
| Resumes and profile | PDFs; notice period, experience, expected salary and other form answers |
| Accounts | Email per platform, linked Chrome profile, sign-in status |

The email app does not report back whether a mail was sent, so "sent" is a tick by the user.

## Differences from the original idea

1. **No passwords in the app.** Claude does not type passwords, so storing them would add risk and no benefit. The app stores the account email only; the user signs in once per Chrome profile and the login normally persists.
2. **Approval before applying**, instead of applying to everything found.

## Protecting the accounts

Checked 2026-12-27:

| Platform | Rule |
|---|---|
| LinkedIn | Bots and unauthorized AI agents or extensions that automate activity are not permitted; account restriction |
| Indeed | Automating Indeed Apply is banned except through its own tools, as is letting an automated system use the account; it may disable accounts |
| Naukri | Automated crawling/scraping is listed as prohibited (seen in search results only; the terms page could not be opened). Rule on automated applying not confirmed |

Decision 2026-12-27: the user knows the restriction risk and chose to run Claude in Chrome on the selected platforms anyway, applying as widely as possible. The main flow stands.

- The shortlist has "Select all", so wide applying is one tap.
- If a platform shows a warning, CAPTCHA or restriction, all sessions on that account stop and the phone is told.
- Not used: hiding automation, fake human behaviour, proxies, or CAPTCHA solving.
- Fallback if an account is restricted: job-alert emails plus company career pages, with the user tapping Apply on platforms.

## Risks

- Automating the job platforms breaks their rules and can get accounts restricted. Low caps and approval do not make it allowed. See "Protecting the accounts".
- Site layouts change, so some applications will fail and land in "Needs you".
- Unattended and parallel use of Claude in Chrome is not covered in its docs, which also mention Windows connection conflicts between sessions. Must be proven first.

## Build order

0. **Proof test:** the server starts Claude unattended with one chosen Chrome profile, then two at once, each staying in its own browser. Read-only: no applications.
   Later, repeat with the second PC to confirm each phone reaches only its own PC.
   If parallel fails, sessions queue. If unattended fails, revisit the browser approach before building the app.
1. PC server: sessions, queue, stop, account check, search on one platform.
2. Android app (Kotlin + Compose): pairing, searches, resumes, live sessions, shortlist.
3. Applying: platform first, then career pages.
4. HR contacts and email drafts.
5. Remaining platforms, parallel sessions, access away from home.
