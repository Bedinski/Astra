// Checks Astra's own ephemerides against astronomy-engine (dev dependency only).
import test from 'node:test'
import assert from 'node:assert/strict'
import * as A from 'astronomy-engine'
import * as E from '../js/astro/ephem.js'
import { sep, norm, sph, len, sub, toLonLat, apply, R2D, mod } from '../js/astro/math.js'

const dates = ['1990-03-01T05:00:00Z', '2010-11-15T12:00:00Z', '2026-12-23T03:00:00Z', '2027-08-02T10:00:00Z', '2045-06-30T22:00:00Z'].map(d => new Date(d))
const cap = s => s[0].toUpperCase() + s.slice(1)
// arcseconds. The reference itself is only good to about an arcminute, so these are looser than
// Astra's own truncation error (under 3" against full VSOP87).
const LIM = { moon: 25, pluto: 200 }

for (const p of ['sun', 'moon', 'mercury', 'venus', 'mars', 'jupiter', 'saturn', 'uranus', 'neptune', 'pluto'])
  test(`${p} direction`, () => {
    for (const d of dates) {
      const v = A.GeoVector(A.Body[cap(p)], d, false), s = E.solarSystem(E.jdOf(+d))[p]
      const err = sep(norm([v.x, v.y, v.z]), s.dir) * 3600
      assert.ok(err < (LIM[p] ?? 25), `${d.toISOString()} off by ${err.toFixed(1)}"`)
      if (p !== 'moon' && p !== 'pluto' && p !== 'sun') {
        const il = A.Illumination(A.Body[cap(p)], d)
        assert.ok(Math.abs(il.mag - s.mag) < 0.3, `mag ${il.mag} vs ${s.mag}`)
        assert.ok(Math.abs(il.phase_fraction - s.phase) < 0.01)
      }
    }
  })

test('alt/az on the ground, including lunar parallax', () => {
  for (const d of dates) for (const [lat, lon] of [[52.2, 21], [-33.9, 151.2], [37.8, -122.4], [0.5, 100]]) {
    const o = new A.Observer(lat, lon, 0), jd = E.jdOf(+d), f = E.observerFrame(jd, lat, lon), ss = E.solarSystem(jd, f.pos)
    for (const p of ['sun', 'moon', 'jupiter', 'mars']) {
      const eq = A.Equator(A.Body[cap(p)], d, o, true, false), h = A.Horizon(d, o, eq.ra, eq.dec)
      const mine = apply(f.toENU, ss[p].dir), ref = [Math.sin(h.azimuth / R2D) * Math.cos(h.altitude / R2D), Math.cos(h.azimuth / R2D) * Math.cos(h.altitude / R2D), Math.sin(h.altitude / R2D)]
      const err = sep(mine, ref) * 60
      assert.ok(err < 1, `${p} ${d.toISOString()} ${lat} off by ${err.toFixed(2)}'`)
    }
  }
})

test('Galilean moons', () => {
  for (const d of dates) {
    const jd = E.jdOf(+d), s = E.solarSystem(jd), mine = E.galilean(jd, s.jupiter), t = new A.AstroTime(d)
    const ref = A.JupiterMoons(t.AddDays(-s.jupiter.dist / E.C_AUD))
    ;['io', 'europa', 'ganymede', 'callisto'].forEach((k, i) => {
      const r = [ref[k].x, ref[k].y, ref[k].z]
      assert.ok(sep(norm(r), norm(mine[i])) < 1.5, `${k} off by ${sep(norm(r), norm(mine[i])).toFixed(2)} deg`)
      assert.ok(Math.abs(len(r) / len(mine[i]) - 1) < 0.012)
    })
  }
})

test('universal Kepler solver', () => {
  for (const e of [0, 0.2, 0.7, 0.967, 0.9999, 1, 1.0001, 1.2, 3.1]) for (const dt of [-4000, -90, 0, 1, 33, 800]) {
    const o = E.orbit(0.6, e, 30, 40, 50, 2460000), a = E.kepler(o, 2460000 + dt), h = 0.01
    // energy at t must match the orbit's energy
    const v = sub(E.kepler(o, 2460000 + dt + h), E.kepler(o, 2460000 + dt - h)).map(x => x / (2 * h)), k2 = 0.01720209895 ** 2
    const en = len(v) ** 2 / 2 - k2 / len(a), want = -k2 * (1 - e) / 0.6 / 2
    assert.ok(Math.abs(en - want) < 2e-4 * k2 / 0.6 + 1e-9, `e=${e} dt=${dt} ${en} ${want}`)
  }
})

test('rise and set', () => {
  const d = dates[2], o = new A.Observer(52.2, 21, 0), jd = E.jdOf(+d)
  const r = E.riseSet((t, f) => E.solarSystem(t, f.pos).sun.dir, jd, 52.2, 21, -0.833)
  assert.ok(Math.abs(A.SearchRiseSet('Sun', o, 1, d, 1).ut + 2451545 - r.rise) * 1440 < 1.5)
  assert.ok(Math.abs(A.SearchRiseSet('Sun', o, -1, d, 1).ut + 2451545 - r.set) * 1440 < 1.5)
})

test('magnetic declination matches the WMM2025 published test values', () => {
  // NOAA WMM2025 test values, 2025.0, altitude 0
  for (const [lat, lon, want] of [[80, 0, 1.28], [0, 120, -0.16], [-80, 240, 68.78]])
    assert.ok(Math.abs(E.declination(lat, lon, 2025) - want) < 0.15, `${lat},${lon}: ${E.declination(lat, lon, 2025)}`)
})
