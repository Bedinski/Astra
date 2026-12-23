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
