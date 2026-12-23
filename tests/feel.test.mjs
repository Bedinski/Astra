import test from 'node:test'
import assert from 'node:assert/strict'
globalThis.matchMedia ??= () => ({ matches: false }); globalThis.localStorage ??= { getItem: () => null, setItem() {} }
const { Spring, Speed, project, rubber, give, stepper } = await import('../js/feel.js')

test('a spring arrives, on time, at any frame rate', () => {
  for (const fps of [10, 30, 60, 120]) {
    const s = new Spring(0, .4, 0).go(300); let t = 0, top = 0; while (!s.rest() && t < 3) { s.step(1 / fps); top = Math.max(top, s.x); t += 1 / fps }
    assert(t < .85, `${fps}: ${t}`); assert(top <= 300.5, `no bounce asked, none given: ${top}`); assert.equal(s.x, 300)
  }
})
test('a spring keeps its speed when it is turned around', () => {
  const s = new Spring(0, .4, 0).go(300); for (let i = 0; i < 6; i++) s.step(1 / 60); const v = s.v; assert(v > 200); s.go(0); assert.equal(s.v, v); s.step(1 / 60); assert(s.v > 0 && s.v < v)
  const b = new Spring(0, .4, .3).go(100); let top = 0; for (let i = 0; i < 60; i++) top = Math.max(top, b.step(1 / 60)); assert(top > 102 && top < 130, `${top}`)
})
test('edges give, but never more than their length', () => {
  assert(rubber(10, 100) > 4 && rubber(10, 100) < 10); assert(rubber(1e6, 100) < 100); assert.equal(rubber(-40, 100), -rubber(40, 100))
  assert.equal(give(5, 0, 10, 3), 5); assert(give(20, 0, 10, 3) > 10 && give(20, 0, 10, 3) < 13); assert(give(-20, 0, 10, 3) < 0)
})
test('a throw is measured from the last moments of the touch', () => {
  const s = new Speed(); for (let t = 0; t <= 200; t += 10) s.add(t < 100 ? 0 : (t - 100) * 2, 0, t); assert(Math.abs(s.get(200)[0] - 2000) < 200)
  assert.deepEqual(s.get(400), [0, 0], 'held still before letting go'); assert(Math.abs(project(1000, .998) - 499) < 1)
})
test('steps report only changes', () => { const seen = [], f = stepper(n => seen.push(n)); [1, 1, 2, 2, 3, 2].forEach(f); assert.deepEqual(seen, [2, 3, 2]) })
