// A quiet generative drone. Deeper layers sound lower and wider. Nothing is sampled.
export class Drone {
  start() {
    if (this.ctx) { this.ctx.resume(); this.out.gain.linearRampToValueAtTime(.16, this.ctx.currentTime + 2); return }
    const c = this.ctx = new (window.AudioContext || window.webkitAudioContext)(), out = this.out = c.createGain(); out.gain.value = 0
    const rev = c.createConvolver(), n = c.sampleRate * 5, b = c.createBuffer(2, n, c.sampleRate)
    for (let ch = 0; ch < 2; ch++) { const d = b.getChannelData(ch); for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / n) ** 2.6 }
    rev.buffer = b; this.lp = c.createBiquadFilter(); this.lp.type = 'lowpass'; this.lp.frequency.value = 900
    this.lp.connect(rev); rev.connect(out); this.lp.connect(out); out.connect(c.destination)
    this.v = [1, 1.5, 2, 2.996, 4.01].map((r, i) => {
      const o = c.createOscillator(), g = c.createGain(), p = c.createStereoPanner(), l = c.createOscillator(), lg = c.createGain()
      o.type = i % 2 ? 'sine' : 'triangle'; g.gain.value = .22 / (i + 1); p.pan.value = (i % 2 ? 1 : -1) * i * .16; l.frequency.value = .03 + i * .017; lg.gain.value = .12 / (i + 1)
      l.connect(lg).connect(g.gain); o.connect(g).connect(p).connect(this.lp); o.start(); l.start(); return { o, r }
    })
    this.depth(.5); out.gain.linearRampToValueAtTime(.16, c.currentTime + 4)
  }
  stop() { if (this.ctx) { this.out.gain.linearRampToValueAtTime(0, this.ctx.currentTime + .8); setTimeout(() => this.ctx.suspend(), 1000) } }
  depth(t) { if (!this.ctx) return; const f = 146.8 * 2 ** (-t * 1.6), now = this.ctx.currentTime; this.v.forEach(v => v.o.frequency.setTargetAtTime(f * v.r, now, 1.6)); this.lp.frequency.setTargetAtTime(1500 - t * 1000, now, 1.5) }
  chime(t = .5) {
    if (!this.ctx || this.ctx.state !== 'running') return
    const c = this.ctx, o = c.createOscillator(), g = c.createGain(); o.frequency.value = 587 * 2 ** (-t); g.gain.setValueAtTime(.0001, c.currentTime); g.gain.exponentialRampToValueAtTime(.12, c.currentTime + .02); g.gain.exponentialRampToValueAtTime(.0001, c.currentTime + 2.2)
    o.connect(g).connect(this.lp); o.start(); o.stop(c.currentTime + 2.3)
  }
}
