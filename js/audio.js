// Every sound is made here with the Web Audio API, so there are no audio files.
const Sound = {
  ctx: null, music: .5, effects: .8, muted: false, layer: 0,
  start() {
    if (!this.ctx) { const C = window.AudioContext || window.webkitAudioContext; if (!C) return; const c = this.ctx = new C(); this.out = c.createGain(); this.out.connect(c.destination); this.fx = c.createGain(); this.fx.connect(this.out); this.mu = c.createGain(); this.mu.gain.value = 0; this.mu.connect(this.out); const b = this.noise = c.createBuffer(1, c.sampleRate, c.sampleRate), d = b.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; this.levels(); }
    if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => { });
  },
  levels() { if (!this.ctx) return; const t = this.ctx.currentTime; this.out.gain.setTargetAtTime(this.muted ? 0 : 1, t, .02); this.fx.gain.setTargetAtTime(this.effects, t, .02); this.mu.gain.setTargetAtTime(this.layer ? this.music * .5 : 0, t, this.layer ? .3 : .03); },
  tone(f, len, { to, type = 'sine', v = .2, at = 0, bus } = {}) {
    const c = this.ctx; if (!c) return; const t = c.currentTime + at, o = c.createOscillator(), g = c.createGain(); o.type = type; o.frequency.setValueAtTime(f, t); if (to) o.frequency.exponentialRampToValueAtTime(to, t + len);
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(v, t + .008); g.gain.exponentialRampToValueAtTime(.0005, t + len); o.connect(g).connect(bus || this.fx); o.start(t); o.stop(t + len + .02);
  },
  hiss(len, { f = 1200, to, q = 1, v = .2, at = 0, bus } = {}) {
    const c = this.ctx; if (!c) return; const t = c.currentTime + at, s = c.createBufferSource(), b = c.createBiquadFilter(), g = c.createGain(); s.buffer = this.noise; s.loop = true; b.type = 'bandpass'; b.Q.value = q; b.frequency.setValueAtTime(f, t); if (to) b.frequency.exponentialRampToValueAtTime(to, t + len);
    g.gain.setValueAtTime(v, t); g.gain.exponentialRampToValueAtTime(.0005, t + len); s.connect(b).connect(g).connect(bus || this.fx); s.start(t, Math.random() * .5); s.stop(t + len + .02);
  },
  shutter() { this.hiss(.05, { f: 3200, v: .3 }); this.hiss(.07, { f: 1800, v: .25, at: .09 }); },
  zoom(run) { this.hiss(.8, { f: 2600, to: 260, q: 1.6, v: .32 }); this.tone(900 / run, .06, { type: 'square', v: .06, at: .02 }); },
  tap() { this.tone(520, .07, { to: 260, type: 'triangle', v: .35 }); },
  tick() { this.tone(1250, .04, { type: 'square', v: .05 }); },
  lock() { this.tone(130, .28, { to: 48, v: .6 }); this.hiss(.08, { f: 500, v: .3 }); },
  line(km) { this.tone(260, .9, { to: 300 + Math.min(km, 12000) / 9, type: 'triangle', v: .12 }); },
  count(i) { this.tone(900 + i * 22, .03, { type: 'triangle', v: .07 }); },
  chord(q) { [261.6, 329.6, 392, 493.9, 587.3].slice(0, 2 + Math.round(q * 3)).forEach((f, i) => this.tone(f, 1.1, { type: 'triangle', v: .12, at: i * .035 })); },
  bell() { [1046, 1318, 1568].forEach((f, i) => { this.tone(f, .9, { v: .16, at: i * .11 }); this.tone(f * 2, .5, { v: .05, at: i * .11 }); }); },
  // 96 bpm loop. Each run adds one layer: pulse, bass, keys, percussion, full.
  play(layer) {
    this.layer = layer; this.levels(); if (!this.ctx || this.timer || !layer) return; let n = 0, next = this.ctx.currentTime + .05; const S = 60 / 96 / 2, roots = [110, 87.3, 130.8, 98];
    this.timer = setInterval(() => {
      if (!this.layer) { clearInterval(this.timer); this.timer = 0; return; } if (next < this.ctx.currentTime) next = this.ctx.currentTime + .05;
      while (next < this.ctx.currentTime + .3) {
        const at = next - this.ctx.currentTime, r = roots[(n >> 3) % 4], L = this.layer, bus = this.mu, k = n % 8;
        if (k % 2 === 0) this.tone(r * 2, .12, { type: 'sine', v: .22, at, bus });
        if (L > 1 && [0, 3, 6].includes(k)) this.tone(r / 1, .34, { type: 'triangle', v: .34, at, bus });
        if (L > 2 && [2, 5].includes(k)) [2, 2.5, 3].forEach(m => this.tone(r * m, .5, { type: 'triangle', v: .08, at, bus }));
        if (L > 3) { if (k % 4 === 2) this.hiss(.09, { f: 1900, v: .22, at, bus }); this.hiss(.03, { f: 7000, v: .09, at, bus }); }
        if (L > 4) this.tone(r * [4, 5, 6, 8, 6, 5, 6, 4][k], .22, { type: 'sine', v: .1, at, bus });
        n++; next += S;
      }
    }, 90);
  },
};
