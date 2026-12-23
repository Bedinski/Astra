import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { eyeLimit, skyBrightness, spare, guessLight, readForecast, weatherAt, quality, forecastURL, LIGHTS } from '../js/seeing.js'
import { SIGHTS } from '../js/sights.js'
import { OBJECTS } from '../js/objects.js'

const night = { sunAlt: -40, moonAlt: -20, moonPhase: 90, light: 3, haze: 0 }, lim = (o, alt = 60) => eyeLimit(skyBrightness({ ...night, ...o }, alt)), near = (a, b, d, m) => assert(Math.abs(a - b) < d, `${m}: ${a.toFixed(2)}, expected about ${b}`)
test('the faintest visible star matches experience', () => {
  near(lim({}), 6.4, .3, 'dark site'); near(lim({ light: 1 }), 4.9, .4, 'suburb'); near(lim({ light: 0 }), 3.7, .4, 'city')
  near(lim({ moonAlt: 50, moonPhase: 3 }), 4.3, .5, 'full Moon at a dark site'); near(lim({ sunAlt: -6 }), .8, .7, 'end of civil twilight'); assert(lim({ sunAlt: 5 }) < -3.5)
  let last = -9; for (let a = 5; a >= -20; a -= .5) { const v = lim({ sunAlt: a }); assert(v >= last - 1e-9, `gets darker at ${a}`); last = v }
  assert(spare(night, 8, null, 4) < spare(night, 70, null, 4), 'low things are dimmer')
})
test('town glow is guessed from nearby cities', () => {
  const c = JSON.parse(readFileSync(new URL('../data/cities.json', import.meta.url))), g = (a, b) => LIGHTS[guessLight(c, a, b)][0]
  assert.equal(g(40.75, -73.98), 'City'); assert.equal(g(48.86, 2.35), 'City'); assert.equal(g(38.57, -109.55), 'Very dark'); assert.equal(g(-23.9, -69.1), 'Very dark')
})
test('forecasts are read, and cloud lowers the score', () => {
  const t = 1.8e9, j = { hourly: { time: [t, t + 3600, t + 7200, t + 10800], cloud_cover: [0, 100, 90, 100], cloud_cover_low: [0, 100, 0, 0], cloud_cover_mid: [0, 0, 0, 0], cloud_cover_high: [0, 0, 90, 0], visibility: [24000, 24000, 24000, 300] } }, h = readForecast(j), at = i => weatherAt(h, (t + i * 3600) * 1000)
  assert.deepEqual([0, 1, 2, 3].map(i => at(i).name), ['Clear sky', 'Cloudy', 'Thin high cloud', 'Fog']); assert(at(2).cover < .5 && at(2).haze > .3)
  assert.equal(weatherAt(h, (t + 9e4) * 1000), null); assert.equal(readForecast({ error: true }), null); assert.equal(weatherAt(null, 0), null)
  assert(quality(6, at(0)) > .9 && quality(6, at(1)) < .1); assert.match(forecastURL(40.71284, -74.00597), /latitude=40\.7&longitude=-74\.0&/)
  const plain = readForecast({ hourly: { time: [t], cloud_cover: [80] } }); assert.equal(weatherAt(plain, t * 1000).name, 'Mostly cloudy')
})
test('every sight exists in the catalogue', () => {
  const ids = new Set(OBJECTS.map(o => o.id)), dso = new Set(JSON.parse(readFileSync(new URL('../data/dso.json', import.meta.url))).map(r => r[0])), stars = new Set(JSON.parse(readFileSync(new URL('../data/star-names.json', import.meta.url))).map(r => r[1]))
  for (const k in SIGHTS) assert(SIGHTS[k].star ? stars.has(SIGHTS[k].star) : ids.has(k) || dso.has(k), k)
})
