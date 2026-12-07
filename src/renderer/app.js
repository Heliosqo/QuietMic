import { AudioEngine } from './audio-engine.js';

const $ = (id) => document.getElementById(id);
const api = window.quietmic;
const engine = new AudioEngine();
const BARS = 34;

const saved = JSON.parse(localStorage.getItem('quietmic') || '{}');
const settings = { enabled: true, inputId: 'default', outputId: '', volume: 1, ...saved };
const save = () => localStorage.setItem('quietmic', JSON.stringify(settings));

// ---- meter ----
const meter = $('meter');
for (let i = 0; i < BARS; i++) meter.appendChild(document.createElement('i'));
const bars = [...meter.children];
let peak = 0;
function drawMeter() {
  const lvl = engine.level();
  peak = Math.max(lvl, peak * 0.9);
  const lit = Math.round(peak * BARS);
  bars.forEach((b, i) => {
    b.classList.toggle('lit', i < lit);
    b.classList.toggle('hot', i < lit && i >= BARS * 0.85);
  });
  requestAnimationFrame(drawMeter);
}

// ---- UI state ----
function renderEnabled() {
  $('toggle').checked = settings.enabled;
  $('brandDot').classList.toggle('on', settings.enabled);
  api.sendState({ enabled: settings.enabled });
}

function setEnabled(on) {
  settings.enabled = on;
  engine.setEnabled(on);
  renderEnabled();
  save();
}

function status(msg, err = false) {
  $('status').textContent = msg;
  $('status').classList.toggle('err', err);
}

function fill(sel, list, value, emptyLabel) {
  sel.innerHTML = '';
  if (emptyLabel) sel.add(new Option(emptyLabel, ''));
  for (const d of list) sel.add(new Option(d.label || 'Unknown device', d.deviceId));
  sel.value = [...sel.options].some((o) => o.value === value) ? value : sel.options[0]?.value ?? '';
}

async function refreshDevices() {
  const { inputs, outputs } = await engine.listDevices();
  fill($('inputSel'), inputs, settings.inputId);

  const virt = AudioEngine.findVirtualOutput(outputs);
  // A saved choice that is no longer a virtual cable (e.g. real speakers from an older
  // version, which made you hear yourself) is replaced by the virtual cable.
  if (!outputs.some((d) => d.deviceId === settings.outputId)) settings.outputId = virt?.deviceId || '';
  fill($('outputSel'), outputs, settings.outputId, '— None (don\'t send) —');
  settings.outputId = $('outputSel').value;
  $('cableWarn').hidden = !!virt;
  $('cableHint').hidden = !virt;
  return { inputs, outputs };
}

function updateStatus() {
  const out = $('outputSel').selectedOptions[0];
  if (!settings.outputId) status('Not sending audio anywhere — choose a virtual cable.', true);
  else status(`Live → ${out ? out.text : 'virtual mic'}`);
}

// ---- wiring ----
$('toggle').addEventListener('change', (e) => setEnabled(e.target.checked));
api.onToggleRequest((on) => setEnabled(on));

function setMicTest(on) {
  engine.setMonitor(on);
  $('btnTest').textContent = on ? 'Stop' : 'Test';
  $('btnTest').classList.toggle('active', on);
}
$('btnTest').addEventListener('click', () => setMicTest(!engine.monitoring));
// Mic Test never keeps playing once you hide/minimize the window.
document.addEventListener('visibilitychange', () => { if (document.hidden) setMicTest(false); });
api.onWindowHidden(() => setMicTest(false));

$('inputSel').addEventListener('change', async (e) => {
  settings.inputId = e.target.value;
  save();
  try { await engine.setInput(settings.inputId); } catch (err) { status(`Mic error: ${err.message}`, true); }
});

$('outputSel').addEventListener('change', async (e) => {
  settings.outputId = e.target.value;
  save();
  try { await engine.setOutput(settings.outputId); updateStatus(); } catch (err) { status(`Output error: ${err.message}`, true); }
});

$('vol').value = Math.round(settings.volume * 100);
$('volLabel').textContent = `${$('vol').value}%`;
$('vol').addEventListener('input', (e) => {
  settings.volume = e.target.value / 100;
  $('volLabel').textContent = `${e.target.value}%`;
  engine.setVolume(settings.volume);
  save();
});

$('autostart').addEventListener('change', (e) => api.setAutoStart(e.target.checked));
api.getAutoStart().then((on) => ($('autostart').checked = on));

$('btnMin').addEventListener('click', () => api.minimize());
$('btnClose').addEventListener('click', () => { setMicTest(false); api.hide(); });
$('learnMore').addEventListener('click', (e) => { e.preventDefault(); api.openExternal('https://jmvalin.ca/demo/rnnoise/'); });
async function onDevicesChanged() {
  const before = settings.outputId;
  await refreshDevices();
  if (settings.outputId !== before && engine.ctx) {
    save();
    try { await engine.setOutput(settings.outputId); } catch {}
  }
  updateStatus();
}
navigator.mediaDevices.addEventListener('devicechange', onDevicesChanged);

// ---- one-click virtual mic (VB-CABLE) install ----
const CABLE_STAGES = {
  downloading: 'Downloading the driver from VB-Audio…',
  verifying: 'Checking the driver’s digital signature…',
  installing: 'Installing… click “Yes” on the Windows admin prompt.',
};
api.onCableProgress(({ stage, percent }) => {
  $('cableMsg').textContent = CABLE_STAGES[stage] + (stage === 'downloading' && percent ? ` ${percent}%` : '');
  $('cableProg').classList.toggle('indeterminate', stage !== 'downloading');
  $('cableBar').style.width = stage === 'downloading' ? `${percent || 0}%` : '';
});

$('btnCable').addEventListener('click', async () => {
  $('btnCable').disabled = true;
  $('btnCable').textContent = 'Installing…';
  $('cableProg').hidden = false;
  const res = await api.installCable();
  $('cableProg').hidden = true;
  $('btnCable').disabled = false;

  if (!res.ok) {
    $('cableMsg').textContent = `Couldn’t install: ${res.error}`;
    $('btnCable').textContent = 'Try again';
    return;
  }
  // Windows can take a few seconds to publish the new device.
  $('cableMsg').textContent = 'Finishing up…';
  for (let i = 0; i < 10 && !$('cableWarn').hidden; i++) {
    await onDevicesChanged();
    if ($('cableWarn').hidden) break;
    await new Promise((r) => setTimeout(r, 1500));
  }
  if (!$('cableWarn').hidden) {
    $('cableMsg').textContent = 'The driver is installed. Restart your PC to finish, then open QuietMic again.';
    $('btnCable').textContent = 'Check again';
  }
});

// ---- updates ----
const UPDATE_TEXT = {
  idle: 'Check whether a newer version is out.',
  checking: 'Checking for updates…',
  none: 'You’re on the latest version.',
  available: (s) => `Version ${s.version} is available.`,
  downloading: (s) => `Downloading v${s.version}… ${s.percent || 0}%`,
  ready: (s) => `Installing v${s.version} — QuietMic will restart…`,
  error: (s) => `Update failed: ${s.message}`,
  dev: 'Updates work in the installed app (not when running from source).',
};
function renderUpdate(s) {
  const text = typeof UPDATE_TEXT[s.state] === 'function' ? UPDATE_TEXT[s.state](s) : UPDATE_TEXT[s.state] || '';

  // Top banner: shown whenever there is something to do or in progress.
  const showBar = ['available', 'downloading', 'ready', 'error'].includes(s.state) && s.version;
  $('updateBar').hidden = !showBar;
  $('updateText').textContent = s.state === 'available' ? `New version v${s.version} is available` : text;
  $('btnUpdate').hidden = !['available', 'error'].includes(s.state);
  $('btnUpdate').textContent = s.state === 'error' ? 'Retry' : 'Update now';

  // About panel + footer note.
  $('aboutUpdateText').textContent = text;
  const btn = $('aboutUpdateBtn');
  btn.textContent = ['available', 'error'].includes(s.state) && s.version ? 'Update now' : 'Check for updates';
  btn.disabled = ['checking', 'downloading', 'ready', 'dev'].includes(s.state);
  $('checkNote').textContent = ['checking', 'none', 'error', 'dev'].includes(s.state) ? text : '';
  if (s.state === 'none') setTimeout(() => { if ($('checkNote').textContent === text) $('checkNote').textContent = ''; }, 5000);
}
api.onUpdateStatus(renderUpdate);
api.getUpdateStatus().then(renderUpdate);
$('btnUpdate').addEventListener('click', () => api.installUpdate());
$('btnCheck').addEventListener('click', (e) => { e.preventDefault(); api.checkForUpdates(); });
$('aboutUpdateBtn').addEventListener('click', async () => {
  const s = await api.getUpdateStatus();
  if (['available', 'error'].includes(s.state) && s.version) api.installUpdate();
  else api.checkForUpdates();
});
api.getVersion().then((v) => {
  $('version').textContent = `QuietMic v${v}`;
  $('aboutVersion').textContent = `v${v}`;
});

// ---- about & credits ----
$('btnAbout').addEventListener('click', (e) => { e.preventDefault(); $('about').hidden = false; });
$('aboutClose').addEventListener('click', () => ($('about').hidden = true));
$('about').addEventListener('click', (e) => { if (e.target.id === 'about') $('about').hidden = true; });
document.querySelectorAll('[data-url]').forEach((a) =>
  a.addEventListener('click', (e) => { e.preventDefault(); api.openExternal(a.dataset.url); }));

// ---- boot ----
(async () => {
  try {
    // Ask for mic once so device labels are available.
    const s = await navigator.mediaDevices.getUserMedia({ audio: true });
    s.getTracks().forEach((t) => t.stop());
    await refreshDevices();
    save();

    engine.enabled = settings.enabled;
    engine.volume = settings.volume;
    engine.inputId = $('inputSel').value;
    engine.outputId = $('outputSel').value;
    await engine.start();
    renderEnabled();
    api.sendState({ running: true });
    updateStatus();
    drawMeter();
  } catch (err) {
    console.error(err);
    status(`Failed to start: ${err.message}`, true);
  }
})();
