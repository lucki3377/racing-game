// 효과음: 모두 WebAudio로 합성 (음원 파일 없음)
G.audio = {
  muted: false, ctx: null,
  init() {
    if (this.ctx) { this.ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
    try {
      const c = this.ctx = new AC(), out = this.out = c.createGain(); out.gain.value = this.muted ? 0 : .5;
      const comp = c.createDynamicsCompressor(); out.connect(comp); comp.connect(c.destination);
      const buf = this.noise = c.createBuffer(1, c.sampleRate * 2, c.sampleRate), d = buf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
      const osc = (type, to) => { const o = c.createOscillator(); o.type = type; o.connect(to); o.start(); return o; };
      this.eg = c.createGain(); this.eg.gain.value = 0; this.ef = c.createBiquadFilter(); this.ef.type = 'lowpass'; this.ef.Q.value = 2; this.ef.connect(this.eg); this.eg.connect(out);
      this.o1 = osc('sawtooth', this.ef); this.o2 = osc('square', this.ef); this.o3 = osc('triangle', this.ef);
      const loop = (type, f, q) => { const s = c.createBufferSource(), b = c.createBiquadFilter(), g = c.createGain(); s.buffer = buf; s.loop = true; b.type = type; b.frequency.value = f; b.Q.value = q; g.gain.value = 0; s.connect(b); b.connect(g); g.connect(out); s.start(); return { b, g }; };
      this.skid = loop('bandpass', 1500, 5); this.wind = loop('bandpass', 500, .6); this.dirt = loop('lowpass', 260, 1); this.jet = loop('bandpass', 900, 1.2);
    } catch (e) { this.ctx = null; }
  },
  set(p, v, t = .05) { p.setTargetAtTime(v, this.ctx.currentTime, t); },
  // base: 엔진 음높이(0이면 전기차)
  update(car, on) {
    if (!this.ctx) return;
    const v = Math.abs(car.vf), rpm = car.rpm, ev = !car.spec.sound, b = car.spec.sound, k = on ? 1 : 0;
    if (ev) { const f = 90 + v * 11; this.o1.type = 'sine'; this.set(this.o1.frequency, f); this.set(this.o2.frequency, f * .5); this.set(this.o3.frequency, f * 1.5); this.set(this.ef.frequency, 900 + v * 12); }
    else { const f = b * (.55 + rpm * 1.75); this.o1.type = 'sawtooth'; this.set(this.o1.frequency, f, .03); this.set(this.o2.frequency, f * .5, .03); this.set(this.o3.frequency, f * 1.505, .03); this.set(this.ef.frequency, 260 + rpm * 1100 + car.inp.gas * 900); }
    this.set(this.eg.gain, k * (ev ? .07 + v * .0012 : .1 + car.inp.gas * .1));
    this.set(this.skid.g.gain, k * (car.off ? 0 : G.clamp((Math.abs(car.slip) - 3.1) * .06, 0, .28))); this.set(this.skid.b.frequency, 1150 + Math.abs(car.slip) * 40);
    this.set(this.wind.g.gain, k * v * v * .000028); this.set(this.dirt.g.gain, k * (car.off ? Math.min(v * .03, .7) : 0)); this.set(this.jet.g.gain, k * (car.boosting ? .3 : 0));
  },
  quiet() { if (this.ctx) for (const g of [this.eg, this.skid.g, this.wind.g, this.dirt.g, this.jet.g]) this.set(g.gain, 0); },
  beep(f, len = .18, vol = .3, type = 'square') {
    if (!this.ctx) return; const c = this.ctx, o = c.createOscillator(), g = c.createGain(), t = c.currentTime; o.type = type; o.frequency.value = f; o.connect(g); g.connect(this.out);
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(.001, t + len); o.start(t); o.stop(t + len);
  },
  hit(p) {
    if (!this.ctx) return; const c = this.ctx, s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain(), t = c.currentTime; s.buffer = this.noise; f.type = 'lowpass'; f.frequency.value = 500 + p * 1200;
    g.gain.setValueAtTime(G.clamp(p, .1, 1) * .9, t); g.gain.exponentialRampToValueAtTime(.001, t + .28); s.connect(f); f.connect(g); g.connect(this.out); s.start(t, Math.random(), .3);
  },
  fanfare() { [523, 659, 784, 1047].forEach((f, i) => setTimeout(() => this.beep(f, .35, .2, 'triangle'), i * 130)); },
  toggle() { this.muted = !this.muted; if (this.ctx) this.set(this.out.gain, this.muted ? 0 : .5); return this.muted; },
};
