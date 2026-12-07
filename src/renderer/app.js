import { AudioEngine } from './audio-engine.js';

const $ = (id) => document.getElementById(id);
const api = window.quietmic;
const engine = new AudioEngine();
const BARS = 28;

const saved = JSON.parse(localStorage.getItem('quietmic') || '{}');
const settings = { enabled: true, inputId: 'default', outputId: '', volume: 1, ...saved };
const save = () => localStorage.setItem('quietmic', JSON.stringify(settings));

// ───────── tabs ─────────
const tabs = [...document.querySelectorAll('.tab')];
function showView(name) {
  tabs.forEach((t, i) => {
    const on = t.dataset.view === name;
    t.classList.toggle('active', on);
    if (on) $('tabIndicator').style.transform = `translateX(${i * 100}%)`;
  });
  document.querySelectorAll('.view').forEach((v) => v.classList.toggle('active', v.id === `view-${name}`));
}
tabs.forEach((t) => t.addEventListener('click', () => showView(t.dataset.view)));

// ───────── meter + orb ─────────
const meter = $('meter');
for (let i = 0; i < BARS; i++) meter.appendChild(document.createElement('i'));
const bars = [...meter.children];
const hero = $('hero');
let peak = 0;
let smooth = 0;
function draw() {
  const lvl = engine.level();
  peak = Math.max(lvl, peak * 0.88);
  smooth += (lvl - smooth) * 0.35;
  const lit = Math.round(peak * BARS);
  bars.forEach((b, i) => {
    b.classList.toggle('lit', i < lit);
    b.classList.toggle('hot', i < lit && i >= BARS * 0.85);
  });
  hero.style.setProperty('--lvl', settings.enabled ? smooth.toFixed(3) : 0);
  requestAnimationFrame(draw);
}

// ───────── suppression on/off ─────────
function renderEnabled() {
  $('toggle').checked = settings.enabled;
  hero.classList.toggle('off', !settings.enabled);
  $('heroSub').textContent = settings.enabled
    ? 'Active — background noise is removed'
    : 'Off — your mic is sent as is';
  api.sendState({ enabled: settings.enabled });
}
function setEnabled(on) {
  settings.enabled = on;
  engine.setEnabled(on);
  renderEnabled();
  save();
}
$('toggle').addEventListener('change', (e) => setEnabled(e.target.checked));
$('orb').addEventListener('click', () => setEnabled(!settings.enabled));
api.onToggleRequest((on) => setEnabled(on));

// ───────── status card ─────────
function status(kind, title, detail = '') {
  $('statusDot').className = `pulse ${kind}`;
  $('statusTitle').textContent = title;
  $('status').textContent = detail;
}
function updateStatus() {
  const out = $('outputSel').selectedOptions[0];
  if (!$('cableWarn').hidden) status('warn', 'Virtual mic not installed', 'One click below sets it up');
  else if (!settings.outputId) status('warn', 'Not sending audio', 'Choose a virtual cable in Settings');
  else {
    const name = out ? out.text.replace(/\s*\(VB-Audio Virtual Cable\)/i, '') : 'the virtual mic';
    status('live', 'Live', `Sending clean audio to ${name}`);
  }
}

// ───────── devices ─────────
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
  fill($('outputSel'), outputs, settings.outputId, 'None — don’t send');
  settings.outputId = $('outputSel').value;
  $('cableWarn').hidden = !!virt;
  $('cableHint').hidden = !virt;
}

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

$('inputSel').addEventListener('change', async (e) => {
  settings.inputId = e.target.value;
  save();
  try { await engine.setInput(settings.inputId); } catch (err) { status('err', 'Microphone error', err.message); }
});
$('outputSel').addEventListener('change', async (e) => {
  settings.outputId = e.target.value;
  save();
  try { await engine.setOutput(settings.outputId); updateStatus(); } catch (err) { status('err', 'Output error', err.message); }
});

// ───────── mic test ─────────
function setMicTest(on) {
  engine.setMonitor(on);
  $('btnTest').classList.toggle('active', on);
  $('btnTest').querySelector('span').textContent = on ? 'Stop' : 'Test';
  $('btnTest').querySelector('svg').innerHTML = on
    ? '<rect x="6" y="6" width="12" height="12" rx="2" />'
    : '<path d="M8 5v14l11-7z" />';
}
$('btnTest').addEventListener('click', () => setMicTest(!engine.monitoring));
// Mic Test never keeps playing once you hide/minimize the window.
document.addEventListener('visibilitychange', () => { if (document.hidden) setMicTest(false); });
api.onWindowHidden(() => setMicTest(false));

// ───────── volume / general ─────────
function renderVol(v) {
  $('vol').value = v;
  $('volLabel').textContent = `${v}%`;
  $('vol').style.setProperty('--fill', `${v / 2}%`);
}
renderVol(Math.round(settings.volume * 100));
$('vol').addEventListener('input', (e) => {
  const v = Number(e.target.value);
  renderVol(v);
  settings.volume = v / 100;
  engine.setVolume(settings.volume);
  save();
});

$('autostart').addEventListener('change', (e) => api.setAutoStart(e.target.checked));
api.getAutoStart().then((on) => ($('autostart').checked = on));

$('btnMin').addEventListener('click', () => api.minimize());
$('btnClose').addEventListener('click', () => { setMicTest(false); api.hide(); });

// ───────── one-click virtual mic (VB-CABLE) install ─────────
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

// ───────── updates ─────────
const CHECK = '<path d="M5 12.5l4.5 4.5L19 7.5" />';
const DOWN = '<path d="M12 4v11m0 0l-4.5-4.5M12 15l4.5-4.5M5 20h14" />';
const SPIN = '<path d="M12 3a9 9 0 109 9" />';
const ALERT = '<path d="M12 8v5m0 3.5v.5M12 3l10 18H2z" />';

const UPDATE_VIEW = {
  idle:        () => ['Up to date', 'Check whether a newer version is out.', CHECK, '', 'Check'],
  checking:    () => ['Checking…', 'Looking for a newer version.', SPIN, 'busy', 'Check'],
  none:        () => ['Up to date', 'You’re on the latest version.', CHECK, '', 'Check'],
  available:   (s) => [`Version ${s.version} is available`, 'Download and install it in one click.', DOWN, 'new', 'Update'],
  downloading: (s) => [`Downloading v${s.version}`, `${s.percent || 0}% — QuietMic restarts when done.`, SPIN, 'new busy', 'Update'],
  ready:       (s) => [`Installing v${s.version}`, 'QuietMic is restarting…', SPIN, 'new busy', 'Update'],
  error:       (s) => ['Update failed', s.message || 'Please try again.', ALERT, 'err', 'Retry'],
  dev:         () => ['Running from source', 'Updates work in the installed app.', CHECK, '', 'Check'],
};

function renderUpdate(s) {
  const [title, text, icon, cls, btnLabel] = (UPDATE_VIEW[s.state] || UPDATE_VIEW.idle)(s);
  const hasNew = ['available', 'downloading', 'ready'].includes(s.state) || (s.state === 'error' && s.version);

  // About → Updates card
  $('aboutUpdateTitle').textContent = title;
  $('aboutUpdateText').textContent = text;
  $('updateIco').className = `update-ico ${cls}`;
  $('updateIco').querySelector('svg').innerHTML = icon;
  $('aboutUpdateBtn').textContent = btnLabel;
  $('aboutUpdateBtn').disabled = ['checking', 'downloading', 'ready', 'dev'].includes(s.state);
  $('updateBadge').hidden = s.state !== 'available';
  const downloading = s.state === 'downloading';
  $('updateProg').hidden = !downloading;
  $('updateProgBar').style.width = `${s.percent || 0}%`;
  $('aboutDot').hidden = !hasNew;

  // Home → toast
  $('updateBar').hidden = !hasNew;
  $('updateTitle').textContent = s.state === 'available' ? 'Update available' : title;
  $('updateText').textContent = s.state === 'available' ? `QuietMic ${s.version} is ready to download` : text;
  $('btnUpdate').hidden = !['available', 'error'].includes(s.state);
  $('btnUpdate').textContent = s.state === 'error' ? 'Retry' : 'Update';
}
api.onUpdateStatus(renderUpdate);
api.getUpdateStatus().then(renderUpdate);
$('btnUpdate').addEventListener('click', () => api.installUpdate());
$('aboutUpdateBtn').addEventListener('click', async () => {
  const s = await api.getUpdateStatus();
  if (['available', 'error'].includes(s.state) && s.version) api.installUpdate();
  else api.checkForUpdates();
});
api.getVersion().then((v) => ($('aboutVersion').textContent = `v${v}`));

document.querySelectorAll('[data-url]').forEach((a) =>
  a.addEventListener('click', (e) => { e.preventDefault(); api.openExternal(a.dataset.url); }));

// ───────── boot ─────────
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
    renderEnabled();
    await engine.start();
    api.sendState({ running: true });
    updateStatus();
    draw();
  } catch (err) {
    console.error(err);
    status('err', 'Couldn’t start', err.message);
  }
})();
