# Job Hunter

Everything runs on this PC. The phone opens it through a QR code. Design: `docs/WORKFLOW.md`.

Status: search and apply on Naukri; read-only lookup on Naukri and LinkedIn. Not built yet: company career sites, HR email drafts, LinkedIn/Indeed search and applying, notifications, the Android app.

## Use it from anywhere (one-time setup)
1. Install Tailscale on this PC and on the phone (tailscale.com) and sign in to the same Tailscale account on both.
2. On the PC run `tailscale serve --bg 4717`. If it asks, enable HTTPS with the link it prints. Do not use `tailscale funnel`: that makes the app public.

## Start
1. `npm start`
2. On the PC open http://127.0.0.1:4718 and scan the QR code. The phone stays paired; remove it on the same page.
3. In the app: Setup > add a resume, Find browsers. Then Searches > New search.
4. In that Chrome browser on the PC, sign in to Naukri yourself. The app never stores job-site passwords.

The PC must be on, awake and signed in to Windows with Chrome open. A schedule missed while it was off runs once when it is back.
Two sessions run at once (`JH_MAX` changes this); more wait in a queue.

`npm start -- --lan` serves the app on the local Wi-Fi without encryption. Prefer Tailscale.

## Tests
- `npm test`: rules, no browser.
- `node test/edit.mjs`: editing and deleting, no Claude or browser.
- `node test/apply.mjs`: applying and lookup with real Claude on the fake site.
- `node test/e2e.mjs`: about a minute, real Claude and Chrome against a fake job site.
