// Turns the phone's motion sensors into a camera orientation in the local east-north-up frame.
import { D2R, R2D, matmul, rotX, rotY, rotZ, quatFromMat, apply, angDiff, mod, len } from './astro/math.js'

export class Motion {
  constructor() { this.q = null; this.offset = 0; this.aligned = false; this.user = 0; this.decl = 0; this.kind = ''; this.accuracy = null; this.last = 0; this.onEvent = null }
  static supported() { return 'DeviceOrientationEvent' in window && (matchMedia('(pointer: coarse)').matches || 'ontouchstart' in window) }
  /** Must be called from a tap on iOS. Resolves true once real readings arrive. */
  async start() {
    const D = window.DeviceOrientationEvent
    if (!D) return false
    let wait = 2500 // some Android browsers report a refusal yet still deliver readings, so listen either way
    if (typeof D.requestPermission === 'function') { try { if (await D.requestPermission() !== 'granted') wait = 900 } catch { wait = 900 } }
    if (!this.h) {
      this.h = e => this.read(e, e.type === 'deviceorientationabsolute' || e.absolute === true)
      addEventListener('deviceorientationabsolute', this.h); addEventListener('deviceorientation', this.h)
    }
    if (this.live) return true
    return new Promise(res => {
      const t0 = performance.now(), iv = setInterval(() => { if (this.live || performance.now() - t0 > wait) { clearInterval(iv); res(this.live) } }, 60)
    })
  }
  read(e, absolute) {
    if (e.alpha == null || e.beta == null) return
    const ios = typeof e.webkitCompassHeading === 'number'
    if (absolute && !ios) this.kind = 'absolute'
    else if (this.kind === 'absolute') return // ignore the drifting relative stream once a true one exists
    else this.kind = ios ? 'ios' : 'relative'
    const R = matmul(rotZ(e.alpha * D2R), matmul(rotX(e.beta * D2R), rotY(e.gamma * D2R)))
    if (this.kind === 'ios') this.fuse(e, R)
    else if (this.kind === 'absolute') { this.offset = this.decl; this.aligned = true }
    const ang = (screen.orientation?.angle ?? window.orientation ?? 0) * D2R
    this.q = quatFromMat(matmul(rotZ(-(this.offset + this.user) * D2R), matmul(R, rotZ(-ang))))
    this.last = performance.now()
  }
  /**
   * iOS gives a smooth gyro frame with an arbitrary north plus a separate, jumpy compass. The compass is only
   * unambiguous while the phone is between flat and upright; past vertical it can flip by 180 degrees. So we
   * learn the offset there and coast on the gyro when the phone points up at the sky.
   */
  fuse(e, R) {
    const acc = e.webkitCompassAccuracy; this.accuracy = acc
    if (e.webkitCompassHeading < 0 || (acc != null && acc < 0)) return
    const f = apply(R, [0, 1, -1]), hz = Math.hypot(f[0], f[1]); if (hz < .5) return
    const steep = e.beta, roll = Math.abs(e.gamma), gyro = Math.atan2(f[0], f[1]) * R2D
    let off = mod(e.webkitCompassHeading + this.decl - gyro, 360)
    const clean = steep > 12 && steep < 82 && roll < 35
    if (!this.aligned) {
      if (clean) { this.offset = off; this.votes = (this.votes ?? 0) + 1; if (this.votes > 3) this.aligned = true }
      else if (this.votes === undefined) this.offset = off
      return
    }
    if (!clean) return
    const d = angDiff(off, this.offset), k = Math.abs(d) > 25 ? .05 : .012 * Math.min(1, 15 / Math.max(acc || 15, 5))
    this.offset = mod(this.offset + d * k, 360)
  }
  get live() { return !!this.q && performance.now() - this.last < 1500 }
}
export { len }
