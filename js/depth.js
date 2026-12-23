// The depth scale: every object in Astra sits somewhere on one line from the Moon to the first galaxies.
import { clamp, lerp } from './astro/math.js'
import { LY_AU, AU_KM } from './astro/ephem.js'

// rail position -> log10(light-years)
const MAP = [[0, -7.6], [.10, -5.2], [.25, -3], [.31, .5], [.45, 2.4], [.60, 4], [.70, 5], [.81, 7], [1, 10.4]]
export const railT = ly => {
  if (!ly) return .5
  const v = Math.log10(ly); let i = 0
  while (i < MAP.length - 2 && v > MAP[i + 1][1]) i++
  const [a, b] = [MAP[i], MAP[i + 1]]
  return clamp(lerp(a[0], b[0], (v - a[1]) / (b[1] - a[1])))
}
export const lyAt = t => {
  let i = 0; while (i < MAP.length - 2 && t > MAP[i + 1][0]) i++
  const [a, b] = [MAP[i], MAP[i + 1]]
  return 10 ** lerp(a[1], b[1], (t - a[0]) / (b[0] - a[0]))
}
export const LAYERS = [
  { t: .13, lo: 0, name: 'Solar system', sub: 'Planets, asteroids, comets' },
  { t: .40, lo: .28, name: 'Nearby stars', sub: 'Our stellar neighbourhood' },
  { t: .56, lo: .47, name: 'Milky Way', sub: 'Nebulae, clusters, black holes' },
  { t: .745, lo: .67, name: 'Local galaxies', sub: 'The Milky Way’s neighbours' },
  { t: .92, lo: .82, name: 'Deep universe', sub: 'Galaxies, quasars, first light' }]
export const layerOf = t => { let l = LAYERS[0]; for (const x of LAYERS) if (t >= x.lo) l = x; return l }

// Near things are ice blue; far things redden, the way light itself does as space stretches.
const RAMP = [[0, 159, 211, 255], [.3, 226, 238, 255], [.48, 255, 240, 208], [.64, 255, 205, 140], [.8, 255, 160, 106], [1, 255, 112, 98]]
export function depthRGB(t) {
  let i = 0; while (i < RAMP.length - 2 && t > RAMP[i + 1][0]) i++
  const a = RAMP[i], b = RAMP[i + 1], k = clamp((t - a[0]) / (b[0] - a[0]))
  return [1, 2, 3].map(j => Math.round(lerp(a[j], b[j], k)))
}
export const depthColor = (t, a = 1) => `rgba(${depthRGB(t).join(',')},${a})`

const sig = (x, n = 2) => { const p = 10 ** Math.max(0, Math.floor(Math.log10(x)) - n + 1); return Math.round(x / p) * p }
export const num = x => x >= 1e12 ? `${trim(x / 1e12)} trillion` : x >= 1e9 ? `${trim(x / 1e9)} billion` : x >= 1e6 ? `${trim(x / 1e6)} million` : Math.round(x).toLocaleString('en')
const trim = x => x >= 100 ? Math.round(x).toString() : x >= 10 ? x.toFixed(x % 1 > .05 && x % 1 < .95 ? 1 : 0) : x.toFixed(2).replace(/\.?0+$/, '')
const plural = (n, u) => `${n} ${u}${n === '1' || n === 1 ? '' : 's'}`

/** short distance, in the unit people would use at that scale */
export function dist(ly) {
  if (!ly) return 'Distance unknown'
  const s = ly * 31557600
  if (s < 60) return plural(s.toFixed(1), 'light-second')
  if (s < 5400) return plural(Math.round(s / 60), 'light-minute')
  if (ly < .02) return plural(trim(s / 3600), 'light-hour')
  if (ly < 100) return plural(trim(ly), 'light-year')
  return `${num(sig(ly, ly < 1e4 ? 3 : 3))} light-years`
}
export const shortDist = ly => dist(ly).replace(/light-year(s?)/, 'ly').replace(/light-minutes?/, 'light-min').replace(/light-hours?/, 'light-hr').replace(/light-seconds?/, 'light-sec').replace(' million', 'M').replace(' billion', 'B')
export function km(ly) {
  const k = ly * LY_AU * AU_KM
  return `${num(sig(k, 3))} km`
}

const PAST = [
  [160, 'the telephone had just been invented'], [240, 'Mozart was writing music'], [330, 'Newton was working out gravity'], [430, 'Galileo first pointed a telescope at the sky'],
  [560, 'Gutenberg was printing his first books'], [700, 'the Black Death was sweeping Europe'], [850, 'Genghis Khan was building an empire'], [1080, 'Vikings had reached North America'],
  [1300, 'Baghdad was the world’s centre of learning'], [1480, 'the first mosques were being built'], [1650, 'the western Roman Empire was collapsing'], [2050, 'Rome ruled the Mediterranean'], [2300, 'Alexander the Great’s heirs were at war'],
  [2650, 'the Buddha and Confucius were teaching'], [3000, 'the first Olympic Games were still to come'], [3500, 'Tutankhamun ruled Egypt'], [4200, 'Stonehenge was being finished'], [4700, 'the Great Pyramid was going up'],
  [5600, 'people were inventing writing'], [7500, 'the first cities were forming'], [1.0e4, 'farming was spreading out of the Fertile Crescent'], [1.3e4, 'the last ice age was ending'], [1.8e4, 'people were painting bison in caves'],
  [2.8e4, 'ice covered much of Europe and North America'], [4.5e4, 'Neanderthals still lived in Europe'], [9e4, 'modern humans were spreading out of Africa'], [1.8e5, 'our species was still confined to Africa'], [3.2e5, 'the first Homo sapiens were being born'],
  [1.5e6, 'early humans were learning to use fire'], [3.4e6, 'our ancestors were first shaping stone tools'], [8e6, 'our ancestors had not yet split from chimpanzees'], [2.4e7, 'apes were a new idea and grass was spreading over the plains'], [4.6e7, 'whales still had legs'],
  [6.5e7, 'mammals were taking over from the dinosaurs'], [1.4e8, 'dinosaurs ruled the land'], [2.2e8, 'the first dinosaurs were appearing'], [3.2e8, 'giant dragonflies flew through coal swamps'], [4.4e8, 'plants were creeping onto land'],
  [5.8e8, 'the first animals with eyes were evolving'], [9e8, 'Earth was frozen from pole to pole'], [2.2e9, 'all life on Earth was single cells'], [3.0e9, 'oxygen was only starting to fill Earth’s air'], [4.2e9, 'life on Earth was just beginning'],
  [5.2e9, 'the Sun and Earth were only just forming'], [9e9, 'neither the Sun nor Earth existed'], [1.25e10, 'the first great galaxies were assembling'], [2e10, 'the universe was in its first billion years']]
export function lightLeft(ly, year = new Date().getFullYear()) {
  if (!ly) return ''
  const s = ly * 31557600
  if (s < 90) return `You see it as it was ${s.toFixed(1)} seconds ago.`
  if (s < 5400) return `You see it as it was ${Math.round(s / 60)} minutes ago.`
  if (ly < 1) return `You see it as it was ${trim(s / 3600)} hours ago.`
  if (ly < 130) return `The light you see left it in ${Math.round(year - ly)}.`
  return `When this light set out, ${PAST.find(p => ly < p[0])?.[1] ?? PAST.at(-1)[1]}.`
}
