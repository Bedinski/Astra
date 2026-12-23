// How faint can you see from here, now? Sky brightness from twilight, moonlight, town lights and air, then cloud on top.
import { clamp, lerp, sep } from './astro/math.js'

const D2R = Math.PI / 180, K = .22 // K: magnitudes lost looking straight up through clean air
const nl = v => 34.08 * Math.exp(20.7233 - .92104 * v), mag = b => (20.7233 - Math.log(b / 34.08)) / .92104 // nanolamberts <-> magnitudes per square arcsecond
const table = (T, x) => { if (x <= T[0][0]) return T[0][1]; for (let i = 1; i < T.length; i++) if (x <= T[i][0]) return lerp(T[i - 1][1], T[i][1], (x - T[i - 1][0]) / (T[i][0] - T[i - 1][0])); return T.at(-1)[1] }

/** [name, brightness of the sky overhead on a moonless night] */
export const LIGHTS = [['City', 17.8], ['Suburb', 19.3], ['Country', 21], ['Very dark', 21.8]]
const TWILIGHT = [[-18, 23.5], [-15, 21.4], [-12, 19.1], [-9, 16.8], [-6, 12.6], [-3, 8.3], [0, 5.8], [10, 3.8]]
const BRIGHT = [[3.8, -4.4], [5.8, -3.9], [8.3, -2.2], [12.6, .8], [16.8, 2.9], [18, 3.97]]

/** path through the air, 1 straight up */
export const airmass = alt => 1 / Math.sqrt(1 - .96 * Math.cos(Math.max(0, alt) * D2R) ** 2)

/**
 * c: { sunAlt, sun, moonAlt, moon, moonPhase (0 full, 180 new), light (index), haze (extra magnitudes) }
 * Moonlight follows Krisciunas and Schaefer (1991).
 */
export function skyBrightness(c, alt, dir) {
  const X = airmass(alt), k = K + (c.haze ?? 0), dark = nl(21.9)
  let b = dark * X * 10 ** (-.4 * k * (X - 1)) + Math.max(0, nl(LIGHTS[c.light][1]) - dark) * X ** 1.2
  b += nl(table(TWILIGHT, c.sunAlt) - (dir && c.sun ? .9 * Math.max(0, Math.cos(sep(dir, c.sun) * D2R)) : 0))
  if (c.moonAlt > 0) {
    const a = c.moonPhase, r = dir && c.moon ? Math.max(4, sep(dir, c.moon)) : 60, I = 10 ** (-.4 * (3.84 + .026 * a + 4e-9 * a ** 4)), f = 10 ** 5.36 * (1.06 + Math.cos(r * D2R) ** 2) + 10 ** (6.15 - r / 40)
    b += f * I * 10 ** (-.4 * k * airmass(c.moonAlt)) * (1 - 10 ** (-.4 * k * X))
  }
  return mag(b)
}
/** faintest star the eye can hold against that sky, once used to the dark */
export const eyeLimit = v => v >= 18 ? 7.93 - 5 * Math.log10(10 ** (4.316 - v / 5) + 1) : table(BRIGHT, v)
/** magnitudes to spare for something of magnitude m; below 0 it is lost */
export const spare = (c, alt, dir, m) => eyeLimit(skyBrightness(c, alt, dir)) - m - (K + (c.haze ?? 0)) * (airmass(alt) - 1)

/** Guess at town glow from the cities around: [.., .., lat, lon, thousands of people]. After Walker's law. */
export function guessLight(cities, lat, lon) {
  const c = Math.cos(lat * D2R); let g = 0
  for (const r of cities) { const y = r[2] - lat; if (Math.abs(y) > 1.6) continue; const x = (((r[3] - lon + 540) % 360) - 180) * c, P = (r[4] ?? 0) * 1000, d = Math.max(Math.hypot(x, y) * 111, 3 + Math.sqrt(P) / 300); if (d < 170) g += .01 * P * d ** -2.5 }
  const v = 21.9 - 2.5 * Math.log10(1 + g); let best = 0; LIGHTS.forEach((l, i) => { if (Math.abs(l[1] - v) < Math.abs(LIGHTS[best][1] - v)) best = i }); return best
}

// ---------------------------------------------------------------- weather
export const forecastURL = (lat, lon) => `https://api.open-meteo.com/v1/forecast?latitude=${lat.toFixed(1)}&longitude=${lon.toFixed(1)}&hourly=cloud_cover,cloud_cover_low,cloud_cover_mid,cloud_cover_high,visibility&timeformat=unixtime&forecast_days=3`
export function readForecast(j) {
  const h = j?.hourly; if (!Array.isArray(h?.time) || !Array.isArray(h.cloud_cover)) return null
  return h.time.map((t, i) => { const p = k => h[k]?.[i] ?? null; return { t: t * 1000, all: p('cloud_cover'), low: p('cloud_cover_low'), mid: p('cloud_cover_mid'), high: p('cloud_cover_high'), vis: p('visibility') } }).filter(x => x.all !== null)
}
/** the hour that covers this moment, or null when the forecast does not reach it */
export function weatherAt(hours, ms) {
  let b = null; for (const h of hours ?? []) if (!b || Math.abs(h.t - ms) < Math.abs(b.t - ms)) b = h
  if (!b || Math.abs(b.t - ms) > 36e5) return null
  // low and middle cloud hide the sky; thin high cloud mostly dims it
  const f = x => clamp(x / 100), layered = b.low !== null && b.mid !== null && b.high !== null, cover = layered ? 1 - (1 - f(b.low)) * (1 - f(b.mid)) * (1 - .35 * f(b.high)) : f(b.all), fog = b.vis !== null && b.vis < 1200
  const thin = layered && b.high > 50 && f(b.low) + f(b.mid) < .3
  return { cover: fog ? 1 : cover, haze: (thin ? .8 * f(b.high) : 0) + (b.vis !== null && b.vis < 9000 ? .35 : 0), name: fog ? 'Fog' : thin ? 'Thin high cloud' : cover < .13 ? 'Clear sky' : cover < .38 ? 'Mostly clear' : cover < .7 ? 'Broken cloud' : cover < .88 ? 'Mostly cloudy' : 'Cloudy' }
}
/** 0 hopeless to 1 superb */
export const quality = (lim, w) => clamp((lim - .5) / 5.7) * (1 - .96 * (w?.cover ?? 0))
