# More features and help

For setup and daily use, see the [README](../README.md).

## How applying works

Up to three Claude sessions work at the same time:

1. **Search** finds jobs and gives each a match score.
2. **Check matches** reads the full posting and leaves out poor matches. Indeed skips this step, because opening many pages there brings up its security check.
3. **Apply to matches** applies to each job as soon as it passes.

If you stop one of these, it does not start again by itself.

## Choose the jobs yourself

1. Edit your search and set **After searching** to **Show me the jobs first**.
2. When the search says **Done**, open its card.
3. Tick the jobs you want and choose **Apply to ... selected**.

## Questions from Claude

- Keep **Remember for next time** ticked, and Claude will not ask that again.
- If you do not answer within about 2 minutes, Claude goes on with other jobs. When you answer later, it applies to the waiting job by itself.
- Answers are kept separately for each email found in your resumes.
- Some company forms need you to accept a privacy policy. Claude asks each time, unless you set **Required consent boxes on company forms** to **Tick them for me**.

## Check your messages

Open **Look up** and choose an account. It collects notifications, connection requests, messages and job invites. It only reads them. It never replies or accepts.

## Ask for referrals on LinkedIn

This is **off** until you turn it on. When Claude cannot apply to a job, it can:

1. Send a connection request to one HR person and one manager at the company.
2. Send one message with your resume to each person who accepts.

To turn it on, save a LinkedIn search. Then open **Setup**, find **Connections and referrals**, choose **Edit**, read the message and choose **On, automatically**.

Nobody is contacted twice. It sends at most 10 requests and 10 messages a day. Keep this low, because LinkedIn can restrict accounts that send many.

## Icon and starting with Windows

- To stop it starting with Windows, open **Setup** and look under **This PC**.
- To remove the icon and notifications, type `npm.cmd run pc-setup:remove` in the job-hunter folder.
- If you move the job-hunter folder, run `npm.cmd run pc-setup` again. If you use a phone, run `npm.cmd run phone-start` again too.
- If the icon says Job Hunter did not start, the reason is at the end of `data/server.log`.

## Get the latest version

1. In Job Hunter, open **Setup** and choose **Turn off Job Hunter**.
2. In PowerShell, in the job-hunter folder, type `git pull`, then `npm.cmd install`.
3. Double-click the **Job Hunter** icon.

## Back up your data

Turn off Job Hunter, then copy the `data` folder somewhere safe.

## Sharing it with someone

Each person needs their own Claude account. Claude's rules do not allow sharing one.
