import { RnnoiseWorkletNode, loadRnnoise } from '/node_modules/@sapphi-red/web-noise-suppressor/dist/index.js';

const LIB = '/node_modules/@sapphi-red/web-noise-suppressor/dist';
const VIRTUAL_RE = /cable input|voicemeeter.*input|virtual/i;

/**
 * Pipeline:
 *   mic → inputGain ─┬─ RNNoise ─ wetGain ─┐
 *                    └──────────── dryGain ─┴→ outGain → virtual cable (AudioContext sink)
 *                                                    ├→ analyser (meter)
 *                                                    └→ monitor <audio> (Mic Test, your speakers)
 */
export class AudioEngine {
  constructor() {
    this.ctx = null;
    this.enabled = true;
    this.inputId = 'default';
    this.outputId = '';
    this.volume = 1;
    this.stream = null;
    this.wasm = null;
    this.monitorEl = new Audio();
    this.monitoring = false;
  }

  async listDevices() {
    const devices = await navigator.mediaDevices.enumerateDevices();
    return {
      // Hide the virtual cable's own mic end so you can't create a feedback loop.
      inputs: devices.filter((d) => d.kind === 'audioinput' && !/cable output|voicemeeter out/i.test(d.label)),
      outputs: devices.filter((d) => d.kind === 'audiooutput' && d.deviceId !== 'default' && d.deviceId !== 'communications'),
    };
  }

  static findVirtualOutput(outputs) {
    return outputs.find((d) => /cable input/i.test(d.label)) || outputs.find((d) => VIRTUAL_RE.test(d.label));
  }

  async start() {
    this.ctx = new AudioContext({ sampleRate: 48000, latencyHint: 'interactive' });
    this.wasm = await loadRnnoise({ url: `${LIB}/rnnoise.wasm`, simdUrl: `${LIB}/rnnoise_simd.wasm` });
    await this.ctx.audioWorklet.addModule(`${LIB}/rnnoise/workletProcessor.js`);

    this.inputGain = this.ctx.createGain();
    this.rnnoise = new RnnoiseWorkletNode(this.ctx, { maxChannels: 1, wasmBinary: this.wasm });
    this.wetGain = this.ctx.createGain();
    this.dryGain = this.ctx.createGain();
    this.outGain = this.ctx.createGain();
    this.analyser = this.ctx.createAnalyser();
    this.analyser.fftSize = 1024;
    this.monitorDest = this.ctx.createMediaStreamDestination();

    this.inputGain.connect(this.rnnoise).connect(this.wetGain).connect(this.outGain);
    this.inputGain.connect(this.dryGain).connect(this.outGain);
    this.outGain.connect(this.analyser);
    this.outGain.connect(this.monitorDest);
    this.monitorEl.srcObject = this.monitorDest.stream;
    this.monitorEl.muted = true;
    this.monitorEl.play().catch(() => {});

    this.setEnabled(this.enabled, true);
    this.setVolume(this.volume);
    await this.setInput(this.inputId);
    await this.setOutput(this.outputId);
    if (this.ctx.state !== 'running') await this.ctx.resume();
  }

  async setInput(deviceId) {
    this.inputId = deviceId || 'default';
    if (!this.ctx) return;
    if (this.source) this.source.disconnect();
    if (this.stream) this.stream.getTracks().forEach((t) => t.stop());
    this.stream = await navigator.mediaDevices.getUserMedia({
      audio: {
        deviceId: { exact: this.inputId },
        channelCount: 1,
        echoCancellation: false,
        noiseSuppression: false, // RNNoise does this job
        autoGainControl: false,
      },
    });
    this.source = this.ctx.createMediaStreamSource(this.stream);
    this.source.connect(this.inputGain);
  }

  async setOutput(deviceId) {
    this.outputId = deviceId || '';
    if (!this.ctx) return;
    // Only ever route to the chosen virtual cable; never to your speakers (would echo).
    try { this.outGain.disconnect(this.ctx.destination); } catch {}
    if (this.outputId) {
      await this.ctx.setSinkId(this.outputId);
      this.outGain.connect(this.ctx.destination);
    } else {
      await this.ctx.setSinkId({ type: 'none' });
    }
  }

  setEnabled(on, instant = false) {
    this.enabled = on;
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const tc = instant ? 0.001 : 0.03; // short crossfade, no clicks
    this.wetGain.gain.setTargetAtTime(on ? 1 : 0, t, tc);
    this.dryGain.gain.setTargetAtTime(on ? 0 : 1, t, tc);
  }

  setVolume(v) {
    this.volume = v;
    if (this.inputGain) this.inputGain.gain.setTargetAtTime(v, this.ctx.currentTime, 0.02);
  }

  /** Mic Test: play the processed mic back through your default speakers/headset. */
  setMonitor(on) {
    this.monitoring = on;
    this.monitorEl.muted = !on;
    if (on) this.monitorEl.play().catch(() => {});
  }

  /** Output level 0..1 (dBFS mapped from -60..0). */
  level() {
    if (!this.analyser) return 0;
    const buf = new Float32Array(this.analyser.fftSize);
    this.analyser.getFloatTimeDomainData(buf);
    let sum = 0;
    for (const s of buf) sum += s * s;
    const db = 20 * Math.log10(Math.sqrt(sum / buf.length) || 1e-8);
    return Math.min(1, Math.max(0, (db + 60) / 60));
  }
}
