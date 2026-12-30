# For developers

- To start it in a window that shows its messages, turn it off and type `npm.cmd start`.
- `npm.cmd run phone-start:remove` removes the helper that lets a phone turn it on.
- How it is designed: [WORKFLOW.md](WORKFLOW.md)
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
