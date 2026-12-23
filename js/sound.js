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
  /** one soft plucked note; pitch 0..1 climbs a pentatonic scale, so whatever you touch stays in tune with the drone */
  note(pitch, vol = .1, ring = .5, wait = 0) {
    if (!this.ctx || this.ctx.state !== 'running') return
    const c = this.ctx, t = c.currentTime + wait, n = Math.round((1 - pitch) * 14), f = 146.8 * 2 ** (Math.floor(n / 5) + [0, 2, 4, 7, 9][n % 5] / 12), o = c.createOscillator(), g = c.createGain()
    o.type = 'triangle'; o.frequency.value = f; g.gain.setValueAtTime(.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + .008); g.gain.exponentialRampToValueAtTime(.0001, t + ring); o.connect(g).connect(this.lp); o.start(t); o.stop(t + ring + .05)
  }
  /** near things ring high, far things low */
  tap(t = .5) { this.note(t, .14, .7) }
  tick(t = .5) { this.note(t, .06, .22) }
  chime(t = .5) { this.note(t, .12, 2.2) }
  found(t = .5) { this.note(t, .12, 1.6); this.note(Math.max(0, t - .22), .12, 2.4, .13) }
}
