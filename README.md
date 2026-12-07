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
1. Install the free **VB-CABLE** driver: https://vb-audio.com/Cable/ (run `VBCABLE_Setup_x64.exe` as admin, reboot).
2. Install/run QuietMic. It auto-selects **CABLE Input** as its output.
3. In each app, set the microphone to **CABLE Output (VB-Audio Virtual Cable)**.
   (Or set it as the Windows default recording device so every app uses it.)

## Use
- Big toggle = noise suppression on/off (also tray menu, or `Ctrl+Shift+N` anywhere).
- **Test** plays your processed mic back to your speakers — clap while talking, flip the toggle, hear the difference.
- Closing the window keeps it running in the tray. "Start with Windows" launches it hidden.

## Dev
```
npm install
npm start        # run
npm run dist     # build dist/QuietMic Setup x.y.z.exe
node scripts/make-icons.js   # regenerate icons
```
