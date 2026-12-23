// Loads the packed catalogues and turns them into one list of things you can look at.
import { OBJECTS, BODIES, MINOR, SHOWERS, DEFAULT_ROCK, DEFAULT_COMET } from './objects.js'
import { sph, D2R, sep, norm } from './astro/math.js'
import { orbit } from './astro/ephem.js'
import { railT } from './depth.js'
import { starColor } from './gl/sky.js'

// already in the curated list under their own coordinates
const DUPES = new Set(['C041', 'ESO056-115', 'NGC 292', 'IC 434', 'NGC 1275', 'NGC 2239', 'IC 1805', 'IC 1848', 'IC 1396', 'IC 4703', 'NGC 2238', 'NGC 4039', 'NGC 6995'])
export const TYPES = {
  sun: ['Our star', 'planets'], moon: ['Our Moon', 'planets'], planet: ['Planet', 'planets'], dwarf: ['Dwarf planet', 'planets'], planetmoon: ['Moon of Jupiter', 'planets'],
  asteroid: ['Asteroid', 'rocks'], comet: ['Comet', 'rocks'], interstellar: ['Interstellar visitor', 'rocks'], tno: ['Distant icy world', 'rocks'], craft: ['Spacecraft', 'rocks'],
  star: ['Star', 'stars'], browndwarf: ['Brown dwarf', 'stars'], neutron: ['Neutron star', 'neutron'], blackhole: ['Black hole', 'blackholes'], quasar: ['Quasar', 'blackholes'],
  nebula: ['Star-forming nebula', 'nebulae'], reflection: ['Reflection nebula', 'nebulae'], dark: ['Dark nebula', 'nebulae'], planetary: ['Planetary nebula', 'nebulae'],
  remnant: ['Supernova remnant', 'supernovae'], supernova: ['Stellar explosion', 'supernovae'], cluster: ['Open star cluster', 'clusters'], globular: ['Globular cluster', 'clusters'],
  galaxy: ['Galaxy', 'galaxies'], galaxygroup: ['Galaxy cluster', 'galaxies'], constellation: ['Constellation', 'constellations'], shower: ['Meteor shower', 'constellations']
}
export const CATEGORIES = [['planets', 'Planets'], ['stars', 'Stars'], ['blackholes', 'Black holes'], ['neutron', 'Neutron stars'], ['supernovae', 'Supernovae'], ['nebulae', 'Nebulae'], ['clusters', 'Clusters'], ['galaxies', 'Galaxies'], ['rocks', 'Asteroids and comets'], ['constellations', 'Constellations']]

const SUBTYPE = { reflection: 'nebula', RfN: 'reflection', PN: 'planetary', SNR: 'remnant', G: 'galaxy', GGroup: 'galaxygroup', OCl: 'cluster', GCl: 'globular', 'Cl+N': 'nebula', HII: 'nebula', Neb: 'nebula', EmN: 'nebula' }
const MIN = { blackhole: 40, quasar: 34, neutron: 34, supernova: 30, remnant: 38, nebula: 46, reflection: 38, dark: 40, planetary: 32, cluster: 36, globular: 34, galaxy: 40, galaxygroup: 34, star: 26, browndwarf: 20 }

const get = async (u, k = 'json') => { const r = await fetch(u); if (!r.ok) throw new Error(`${u}: ${r.status}`); return r[k]() }

export async function loadCatalog(progress = () => {}) {
  const jobs = ['data/stars.bin', 'data/stars-meta.bin', 'data/star-names.json', 'data/dso.json', 'data/minor.json', 'data/constellations.json']
  let n = 0
  const [sb, mb, names, dso, minor, cons] = await Promise.all(jobs.map(j => get(j, j.endsWith('bin') ? 'arrayBuffer' : 'json').then(r => (progress(++n / jobs.length), r))))
  const C = { list: [], byId: new Map(), cons }
  const add = o => { o.t = railT(o.ly); o.name = o.name.replace(/'/g, '’'); C.list.push(o); C.byId.set(o.id, o); return o }

  // ---- stars
  const dv = new DataView(sb), md = new DataView(mb), N = sb.byteLength / 12
  const S = C.stars = { n: N, dir: new Float32Array(N * 3), md: new Float32Array(N * 2), mag: new Float32Array(N), col: new Uint8Array(N * 4), t: new Float32Array(N), ly: new Float32Array(N), ci: new Float32Array(N), hip: new Uint32Array(N), con: new Uint8Array(N), sp: new Uint8Array(N) }
  const lut = Array.from({ length: 256 }, (_, i) => starColor(i / 80 - .5).map(c => Math.round(c ** (1 / 1.0) * 255)))
  for (let i = 0; i < N; i++) {
    const o = i * 12, ra = dv.getUint32(o, true) / 4294967295 * Math.PI * 2, de = dv.getInt32(o + 4, true) / 2147483647 * Math.PI / 2, c = Math.cos(de), lg = dv.getUint16(o + 8, true)
    S.dir[i * 3] = c * Math.cos(ra); S.dir[i * 3 + 1] = c * Math.sin(ra); S.dir[i * 3 + 2] = Math.sin(de)
    const ly = lg ? 10 ** (lg / 1e4) : 0, k = dv.getUint8(o + 11)
    S.ly[i] = ly; S.mag[i] = S.md[i * 2] = dv.getUint8(o + 10) / 20 - 2; S.md[i * 2 + 1] = (ly || 3000) / 3.2616; S.t[i] = railT(ly || 3000); S.ci[i] = k / 80 - .5
    S.col.set(lut[k], i * 4); S.col[i * 4 + 3] = 255
    S.hip[i] = md.getUint32(i * 6, true); S.con[i] = md.getUint8(i * 6 + 4); S.sp[i] = md.getUint8(i * 6 + 5)
  }
  const starDir = i => [S.dir[i * 3], S.dir[i * 3 + 1], S.dir[i * 3 + 2]]
  C.starDir = starDir
  const byName = new Map(), named = new Map(), hip = new Map(); S.hip.forEach((h, i) => h && hip.set(h, i))
  names.forEach(r => { named.set(r[0], r); r[1] && byName.set(r[1], r[0]) })
  C.named = named

  // ---- hand-written objects
  const D = new Map(dso.map(r => [r[0], r])), used = new Set(), usedStar = new Set(), specs = [], sprites = []
  const spec = s => { specs.push(s); return specs.length - 1 }
  for (const o of OBJECTS) {
    const e = { prio: 4, facts: {}, ...o }
    if (o.star !== undefined) {
      const i = typeof o.star === 'number' ? hip.get(o.star) : byName.get(o.star), r = named.get(i); usedStar.add(i)
      Object.assign(e, { name: o.name ?? o.star, star: i, dir: starDir(i), ly: S.ly[i], mag: S.mag[i], con: S.con[i], names: r })
    } else {
      const r = o.ref && D.get(o.ref); if (r) used.add(o.ref)
      const ra = o.ra ?? r[4], de = o.de ?? r[5]
      e.dir = sph(ra, de); e.mag = o.mag ?? r?.[9] ?? undefined; e.con = r ? r[12] : nearestCon(cons, e.dir); e.alt = r ? [r[0], r[1] ? `M ${r[1]}` : ''].filter(Boolean) : []
      e.arcmin = o.size ?? r?.[6] ?? 0
      const cl = o.type === 'cluster', isStar = o.type === 'star' || o.type === 'browndwarf'
      // direction of the long axis; the model's own long axis lies along its x
      const pa = o.look.m === 'galaxy' && r ? (r[8] + 90) * D2R : (o.pa ?? 0) * D2R
      if ((o.gain ?? 1) > 0) sprites.push({ o: e, dir: e.dir, layer: spec(o.look), size: Math.min(e.arcmin, 600) / 60 * D2R / 2, minPx: MIN[o.type] * (.62 + e.prio * .055), t: railT(o.ly), ratio: 1, pa, gain: (o.gain ?? 1) * (cl || isStar ? .8 : 1), mag: 6.4 - e.prio * .95 })
    }
    add(e)
  }
  // ---- the rest of the NGC and friends share a small set of generic looks
  const gen = {
    s0: spec({ m: 'galaxy', arms: 2, pitch: .3, tilt: 1.5708, bulge: .18, seed: 101, c0: '#ffdca6', c1: '#e8d8c8', c2: '#8fb8ff', knots: .8 }), s1: spec({ m: 'galaxy', arms: 3, pitch: .4, tilt: 1.5708, bulge: .12, seed: 107, c0: '#ffe4b8', c1: '#dcdcec', c2: '#8fb0ff', knots: 1 }),
    s2: spec({ m: 'galaxy', arms: 2, pitch: .2, tilt: 1.5708, bulge: .28, seed: 111, c0: '#ffd494', c1: '#ffe2c0', c2: '#b8ccff', knots: .3 }), b0: spec({ m: 'galaxy', arms: 2, pitch: .34, bar: .4, tilt: 1.5708, bulge: .12, seed: 117, c0: '#ffdca6', c1: '#e8d8c8', c2: '#88b0ff', contrast: 1 }),
    b1: spec({ m: 'galaxy', arms: 2, pitch: .5, bar: .3, tilt: 1.5708, bulge: .08, seed: 121, c0: '#ffe4c0', c1: '#d0d8f0', c2: '#90b4ff', knots: 1.2 }), e: spec({ m: 'galaxy', kind: 1, flat: 1, c0: '#ffe4b8', c1: '#ffbe84', seed: 5 }),
    i: spec({ m: 'galaxy', kind: 2, bulge: 0, tilt: 1.5708, seed: 131, c0: '#fff0d8', c1: '#b8c8ff', c2: '#90b0ff', knots: 1.2 }), gc0: spec({ m: 'cluster', seed: 201, c0: 6200, c1: 4300, c2: 9500 }), gc1: spec({ m: 'cluster', seed: 205, core: .1, c0: 6000, c1: 4200, c2: 9500 }),
    o0: spec({ m: 'cluster', open: 1, n: 90, seed: 211, c0: 15000, c1: 9000, c2: 4000 }), o1: spec({ m: 'cluster', open: 1, n: 150, seed: 215, c0: 12000, c1: 7000, c2: 3800 }), o2: spec({ m: 'cluster', open: 1, n: 60, seed: 219, c0: 20000, c1: 12000, c2: 3600 }),
    p0: spec({ m: 'nebula', kind: 1, seed: 221, R: .5, th: .1, turb: .15, fil: .5, dust: .1, c0: '#48c8e8', c1: '#86e6b0', c2: '#ff5b48' }), p1: spec({ m: 'nebula', kind: 2, seed: 225, R: .55, th: .09, turb: .15, dust: .1, c0: '#ffe0a0', c1: '#55d2ea', c2: '#ff5540' }),
    h0: spec({ m: 'nebula', seed: 231, turb: .7, c0: '#bfe6ea', c1: '#ff5f78', c2: '#a32246' }), h1: spec({ m: 'nebula', seed: 235, turb: .9, dust: .9, fil: .7, c0: '#ffd0b0', c1: '#ff5068', c2: '#8a2444' }), r: spec({ m: 'nebula', kind: 4, seed: 241, star: 1, c0: '#d8ecff', c1: '#6aa6ff', c2: '#2c4fb8' })
  }
  dso.forEach((r, i) => {
    if (used.has(r[0]) || DUPES.has(r[0])) return
    const [name, m, common, ty, ra, de, maj, min, pa, mag, ly0, hub, con, est] = r, type = SUBTYPE[ty], gal = type === 'galaxy'
    const hb = /^(E|S0|cD)/.test(hub) ? 'e' : /^I|m$/.test(hub) ? 'i' : /B/.test(hub) ? (i & 1 ? 'b0' : 'b1') : ['s0', 's1', 's2'][/a/.test(hub) ? 2 : i % 2]
    const key = gal ? hb : type === 'galaxygroup' ? 'e' : type === 'globular' ? `gc${i & 1}` : type === 'cluster' ? `o${i % 3}` : type === 'planetary' ? `p${i & 1}` : type === 'reflection' ? 'r' : `h${i & 1}`
    const ly = ly0 || (gal ? 9e7 : type === 'globular' ? 35000 : 5000), mg = mag ?? (gal ? 13 : 9)
    const prio = m ? 3.6 : common ? 2.6 : Math.max(-3, (gal ? 11 : 8) - mg) * .5
    const e = add({ id: name, name: common || (m ? `Messier ${m}` : name), alt: [name, m ? `M ${m}` : ''].filter(Boolean), type, dir: sph(ra, de), ly, lyKnown: !!ly0, lyEst: !!est, mag: mag ?? undefined, arcmin: maj, con, prio, facts: {}, hub, look: { ...specs[gen[key]], seed: i, tilt: gal && min && maj ? Math.max(.12, Math.asin(Math.min(1, min / maj))) : specs[gen[key]].tilt } })
    sprites.push({ o: e, dir: e.dir, layer: gen[key], size: Math.min(maj, 200) / 60 * D2R / 2, minPx: (m || common ? 20 : 9 + Math.max(0, 12 - mg) * 1.6) * (type === 'nebula' ? 1.3 : 1), t: e.t, ratio: gal && min && maj ? Math.max(.16, min / maj) : 1, pa: pa * D2R, gain: gal ? .95 : .7, mag: m ? 5.6 : common ? 7 : gal ? mg - 1.8 : mg + 1 })
  })
  C.specs = specs; C.sprites = sprites

  // ---- remaining named stars
  names.forEach(r => {
    const i = r[0]; if (usedStar.has(i)) return
    const cn = cons[S.con[i]], bay = r[2] ? `${r[2]} ${cn?.gen ?? ''}` : r[3] ? `${r[3]} ${cn?.gen ?? ''}` : ''
    if (!r[1] && !bay) return
    add({ id: `s${i}`, star: i, name: r[1] || bay, alt: r[1] && bay ? [bay] : [], type: 'star', dir: starDir(i), ly: S.ly[i], mag: S.mag[i], con: S.con[i], names: r, prio: r[1] ? Math.min(7.6, 7.4 - S.mag[i] * 1.15) : 3.2 - S.mag[i] * .6, facts: {} })
  })

  // ---- solar system
  for (const k in BODIES) add({ id: k, body: k, dir: [1, 0, 0], ly: 1e-5, prio: { sun: 14, moon: 14, planet: 12, dwarf: 8, planetmoon: 1 }[BODIES[k].type], look: { m: 'body', body: k }, ...BODIES[k] })
  minor.push(['Atlas3I', 'interstellar object', 0, '3I/ATLAS', 1.3564, 6.139, 175.113, 322.157, 128.01, 2460977.98, 11, 4, 0, '2025-07-01', 'ATLAS'])
  C.minor = minor.map(([key, ty, no, desig, q, e, inc, node, peri, tp, H, Gs, r, disc, by], i) => {
    const w = MINOR[key] ?? {}, comet = ty === 'comet', inter = ty === 'interstellar object'
    const type = inter ? 'interstellar' : comet ? 'comet' : ty === 'artificial' ? 'craft' : ty === 'dwarf planet' || key === 'Ceres' ? 'dwarf' : ty === 'asteroid' ? 'asteroid' : 'tno'
    let name = key.replace(/\s*\((19|20)\d\d\)$/, '').replace(/^`/, 'ʻ'); if (comet && !/\/|\(/.test(name) && desig) name = `${desig} (${name})`
    if (/^\d{9,}/.test(name)) name = desig || name
    const facts = { ...w.facts }
    if (disc && !facts.Found) facts.Found = `${disc.slice(0, 4)}${by ? `, ${by}` : ''}`
    if (r > 1 && !facts.Width && !facts.Length) facts.Width = `about ${Math.round(r * 2)} km`
    if (e < 1) facts.Orbit ??= `${(y => y < 3 ? `${Math.round(y * 365.25)} days` : y < 1000 ? `${y.toFixed(1)} years` : `about ${Math.round(y / 100) * 100} years`)((q / (1 - e)) ** 1.5)}`
    const extra = { ...w, name: w.name ?? name, alt: [no ? `${no} ${key}` : '', desig].filter(Boolean) }
    return add({
      id: `m:${key}`, type, dir: [1, 0, 0], ly: 1e-5, prio: comet ? 1 : type === 'asteroid' ? 1.4 : 3, ...extra, facts, look: w.look ?? (comet || inter ? DEFAULT_COMET(i) : type === 'tno' ? { m: 'body', body: 'callisto', yaw: i } : DEFAULT_ROCK(i)),
      comet: comet || (inter && Gs > 1), H, G: Gs, o: orbit(q, e, inc, node, peri, tp), q, e, tp
    })
  })

  // ---- constellations and meteor showers
  cons.forEach((c, i) => {
    const pts = c.lines.flat().map(p => sph(...p)); c.pts = pts; c.dir = sph(c.ra, c.de)
    const st = names.filter(r => S.con[r[0]] === i && r[1]).slice(0, 3).map(r => r[1])
    if (c.lines.length) add({ id: `c${i}`, cons: i, name: c.name, alt: [c.en], type: 'constellation', dir: c.dir, ly: 0, prio: 4 - c.rank, facts: { Meaning: c.en, ...(st.length ? { 'Named stars': st.join(', ') } : {}) }, text: `${c.name}, ${/^(The|An?) /.test(c.en) ? c.en.toLowerCase() : `the ${c.en.toLowerCase()}`}. Its stars only look close together: each one sits at a different distance, lined up by chance from where we stand.` })
  })
  C.showers = SHOWERS.map(([name, ra, de, peak, from, to, rate, src]) => ({ name, peak, from, to, rate, src, dir: sph(ra, de) }))
  return C
}
export function nearestCon(cons, dir) {
  let b = 255, m = 99
  cons.forEach((c, i) => { for (const l of c.lines) for (const p of l) { const s = sep(dir, sph(...p)); if (s < m) { m = s; b = i } } })
  return b
}

const CLASS = { O: ['blue', 'rare, enormous and violently hot'], B: ['blue-white', 'hot and short-lived'], A: ['white', 'like Sirius and Vega'], F: ['yellow-white', 'a little hotter than the Sun'], G: ['yellow', 'the same family as the Sun'], K: ['orange', 'cooler than the Sun and very long-lived'], M: ['red', 'the coolest common kind'], C: ['deep red carbon', 'its outer layers are thick with soot'], S: ['red', 'rich in rare zirconium oxide'], W: ['Wolf-Rayet', 'stripped to its searing core'], D: ['white dwarf', 'the dead core of a star'] }
/** Works out what a star is, and how it should look, from its spectrum and brightness. */
export function describeStar(ci, sp, absMag) {
  const T = 4600 * (1 / (0.92 * ci + 1.7) + 1 / (0.92 * ci + 0.62)), c = (sp || '').match(/[OBAFGKMCSWD]/)?.[0] ?? (T > 10000 ? 'B' : T > 7500 ? 'A' : T > 6000 ? 'F' : T > 5200 ? 'G' : T > 3700 ? 'K' : 'M')
  const lum = /I[ab]|Iab|^c/.test(sp) ? 'supergiant' : /\bII\b|II[^I]|II$/.test(sp) && !/III/.test(sp) ? 'bright giant' : /III/.test(sp) ? 'giant' : /IV/.test(sp) ? 'subgiant' : /V/.test(sp) ? 'dwarf' : absMag == null ? '' : absMag < -5 ? 'supergiant' : absMag < 1.5 && T < 6500 ? 'giant' : 'dwarf'
  const [colr, note] = CLASS[c], L = absMag == null ? 0 : 10 ** (-.4 * (absMag - 4.74)), R = L ? Math.sqrt(L) * (5772 / T) ** 2 : 0
  const kind = c === 'D' ? 'White dwarf' : c === 'W' ? 'Wolf-Rayet star' : `${colr[0].toUpperCase()}${colr.slice(1)} ${lum === 'dwarf' && 'OBAF'.includes(c) ? 'main-sequence star' : lum || 'star'}`
  const big = /giant/.test(lum), sup = /super/.test(lum)
  return {
    kind, note, T, L, R,
    look: { m: 'star', c0: c === 'C' ? '#ff4a1c' : Math.round(T), R: c === 'D' ? .2 : sup ? .86 : big ? .76 : c === 'M' ? .45 : .58, gran: sup && T < 5000 ? .9 : big ? 1.7 : c === 'D' ? 8 : 3.5, act: T > 8000 ? .12 : big ? .5 : .45, corona: T > 8000 ? 1 : .6, spots: T > 7500 ? 0 : .35, limb: big ? .7 : .6 }
  }
}
