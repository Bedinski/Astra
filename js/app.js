import { D2R, R2D, TAU, clamp, lerp, smooth, mod, angDiff, dot, cross, add, sub, mul, len, norm, sep, sph, apply, transpose, matmul, quatFromMat, matFromQuat, slerp, quatAngle, toLonLat } from './astro/math.js'
import * as E from './astro/ephem.js'
import { Sky } from './gl/sky.js'
import { Models } from './gl/model-draw.js'
import { loadCatalog, TYPES, describeStar } from './catalog.js'
import { railT, lyAt, LAYERS, layerOf, depthColor, depthRGB, dist, shortDist, lightLeft } from './depth.js'
import { Motion } from './sensors.js'
import { Drone } from './sound.js'
import { UI } from './ui.js'
import { S, store, calm } from './state.js'
import { filterFor, init as initSeeing } from './tonight.js'
import { say } from './clock.js'
import { Spring, Speed, project, give, haptic } from './feel.js'

const $ = s => document.querySelector(s)
const glc = $('#gl'), ov = $('#ov'), cx = ov.getContext('2d')
let sky, C, ui, W = 0, H = 0, dpr = 1, quality = 1, frame, ss, solarAt = 0, minorAt = 0, minorDir = null
export const motion = new Motion(), drone = new Drone()

// ---------------------------------------------------------------- time, place and ephemerides
export const jd = () => E.jdOf(S.t)
export function setTime(ms, live = false) { S.coast = 0; S.t = ms; S.live = live; if (live) S.rate = 1; solarAt = 0; minorAt = 0 }
export function setLocation(lat, lon, rough = false, more = S.loc.lat === lat && S.loc.lon === lon ? { name: S.loc.name, manual: S.loc.manual, tz: S.loc.tz } : {}) {
  S.loc = { lat, lon, rough, ...more }; store.set('loc', S.loc); solarAt = minorAt = 0; if (S.only) S.only.at = 0
  motion.decl = E.declination(lat, lon, 2000 + (jd() - 2451545) / 365.25)
}
/** let the sky wheel round to another moment instead of jumping there */
export function glideTo(ms, live = false) {
  if (calm || Math.abs(ms - S.t) > 40 * 864e5) { setTime(ms, live); if (!live) S.rate = 0; return }
  S.coast = 0; S.live = false; S.rate = 0; S.glide = { a: S.t, b: ms, t0: performance.now(), ms: clamp(500 + Math.abs(ms - S.t) / 3e4, 600, 1800), live }
}
/** Show only what bare eyes or a small telescope would really pick up. kind: 'eye', 'scope' or null for everything. */
export function only(kind, ms, live = true) {
  const b = $('#only'); if (!kind) { S.only = null; sky.only(null); b.hidden = true; return }
  if (S.focus.want) focusDepth(S.focus.to, false)
  if (!live) glideTo(ms); S.only = filterFor(kind, ms); sky.only(S.only.ids); b.hidden = false; b.firstElementChild.textContent = kind === 'eye' ? 'By eye' : 'Small telescope'
  if (S.mode !== 'motion' && S.only.first) { S.resume = false; flyTo(S.only.first, 70); letGo(S.only.first, 1700) }
}
/** stop tracking something after a while, unless the view has moved on to something else by then */
export const letGo = (o, ms) => setTimeout(() => { if (S.follow === o && !S.sel) S.follow = null }, ms)
/** going to something the filter hides would land on an empty patch, so bring the whole sky back first */
const reveal = o => { if (S.only && o.id && o.star === undefined && !S.only.ids.has(o)) { only(null); toast('Showing the whole sky again.') } }
export const saveShow = () => store.set('show', S.show)
export const enuOf = dir => apply(frame.toENU, dir)
export const altAz = dir => { const e = enuOf(dir), [a, h] = [mod(Math.atan2(e[0], e[1]) * R2D, 360), Math.asin(clamp(e[2], -1, 1)) * R2D]; return { az: a, alt: h } }
export const ephem = () => ss

function updateSolar(now) {
  frame = E.observerFrame(jd(), S.loc.lat, S.loc.lon)
  if (now - solarAt > (S.live ? 1000 : 0) || !ss) {
    solarAt = now; ss = E.solarSystem(jd(), frame.pos)
    for (const k in ss) { const o = C.byId.get(k); if (!o) continue; o.dir = ss[k].dir; o.ly = ss[k].dist / E.LY_AU; o.t = railT(o.ly); o.mag = ss[k].mag; o.eph = ss[k] }
    ss.moons = E.galilean(jd(), ss.jupiter)
    ;['io', 'europa', 'ganymede', 'callisto'].forEach((k, i) => { const o = C.byId.get(k), p = add(ss.jupiter.pos, ss.moons[i]); o.dir = norm(p); o.ly = len(p) / E.LY_AU; o.t = railT(o.ly); o.mag = [5, 5.3, 4.6, 5.7][i] })
  }
  if (S.only && !S.glide && Math.abs(S.t - S.only.at) > 5 * 6e4) { S.only = filterFor(S.only.kind, S.t); sky.only(S.only.ids) }
  if (now - minorAt > (S.live ? 4000 : 120) || !minorDir) { minorAt = now; updateMinor() }
}
function updateMinor() {
  const n = C.minor.length, j = jd(), tt = j + E.deltaT(j), on = S.focus.on
  minorDir ??= { dir: new Float32Array(n * 3), md: new Float32Array(n * 2), col: new Uint8Array(n * 4), t: new Float32Array(n) }
  C.minor.forEach((o, i) => {
    const r = E.minorBody(o, tt, ss.earthHelio); o.dir = r.dir; o.ly = r.dist / E.LY_AU; o.mag = r.mag; o.helio = r.helio; o.t = railT(o.ly)
    minorDir.dir.set(r.dir, i * 3)
    const base = o.prio >= 5 ? 4.7 : lerp(9.5, 5.0, smooth(0, 1, on)); minorDir.md[i * 2] = Math.min(base, r.mag); minorDir.md[i * 2 + 1] = 1; minorDir.t[i] = o.t
    minorDir.col.set(o.comet ? [130, 255, 214, 255] : o.type === 'interstellar' ? [255, 140, 200, 255] : o.type === 'tno' || o.type === 'dwarf' ? [255, 200, 170, 255] : [255, 214, 150, 255], i * 4)
  })
  sky.setMinor(minorDir)
}
/** faint paths of the planets, shown while the solar system layer is in focus */
function buildOrbits() {
  const j = jd(), segs = [], P = { mercury: 88, venus: 225, mars: 687, jupiter: 4333, saturn: 10759, uranus: 30687, neptune: 60190 }
  for (const p in P) { let a = null; for (let i = 0; i <= 120; i++) { const d = norm(sub(E.helio(p, j + i / 120 * P[p]), ss.earthHelio)); if (a && sep(a, d) < 30) segs.push({ a, b: d, kind: 1, id: 0, alpha: .5 }); a = d } }
  sky.setLines('orbits', segs); buildOrbits.at = S.t
}

// ---------------------------------------------------------------- camera
const camQuat = (az, alt) => { const a = az * D2R, h = alt * D2R, f = [Math.sin(a) * Math.cos(h), Math.cos(a) * Math.cos(h), Math.sin(h)], r = [Math.cos(a), -Math.sin(a), 0], u = cross(r, f); return quatFromMat([[r[0], u[0], -f[0]], [r[1], u[1], -f[1]], [r[2], u[2], -f[2]]]) }
let cam // camera->ENU rows
export const viewENU = () => [-cam[0][2], -cam[1][2], -cam[2][2]]
const syncFree = () => { const v = viewENU(); S.az = mod(Math.atan2(v[0], v[1]) * R2D, 360); S.alt = clamp(Math.asin(clamp(v[2], -1, 1)) * R2D, -89, 89) }

export async function followPhone(silent) {
  const ok = await motion.start()
  if (!ok) { if (!silent) toast(Motion.supported() ? 'Astra cannot feel your phone move. Allow motion access in your browser settings, then reload.' : 'This device has no motion sensors, so drag to look around.'); return false }
  setLocation(S.loc.lat, S.loc.lon, S.loc.rough)
  S.resume = false; S.mode = 'motion'; stayAwake(); S.fly = S.follow = null; S.vel = [0, 0]; ui.motion()
  if (motion.kind === 'ios' && !motion.aligned) setTimeout(() => { if (!motion.aligned && S.mode === 'motion') toast('Hold your phone upright for a moment so the compass can settle.') }, 1800)
  if (motion.kind === 'relative' && !motion.told) toast('This phone has no compass, so north is a guess.', { label: 'Line it up', fn: () => ui.align() }); motion.told = true
  return true
}
export function freeLook() { if (S.mode === 'free') return; syncFree(); S.mode = 'free'; stayAwake(); ui.motion() }
/** Nobody touches the screen while holding a phone up to the sky, so ask it not to go dark. */
let lock = null
async function stayAwake() {
  const want = () => S.mode === 'motion' && !document.hidden
  if (!want()) { lock?.release().catch(() => {}); lock = null; return } if (lock && !lock.released) return
  try { const l = await navigator.wakeLock?.request('screen'); if (want()) lock = l; else l?.release() } catch { /* not allowed on low battery */ }
}
export function flyTo(o, fov, ms = 1500) {
  if (S.mode === 'motion') freeLook()
  S.vel = [0, 0]; S.fly = { o, t0: performance.now(), ms: calm ? 1 : ms, q0: S.q, f0: S.fov, f1: fov ?? S.fov }; S.follow = o
}
export function setFov(f) { S.fov = clamp(f, .25, 105) }
const limMag = () => S.only?.kind === 'eye' ? S.only.lim - 1.3 : 6.4 + 3.1 * smooth(0, 1, Math.log(75 / Math.max(S.fov, 2)) / Math.log(30))

function updateCamera(dt, now) {
  let target
  if (S.fly) {
    const f = S.fly, k = clamp((now - f.t0) / f.ms), e = k < .5 ? 4 * k ** 3 : 1 - (-2 * k + 2) ** 3 / 2, a = altAz(f.o.dir)
    S.q = slerp(f.q0, camQuat(a.az, a.alt), e); const mid = Math.max(f.f0, f.f1, Math.min(75, quatAngle(f.q0, camQuat(a.az, a.alt)) * .9))
    S.fov = Math.exp(lerp(Math.log(f.f0), Math.log(f.f1), e) + (Math.log(mid) - lerp(Math.log(f.f0), Math.log(f.f1), .5)) * Math.sin(Math.PI * e) * .8)
    if (k >= 1) { S.fly = null; S.az = a.az; S.alt = a.alt }
    cam = matFromQuat(S.q); return
  }
  if (S.mode === 'motion' && motion.q) {
    target = motion.q; const a = S.q ? quatAngle(S.q, target) : 0
    S.q = S.q ? slerp(S.q, target, 1 - Math.exp(-dt * lerp(5, 32, smooth(.12, 3.5, a)) * clamp(S.fov / 45, .3, 1))) : target
  } else {
    if (S.follow && !drag.on) { const a = altAz(S.follow.dir); S.az = a.az; S.alt = a.alt }
    else if (!drag.on && (Math.abs(S.vel[0]) + Math.abs(S.vel[1])) > .02) { S.az += S.vel[0] * dt; S.alt += S.vel[1] * dt; if (Math.abs(S.alt) > 88) { S.alt = clamp(S.alt, -89.5, 89.5); S.vel[1] *= .8 } const d = Math.exp(-dt * 2.7); S.vel = [S.vel[0] * d, S.vel[1] * d] }
    if (!S.ready) S.az += dt * 1.1
    target = camQuat(S.az, S.alt); S.q = S.q && !drag.on ? slerp(S.q, target, 1 - Math.exp(-dt * 14)) : target
  }
  cam = matFromQuat(S.q)
}

// ---------------------------------------------------------------- depth focus
export function focusDepth(t, on = true) { const f = S.focus; if (on && S.only) only(null); f.to = clamp(t); if (!f.on && !f.want) f.t = f.to; f.want = on ? 1 : 0; minorAt = 0; drone.depth(on ? f.to : .5); ui.rail() }
function updateFocus(dt) {
  const f = S.focus, old = f.t
  f.t += (f.to - f.t) * (1 - Math.exp(-dt * 7)); f.on += (f.want - f.on) * (1 - Math.exp(-dt * 6)); if (f.on < .002) f.on = 0
  // Moving through depth carries the camera forward through the real star field, then it settles back home.
  const v = (f.t - old) / Math.max(dt, .001); S.warp += (clamp(v, -2, 2) * f.on - S.warp) * (1 - Math.exp(-dt * (Math.abs(v) > .02 ? 9 : 3)))
  if (Math.abs(S.warp) < 1e-4) S.warp = 0
}

// ---------------------------------------------------------------- what gets drawn as a solid body
const PX = { sun: 46, moon: 42, venus: 15, jupiter: 23, saturn: 18, mars: 14, mercury: 10, uranus: 10, neptune: 10, pluto: 6 }
const Z = [0, 0, 1]
export const axesOf = (k, b) => {
  if (k === 'moon') { const z = sph(269.99, 66.54), x = norm(sub(mul(b.dir, -1), mul(z, -dot(b.dir, z)))); return [x, cross(z, x), z] }
  const n = norm(cross(Z, b.pole)), m = cross(b.pole, n), w = b.spin * D2R, x = add(mul(n, Math.cos(w)), mul(m, Math.sin(w))); return [x, cross(b.pole, x), b.pole]
}
function bodies() {
  const out = [], ppr = H / (2 * Math.tan(S.fov * D2R / 2)), AU = E.AU_KM
  const eye = S.only?.kind === 'eye'
  const put = (k, minPx) => {
    if (S.only && k !== 'sun' && !S.only.ids.has(C.byId.get(k))) return; if (eye && k !== 'sun' && k !== 'moon') { minPx = Math.max(5, minPx * .45) }
    const b = ss[k], size = Math.asin(b.r / (b.dist * AU)), o = C.byId.get(k), big = size * ppr * 2
    out.push({ dir: b.dir, model: o.look, size, minPx, sun: k === 'sun' ? null : norm(mul(b.helio, -1)), axes: k === 'sun' ? null : axesOf(k, b), t: o.t, dist: b.dist, fit: k === 'sun' ? .413 : k === 'saturn' ? .42 : k === 'uranus' ? .46 : .82, gain: k === 'sun' ? 1 : lerp(k === 'moon' ? 1.15 : k === 'venus' ? 3 : { uranus: 1.05, neptune: 1, pluto: .9 }[k] ?? 1.9, 1, smooth(minPx, minPx * 5, big)), earthshine: k === 'moon' ? .035 * (1 - b.phase) : 0 })
  }
  for (const k in PX) put(k, PX[k])
  const js = Math.asin(ss.jupiter.r / (ss.jupiter.dist * AU)) * ppr * 2, ex = Math.max(1, PX.jupiter / js)
  if (ex < 9 && !eye && (!S.only || S.only.ids.has(C.byId.get('jupiter')))) ['io', 'europa', 'ganymede', 'callisto'].forEach((k, i) => {
    const p = add(ss.jupiter.pos, mul(ss.moons[i], ex)), d = len(p), o = C.byId.get(k), dir = norm(p); o.shown = dir
    out.push({ dir, model: o.look, size: [1821, 1561, 2634, 2410][i] / (d * AU), minPx: 3.4, sun: norm(mul(ss.jupiter.helio, -1)), t: o.t, dist: d, fit: .82, gain: 1.6 })
  })
  if (!S.only) C.minor.filter(o => (o.comet && o.mag < 11.5 && len(o.helio) < 4) || (o.prio >= 5 && S.fov < 30)).sort((a, b) => a.mag - b.mag).slice(0, 7).forEach(o => out.push({ dir: o.dir, model: o.look, size: 0, minPx: o.comet ? 60 : 16, sun: norm(mul(o.helio, -1)), t: o.t, dist: o.ly * E.LY_AU, fit: .82, gain: 1 }))
  return out.sort((a, b) => b.dist - a.dist)
}

// ---------------------------------------------------------------- labels and pointing
const project2d = dir => { const v = V, c0 = dot(v[0], dir), c1 = dot(v[1], dir), c2 = dot(v[2], dir); if (c2 > -.02) return null; const k = H / 2 / Math.tan(S.fov * D2R / 2); return [W / 2 + c0 / -c2 * k, H / 2 - c1 / -c2 * k] }
let V, c2w // world->camera rows, camera->world rows
const fades = new Map()
let activeCon = -1, conAt = 0

function eligible(o, thr, lim) {
  if (S.only) { if (o.type === 'constellation') return -99; if (!S.only.ids.has(o) && !(S.only.kind === 'eye' && o.star !== undefined && o.mag < S.only.lim - .4 && o.mag < 2.6)) return -99; return Math.max(o.prio, 7) + (S.only.ids.has(o) ? 4 : 0) - thr }
  if (o.type === 'planetmoon' && !(S.fov < 9)) return -99
  const f = S.focus, w = Math.exp(-(((o.t - f.t) / (f.w * 1.15)) ** 2)); let p = o.prio + f.on * (w * 7.5 - (1 - w) * 12)
  if (o.type === 'constellation') p = -99; if (o.lyKnown === false) p -= f.on * 20
  if (o.mag !== undefined && o.prio < 5 && o.mag > lim + 4 + f.on * 8) p -= 6
  if (!S.show.deep && !o.star && o.type in { galaxy: 1, nebula: 1, cluster: 1, globular: 1, planetary: 1, remnant: 1, dark: 1, reflection: 1, galaxygroup: 1, blackhole: 1, quasar: 1, neutron: 1, supernova: 1 }) p = -99
  if (!S.show.minor && o.o) p = -99
  return p - thr
}
/** Names are painted once at full device resolution, with a soft dark halo, then stamped: crisp, and cheap on a phone. */
const plates = new Map()
function plate(text, size, weight, color, track = 0) {
  const key = `${text}|${size}|${weight}|${color}`; let p = plates.get(key); if (p) return p
  if (plates.size > 420) for (const k of [...plates.keys()].slice(0, 140)) plates.delete(k)
  const c = document.createElement('canvas'), g = c.getContext('2d'), font = `${weight} ${size}px Figtree, system-ui, sans-serif`, pad = 9, set = () => { g.setTransform(dpr, 0, 0, dpr, 0, 0); g.font = font; if (track) g.letterSpacing = `${track}px`; g.textBaseline = 'middle'; g.lineJoin = 'round' }
  set(); const w = g.measureText(text).width, h = size * 1.3; c.width = Math.ceil((w + pad * 2) * dpr); c.height = Math.ceil((h + pad * 2) * dpr); set()
  const x = pad, y = pad + h / 2; g.shadowColor = 'rgba(3,5,12,.95)'; g.shadowBlur = 7 * dpr; g.strokeStyle = 'rgba(3,5,12,.55)'; g.lineWidth = 3; g.strokeText(text, x, y); g.shadowBlur = 3 * dpr; g.strokeText(text, x, y); g.shadowColor = 'transparent'; g.fillStyle = color; g.fillText(text, x, y)
  p = { c, w, h, pad }; if (fontsIn) plates.set(key, p); return p
}
let fontsIn = false
const stamp = (p, x, y, a) => { cx.globalAlpha = a; cx.drawImage(p.c, Math.round((x - p.pad) * dpr) / dpr, Math.round((y - p.h / 2 - p.pad) * dpr) / dpr, p.c.width / dpr, p.c.height / dpr) }
/** near-white, with just enough of the depth colour left to read distance at a glance */
const inkFor = (t, main) => S.red ? (main ? '#ff5a44' : '#d8432f') : `rgb(${depthRGB(t).map(v => Math.round(lerp(v, 255, main ? .62 : .5))).join(',')})`
/** how far a name must stand off so it never sits on the thing it names, or on the ring */
const standOff = (o, near) => { const k = H / 2 / Math.tan(S.fov * D2R / 2), r = PX[o.id] ? PX[o.id] / 2 : o.mp ? Math.max(o.sz * k, o.mp / 2) * .62 : o.prio >= 7 ? 6 : 3; return Math.max(Math.min(r, 60) + 8, near ? 32 : 0) }
function overlay(now, dt) {
  cx.setTransform(dpr, 0, 0, dpr, 0, 0); cx.clearRect(0, 0, W, H)
  const hk = S.hero?.k ?? 0; if (!S.ready || hk > .5) return
  S.dim = lerp(S.dim ?? 1, S.reading ? .12 : 1, 1 - Math.exp(-dt * 8)); const vis = (1 - hk * 2) * S.dim; cx.globalAlpha = vis; const col = (t, a) => S.red ? `rgba(230,60,40,${a})` : depthColor(t, a)
  const lim = limMag(), thr = lerp(-1.5, 6.6, smooth(4, 72, S.fov)), fwd = mul(c2w.map(r => r[2]), -1), cosR = Math.cos(Math.min(89, S.fov * .5 * Math.hypot(1, W / H) + 4) * D2R)
  cx.textBaseline = 'middle'
  const cons = []
  if (S.show.lines && now - conAt > 160) { conAt = now; let b = 14, id = -1; C.cons.forEach((c, i) => { if (dot(c.dir, fwd) < .7) return; for (const p of c.pts) { const s = sep(p, fwd); if (s < b) { b = s; id = i } } }); activeCon = id }
  if (S.show.lines && S.show.names && S.focus.on < .5) for (let i = 0; i < C.cons.length; i++) {
    const c = C.cons[i]; if (!c.lines.length || dot(c.dir, fwd) < .3) continue; const p = project2d(c.dir); if (!p || p[1] > H - 180 || p[1] < 76) continue
    const on = i === activeCon; if (!on && c.rank > 2 && S.fov > 60) continue
    const q = plate(c.name, on ? 17 : 15, on ? 650 : 550, S.red ? '#c23c2a' : on ? '#ffe9c2' : '#b9c9ec', 1.6); cons.push([q, p[0] - q.w / 2, p[1], on])
  }
  // compass points
  if (S.show.horizon) ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'].forEach((n, i) => {
    const a = i * 45 * D2R, p = project2d(apply(transpose(frame.toENU), [Math.sin(a), Math.cos(a), -.012])); if (!p) return
    const q = plate(n, i % 2 ? 14 : 19, 700, S.red ? '#ff5a44' : '#fffaf0'); stamp(q, p[0] - q.w / 2, p[1] + 16, (i % 2 ? .7 : 1) * vis)
  })
  // objects: collect, sort by importance, place without overlaps
  const cand = [], discs = []; let best = null, bs = 58
  for (const o of C.list) {
    const d = dot(o.shown ?? o.dir, fwd); if (d < cosR) continue
    const e = o === S.guide || o === S.follow ? 50 : eligible(o, thr, lim); if (e < -2.2) continue
    const p = project2d(o.shown ?? o.dir); if (!p || p[0] < -20 || p[0] > W + 20 || p[1] < 0 || p[1] > H) continue
    const r = Math.hypot(p[0] - W / 2, p[1] - H / 2) - Math.min(20, e * 2.2) - (o === S.near ? 12 : 0); if (r < bs) { bs = r; best = o }
    if (PX[o.id]) { const r = PX[o.id] / 2; discs.push([p[0] - r, p[1] - r, p[0] + r, p[1] + r]) }
    if (e > 0) cand.push([e, o, p])
  }
  if (best !== S.near) { S.near = best; ui.chip(S.guide ? null : best); if (best && S.mode === 'motion' && best.prio > 6) haptic('tick') }
  cand.sort((a, b) => b[0] - a[0])
  cx.globalAlpha = vis; const boxes = [[W - 62, H * .18, W, H * .79], ...(S.near ? [[ret[0] - 22, ret[1] - 22, ret[0] + 22, ret[1] + 22]] : []), [0, 0, W, 60], [0, H - 96, W, H], ...(S.guide ? [[W / 2 - 78, H / 2 - 78, W / 2 + 78, H / 2 + 78]] : []), ...((S.near || S.guide) && !S.quiet ? [ui.chipBox()] : []), ...ui.markBox(), ...(S.only ? [[0, 60, 190, 118]] : []), ...discs], live = new Set(), max = (W > 700 ? 60 : 30) * (S.focus.on > .5 ? .45 : 1)
  if (S.show.names) for (const [, o, p] of cand) {
    if (live.size > max) break
    const main = o.prio >= 7, two = S.focus.on > .5 && o.ly, q = plate(o.name, main ? 17 : 15, main ? 650 : 550, inkFor(o.t, main)), old = fades.get(o), gap = standOff(o, o === S.near && bs < 40)
    // to the right if there is room, otherwise to the left; keep the side it already has
    let side = 0; for (const d of old?.side < 0 ? [-1, 1] : [1, -1]) { const x = d > 0 ? p[0] + gap : p[0] - gap - q.w, b = [x - 7, p[1] - 13, x + q.w + 7, p[1] + (two ? 29 : 13)]; if (b[0] < 0 || b[2] > W || boxes.some(c => b[0] < c[2] && b[2] > c[0] && b[1] < c[3] && b[3] > c[1])) continue; side = d; boxes.push(b); break }
    if (!side) continue
    live.add(o); if (old) { if (old.side !== side) { old.side = side; old.a = 0; old.gap = gap } old.to = gap } else fades.set(o, { a: 0, side, gap, to: gap })
  }
  for (const [q, x, y, on] of cons) { const b = [x - 4, y - 11, x + q.w + 4, y + 11]; if (!boxes.some(c => b[0] < c[2] && b[2] > c[0] && b[1] < c[3] && b[3] > c[1])) stamp(q, x, y, (on ? .95 : .62) * vis) }
  for (const [o, f] of fades) {
    f.a += ((live.has(o) ? 1 : 0) - f.a) * (1 - Math.exp(-dt * 9)); if (f.a < .02 && !live.has(o)) { fades.delete(o); continue }
    f.gap += (f.to - f.gap) * (1 - Math.exp(-dt * 12)); const p = project2d(o.shown ?? o.dir); if (!p) continue
    const main = o.prio >= 7, below = atmos() && enuOf(o.dir)[2] < 0 ? .66 : 1, al = f.a * below * vis, q = plate(o.name, main ? 17 : 15, main ? 650 : 550, inkFor(o.t, main)), x = f.side > 0 ? p[0] + f.gap : p[0] - f.gap - q.w
    stamp(q, x, p[1], al); f.box = [x - 6, p[1] - 14, x + q.w + 6, p[1] + 14]
    if (S.focus.on > .5 && o.ly) { const d = plate(shortDist(o.ly), 13.5, 500, S.red ? '#c23c2a' : '#d5dbea'); stamp(d, f.side > 0 ? x : x + q.w - d.w, p[1] + 18, al * S.focus.on) }
  }
  cx.globalAlpha = 1
  // reticle: a ring that leans towards whatever you are looking at
  const tp = best && project2d(best.shown ?? best.dir), goal = tp && bs < 40 && !S.guide ? tp : [W / 2, H / 2], k = 1 - Math.exp(-dt * 10); ret[0] += (goal[0] - ret[0]) * k; ret[1] += (goal[1] - ret[1]) * k; ret[2] += ((tp ? 24 : 15) - ret[2]) * k
  cx.lineWidth = 1.5; cx.strokeStyle = best ? col(best.t, .95 * vis) : `rgba(244,239,228,${.5 * vis})`
  for (let i = 0; i < 4; i++) { cx.beginPath(); cx.arc(ret[0], ret[1], ret[2], i * TAU / 4 + .32 + TAU / 8, (i + 1) * TAU / 4 - .32 + TAU / 8); cx.stroke() }
  // a touch answers at once with a ring that closes on what you chose
  if (S.pulse) { const u = (now - S.pulse.t0) / 420, p = u < 1 && project2d(S.pulse.o.dir); if (!p) S.pulse = null; else { const e = 1 - (1 - u) ** 3; cx.beginPath(); cx.arc(p[0], p[1], 46 - 24 * e, 0, TAU); cx.globalAlpha = (1 - u) * .9; cx.lineWidth = 2; cx.strokeStyle = col(S.pulse.o.t ?? .4, 1); cx.stroke(); cx.globalAlpha = 1 } }
  if (S.guide) drawGuide(now)
}
const ret = [0, 0, 15], atmos = () => S.show.horizon && !S.ar
function drawGuide(now) {
  const o = S.guide, v = apply(V, o.dir), s = Math.acos(clamp(-v[2], -1, 1)) * R2D, a = Math.atan2(v[1], v[0]), x = W / 2, y = H / 2, c = depthColor(o.t)
  if (s < Math.min(5, S.fov * .09)) {
    if (!o.found) { o.found = now; haptic('found'); drone.found(o.t); ui.guide(o.name, 'There it is') }
    const k = (now - o.found) / 1100; if (k < 1) { cx.beginPath(); cx.arc(x, y, 24 + k * 70, 0, TAU); cx.strokeStyle = c; cx.globalAlpha = 1 - k; cx.lineWidth = 2; cx.stroke(); cx.globalAlpha = 1 }
    if (now - o.found > 2600) { o.found = 0; S.guide = null; ui.guide(null) }
    return
  }
  o.found = 0
  const h = v[0] > 0 ? 'right' : 'left', yv = v[1], big = Math.abs(v[0]) > Math.abs(v[1]) * .45 || v[2] > 0, up = yv > .12 ? 'up' : yv < -.12 ? 'down' : ''
  ui.guide(o.name, `${big ? `Turn ${h}` : ''}${big && up ? ' and ' : ''}${up ? (big ? up : `Tilt ${up}`) : ''}, ${Math.round(s)}°`)
  const R = 52 + 5 * Math.sin(now / 260); cx.save(); cx.translate(x + Math.cos(a) * R, y - Math.sin(a) * R); cx.rotate(-a); cx.fillStyle = c; cx.beginPath(); cx.moveTo(15, 0); cx.lineTo(-7, -10); cx.lineTo(-3, 0); cx.lineTo(-7, 10); cx.closePath(); cx.fill(); cx.restore()
}

/** Nearest thing to a tap: labelled objects first, then any of the 83,000 stars. */
function pick(x, y) {
  const lim = limMag(), thr = lerp(-1.5, 6.6, smooth(4, 72, S.fov)); let best = null, bs = 34
  for (const o of C.list) {
    if (o.type === 'constellation') continue; const e = eligible(o, thr, lim); if (e < -4.5) continue; const p = project2d(o.shown ?? o.dir); if (!p) continue
    const fb = fades.get(o)?.box, lab = fb && x > fb[0] && x < fb[2] && y > fb[1] && y < fb[3], r = lab ? 4 : Math.hypot(p[0] - x, p[1] - y) - Math.min(8, Math.max(0, e)); if (r < bs) { bs = r; best = o }
  }
  if (best) return best
  const st = C.stars, n = sky.countTo(lim + .6), k = Math.tan(S.fov * D2R / 2) / (H / 2), ray = norm(apply(c2w, [(x - W / 2) * k, (H / 2 - y) * k, -1])); let bi = -1, bd = Math.cos(Math.atan(26 * k))
  for (let i = 0; i < n; i++) { const d = st.dir[i * 3] * ray[0] + st.dir[i * 3 + 1] * ray[1] + st.dir[i * 3 + 2] * ray[2]; if (d > bd) { bd = d; bi = i } }
  if (bi < 0) return null
  return C.byId.get(`s${bi}`) ?? { id: `s${bi}`, star: bi, name: st.hip[bi] ? `HIP ${st.hip[bi]}` : 'Faint star', alt: [], type: 'star', dir: C.starDir(bi), ly: st.ly[bi], t: st.t[bi], mag: st.mag[bi], con: st.con[bi], prio: 0, facts: {} }
}
export const starInfo = o => { const r = o.names ?? C.named.get(o.star), M = r ? r[7] : o.ly ? o.mag - 5 * Math.log10(o.ly / 32.616) : null; return describeStar(C.stars.ci[o.star], r?.[4] || 'OBAFGKMWCSRND'[C.stars.sp[o.star]] || '', M) }
export const lookOf = o => o.look ?? (o.star !== undefined ? starInfo(o).look : null)

// ---------------------------------------------------------------- opening things up close
export function open(o, opt = {}) {
  reveal(o); ui.recent(o)
  if (S.mode === 'motion') S.resume = true // go back to following the phone afterwards
  if (o.type === 'constellation') { S.sel = null; flyTo(o, 55); ui.detail(o); return }
  S.guide = null; ui.guide(null); S.sel = o; S.touched = performance.now()
  if (S.ready && !opt.stay) flyTo(o, Math.min(S.fov, 32), opt.ms ?? 1300)
  const look = lookOf(o), b = o.eph
  S.hero = { o, model: look, k: S.hero?.k > .5 ? .35 : 0, want: 1, yaw: 0, pitch: 0, vy: .05, t0: performance.now(), fx: 0, fy: 0, res: .92, steps: 44 }
  if (o.id === 'moon' && b) { const right = norm(cross(c2w.map(r => r[1]), mul(b.dir, -1))), zv = mul(b.dir, -1), up = cross(zv, right), s = norm(mul(b.helio, -1)); S.hero.light = [dot(s, right), dot(s, up), dot(s, zv)]; S.hero.base = axesOf('moon', b).map(a => [dot(a, right), dot(a, up), dot(a, zv)]); S.hero.gain = lerp(1, .74, b.phase); S.hero.vy = 0; S.hero.face = 1 }
  if (S.focus.want || opt.depth) focusDepth(o.t)
  ui.detail(o)
}
export function close() { if (S.hero) S.hero.want = 0; if (S.journey) focusDepth(S.focus.to, false); S.sel = null; S.journey = null; S.follow = null; if (S.resume) followPhone(true) }
export function guideTo(o) { reveal(o); S.guide = o; if (S.mode !== 'motion') { S.guide = null; flyTo(o, Math.min(S.fov, 40)) } }

function heroFrame(dt, now) {
  const h = S.hero; if (!h) return null
  h.k += (h.want - h.k) * (1 - Math.exp(-dt * (h.want ? 4.2 : 7))); if (!h.want && h.k < .02) { S.hero = null; document.body.classList.remove('deep'); return null }
  if (!drag.hero || drag.pinching) {
    h.yaw += h.vy * dt; h.vy += ((h.face ? 0 : .05) - h.vy) * (1 - Math.exp(-dt * 1.5)); h.vp ??= 0; h.pitch += h.vp * dt; h.vp *= Math.exp(-dt * 3)
    if (Math.abs(h.pitch) > 1.3) { h.vp *= Math.exp(-dt * 12); h.pitch += (Math.sign(h.pitch) * 1.3 - h.pitch) * (1 - Math.exp(-dt * 9)) }
  }
  if (h.zoomTo !== undefined && !drag.pinching && !drag.thumb) { h.zoom = (h.zoom ?? 1) + (h.zoomTo - (h.zoom ?? 1)) * (1 - Math.exp(-dt * 10)); if (Math.abs(h.zoom - h.zoomTo) < .002) h.zoomTo = undefined }
  document.body.classList.toggle('deep', h.want > 0)
  const p = project2d(h.o.dir); if (p) { h.fx = p[0] / W * 2 - 1; h.fy = 1 - p[1] / H * 2 }
  const land = W > H, sh = ui.sheetHeight() / H, side = Math.min(W * .52, 480) / W
  h.cx = land ? -side : 0; h.cy = land ? 0 : clamp(sh, 0, .7) + .01; h.size = land ? Math.min(.98, W * (1 - side) / H * 1.06) : Math.min((1 - clamp(sh, 0, .7)) * 1.06, W / H * 1.06)
  h.size *= h.zoom ?? 1; h.time = (now - h.t0) / 1000 + 20
  return h
}

// ---------------------------------------------------------------- touch
// The sky is a thing you hold: the point under your finger stays under it, a moving sky can be caught, and a throw keeps going.
const ptr = new Map(), drag = { on: false, hero: false, moved: 0, d: 0, grip: null, last: null, speed: new Speed(), turn: new Speed(), pinch: new Speed() }
const RISE = 230 // how long a tap waits to see whether a second one follows
const FOV = [Math.log(.25), Math.log(105)], logFov = f => Math.log(clamp(f, .25, 105)), lens = { s: new Spring(0, .38), on: false, x: 0, y: 0, grip: null }
/** direction (east, north, up) seen at a point on the screen */
const under = (x, y) => { const k = Math.tan(S.fov * D2R / 2) / (H / 2); return norm(apply(cam, [(x - W / 2) * k, (H / 2 - y) * k, -1])) }
/** turn the level camera so that direction g appears at x, y */
function pin(g, x, y) {
  const k = Math.tan(S.fov * D2R / 2) / (H / 2), r = norm([(x - W / 2) * k, (H / 2 - y) * k, -1]), n = Math.hypot(r[1], r[2])
  const alt = Math.asin(clamp(g[2] / n, -1, 1)) - Math.atan2(r[1], -r[2]); S.alt = clamp(alt * R2D, -89.5, 89.5)
  const h = S.alt * D2R; S.az = mod((Math.atan2(g[0], g[1]) - Math.atan2(r[0], -r[2] * Math.cos(h) - r[1] * Math.sin(h))) * R2D, 360)
}
const level = () => S.mode !== 'motion' && !S.follow && !S.fly
/** ease the zoom towards a field of view, keeping whatever is at x, y where it is */
export function zoomTo(f, x = W / 2, y = H / 2, v = 0) {
  S.fly = null; if (!lens.on) { lens.s.set(Math.log(S.fov)); lens.on = true } S.vel = [0, 0]
  lens.x = x; lens.y = y; lens.grip = level() ? under(x, y) : null; lens.s.go(logFov(f), v || undefined)
}
function lensFrame(dt) {
  if (S.fly || drag.pinching || drag.thumb) { lens.on = false; return } if (!lens.on) return
  S.fov = Math.exp(lens.s.step(dt)); if (lens.grip && level() && !drag.on) pin(lens.grip, lens.x, lens.y); if (lens.s.rest(.0008)) { S.fov = Math.exp(lens.s.x); lens.on = false }
}
/** while fingers are down the zoom may be pushed a little past its ends; it springs back on release */
const pushFov = l => { S.fov = Math.exp(give(l, FOV[0], FOV[1], .2)) }
const settleFov = v => zoomTo(Math.exp(clamp(Math.log(S.fov) + project(v, .99), ...FOV)), drag.mx, drag.my, clamp(v, -6, 6))
const mid = () => { const a = [...ptr.values()]; return [(a[0][0] + a[1][0]) / 2, (a[0][1] + a[1][1]) / 2, Math.hypot(a[0][0] - a[1][0], a[0][1] - a[1][1])] }
const grip = (x, y) => { drag.grip = under(x, y) }
const heroZoom = z => { const h = S.hero; if (h) h.zoom = give(z, 1, 2.6, .6) }

let tapT = 0, tap1 = null
/** a finger on the sky, or one handed over by a control it only brushed */
export function touchSky(e) {
  if (!S.ready) return; glc.setPointerCapture(e.pointerId); ptr.set(e.pointerId, [e.clientX, e.clientY]); S.sweep = false; const now = e.timeStamp, hero = !!(S.hero && S.hero.want)
  if (ptr.size === 1) {
    // catch the sky if it is moving; that touch is a stop, not a tap
    const caught = !hero && (Math.hypot(...S.vel) > S.fov * .06 || (S.fly && !S.sel) || lens.on); S.vel = [0, 0]; lens.on = false; if (S.fly && !S.sel) { S.fly = null; syncFree(); S.follow = null }
    const twice = tap1 && now - tap1.t < 320 && Math.hypot(e.clientX - tap1.x, e.clientY - tap1.y) < 44
    if (twice) { clearTimeout(tapT); tapT = 0 }
    Object.assign(drag, { moved: 0, x0: e.clientX, y0: e.clientY, mx: e.clientX, my: e.clientY, hero, caught: caught && !twice, thumb: twice ? { y: e.clientY, l: Math.log(S.fov), z: S.hero?.zoom ?? 1, live: false } : null }); tap1 = null; drag.speed.clear().add(e.clientX, e.clientY, now); drag.turn.clear(); drag.pinch.clear()
    if (drag.thumb && !hero && level()) grip(e.clientX, e.clientY)
  } else if (ptr.size === 2) { const [x, y, d] = mid(); Object.assign(drag, { d, l: Math.log(S.fov), z: S.hero?.zoom ?? 1, mx: x, my: y, pinching: true, moved: 99, thumb: null }); drag.pinch.clear(); if (!hero) { S.fly = null; if (level()) grip(x, y) } }
}
glc.addEventListener('pointerdown', touchSky)
glc.addEventListener('pointermove', e => {
  if (!ptr.has(e.pointerId)) { hover(e); return }
  const p = ptr.get(e.pointerId), x = e.clientX, y = e.clientY, dx = x - p[0], dy = y - p[1]; ptr.set(e.pointerId, [x, y])
  if (drag.pinching) {
    if (ptr.size < 2) return; const [mx, my, d] = mid(), g = Math.log(drag.d / Math.max(d, 8)); drag.mx = mx; drag.my = my
    if (drag.hero) return heroZoom(drag.z * Math.exp(-g)); const l = drag.l + g; pushFov(l); drag.pinch.add(l, 0, e.timeStamp); if (level()) pin(drag.grip, mx, my); return
  }
  drag.moved += Math.abs(dx) + Math.abs(dy)
  if (drag.thumb) { // tap, tap and hold, then slide: down to come closer, up to pull back
    if (!drag.thumb.live && Math.abs(y - drag.y0) < 6) return; if (!drag.thumb.live) { drag.thumb.live = true; drag.thumb.y = y; haptic('tick') }
    const g = (drag.thumb.y - y) / Math.min(H, 700) * 4.2; if (drag.hero) return heroZoom(drag.thumb.z * Math.exp(-g * .5)); const l = drag.thumb.l + g; pushFov(l); drag.pinch.add(l, 0, e.timeStamp); if (level()) pin(drag.grip, drag.x0, drag.y0); return
  }
  if (drag.moved < 7) return; drag.speed.add(x, y, e.timeStamp)
  if (drag.hero) { const h = S.hero; if (h) { h.yaw -= dx * .008; h.pitch = give(h.pitch - dy * .006, -1.3, 1.3, .4); h.vy = h.vp = 0; h.face = 0 } return }
  if (S.mode === 'motion') { if (S.aligning) { motion.user -= dx * S.fov / H; return } if (drag.moved < 34) return; freeLook(); toast('Exploring by touch.', { label: 'Follow phone', fn: () => followPhone() }) }
  if (!drag.on) { S.fly = S.follow = null; drag.on = true; grip(p[0], p[1]); glc.style.cursor = 'grabbing' }
  pin(drag.grip, x, y); const t = drag.turn, u = t.az === undefined || !t.s.length ? S.az : t.az + angDiff(S.az, t.az); t.az = u; t.add(u, S.alt, e.timeStamp)
})
const up = e => {
  if (!ptr.delete(e.pointerId)) return; const real = e.type === 'pointerup'
  if (drag.pinching) { // one finger left: carry on panning from where it is
    if (ptr.size >= 2) return; const v = drag.pinch.get(e.timeStamp)[0]; drag.pinching = false
    if (drag.hero) return easeHero(); settleFov(v); if (ptr.size) { const [x, y] = [...ptr.values()][0]; drag.speed.clear(); if (level() || drag.on) { lens.on = false; S.fov = clamp(S.fov, .25, 105); grip(x, y); drag.on = true; drag.turn.clear() } } return
  }
  if (ptr.size) return
  if (drag.thumb) { const t = drag.thumb; drag.thumb = null; if (t.live) return drag.hero ? easeHero() : settleFov(drag.pinch.get(e.timeStamp)[0]); if (real) twoTaps(e.clientX, e.clientY, drag.hero); drag.hero = false; return }
  if (drag.on) { drag.on = false; glc.style.cursor = ''; const v = drag.turn.get(e.timeStamp), top = S.fov * 5; S.vel = [clamp(v[0], -top, top), clamp(v[1], -top, top)]; S.az = mod(S.az, 360); return }
  if (drag.hero && drag.moved >= 7) { const h = S.hero, v = drag.speed.get(e.timeStamp); if (h) { h.vy = clamp(-v[0] * .008, -14, 14); h.vp = clamp(-v[1] * .006, -9, 9) } drag.hero = false; return }
  if (drag.moved >= 7 || !real || drag.caught) { drag.hero = false; return }
  // answer the touch at once, then give a second tap a moment to arrive before acting on the first
  const x = e.clientX, y = e.clientY, hero = drag.hero; drag.hero = false; if (!hero && ui.isOpen()) return ui.closeSheet()
  const o = hero ? null : pick(x, y)
  if (o) { S.pulse = { o, t0: performance.now() }; haptic('press'); drone.tap(o.t) }
  tap1 = { x, y, t: e.timeStamp }; clearTimeout(tapT); tapT = setTimeout(() => { tapT = 0; tap1 = null; oneTap(o, hero) }, RISE)
}
function oneTap(o, hero) {
  if (hero || ui.isOpen()) return ui.closeSheet(); if (o) return ui.start(null, o)
  S.quiet = !S.quiet; document.body.classList.toggle('quiet', S.quiet); if (S.quiet && !store.get('quietTold', false)) { store.set('quietTold', true); toast('Controls hidden. Tap the sky to bring them back.') }
}
/** two quick taps step in on that spot, or back out when already close */
function twoTaps(x, y, hero) {
  haptic('tick'); if (hero) { const h = S.hero; if (h) h.zoomTo = (h.zoom ?? 1) > 1.4 ? 1 : 2; return }
  if (S.fov < 9) zoomTo(68, x, y); else zoomTo(S.fov / 2.4, x, y)
}
const easeHero = () => { const h = S.hero; if (h) h.zoomTo = clamp(h.zoom ?? 1, 1, 2.6); drag.hero = false }
glc.addEventListener('pointerup', up); glc.addEventListener('pointercancel', up)
glc.addEventListener('wheel', e => {
  e.preventDefault(); if (!S.ready) return; S.touched = performance.now(); const g = clamp(e.deltaY * (e.deltaMode ? 24 : 1), -240, 240) * (e.ctrlKey ? .008 : .0016)
  if (S.hero?.want) { S.hero.zoomTo = clamp((S.hero.zoomTo ?? S.hero.zoom ?? 1) * Math.exp(-g), 1, 2.6); return }
  zoomTo(Math.exp((lens.on ? lens.s.to : Math.log(S.fov)) + g), e.clientX, e.clientY)
}, { passive: false })
const hover = e => { if (e.pointerType === 'mouse') glc.style.cursor = S.hero ? 'grab' : '' }
// any touch, on the sky or on a control, wakes the controls
for (const t of ['pointerdown', 'keydown']) document.addEventListener(t, () => { S.touched = performance.now(); document.body.classList.remove('resting') }, { capture: true, passive: true })
const nudge = (x, y) => { freeLook(); S.follow = S.fly = null; const k = S.fov * 1.1; S.vel = [clamp(S.vel[0] + x * k, -k * 2.4, k * 2.4), clamp(S.vel[1] + y * k, -k * 2.4, k * 2.4)] }
addEventListener('keydown', e => {
  if (!S.ready || e.ctrlKey || e.metaKey || e.altKey) return; const z = lens.on ? Math.exp(lens.s.to) : S.fov
  if (e.key === 'Escape') ui.closeSheet(); else if (ui.isOpen() && !e.target.closest?.('input,#ribbon') && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) ui.swipe(e.key === 'ArrowRight' ? 1 : -1); else if (ui.isOpen() || e.target.closest?.('#rail,input,#where')) return
  else if (e.key === 'ArrowLeft') nudge(-1, 0); else if (e.key === 'ArrowRight') nudge(1, 0); else if (e.key === 'ArrowUp') nudge(0, 1); else if (e.key === 'ArrowDown') nudge(0, -1)
  else if (e.key === '+' || e.key === '=') zoomTo(z / 1.35); else if (e.key === '-') zoomTo(z * 1.35); else if (e.key === '0') zoomTo(68); else if (e.key === '/') { e.preventDefault(); ui.panel('search') }
})

// ---------------------------------------------------------------- sliding through time
/** push the sky through time by hand; v is milliseconds of sky per second, and it coasts to a stop like anything thrown */
export function pushTime(ms) { S.glide = null; S.coast = 0; setTime(S.t + ms); S.rate = 0 }
export function throwTime(v) { S.coast = calm ? 0 : clamp(v, -4e8, 4e8) }

// ---------------------------------------------------------------- frame loop
function resize() {
  W = innerWidth; H = innerHeight; dpr = Math.min(devicePixelRatio || 1, 3); plates.clear()
  ov.width = Math.round(W * dpr); ov.height = Math.round(H * dpr)
  const r = Math.min(devicePixelRatio || 1, 2) * quality; sky.resize(Math.round(W * r), Math.round(H * r)); ret[0] = W / 2; ret[1] = H / 2
}
let last = 0, slow = 0, fast = 0, warm = 0
function tick(now) {
  requestAnimationFrame(tick); if (document.hidden) return
  const raw = (now - last) / 1000, dt = clamp(raw, .001, .1); last = now
  // trade resolution for smoothness when the phone struggles, and take it back when it recovers
  if (!sky.queue.length && ++warm > 60 && raw < .25) {
    slow = raw > .027 ? slow + 1 : Math.max(0, slow - 2); fast = raw < .0185 ? fast + 1 : 0
    if (slow > 26 && quality > .5) { quality *= .85; slow = 0; resize() } else if (fast > 900 && quality < 1) { quality = Math.min(1, quality * 1.1); fast = 0; resize() }
  }
  if (S.glide) { const g = S.glide, k = clamp((now - g.t0) / g.ms); S.t = lerp(g.a, g.live ? Date.now() : g.b, smooth(0, 1, k)); minorAt = 0; if (k >= 1) { S.glide = null; setTime(g.live ? Date.now() : g.b, g.live); if (!g.live) S.rate = 0 } }
  else if (S.live) S.t = Date.now(); else S.t += dt * 1000 * S.rate
  if (S.coast) { S.t += S.coast * dt; S.coast *= Math.exp(-dt * 3.2); if (Math.abs(S.coast) < 12e4) { S.coast = 0; if (Math.abs(S.t - Date.now()) < 6e5) glideTo(Date.now(), true) } }
  updateSolar(now); lensFrame(dt); updateCamera(dt, now); updateFocus(dt)
  c2w = matmul(transpose(frame.toENU), cam); V = transpose(c2w)
  if (S.focus.on > .02 && Math.abs(S.t - (buildOrbits.at ?? 0)) > 864e5) buildOrbits()
  const hero = heroFrame(dt, now), fwd = viewENU(), f = S.focus
  const fw = mul(c2w.map(r => r[2]), -1), pc = clamp(lyAt(f.t) / 3.26, 6, 2500), look = smooth(-.18, -.55, fwd[2])
  sky.render({
    c2w, enu: frame.toENU, fov: S.fov * D2R, time: now / 1000 % 3600, sunENU: apply(frame.toENU, ss.sun.dir), focus: f, shift: calm ? [0, 0, 0] : mul(fw, -S.warp * pc * .9), lim: limMag() + f.on * .8,
    dpr: sky.h / H, bodies: S.show.planets === false ? [] : bodies(), show: S.only ? { ...S.show, deep: true, minor: false, milky: S.show.milky && S.only.lim > 5.4 } : S.show, dim: S.only?.kind === 'eye' ? .45 : undefined, con: activeCon, orbits: f.on * smooth(.34, .2, f.t), hero, ar: S.ar, red: S.red, lookDown: look, fast: S.ready
  })
  overlay(now, dt); ui.frame(now, dt, clamp(raw, .001, .4))
  // holding the phone up and just looking: let the controls step back
  if (S.mode === 'motion' && S.ready && !ui.isOpen() && !S.guide && now - S.touched > 8000) document.body.classList.add('resting')
  if (shot) { const s = shot; shot = null; s() }
}
let shot = null
export function capture() {
  return new Promise(res => {
    shot = () => {
      const c = document.createElement('canvas'); c.width = sky.w; c.height = sky.h; const g = c.getContext('2d'), v = $('#cam')
      if (S.ar && v.videoWidth) { const k = Math.max(c.width / v.videoWidth, c.height / v.videoHeight), a = v.videoWidth * k, b = v.videoHeight * k; g.drawImage(v, (c.width - a) / 2, (c.height - b) / 2, a, b) } else { g.fillStyle = '#05070d'; g.fillRect(0, 0, c.width, c.height) }
      g.drawImage(glc, 0, 0); g.drawImage(ov, 0, 0, c.width, c.height)
      const u = c.width / W; g.fillStyle = 'rgba(244,239,228,.92)'; g.font = `400 ${26 * u}px Jost`; g.textBaseline = 'alphabetic'; g.fillText('Astra', 20 * u, c.height - 40 * u); g.font = `500 ${14 * u}px Figtree`; g.fillText(say(S.t, { dateStyle: 'long', timeStyle: 'short' }), 20 * u, c.height - 20 * u)
      c.toBlob(res, 'image/jpeg', .93)
    }
  })
}
/** small rendered portrait for lists */
export function thumb(o, canvas, opt = {}) {
  const m = lookOf(o); if (!m) return
  if (o.id === 'moon' && !opt.rot) { // the real Moon: tonight's phase and face, tilted the way it hangs in your sky
    const b = ss.moon, z = mul(b.dir, -1), x = norm(cross(frame.up ?? frame.toENU[2], z)), y = cross(z, x), view = v => [dot(v, x), dot(v, y), dot(v, z)]
    opt = { light: opt.full ? [.3, .3, .9] : view(norm(mul(b.helio, -1))), rot: axesOf('moon', b).map(view) }
  }
  const gl = sky.gl, n = 184; thumb.t ??= sky.tile ? { w: 256, h: 256, fb: sky.tile.fb, tex: sky.tile.tex } : null; if (!thumb.t) return
  gl.bindFramebuffer(gl.FRAMEBUFFER, thumb.t.fb); gl.viewport(0, 0, 256, 256); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA)
  sky.models.draw(m, { rot: opt.rot ?? Models.view(m), time: 9, steps: 30, px: .7, mapW: 1024, light: opt.light ?? [.55, .35, .8], earthshine: opt.light ? .03 : 0 }); gl.disable(gl.BLEND)
  thumb.fb ??= (() => { const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, n, n, 0, gl.RGBA, gl.UNSIGNED_BYTE, null); const f = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, f); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0); return f })()
  gl.bindFramebuffer(gl.FRAMEBUFFER, thumb.fb); gl.viewport(0, 0, n, n); sky.quad(sky.p.post, { uT: [1, gl.TEXTURE_2D, thumb.t.tex], uB: [2, gl.TEXTURE_2D, sky.black], uBloom: 0, uRed: 0, uTime: 0, uAR: 0, uRes: [n, n] })
  const px = new Uint8Array(n * n * 4); gl.readPixels(0, 0, n, n, gl.RGBA, gl.UNSIGNED_BYTE, px); gl.bindFramebuffer(gl.FRAMEBUFFER, null)
  canvas.width = canvas.height = n; const id = new ImageData(n, n); for (let y = 0; y < n; y++) id.data.set(px.subarray((n - 1 - y) * n * 4, (n - y) * n * 4), y * n * 4); for (let i = 3; i < id.data.length; i += 4) id.data[i] = 255
  canvas.getContext('2d').putImageData(id, 0, 0)
}

let toastT
export function toast(m, act) { const t = $('#toast'), b = t.lastElementChild; t.firstElementChild.textContent = m; b.hidden = !act; if (act) { b.textContent = act.label; b.onclick = () => { t.classList.remove('on'); act.fn() } } t.classList.add('on'); clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('on'), act ? 6500 : 3800) }

export async function toggleCamera() {
  const v = $('#cam')
  if (S.ar) { S.ar = false; v.srcObject?.getTracks().forEach(t => t.stop()); v.srcObject = null; v.hidden = true; return false }
  try { v.srcObject = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' }, audio: false }); v.hidden = false; await v.play(); S.ar = true; if (S.mode !== 'motion') followPhone(true); return true } catch { toast('Astra could not open the camera. Check camera access in your browser settings.'); return false }
}
export async function locate() {
  if (!navigator.geolocation) return false
  const ask = () => new Promise(r => navigator.geolocation.getCurrentPosition(p => { setLocation(+p.coords.latitude.toFixed(3), +p.coords.longitude.toFixed(3), false, {}); ui.namePlace(); r(0) }, e => r(e.code), { timeout: 12000, maximumAge: 6e5 }))
  let e = await ask(); if (e > 1) { await new Promise(r => setTimeout(r, 1200)); e = await ask() } // a first miss is common; a refusal (1) is final
  return !e
}

/** The opening: a slow pull through every layer, once, so the depth scale explains itself. */
function sweep() {
  if (calm || store.get('swept', false)) return; store.set('swept', true); S.sweep = true; const t0 = performance.now() + 900, D = 7600
  const step = () => { const k = (performance.now() - t0) / D; if (!S.sweep || k > 1) { S.sweep = false; ui.readout(false); focusDepth(S.focus.to, false); return } if (k > 0) { focusDepth(.02 + .96 * smooth(0, 1, k)); ui.readout(true) } requestAnimationFrame(step) }
  step()
}
async function begin(useMotion) {
  if (S.ready) return
  S.ready = true; document.body.classList.remove('intro'); S.fov = 82
  const m = useMotion ? followPhone(true).then(ok => { if (!ok) toast('Astra cannot feel your phone move, so drag to look around.') }) : Promise.resolve()
  if (!useMotion) { const o = C.byId.get(altAz(ss.moon.dir).alt > 8 ? 'moon' : 'jupiter'); flyTo(o, 68, 2600); letGo(o, 2700) }
  // one permission question at a time
  if (!S.loc.manual) m.then(locate).then(ok => { if (!ok && S.loc.rough) toast('Your location is only a guess for now.', { label: 'Set it', fn: () => ui.place() }) })
  S.fly || setTimeout(() => setFov(68), 50); sweep()
}

async function main() {
  try { sky = new Sky(glc) } catch (e) { document.body.classList.add('broken'); $('#intro-line').textContent = e.message === 'no-webgl2' ? 'Your browser cannot draw this sky. Astra needs WebGL 2, which current versions of Safari, Chrome and Firefox all have.' : 'Something went wrong while starting the graphics. Reloading may help.'; $('#go').hidden = true; $('#intro-fine').hidden = true; console.error(e); return }
  const go = $('#go'), P = [0, 0], prog = () => go.style.setProperty('--p', P[0] * .7 + P[1] * .3)
  const img = new Image(); img.src = 'data/milkyway.webp'
  try { C = await loadCatalog(p => { P[0] = p; prog() }); await img.decode(); P[1] = 1; prog() } catch (e) { console.error(e); $('#intro-line').textContent = 'The star catalogue did not load. Check your connection.'; go.style.removeProperty('--p'); go.disabled = false; go.firstElementChild.textContent = 'Try again'; go.onclick = () => location.reload(); return }
  sky.setMilkyWay(img); sky.setStars(C.stars); sky.setSprites(C.specs, C.sprites); C.sprites.forEach(x => { x.o.sz = x.size; x.o.mp = x.minPx })
  // nearest and most famous first, so they are painted by the time you look
  const pr = new Map(C.sprites.map(s => [s.layer, -s.o.prio])); C.sprites.forEach(s => pr.set(s.layer, Math.min(pr.get(s.layer), -s.o.prio))); sky.queue.sort((a, b) => pr.get(a) - pr.get(b))
  const segs = []; C.cons.forEach((c, id) => c.lines.forEach(l => { for (let i = 1; i < l.length; i++) segs.push({ a: sph(...l[i - 1]), b: sph(...l[i]), kind: 0, id, alpha: 1, gap: true }) })); sky.setLines('con', segs)
  initSeeing(C); ui = new UI(C); Promise.all([400, 550, 650].map(w => document.fonts?.load(`${w} 16px Figtree`))).finally(() => { fontsIn = true }); resize(); addEventListener('resize', resize); setLocation(S.loc.lat, S.loc.lon, S.loc.rough)
  // away from the app: camera off, sound off, screen free to sleep
  document.addEventListener('visibilitychange', () => { if (document.hidden && S.ar) ui.camera(); if (S.sound) document.hidden ? drone.ctx?.suspend() : drone.ctx?.resume(); stayAwake() })
  ui.settle(); glc.addEventListener('webglcontextlost', e => { e.preventDefault(); setTimeout(() => location.reload(), 400) })
  // open on the galactic centre if it is up, otherwise the brightest part of the Milky Way above the horizon
  updateSolar(0); const mw = [[266, -29], [275, -14], [310, 41], [15, 61], [95, 15], [130, -46], [190, -61]].map(p => altAz(sph(...p))).sort((a, b) => Math.min(b.alt, 40) - Math.min(a.alt, 40))[0]; S.az = mw.az; S.alt = clamp(mw.alt - 4, 14, 60)
  requestAnimationFrame(tick)
  const mob = Motion.supported(); go.disabled = false; go.firstElementChild.textContent = mob ? 'Look up' : 'Start exploring'; $('#go-touch').hidden = !mob; if (!mob) $('#intro-fine').textContent = 'Best on a phone. Astra asks for your location so the sky matches yours. Your exact place never leaves this device.'
  go.onclick = () => begin(mob); $('#go-touch').onclick = () => begin(false)
  const q = new URLSearchParams(location.search).get('o'); if (q && C.byId.has(q)) { go.onclick = () => { begin(false); setTimeout(() => open(C.byId.get(q)), 1200) } }
  window.astra = { S, C, sky, drone, open, flyTo, focusDepth, setTime, setLocation, begin, ui, altAz, motion, ephem }
}
if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js')
main()
