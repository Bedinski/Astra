// The panel that slides over the sky. It follows the finger exactly, can be caught mid-flight, and lands where a throw would carry it.
import { Spring, Speed, project, rubber, haptic } from './feel.js'
import { clamp } from './astro/math.js'

const side = () => innerWidth > innerHeight
export class Sheet {
  /** ask: { closed(), swipe(direction) -> true if there is somewhere to go, canSwipe(direction) } */
  constructor(el, ask) {
    this.el = el; this.body = el.querySelector('.body'); this.ask = ask; this.pos = new Spring(0, .44, 0); this.slide = new Spring(0, .4, 0); this.shown = false; this.level = 'closed'; this.held = false; this.speed = new Speed(); this.listen()
  }
  /** full length along the way it slides: down on an upright phone, right on a wide screen */
  size() { return side() ? this.el.offsetWidth : this.el.offsetHeight }
  /** resting places, as distance pushed away from fully open */
  stops() { const n = this.size(), s = { full: 0, closed: n + 12 }; if (!side() && this.el.classList.contains('detail')) { const half = Math.max(innerHeight * .54, 392); if (n > half + 40) s.half = n - half } return s }
  visible() { return this.shown ? Math.max(0, this.size() - this.pos.x) : 0 }
  /** show whatever the panel now holds. If one was already open it changes shape from where it is instead of starting over. */
  open(before, keep) {
    const s = this.stops(), was = this.shown && before !== undefined; if (!was) this.pos.set(s.closed); else this.pos.x = clamp(this.size() - before, -60, s.closed); this.shown = true; this.el.style.visibility = 'visible'; this.slide.set(0)
    this.pos.tune(.44, .08); this.to(s.half === undefined || keep ? 'full' : 'half')
  }
  to(level, v) { const s = this.stops(); this.level = level; this.pos.go(s[level] ?? 0, v); this.el.classList.toggle('half', level === 'half'); this.draw() }
  close(v) { if (!this.shown) return; this.pos.tune(.36, 0); this.to('closed', v) }
  step(dt) {
    if (!this.shown) return
    if (!this.held) {
      const s = this.stops(), t = s[this.level] ?? 0; if (Math.abs(t - this.pos.to) > .5) { if (this.pos.x === this.pos.to) this.pos.set(t); else this.pos.to = t } // the content grew or the phone turned
      this.pos.step(dt); if (this.pos.rest() && this.level === 'closed') { this.shown = false; this.el.style.visibility = ''; this.el.classList.remove('half') }
      if (!this.swiping) { this.slide.step(dt); this.slide.rest() }
    }
    this.draw()
  }
  draw() {
    const x = Math.round(this.pos.x * 2) / 2, k = side() ? `translate3d(${x}px,0,0)` : `translate3d(0,${x}px,0)`; if (k !== this.key) { this.el.style.transform = this.key = k; const s = this.level === 'closed' ? null : this.stops().half; this.el.style.setProperty('--off', `${s && !side() ? clamp(x, 0, s) : 0}px`) }
    const u = Math.round(this.slide.x), w = u ? `translate3d(${u}px,0,0)` : ''; if (w !== this.key2) { this.key2 = w; if (this.body.firstElementChild) { this.body.firstElementChild.style.transform = w; this.body.firstElementChild.style.opacity = u ? clamp(1 - Math.abs(u) / 420, .1, 1) : '' } }
  }
  // ---------------------------------------------------------------- the finger
  hold(p, t) { this.held = true; this.from = p - this.pos.x; this.pos.v = 0; this.speed.clear().add(p, 0, t) }
  drag(p, t) { const s = this.stops(); let x = p - this.from; if (x < 0) x = rubber(x, 160); this.speed.add(p, 0, t); this.pos.x = Math.min(x, s.closed) }
  drop(tap, t) {
    if (!this.held) return; this.held = false; const s = this.stops(), v = this.speed.get(t)[0]
    if (tap) return this.level === 'half' ? this.to('full') : s.half !== undefined ? this.to('half') : this.ask.closed(0)
    const land = this.pos.x + project(v, .998); let best = 'full'; for (const k in s) if (Math.abs(s[k] - land) < Math.abs(s[best] - land)) best = k
    // one throw moves one step unless it is a hard one
    if (best === 'closed' && this.level === 'full' && s.half !== undefined && v < 1800 && this.pos.x < s.half + 90) best = 'half'
    this.pos.tune(.42, clamp(Math.abs(v) / 9000, 0, .22)); if (best === 'closed') return this.ask.closed(v)
    if (best !== this.level) haptic('tick'); this.to(best, v)
  }
  listen() {
    const g = this.el.querySelector('.grab'), at = e => side() ? e.clientX : e.clientY; let p0 = 0, moved = false
    g.onpointerdown = e => { g.setPointerCapture(e.pointerId); p0 = at(e); moved = false; this.hold(p0, e.timeStamp) }
    g.onpointermove = e => { if (!this.held) return; if (Math.abs(at(e) - p0) > 4) moved = true; if (moved) this.drag(at(e), e.timeStamp) }
    g.onpointerup = e => this.drop(!moved, e.timeStamp); g.onpointercancel = e => this.drop(false, e.timeStamp)
    g.onkeydown = e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); this.held = true; this.drop(true) } }
    // the content moves the panel too: up from half open, or down from the top of the list
    const b = this.body; let a = null
    b.addEventListener('touchstart', e => { const t = e.touches[0]; a = e.touches.length === 1 && !e.target.closest('#ribbon,input,.cats,.strip,.jumps') ? { x: t.clientX, y: t.clientY, top: b.scrollTop, t: e.timeStamp, way: '' } : null }, { passive: true })
    b.addEventListener('touchmove', e => {
      if (!a) return; const t = e.touches[0], dx = t.clientX - a.x, dy = t.clientY - a.y
      if (!a.way) {
        if (Math.hypot(dx, dy) < 7) return
        if (Math.abs(dx) > Math.abs(dy) * 1.3) { if (this.ask.canSwipe(1) || this.ask.canSwipe(-1)) { a.way = 'x'; this.swiping = true; this.speed.clear().add(a.x, 0, a.t) } else if (side() && dx > 0) { a.way = 'p'; this.hold(a.x, a.t) } else { a = null; return } }
        else if (!side() && (this.level === 'half' || (dy > 0 && b.scrollTop <= 0 && a.top <= 0))) { a.way = 'p'; this.hold(a.y, a.t) } else { a = null; return }
      }
      if (e.cancelable) e.preventDefault()
      if (a.way === 'p') this.drag(side() ? t.clientX : t.clientY, e.timeStamp)
      else { this.speed.add(t.clientX, 0, e.timeStamp); this.slide.set(this.ask.canSwipe(dx < 0 ? 1 : -1) ? dx : rubber(dx, 90)) }
    }, { passive: false })
    const end = e => {
      if (!a) return; if (a.way === 'p') this.drop(false, e.timeStamp)
      if (a.way === 'x') { this.swiping = false; const v = this.speed.get(e.timeStamp)[0], land = this.slide.x + project(v, .998), d = land < -110 ? 1 : land > 110 ? -1 : 0; if (d && this.ask.canSwipe(d)) { haptic('press'); this.ask.swipe(d); this.slide.x = d * 150; this.slide.v = 0; this.slide.to = 0 } else this.slide.go(0, v) }
      a = null
    }
    b.addEventListener('touchend', end); b.addEventListener('touchcancel', end)
    b.addEventListener('scroll', () => this.el.classList.toggle('scrolled', b.scrollTop > 4), { passive: true })
    b.addEventListener('wheel', e => { if (this.level === 'half' && e.deltaY > 0) this.to('full') }, { passive: true })
    b.addEventListener('focusin', e => { if (this.level === 'half' && e.target.getBoundingClientRect().bottom > innerHeight) this.to('full') })
  }
}
