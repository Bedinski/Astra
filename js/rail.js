// The depth slider's ruler. Real distances crowd together in some places and leave gaps in others, so the slider
// gives every landmark the same room, and stretches the depth scale smoothly between them.
import { clamp, lerp } from './astro/math.js'

// [object, short name, keep on short screens]; always listed from near to far
export const LANDMARKS = [
  ['moon', 'Moon', 1], ['sun', 'Sun', 1], ['jupiter', 'Jupiter', 0], ['saturn', 'Saturn', 1],
  ['sirius', 'Sirius', 1], ['polaris', 'Polaris', 0], ['orion', 'Orion Nebula', 1], ['crab', 'Crab Nebula', 0],
  ['sgra', 'Sagittarius A*', 1], ['lmc', 'Magellanic Cloud', 0], ['andromeda', 'Andromeda', 1],
  ['m87bh', 'M87 black hole', 1], ['3c273', 'Quasar 3C 273', 0], ['gnz14', 'Early galaxy', 1]]

/** where landmark i of n sits on the slider, 0 at the near end */
export const slot = (i, n) => (i + .5) / n
const stops = ts => [[0, 0], ...ts.map((t, i) => [slot(i, ts.length), t]), [1, 1]]
const map = (s, a, b, x) => { let i = 0; while (i < s.length - 2 && x > s[i + 1][a]) i++; const p = s[i], q = s[i + 1]; return clamp(lerp(p[b], q[b], clamp((x - p[a]) / (q[a] - p[a] || 1)))) }
/** slider position -> depth, and back; ts holds the landmarks' depths, near to far */
export const toDepth = (ts, u) => map(stops(ts), 0, 1, clamp(u))
export const toSlider = (ts, t) => map(stops(ts), 1, 0, clamp(t))
