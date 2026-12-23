import { clamp } from './astro/math.js'

export const store = { get: (k, d) => { try { return JSON.parse(localStorage.getItem('astra.' + k)) ?? d } catch { return d } }, set: (k, v) => { try { localStorage.setItem('astra.' + k, JSON.stringify(v)) } catch {} } }
export const calm = matchMedia('(prefers-reduced-motion: reduce)').matches

/** Shared state. Angles in degrees; quaternions map camera space to local east-north-up. */
export const S = {
  mode: 'free', az: 180, alt: 28, fov: 70, q: null, vel: [0, 0],
  t: Date.now(), rate: 1, live: true,
  loc: store.get('loc', null), show: { lines: true, names: true, milky: true, deep: true, minor: true, horizon: true, grid: false, ecliptic: false, twinkle: true, ...store.get('show', {}) },
  red: false, ar: false, sound: false,
  focus: { t: .5, to: .5, on: 0, want: 0, w: .09, v: 0 }, warp: 0,
  sel: null, hero: null, guide: null, follow: null, fly: null, near: null, journey: null, touched: performance.now(), hud: false
}
if (S.loc && S.loc.rough) S.loc = null
if (!S.loc) { const y = new Date().getFullYear(), tz = -Math.max(new Date(y, 0, 1).getTimezoneOffset(), new Date(y, 6, 1).getTimezoneOffset()), z = Intl.DateTimeFormat().resolvedOptions().timeZone || ''; S.loc = { lat: /Australia|Auckland|Argentina|Sao_Paulo|Johannesburg|Santiago/.test(z) ? -34 : 42, lon: clamp(tz / 4, -179, 179), rough: true } }
