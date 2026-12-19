// All sound is synthesised with WebAudio: a puttering engine whose pitch
// follows the throttle, wind that rises with speed, and little chimes and
// thuds for rings, fuel cans and things you should not have flown into.

export class SoundEngine {
  constructor() {
    this.ctx = null;
    this.muted = false;
  }

  ensure() {
    if (this.ctx || typeof AudioContext === 'undefined') return;
    const ctx = new AudioContext();
    this.ctx = ctx;
    this.master = ctx.createGain();
    this.master.gain.value = 0.5;
    this.master.connect(ctx.destination);

    // Engine: two detuned saws through a lowpass, amplitude-chopped by a
    // slow LFO so it putters like a small radial instead of humming.
    this.engineOsc = ctx.createOscillator();
    this.engineOsc.type = 'sawtooth';
    const sub = ctx.createOscillator();
    sub.type = 'square';
    this.engineSub = sub;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass'; filter.frequency.value = 420;
    this.engineGain = ctx.createGain();
    this.engineGain.gain.value = 0;
    const chop = ctx.createOscillator();
    chop.frequency.value = 11;
    const chopGain = ctx.createGain();
    chopGain.gain.value = 0.35;
    chop.connect(chopGain); chopGain.connect(this.engineGain.gain);
    this.engineOsc.connect(filter); sub.connect(filter);
    filter.connect(this.engineGain); this.engineGain.connect(this.master);
    this.engineOsc.start(); sub.start(); chop.start();

    // Wind: looping filtered noise.
    const len = ctx.sampleRate * 2;
    const buffer = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    let last = 0;
    for (let i = 0; i < len; i++) { last = last * 0.94 + (Math.random() * 2 - 1) * 0.06; data[i] = last * 3; }
    const wind = ctx.createBufferSource();
    wind.buffer = buffer; wind.loop = true;
    const windFilter = ctx.createBiquadFilter();
    windFilter.type = 'bandpass'; windFilter.frequency.value = 700;
    this.windGain = ctx.createGain();
    this.windGain.gain.value = 0;
    wind.connect(windFilter); windFilter.connect(this.windGain); this.windGain.connect(this.master);
    wind.start();
  }

  update(plane, flying) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const on = flying && !this.muted;
    const rpm = 46 + plane.throttle * 74 + plane.speed * 0.12;
    this.engineOsc.frequency.setTargetAtTime(rpm, t, 0.08);
    this.engineSub.frequency.setTargetAtTime(rpm / 2, t, 0.08);
    this.engineGain.gain.setTargetAtTime(on ? 0.05 + plane.throttle * 0.075 : 0, t, 0.15);
    this.windGain.gain.setTargetAtTime(on ? Math.max(0, (plane.speed - 60)) / 900 : 0, t, 0.2);
  }

  tone(freq, dur, type = 'sine', vol = 0.16, slideTo = null, delay = 0) {
    if (!this.ctx || this.muted) return;
    const ctx = this.ctx;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    const t0 = ctx.currentTime + delay;
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t0 + dur);
    gain.gain.setValueAtTime(vol, t0);
    gain.gain.exponentialRampToValueAtTime(0.001, t0 + dur);
    osc.connect(gain); gain.connect(this.master);
    osc.start(t0); osc.stop(t0 + dur + 0.02);
  }

  play(event) {
    if (!this.ctx || this.muted) return;
    if (event === 'ring') { this.tone(880, 0.18); this.tone(1318, 0.24, 'sine', 0.14, null, 0.07); }
    else if (event === 'ring-center') { [784, 988, 1318, 1568].forEach((f, i) => this.tone(f, 0.26, 'triangle', 0.16, null, i * 0.06)); }
    else if (event === 'ring-missed') this.tone(330, 0.25, 'triangle', 0.12, 220);
    else if (event === 'fuel-can') { this.tone(523, 0.14, 'square', 0.07); this.tone(784, 0.2, 'square', 0.07, null, 0.09); }
    else if (event === 'bird-strike' || event === 'scrape') this.tone(120, 0.32, 'sawtooth', 0.22, 55);
    else if (event === 'crash') { this.tone(90, 0.9, 'sawtooth', 0.3, 34); this.tone(55, 1.1, 'square', 0.2, 28, 0.05); }
    else if (event === 'landed') { [523, 659, 784, 1046].forEach((f, i) => this.tone(f, 0.4, 'triangle', 0.15, null, i * 0.11)); }
    else if (event === 'storm') this.tone(196, 0.5, 'triangle', 0.1, 147);
    else if (event === 'fuel-empty') { this.tone(440, 0.16, 'square', 0.08); this.tone(440, 0.16, 'square', 0.08, null, 0.22); }
    else if (event === 'win') { [659, 784, 988, 1318, 1568].forEach((f, i) => this.tone(f, 0.45, 'triangle', 0.16, null, i * 0.12)); }
    else if (event === 'click') this.tone(660, 0.07, 'triangle', 0.1);
    else if (event === 'stall-horn') { this.tone(392, 0.14, 'square', 0.06); this.tone(392, 0.14, 'square', 0.06, null, 0.18); }
  }
}
