import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, existsSync } from 'node:fs'
import { OBJECTS, JOURNEYS, BODIES } from '../js/objects.js'

const read = f => readFileSync(new URL(`../${f}`, import.meta.url)), dso = JSON.parse(read('data/dso.json'))

test('curated objects point at real catalogue entries and have unique ids', () => {
  const names = new Set(dso.map(r => r[0])), ids = new Set()
  for (const o of OBJECTS) { assert(!ids.has(o.id), `duplicate ${o.id}`); ids.add(o.id); if (o.ref) assert(names.has(o.ref), o.ref); assert(o.ly > 0 || o.star !== undefined || o.ref, o.id) }
})
test('nearby galaxies carry measured distances, not placeholders', () => {
  const ly = n => dso.find(r => r[0] === n)[10] / 1e6
  for (const [n, want] of [['NGC 3184', 38], ['NGC 4258', 25], ['NGC 221', 2.5], ['NGC 4406', 55]]) assert(Math.abs(ly(n) / want - 1) < .12, `${n} ${ly(n)}`)
})
test('every file the offline cache lists exists', () => {
  const src = read('sw.js').toString(), FILES = eval(src.match(/const FILES = (\[[\s\S]*?\n\])/)[1])
  for (const f of FILES) assert(f === './' || existsSync(new URL(`../${f}`, import.meta.url)), f)
  for (const f of read('index.html').toString().matchAll(/(?:href|src)="((?!https?:|data:)[^"]+)"/g)) assert(existsSync(new URL(`../${f[1]}`, import.meta.url)), f[1])
})

test('the slider gives landmarks equal room and still maps both ways', async () => {
  const { LANDMARKS, slot, toDepth, toSlider } = await import('../js/rail.js'), { railT } = await import('../js/depth.js'), { OBJECTS } = await import('../js/objects.js')
  const AU = 1 / 63241.077, near = { moon: 3.9e-8, sun: AU, jupiter: 5.2 * AU, saturn: 9.5 * AU, sirius: 8.6, polaris: 433 }
  for (const list of [LANDMARKS, LANDMARKS.filter(l => l[2])]) {
    const ts = list.map(l => { const ly = near[l[0]] ?? OBJECTS.find(o => o.id === l[0])?.ly; assert.ok(ly, l[0]); return railT(ly) })
    ts.forEach((t, i) => { assert.ok(!i || t > ts[i - 1] + .01, `${list[i][0]} is out of order`); assert.ok(Math.abs(toDepth(ts, slot(i, ts.length)) - t) < 1e-9) })
    for (let u = 0; u <= 1; u += .01) assert.ok(Math.abs(toSlider(ts, toDepth(ts, u)) - u) < 1e-6)
  }
})
