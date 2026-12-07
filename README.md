# QuietMic — system-wide noise suppression

Like Discord's Krisp toggle, but for every app on your PC.

```
Real mic → QuietMic (RNNoise AI) → VB-CABLE "CABLE Input" ─► "CABLE Output" = mic in Discord/Zoom/OBS/games
```

![QuietMic](docs/screenshot.png)

## Download
Get **`QuietMic-Setup-x.y.z.exe`** from the [**Releases**](../../releases/latest) page (Windows 10/11, 64-bit).

> The installer is not code-signed, so Windows SmartScreen may say "Windows protected your PC".
> Click **More info → Run anyway**.

## One-time setup
1. Install and open QuietMic.
2. Click **Install virtual mic**. QuietMic downloads the free VB-CABLE driver straight from VB-Audio's
   official server, checks its digital signature, and installs it. Click **Yes** on the Windows admin prompt.
   (Some PCs need a restart afterwards.)
3. In each app, set the microphone to **CABLE Output (VB-Audio Virtual Cable)**.
   (Or set it as the Windows default recording device so every app uses it.)

> VB-CABLE is donationware by VB-Audio (https://vb-audio.com/Cable/). It isn't bundled inside the
> QuietMic installer; QuietMic fetches it from VB-Audio when you click the button.

## Updates
QuietMic checks GitHub Releases on startup and every 4 hours. When a new version is out it shows a
**"New version available — Update now"** banner (also in the tray menu and **About & credits**).
One click downloads it, installs it and restarts QuietMic. You can also click **Check for updates** at
the bottom of the window anytime.

## Credits
Made by [Heliosqo](https://github.com/Heliosqo). Built with [RNNoise](https://github.com/xiph/rnnoise)
(Xiph.Org, BSD-3), [web-noise-suppressor](https://github.com/sapphi-red/web-noise-suppressor) (MIT),
[VB-CABLE](https://vb-audio.com/Cable/) by VB-Audio and [Electron](https://www.electronjs.org/).

## Use
- Big toggle = noise suppression on/off (also tray menu, or `Ctrl+Shift+N` anywhere).
- **Test** plays your processed mic back to your speakers — clap while talking, flip the toggle, hear the difference.
- Closing the window keeps it running in the tray. "Start with Windows" launches it hidden.

## Dev
```
npm install
npm start        # run
npm run dist     # build dist/QuietMic-Setup-x.y.z.exe + latest.yml
# release: bump "version" in package.json, build, then attach the .exe, .exe.blockmap
# and latest.yml to a GitHub release tagged vX.Y.Z (the auto-updater reads latest.yml)
node scripts/make-icons.js   # regenerate icons
```
