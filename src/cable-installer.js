// One-click install of the free VB-CABLE virtual audio driver.
// The driver is downloaded straight from VB-Audio's official server (it is not bundled
// with QuietMic — VB-Audio's terms require a separate agreement for bundling), its
// digital signature is checked, and its own installer runs silently (Windows asks for admin).
const { net } = require('electron');
const { execFile } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');

const CABLE_URL = 'https://download.vb-audio.com/Download_CABLE/VBCABLE_Driver_Pack45.zip';
const SIGNER_RE = /burel|vb-audio/i;

function ps(script, env = {}) {
  return new Promise((resolve, reject) => {
    execFile(
      'powershell.exe',
      ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', script],
      { env: { ...process.env, ...env }, windowsHide: true, timeout: 5 * 60 * 1000 },
      (err, stdout, stderr) => {
        if (err) reject(new Error((stderr || err.message).trim().split('\n')[0]));
        else resolve(stdout.trim());
      }
    );
  });
}

async function download(url, file, onProgress) {
  const res = await net.fetch(url);
  if (!res.ok) throw new Error(`Download failed (HTTP ${res.status})`);
  const total = Number(res.headers.get('content-length')) || 0;
  const reader = res.body.getReader();
  const chunks = [];
  let got = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(Buffer.from(value));
    got += value.length;
    if (total) onProgress(Math.round((got / total) * 100));
  }
  fs.writeFileSync(file, Buffer.concat(chunks));
}

/**
 * @param {(step: {stage: string, percent?: number}) => void} onProgress
 * @param {{dryRun?: boolean}} opts dryRun: download + verify only, don't install
 */
async function installCable(onProgress = () => {}, { dryRun = false } = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'quietmic-cable-'));
  try {
    const zip = path.join(dir, 'cable.zip');
    const out = path.join(dir, 'pack');

    onProgress({ stage: 'downloading', percent: 0 });
    await download(CABLE_URL, zip, (percent) => onProgress({ stage: 'downloading', percent }));

    onProgress({ stage: 'verifying' });
    await ps('Expand-Archive -LiteralPath $env:QM_ZIP -DestinationPath $env:QM_OUT -Force', { QM_ZIP: zip, QM_OUT: out });
    const exeName = process.arch === 'ia32' ? 'VBCABLE_Setup.exe' : 'VBCABLE_Setup_x64.exe';
    const exe = path.join(out, exeName);
    if (!fs.existsSync(exe)) throw new Error(`${exeName} not found in the driver package`);

    const sig = await ps(
      '$s = Get-AuthenticodeSignature -LiteralPath $env:QM_EXE; "$($s.Status)|$($s.SignerCertificate.Subject)"',
      { QM_EXE: exe }
    );
    const [sigStatus, subject = ''] = sig.split('|');
    if (sigStatus !== 'Valid' || !SIGNER_RE.test(subject)) {
      throw new Error(`Driver signature check failed (${sigStatus}: ${subject || 'unsigned'})`);
    }
    if (dryRun) return { ok: true, dryRun: true, signer: subject };

    onProgress({ stage: 'installing' });
    try {
      await ps(
        '$p = Start-Process -FilePath $env:QM_EXE -ArgumentList "-i","-h" -Verb RunAs -Wait -PassThru; exit $p.ExitCode',
        { QM_EXE: exe }
      );
    } catch (err) {
      if (/cancel/i.test(err.message)) throw new Error('Installation was cancelled at the Windows admin prompt.');
      // The VB-CABLE setup sometimes returns a non-zero code even on success;
      // the window re-checks devices afterwards, so only fail on a real launch error.
      if (/start-process/i.test(err.message)) throw err;
    }
    return { ok: true };
  } finally {
    fs.rm(dir, { recursive: true, force: true }, () => {});
  }
}

module.exports = { installCable };
