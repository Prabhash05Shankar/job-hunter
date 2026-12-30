# Use Job Hunter from your phone

This is optional. First set up Job Hunter on your PC with the [README](../README.md).

Your phone shows the same screens as the PC. The PC still does the work, so it must be on, awake and signed in to Windows.

## Set it up (once)

### 1. Install Tailscale

Tailscale is a free app that connects your phone to your PC privately, from anywhere.

1. Install it on your PC: https://tailscale.com/download
2. Install it on your phone from the app store.
3. Sign in with the **same account** on both, and turn it on.

### 2. Let your phone reach the PC

1. Open https://login.tailscale.com/admin/dns, find **HTTPS Certificates** and turn it on.
2. On the PC, open PowerShell in the job-hunter folder and type:

   ```
   tailscale serve --bg 4717
   npm.cmd run phone-start
   ```

If the first line shows a link, open it, approve, and type the line again. If it offers **Funnel**, leave that off, because it makes your app public.

The second line lets your phone turn on Job Hunter when it is off.

### 3. Connect your phone

On the PC, open Job Hunter, go to **Setup** and choose **Connect** next to **Phone or another computer**. A QR code and a typed code appear. They work for 2 minutes; reload the page for new ones.

**Android**

1. Ask the owner for the app file, `app-release.apk`. Open it on your phone and allow the install.
2. Open Job Hunter and tap **Scan QR code**.
3. Allow notifications.

**iPhone or iPad** (not tried on a real iPhone yet)

1. Open the address shown on the PC in **Safari**.
2. Tap **Share**, then **Add to Home Screen**.
3. Open Job Hunter from your Home Screen and type the code.

**Another computer**

Install Tailscale there too, open the address in a browser and type the code.

## Good to know

- **Notifications:** the Android app sends them, sometimes a few minutes late. The iPhone and browser version does not.
- **Job Hunter is off:** the **Status** screen opens. Tap **Turn on Job Hunter**.
- **It does not open:** check that Tailscale is on, on both the phone and the PC.
- **It asks for a code again:** get a new one on the PC, as in step 3.
- **You lost your phone:** open the same page on the PC and choose **Remove** next to the phone.
