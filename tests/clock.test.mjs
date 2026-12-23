import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

globalThis.matchMedia = () => ({ matches: false }); globalThis.localStorage = { getItem: () => null, setItem() {} }
const { S } = await import('../js/state.js'), K = await import('../js/clock.js'), { lightLeft } = await import('../js/depth.js')
const HR = 36e5, at = s => Date.parse(s), set = tz => { S.loc = { lat: 0, lon: 0, tz } }

test('local clocks follow the chosen place, half hours and summer time included', () => {
  for (const [z, when, want] of [['Asia/Tokyo', '2026-12-23T12:00Z', 9], ['Asia/Kolkata', '2026-12-23T12:00Z', 5.5], ['America/New_York', '2026-12-23T12:00Z', -5], ['America/New_York', '2026-07-23T12:00Z', -4], ['Asia/Kathmandu', '2026-07-23T12:00Z', 5.75]]) { set(z); assert.equal(K.offset(at(when)) / HR, want, z) }
  set('Asia/Kolkata'); assert.equal(K.nextMidnight(at('2026-12-23T12:00Z')), at('2026-12-23T18:30Z')); assert.equal(K.nextHour(at('2026-12-23T12:10Z')), at('2026-12-23T12:30Z'))
  set('America/New_York'); for (let t = at('2026-01-01T00:00Z'); t < at('2027-01-01T00:00Z'); t += 7 * HR) { const w = +K.wall(t); if (t > at('2026-11-01T04:00Z') && t < at('2026-11-01T07:00Z')) continue; assert.equal(K.fromWall(w), t, new Date(t).toISOString()) }
  set('Not/AZone'); assert.equal(K.zone(), undefined); set(undefined); assert.equal(K.offset(0) + 0, -new Date(0).getTimezoneOffset() * 6e4 + 0)
})
test('every city has a time zone the browser knows', () => {
  const z = new Set(JSON.parse(readFileSync(new URL('../data/cities.json', import.meta.url))).map(r => r[5])); assert(z.size > 200); for (const x of z) new Intl.DateTimeFormat('en', { timeZone: x })
})
test('the history lines match the date the light left', () => {
  for (const [ly, year, want] of [[243, 2026, 'Mozart'], [340, 2026, 'Newton'], [434, 2026, 'Shakespeare'], [571, 2026, 'Gutenberg'], [677, 2026, 'Black Death'], [1344, 2026, 'mosques'], [4576, 2026, 'Pyramid'], [6500, 2026, 'cities'], [33600, 2026, 'ivory'], [2.5e6, 2026, 'stone tools'], [1.6e8, 2026, 'dinosaurs ruled']]) assert.match(lightLeft(ly, year), new RegExp(want), `${ly}: ${lightLeft(ly, year)}`)
})
