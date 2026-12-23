// Ephemerides for everything in the solar system. World frame: J2000 equatorial, AU.
import { VSOP, MOON_LR, MOON_B, WMM } from './series.js'
import { D2R, R2D, TAU, mod, dot, add, sub, mul, len, norm, cross, sph, apply, transpose, matmul, rotX, rotZ } from './math.js'

export const AU_KM = 149597870.7, LY_AU = 63241.077, C_AUD = 173.1446327, EARTH_KM = 6378.137
const EPS0 = 23.4392911 * D2R
const ECL2EQ = rotX(EPS0)

export const jdOf = ms => ms / 86400000 + 2440587.5
export const msOf = jd => (jd - 2440587.5) * 86400000
/** TT - UT in days (Espenak & Meeus fits; ~69 s through the 2020s) */
export function deltaT(jd) {
  const y = 2000 + (jd - 2451545) / 365.25
  let s
  if (y > 1986 && y < 2005) { const t = y - 2000; s = 63.86 + 0.3345 * t - 0.060374 * t * t + 0.0017275 * t ** 3 }
  else if (y >= 2005 && y < 2050) s = 69.2 + 0.0 * y
  else if (y >= 1900 && y <= 1986) { const t = (y - 1950) / 36; s = 29.1 + 14.6 * t + 9.5 * t * t }
  else { const u = (y - 1820) / 100; s = -20 + 32 * u * u }
  return s / 86400
}

/** rotation taking J2000 equatorial vectors to true equator and equinox of date */
export function precession(jdTT) {
  const T = (jdTT - 2451545) / 36525, as = D2R / 3600
  const z1 = (2306.2181 * T + 0.30188 * T * T + 0.017998 * T ** 3) * as
  const z2 = (2306.2181 * T + 1.09468 * T * T + 0.018203 * T ** 3) * as
  const th = (2004.3109 * T - 0.42665 * T * T - 0.041833 * T ** 3) * as
  const c = Math.cos(th), s = Math.sin(th)
  const P = matmul(rotZ(z2), matmul([[c, 0, -s], [0, 1, 0], [s, 0, c]], rotZ(z1)))
  const { dpsi, deps, eps } = nutation(T)
  return matmul(rotX(eps + deps), matmul(rotZ(dpsi), matmul(rotX(-eps), P)))
}
function nutation(T) {
  const om = (125.04452 - 1934.136261 * T) * D2R, L = (280.4665 + 36000.7698 * T) * D2R, Lm = (218.3165 + 481267.8813 * T) * D2R
  const as = D2R / 3600
  return {
    dpsi: (-17.2 * Math.sin(om) - 1.32 * Math.sin(2 * L) - 0.23 * Math.sin(2 * Lm) + 0.21 * Math.sin(2 * om)) * as,
    deps: (9.2 * Math.cos(om) + 0.57 * Math.cos(2 * L) + 0.1 * Math.cos(2 * Lm) - 0.09 * Math.cos(2 * om)) * as,
    eps: (23.4392911 - 0.0130042 * T) * D2R
  }
}
/** Greenwich apparent sidereal time in degrees */
export function gast(jdUT) {
  const d = jdUT - 2451545, T = d / 36525
  const n = nutation(T)
  return mod(280.46061837 + 360.98564736629 * d + 0.000387933 * T * T + n.dpsi * R2D * Math.cos(n.eps), 360)
}

/** Local frame. Rows of `toENU` are east, north, up expressed in J2000. */
export function observerFrame(jdUT, lat, lon) {
  const P = precession(jdUT + deltaT(jdUT))
  const th = gast(jdUT) + lon
  const up = sph(th, lat), east = [-Math.sin(th * D2R), Math.cos(th * D2R), 0], north = cross(up, east)
  const back = transpose(P)
  const E = apply(back, east), N = apply(back, north), U = apply(back, up)
  // geodetic -> geocentric observer position
  const u = Math.atan(0.99664719 * Math.tan(lat * D2R))
  const rs = 0.99664719 * Math.sin(u), rc = Math.cos(u)
  const pos = mul(apply(back, [rc * Math.cos(th * D2R), rc * Math.sin(th * D2R), rs]), EARTH_KM / AU_KM)
  return { toENU: [E, N, U], east: E, north: N, up: U, pos, lst: mod(th, 360) }
}

// ------------------------------------------------------------------ planets
function series(s, T) {
  let sum = 0, p = 1
  for (const a of s) {
    let x = 0
    for (let i = 0; i < a.length; i += 3) x += a[i] * Math.cos(a[i + 1] + a[i + 2] * T)
    sum += x * p; p *= T
  }
  return sum
}
/** heliocentric J2000 equatorial position of a planet (AU) */
export function helio(p, jd) {
  if (p === 'pluto') return kepler(PLUTO, jd)
  const T = (jd - 2451545) / 365250, v = VSOP[p]
  const L = series(v[0], T), B = series(v[1], T), R = series(v[2], T), c = Math.cos(B)
  return apply(ECL2EQ, [R * c * Math.cos(L), R * c * Math.sin(L), R * Math.sin(B)])
}

/** geocentric Moon, J2000 equatorial (AU) */
export function moon(jd) {
  const T = (jd - 2451545) / 36525, r = x => mod(x, 360) * D2R
  const Lp = 218.3164477 + 481267.88123421 * T - 0.0015786 * T * T + T ** 3 / 538841
  const D = r(297.8501921 + 445267.1114034 * T - 0.0018819 * T * T + T ** 3 / 545868)
  const M = r(357.5291092 + 35999.0502909 * T - 0.0001536 * T * T)
  const Mp = r(134.9633964 + 477198.8675055 * T + 0.0087414 * T * T + T ** 3 / 69699)
  const F = r(93.272095 + 483202.0175233 * T - 0.0036539 * T * T)
  const A1 = r(119.75 + 131.849 * T), A2 = r(53.09 + 479264.29 * T), A3 = r(313.45 + 481266.484 * T)
  const E = 1 - 0.002516 * T - 0.0000074 * T * T, l1 = r(Lp)
  let sl = 3958 * Math.sin(A1) + 1962 * Math.sin(l1 - F) + 318 * Math.sin(A2), sr = 0
  let sb = -2235 * Math.sin(l1) + 382 * Math.sin(A3) + 175 * Math.sin(A1 - F) + 175 * Math.sin(A1 + F) + 127 * Math.sin(l1 - Mp) - 115 * Math.sin(l1 + Mp)
  for (let i = 0; i < MOON_LR.length; i += 6) {
    const m = MOON_LR[i + 1], a = D * MOON_LR[i] + M * m + Mp * MOON_LR[i + 2] + F * MOON_LR[i + 3], e = E ** Math.abs(m)
    sl += MOON_LR[i + 4] * e * Math.sin(a); sr += MOON_LR[i + 5] * e * Math.cos(a)
  }
  for (let i = 0; i < MOON_B.length; i += 5) {
    const m = MOON_B[i + 1]
    sb += MOON_B[i + 4] * E ** Math.abs(m) * Math.sin(D * MOON_B[i] + M * m + Mp * MOON_B[i + 2] + F * MOON_B[i + 3])
  }
  const n = nutation(T), v = mul(sph(Lp + sl / 1e6, sb / 1e6), (385000.56 + sr / 1000) / AU_KM)
  // mean ecliptic of date -> true equator of date -> J2000
  const ofDate = apply(matmul(rotX(n.eps + n.deps), rotZ(n.dpsi)), v)
  return apply(transpose(precession(jd)), ofDate)
}

// ------------------------------------------------------------------ Kepler, any eccentricity
const K = 0.01720209895
function stumpff(z) {
  if (z > 1e-3) { const s = Math.sqrt(z); return [(1 - Math.cos(s)) / z, (s - Math.sin(s)) / (s * z)] }
  if (z < -1e-3) { const s = Math.sqrt(-z); return [(1 - Math.cosh(s)) / z, (Math.sinh(s) - s) / (-z * s)] }
  return [0.5 - z / 24 + z * z / 720, 1 / 6 - z / 120 + z * z / 5040]
}
/** o: {q,e,P,Q,tp} with P,Q unit vectors in the orbit plane. Returns J2000 equatorial AU. */
export function kepler(o, jd) {
  let dt = jd - o.tp
  const al = (1 - o.e) / o.q
  if (al > 1e-9) { const per = TAU / (K * al ** 1.5); dt -= per * Math.round(dt / per) }
  const t = K * dt
  let x = al > 1e-4 ? t * al : Math.cbrt(6 * t), C, Sx
  if (al > 1e-4) x = Math.sign(t) * Math.min(Math.abs(t) / o.q, Math.PI / Math.sqrt(al))
  for (let i = 0; i < 60; i++) {
    [C, Sx] = stumpff(al * x * x)
    const F = o.q * x + o.e * x ** 3 * Sx - t, r = o.q + o.e * x * x * C
    let d = F / r
    const lim = 1 + Math.abs(x) * 0.5; if (Math.abs(d) > lim) d = Math.sign(d) * lim
    x -= d
    if (Math.abs(d) < 1e-11) break
  }
  [C, Sx] = stumpff(al * x * x)
  const a = o.q - x * x * C, b = (t - x ** 3 * Sx) * Math.sqrt((1 + o.e) / o.q)
  return [o.P[0] * a + o.Q[0] * b, o.P[1] * a + o.Q[1] * b, o.P[2] * a + o.Q[2] * b]
}
export function orbit(q, e, inc, node, peri, tp) {
  const m = matmul(ECL2EQ, matmul(rotZ(node * D2R), matmul(rotX(inc * D2R), rotZ(peri * D2R)))), t = transpose(m)
  return { q, e, P: t[0], Q: t[1], tp }
}
const PLUTO = orbit(29.64833, 0.249354, 17.1401, 110.303, 113.8426, 2447818.41)

// ------------------------------------------------------------------ assembled solar system
// r: equatorial radius km, pole ra/dec, w0 + wd*d prime meridian (IAU)
export const PLANETS = {
  mercury: { r: 2439.7, pole: [281.01, 61.41], w: [329.55, 6.1385025] },
  venus: { r: 6051.8, pole: [272.76, 67.16], w: [160.2, -1.4813688] },
  mars: { r: 3396.2, pole: [317.68, 52.89], w: [176.63, 350.89198226] },
  jupiter: { r: 71492, pole: [268.057, 64.495], w: [284.95, 870.536] },
  saturn: { r: 60268, pole: [40.589, 83.537], w: [38.9, 810.7939024] },
  uranus: { r: 25559, pole: [257.311, -15.175], w: [203.81, -501.1600928] },
  neptune: { r: 24764, pole: [299.36, 43.46], w: [253.18, 536.3128492] },
  pluto: { r: 1188.3, pole: [132.993, -6.163], w: [302.695, 56.3625225] }
}
const phaseAngle = (h, g) => Math.acos(Math.max(-1, Math.min(1, dot(h, g) / (len(h) * len(g))))) * R2D
function planetMag(p, r, d, i, tilt) {
  const b = 5 * Math.log10(r * d)
  switch (p) {
    case 'mercury': return -0.613 + b + 0.06328 * i - 1.6336e-3 * i * i + 3.3644e-5 * i ** 3 - 3.4265e-7 * i ** 4 + 1.6893e-9 * i ** 5 - 3.0334e-12 * i ** 6
    case 'venus': return i < 163.7 ? -4.384 + b - 1.044e-3 * i + 3.687e-4 * i * i - 2.814e-6 * i ** 3 + 8.938e-9 * i ** 4 : 236.05828 + b - 2.81914 * i + 8.39034e-3 * i * i
    case 'mars': return -1.601 + b + 0.02267 * i - 1.302e-4 * i * i
    case 'jupiter': return -9.395 + b - 3.7e-4 * i + 6.16e-4 * i * i
    case 'saturn': { const s = Math.abs(Math.sin(tilt)); return -8.914 - 1.825 * s + b + 0.026 * i - 0.378 * s * Math.exp(-2.25 * i) }
    case 'uranus': return -7.11 + b
    case 'neptune': return -7.0 + b
    case 'pluto': return -1.0 + b
  }
}

/** Every major body as seen by the observer. `obs` is the geocentric observer position in AU. */
export function solarSystem(jdUT, obs = [0, 0, 0]) {
  const jd = jdUT + deltaT(jdUT), earth = helio('earth', jd), me = add(earth, obs), out = {}
  const sun = mul(me, -1)
  out.sun = { pos: sun, dist: len(sun), dir: norm(sun), r: 695700, mag: -26.74, phase: 1 }
  const mg = moon(jd), m = sub(mg, obs), mh = add(earth, mg), mi = phaseAngle(mh, m)
  const mr = len(m) * AU_KM
  out.moon = {
    pos: m, dist: len(m), dir: norm(m), r: 1737.4, helio: mh, phase: (1 + Math.cos(mi * D2R)) / 2, phaseAngle: mi,
    mag: -12.73 + 0.026 * mi + 4e-9 * mi ** 4 + 5 * Math.log10(mr / 384400),
    waxing: dot(cross(sun, m), ECL_POLE) > 0, geo: mg
  }
  for (const p in PLANETS) {
    let lt = 0, h, g
    for (let k = 0; k < 2; k++) { h = helio(p, jd - lt); g = sub(h, me); lt = len(g) / C_AUD }
    const i = phaseAngle(h, g), P = PLANETS[p], pole = sph(...P.pole), dir = norm(g)
    const tilt = Math.asin(-dot(dir, pole))
    out[p] = {
      pos: g, dist: len(g), dir, r: P.r, helio: h, phase: (1 + Math.cos(i * D2R)) / 2, phaseAngle: i, pole, tilt,
      mag: planetMag(p, len(h), len(g), i, tilt), spin: P.w[0] + P.w[1] * (jd - lt - 2451545)
    }
  }
  out.earthHelio = me
  return out
}
export const ECL_POLE = apply(ECL2EQ, [0, 0, 1])
export const eclToEq = v => apply(ECL2EQ, v)

/** small body as seen by the observer. m: {o, type, H, G} */
export function minorBody(m, jdTT, me) {
  let h = kepler(m.o, jdTT), g = sub(h, me)
  h = kepler(m.o, jdTT - len(g) / C_AUD); g = sub(h, me)
  const r = len(h), d = len(g)
  let mag
  if (m.comet) mag = m.H + 5 * Math.log10(d) + 2.5 * m.G * Math.log10(r)
  else {
    const t = Math.tan(phaseAngle(h, g) * D2R / 2), G = m.G
    mag = m.H + 5 * Math.log10(r * d) - 2.5 * Math.log10((1 - G) * Math.exp(-3.33 * t ** 0.63) + G * Math.exp(-1.87 * t ** 1.22) + 1e-9)
  }
  return { pos: g, dist: d, dir: norm(g), helio: h, mag }
}

/** Galilean moons: offsets from Jupiter in J2000 AU (Meeus ch. 44, low accuracy) */
export function galilean(jdUT, jup) {
  const d = jdUT + deltaT(jdUT) - 2443000.5 - jup.dist / C_AUD
  const x = norm(cross([0, 0, 1], jup.pole)), y = cross(jup.pole, x)
  // mean jovicentric longitudes from the equinox, with the largest periodic terms
  const l1 = 106.07719 + 203.48895579 * d, l2 = 175.73161 + 101.374724735 * d
  const l3 = 120.55883 + 50.317609207 * d, l4 = 84.44459 + 21.571071177 * d, s = a => Math.sin(a * D2R)
  const L = [l1 + 0.47259 * s(2 * (l1 - l2)), l2 + 1.06476 * s(2 * (l2 - l3)), l3 + 0.1649 * s(l3 - 188.374 - 0.05456 * d), l4 + 0.84287 * s(l4 - 335.287 - 0.00184 * d)]
  const R = [5.9057, 9.3966, 14.9883, 26.3627], JR = 71492 / AU_KM
  // longitudes are measured from the vernal equinox; reduce to the node of Jupiter's equator
  const n0 = Math.atan2(x[1], x[0]) * R2D
  return L.map((l, i) => { const a = (l - n0) * D2R; return add(mul(x, Math.cos(a) * R[i] * JR), mul(y, Math.sin(a) * R[i] * JR)) })
}

// ------------------------------------------------------------------ geomagnetic declination, WMM2025
export function declination(lat, lon, year, altKm = 0) {
  const N = 12, t = year - WMM.epoch, idx = (n, m) => n * (n + 1) / 2 + m
  const phi = lat * D2R, A = 6378.137, B = 6356.7523142, e2 = 1 - B * B / A / A
  const rc = A / Math.sqrt(1 - e2 * Math.sin(phi) ** 2)
  const p = (rc + altKm) * Math.cos(phi), z = (rc * (1 - e2) + altKm) * Math.sin(phi), r = Math.hypot(p, z)
  const gc = Math.asin(z / r), ct = Math.sin(gc), st = Math.max(1e-6, Math.cos(gc))
  const P = [1], dP = [0]
  for (let n = 1; n <= N; n++) for (let m = 0; m <= n; m++) {
    const i = idx(n, m)
    if (n === m) {
      const k = n === 1 ? 1 : Math.sqrt(1 - 1 / (2 * n)), j = idx(n - 1, m - 1)
      P[i] = k * st * P[j]; dP[i] = k * (st * dP[j] + ct * P[j])
    } else {
      const j = idx(n - 1, m), k1 = (2 * n - 1) / Math.sqrt(n * n - m * m), h = n - 2 >= m ? idx(n - 2, m) : -1
      const k2 = Math.sqrt(((n - 1) ** 2 - m * m) / (n * n - m * m))
      P[i] = k1 * ct * P[j] - (h < 0 ? 0 : k2 * P[h]); dP[i] = k1 * (ct * dP[j] - st * P[j]) - (h < 0 ? 0 : k2 * dP[h])
    }
  }
  let X = 0, Y = 0, Z = 0
  for (let n = 1; n <= N; n++) for (let m = 0; m <= n; m++) {
    const i = idx(n, m), g = WMM.g[i] + t * (WMM.gt[i] || 0), h = (WMM.h[i] || 0) + t * (WMM.ht[i] || 0)
    const f = (6371.2 / r) ** (n + 2), c = Math.cos(m * lon * D2R), s = Math.sin(m * lon * D2R)
    X += f * (g * c + h * s) * dP[i]; Y += f * m * (g * s - h * c) * P[i] / st; Z -= f * (n + 1) * (g * c + h * s) * P[i]
  }
  const a = phi - gc
  return Math.atan2(Y, X * Math.cos(a) + Z * Math.sin(a) * 1) * R2D
}

// ------------------------------------------------------------------ rise, transit, set
/** altitude in degrees of J2000 direction `dir` */
export const altitude = (dir, up) => Math.asin(Math.max(-1, Math.min(1, dot(dir, up)))) * R2D
/** Scans 24 h from jd. dirAt(jd, frame) -> unit vector. */
export function riseSet(dirAt, jd, lat, lon, h0 = -0.567) {
  const alt = t => { const f = observerFrame(t, lat, lon); return altitude(dirAt(t, f), f.up) - h0 }
  const n = 72, step = 1 / n
  let a = alt(jd), rise, set, best = [-99, jd]
  for (let i = 1; i <= n; i++) {
    const t = jd + i * step, b = alt(t)
    if (b > best[0]) best = [b, t]
    if (a < 0 !== b < 0) {
      let lo = t - step, hi = t, fa = a
      for (let k = 0; k < 14; k++) { const m = (lo + hi) / 2, v = alt(m); if (v < 0 === fa < 0) { lo = m; fa = v } else hi = m }
      if (b >= 0) rise ??= hi; else set ??= hi
    }
    a = b
  }
  return { rise, set, transit: best[1], maxAlt: best[0] + h0, always: rise === undefined && set === undefined ? (a > 0 ? 'up' : 'down') : '' }
}
