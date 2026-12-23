// The physics and feedback behind every control, so that things move the way your finger expects.
import { clamp } from './astro/math.js'
import { store, calm } from './state.js'

/**
 * A spring described the way Apple's designers do: how long it seems to take, and how much it bounces.
 * It keeps its speed when it is given a new target, so a movement can be caught, turned or thrown at any moment.
 */
export class Spring {
  constructor(x = 0, duration = .42, bounce = 0) { this.x = this.to = x; this.v = 0; this.tune(duration, bounce) }
  tune(duration, bounce = 0) { const w = 2 * Math.PI / duration; this.k = w * w; this.c = 2 * w * (1 - bounce); return this }
  /** go to a place, optionally with the speed the finger had (units per second) */
  go(to, v) { this.to = to; if (v !== undefined) this.v = v; if (calm) this.set(to); return this }
  set(x) { this.x = this.to = x; this.v = 0; return this }
  step(dt) { for (let t = Math.min(dt, .5); t > 1e-6; t -= .004) { const h = Math.min(t, .004); this.v += (-this.k * (this.x - this.to) - this.c * this.v) * h; this.x += this.v * h } return this.x }
  /** true once it is close enough to call finished; eps in the spring's own units */
  rest(eps = .5) { if (Math.abs(this.x - this.to) > eps || Math.abs(this.v) > eps * 20) return false; this.set(this.to); return true }
}
/** how much further something thrown at speed v would glide before friction stops it */
export const project = (v, keep = .996) => v / 1000 * keep / (1 - keep)
/** past an edge things still follow the finger, but less and less; size is the length over which that happens */
export const rubber = (past, size) => Math.sign(past) * (1 - 1 / (Math.abs(past) * .55 / size + 1)) * size
/** x held inside a..b, with give at both ends */
export const give = (x, a, b, size) => x < a ? a + rubber(x - a, size) : x > b ? b + rubber(x - b, size) : x

/** Speed of a finger over its last tenth of a second, so one late or jumpy reading cannot spoil a throw.
 * Times come from the touch events themselves: a slow frame delays when we hear of a touch, not when it happened. */
export class Speed {
  constructor() { this.s = [] }
  clear() { this.s.length = 0; return this }
  add(x, y = 0, t = performance.now()) { this.s.push([t, x, y]); while (this.s.length > 2 && t - this.s[0][0] > 100) this.s.shift() }
  get(t = performance.now()) { const a = this.s[0], b = this.s.at(-1); if (!a || b[0] - a[0] < 8 || t - b[0] > 90) return [0, 0]; const d = (b[0] - a[0]) / 1000; return [(b[1] - a[1]) / d, (b[2] - a[2]) / d] }
}

// ---------------------------------------------------------------- touch feedback
/** the four things a tap on the fingertip can say */
const BUZZ = { tick: 7, press: 12, land: [14, 50, 22], found: [18, 60, 30] }
const phone = matchMedia('(pointer: coarse)').matches, buzzes = typeof navigator.vibrate === 'function'
// iPhones have no vibration for web pages, but a native switch gives a light tap when flipped. Harmless where it does nothing.
let flip = null
if (phone && !buzzes && typeof document === 'object' && 'switch' in HTMLInputElement.prototype) { flip = document.createElement('label'); flip.innerHTML = '<input type="checkbox" switch tabindex="-1">'; flip.setAttribute('aria-hidden', 'true'); flip.style.cssText = 'position:fixed;left:-99px;top:0;width:1px;height:1px;overflow:hidden;opacity:0;pointer-events:none'; document.body.append(flip) }
export const canBuzz = phone && (buzzes || !!flip)
export const buzz = { on: store.get('buzz', true), at: 0 }
export function haptic(kind = 'tick') {
  const now = performance.now(); if (!canBuzz || !buzz.on || (kind === 'tick' && now - buzz.at < 45)) return; buzz.at = now
  try { buzzes ? navigator.vibrate(BUZZ[kind]) : flip.click() } catch { /* some browsers want a touch first */ }
}
/** which of `n` equal steps a value is on; calls back only when it changes */
export const stepper = fn => { let last; return n => { if (last !== undefined && n !== last) fn(n, last); last = n } }
