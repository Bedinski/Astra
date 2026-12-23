// "See now": what is really visible from here, by eye or in a small telescope, given the light and the weather.
import * as A from './app.js'
import * as E from './astro/ephem.js'
import * as Q from './seeing.js'
import { SIGHTS, STARS, SHAPES, bodyNote, height } from './sights.js'
import { S, store } from './state.js'
import { I } from './icons.js'
import { abroad, clock, hour, nextHour } from './clock.js'
import { clamp, dot, sep } from './astro/math.js'

const el = (t, c, h) => { const e = document.createElement(t); if (c) e.className = c; if (h !== undefined) e.innerHTML = h; return e }
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c])
const WIND = ['north', 'northeast', 'east', 'southeast', 'south', 'southwest', 'west', 'northwest'], HR = 36e5
const altIn = (f, d) => E.altitude(d, f.up), azIn = (f, d) => (Math.atan2(dot(d, f.east), dot(d, f.north)) * 180 / Math.PI + 360) % 360

// ---------------------------------------------------------------- light and weather for this place
let C, light = null, wx = null, rest = { at: '', until: 0 }, busy = null
export const init = cat => { C = cat }
const here = () => `${S.loc.lat.toFixed(1)},${S.loc.lon.toFixed(1)}`
/** town glow: what you chose for this place, or a guess from the cities around it */
async function lightHere(cities) {
  const set = store.get('light', null); if (set && Math.hypot(set.lat - S.loc.lat, set.lon - S.loc.lon) < .25) { light = { at: here(), i: set.i, chosen: true }; return }
  if (light?.at === here() && !light.chosen) return; const c = await cities(); light = { at: here(), i: c && !S.loc.rough ? Q.guessLight(c, S.loc.lat, S.loc.lon) : 1, chosen: false }
}
const chooseLight = i => { store.set('light', { lat: S.loc.lat, lon: S.loc.lon, i }); light = { at: here(), i, chosen: true } }
/** hourly cloud from Open-Meteo, kept for 45 minutes and reused offline while it still covers the hour */
async function weather() { while (busy) await busy; return busy = forecast().finally(() => { busy = null }) }
async function forecast() {
  const at = here(); if (S.loc.rough) { wx = null; return }
  if (wx?.at !== at) { const w = store.get('weather', null); wx = w?.at === at ? w : null }
  if ((wx && Date.now() - wx.got < 45 * 6e4) || (rest.at === at && Date.now() < rest.until)) return
  let wait = 2 // minutes before asking again after a miss; longer when the service says it is busy
  try { const r = await fetch(Q.forecastURL(S.loc.lat, S.loc.lon), { signal: AbortSignal.timeout?.(9000), referrerPolicy: 'no-referrer', credentials: 'omit' }); if (r.status === 429) wait = 60; const hours = r.ok ? Q.readForecast(await r.json()) : null; if (hours?.length && at === here()) { wx = { at, got: Date.now(), hours }; store.set('weather', wx); return } } catch { /* offline: carry on without */ }
  rest = { at, until: Date.now() + wait * 6e4 }
}

// ---------------------------------------------------------------- the sky at one moment
function scene(ms) {
  const j = E.jdOf(ms), f = E.observerFrame(j, S.loc.lat, S.loc.lon), ss = E.solarSystem(j, f.pos), w = Q.weatherAt(wx?.at === here() ? wx.hours : null, ms)
  const c = { sunAlt: altIn(f, ss.sun.dir), sun: ss.sun.dir, moonAlt: altIn(f, ss.moon.dir), moon: ss.moon.dir, moonPhase: ss.moon.phaseAngle, light: light?.i ?? 1, haze: w?.haze ?? 0 }
  return { ms, f, ss, w, c, lim: Q.eyeLimit(Q.skyBrightness(c, 65)) }
}
/** Everything worth looking at in that scene. scope: a basic telescope instead of bare eyes. */
export function visible(s, scope) {
  const { f, ss, c } = s, out = [], reach = scope ? 4.6 : 0, day = c.sunAlt > -1
  const put = (o, group, dir, room, note, rank) => out.push({ o, group, note, rank, room, alt: altIn(f, dir), az: azIn(f, dir) })
  if (c.moonAlt > 1 && ss.moon.phase > .02) put(C.byId.get('moon'), 'solar', ss.moon.dir, 9, bodyNote('moon', ss.moon, scope), 0)
  if (day) return out
  const planets = scope ? ['jupiter', 'saturn', 'venus', 'mars', 'mercury', 'uranus', 'neptune'] : ['venus', 'jupiter', 'saturn', 'mars', 'mercury', 'uranus']
  planets.forEach((k, i) => {
    const b = ss[k], a = altIn(f, b.dir); if (a < (scope ? 8 : 4)) return; const room = Q.spare(c, a, b.dir, b.mag) + reach
    if (room > (k === 'uranus' || k === 'neptune' ? .5 : .2) && (!scope || sep(b.dir, ss.sun.dir) > 14)) put(C.byId.get(k), 'solar', b.dir, room, bodyNote(k, b, scope), 1 + i)
  })
  for (const k in SIGHTS) {
    const g = SIGHTS[k], n = scope ? g.scope : g.eye; if (!n) continue; const o = find(k, g); if (!o) continue; const a = altIn(f, o.dir); if (a < 15) continue
    const room = Q.spare(c, a, o.dir, 0) - n[0]; if (room < 0) continue
    const star = o.star !== undefined; put(o, star ? (scope ? 'pairs' : 'stars') : 'deep', o.dir, room + (star ? .6 : 0), n[1], -room - a / 45 - o.prio / 5)
  }
  if (!scope) {
    const st = []; for (const [i, r] of C.named) { const m = C.stars.mag[i]; if (!r[1] || m > 2.1) continue; const d = C.starDir(i), a = altIn(f, d); if (a < 8) continue; const room = Q.spare(c, a, d, m); if (room > .2 && STARS[r[1]]) st.push([i, room, d, r[1]]) }
    for (const [i, room, d, n] of st.sort((a, b) => b[1] - a[1]).slice(0, 7)) { const o = C.list.find(o => o.star === i); if (o && !out.some(x => x.o === o)) put(o, 'stars', d, room, STARS[n], -room) }
    for (const o of C.list) if (o.type === 'constellation' && SHAPES[o.name]) { const a = altIn(f, o.dir), room = Q.spare(c, a, o.dir, 2.9); if (a > 22 && room > 0) put(o, 'shapes', o.dir, room, SHAPES[o.name], -room - a / 60) }
  }
  return out.sort((a, b) => a.rank - b.rank)
}
const found = new Map()
function find(k, g) { if (!found.has(k)) found.set(k, C.byId.get(k) ?? C.list.find(o => (g.star && o.name === g.star) || o.alt?.includes(k))); return found.get(k) }

/** the live filter for the sky itself */
export function filterFor(kind, ms) {
  const solar = x => x.group === 'solar' && x.o.id !== 'uranus' && x.o.id !== 'neptune'
  const s = scene(ms), v = visible(s, kind === 'scope'); return { kind, at: ms, lim: s.lim, ids: new Set(v.map(x => x.o)), first: v.filter(x => x.o.type !== 'constellation').sort((a, b) => solar(b) - solar(a) || b.alt - a.alt)[0]?.o }
}
/** how something looks from Earth, for its own page */
export const looks = o => { for (const k in SIGHTS) if (find(k, SIGHTS[k]) === o) return SIGHTS[k]; return null }

// ---------------------------------------------------------------- the panel
const GROUPS = { eye: [['solar', 'Moon and planets', 9], ['deep', 'Faint glows', 7], ['stars', 'Bright stars', 7], ['shapes', 'Star patterns', 4]], scope: [['solar', 'Moon and planets', 9], ['deep', 'Clusters, nebulae and galaxies', 12], ['pairs', 'Double stars', 5]] }

export function panel(ui, ms) {
  const n = el('div', 'seen'), kind = () => store.get('seeWith', 'eye'); ui.show('tonight', n); ui.seenFrom = here(); let at = ms, drawn = 0
  const redo = () => { if (ui.kind === 'tonight' && n.isConnected) draw() }
  const draw = () => {
    const now = S.t, sunAlt = E.altitude(A.ephem().sun.dir, E.observerFrame(E.jdOf(now), S.loc.lat, S.loc.lon).up), { lat, lon } = S.loc, sunDir = ui.dirAt(C.byId.get('sun')), j = E.jdOf(now)
    const up = E.riseSet(sunDir, j, lat, lon, -.833), dusk = E.riseSet(sunDir, j, lat, lon, -9.5), lit = sunAlt > -4.5, t0 = lit ? (dusk.set ? E.msOf(dusk.set) : up.set ? E.msOf(up.set) + 40 * 6e4 : now) : now
    const t = at ?? t0, s = scene(t), scope = kind() === 'scope', list = visible(s, scope), live = Math.abs(t - now) < 6e5, w = s.w, box = document.createDocumentFragment()
    const head = live ? 'What you can see now' : at ? `What you can see at ${hour(t)}` : 'What you can see tonight'
    box.append(el('h2', '', head))

    // tools: eyes or telescope
    const seg = el('div', 'seg two'); for (const [k, l] of [['eye', 'Just my eyes'], ['scope', 'Small telescope']]) { const b = el('button', '', l); b.setAttribute('aria-pressed', kind() === k); b.onclick = () => { store.set('seeWith', k); draw() }; seg.append(b) } box.append(seg)

    // conditions
    const stays = up.always === 'up', hours = stays ? [] : night(t0, sunDir), card = el('div', 'cond'), [title, line] = verdict(s, scope, lit && !at, hours, stays)
    card.append(el('b', '', esc(title)), el('p', '', esc(line)))
    if (hours.length > 2) {
      const top = Math.max(...hours.map(h => h.q)), best = top - Math.min(...hours.map(h => h.q)) > .08 ? top - .02 : 9, bar = el('div', 'hours'); hours.forEach((h, i) => { const b = el('button', h.q >= best ? 'best' : '', `<i style="height:${6 + h.q * 46}px"></i>${hours.length <= 7 || i % 2 === 0 ? `<span>${hour(h.ms).replace(/\s/g, ' ')}</span>` : '<span></span>'}`); b.setAttribute('aria-pressed', Math.abs(h.ms - t) < HR / 2); b.setAttribute('aria-label', `${hour(h.ms)}: ${h.w ? h.w.name : 'no forecast'}, ${h.q > .6 ? 'good' : h.q > .3 ? 'fair' : 'poor'} viewing`); b.onclick = () => { at = Math.abs(h.ms - now) < HR / 2 && !lit ? undefined : h.ms; draw() }; bar.append(b) }); card.append(bar)
    }
    if (abroad(t)) card.append(el('small', '', `Times are local to ${esc(S.loc.name || 'that place')}.`))
    if (S.loc.rough) { const b = el('button', 'text', 'Set your place for the right sky and weather'); b.onclick = () => ui.place(); card.append(b) }
    else card.append(el('small', '', w ? 'Weather: <a href="https://open-meteo.com/" target="_blank" rel="noopener">Open-Meteo.com</a>' : drawn ? (wx?.at === here() ? 'The forecast does not reach this time, so cloud is not counted.' : 'No forecast right now, so check for cloud yourself.') : 'Checking the weather'))
    box.append(card)

    if (list.length) { const b = el('button', 'primary wide', `${I.view2}Show only these in the sky`); b.onclick = () => { ui.closeSheet(); A.only(kind(), t, live) }; box.append(b) }
    const hid = w && w.cover > .87
    for (const [g, name, max] of GROUPS[scope ? 'scope' : 'eye']) {
      const L = list.filter(x => x.group === g).slice(0, max); if (!L.length) continue; box.append(el('h3', '', name))
      for (const x of L) { const r = ui.row(x.o, x.note); r.classList.add('tall'); r.lastElementChild.remove(); r.children[1].append(el('small', 'way', `${height(x.alt)} in the ${WIND[Math.round(x.az / 45) % 8]}<i class="${hid ? 'hid' : x.room > 1 ? 'easy' : ''}">${hid ? 'Behind cloud' : x.room > 1 ? 'Easy' : 'Look carefully'}</i>`)); if (x.o.id === 'moon') r.querySelector('b').textContent = ui.phaseName(s.ss.moon); box.append(r) }
    }
    if (!list.length) box.append(el('p', 'lead', 'Nothing is bright enough to pick out at this hour. Try a later one above.'))
    if (scope) box.append(el('p', 'warn', 'Never point a telescope at or near the Sun. It can blind you at once.'))
    ui.events(box, s.ms)

    // town light
    box.append(el('h3', '', 'How dark is it where you are?')); const ls = el('div', 'seg'); Q.LIGHTS.forEach(([l], i) => { const b = el('button', '', l); b.setAttribute('aria-pressed', light?.i === i); b.onclick = () => { chooseLight(i); draw() }; ls.append(b) }); box.append(ls, el('p', 'fineprint', light?.chosen ? 'Chosen by you for this place.' : S.loc.rough ? 'A guess. Pick the one that fits.' : 'Guessed from the towns around you. Change it if it looks wrong.'))
    const y = ui.body.scrollTop, was = n.contains(document.activeElement) ? document.activeElement.textContent : null; n.replaceChildren(box); n.querySelectorAll('.seg').forEach((g, i) => ui.seat(g, `seen${i}`)); if (was) [...n.querySelectorAll('button')].find(b => b.textContent === was)?.focus({ preventScroll: true }); ui.body.scrollTop = y
  }
  light ??= { at: '', i: 1 }; draw()
  Promise.all([lightHere(() => ui.cities()).then(redo), weather()]).then(() => { drawn = 1; redo() })
}

/** hour by hour through the dark */
function night(t0, sunDir) {
  const out = [], rise = E.riseSet(sunDir, E.jdOf(t0), S.loc.lat, S.loc.lon, -.833).rise, end = rise ? E.msOf(rise) : t0 + 12 * HR
  for (let t = nextHour(t0); t < end && out.length < 14; t += HR) { const x = scene(t); if (x.c.sunAlt < -5) out.push({ ms: t, q: Q.quality(x.lim, x.w), w: x.w, lim: x.lim, moon: x.c.moonAlt > 0 && x.ss.moon.phase > .35 }) }
  return out
}
function verdict(s, scope, waiting, hours, stays) {
  if (stays) return ['The Sun stays up', 'It does not set here at this time of year, so no stars come out.']
  const { w, c, lim } = s, cover = w?.cover ?? 0, moon = c.moonAlt > 0 && s.ss.moon.phase > .35, why = []
  const title = c.sunAlt > -1 ? 'Too light for stars' : cover > .87 ? (w.name === 'Fog' ? 'Fogged in' : 'Clouded over') : cover > .55 ? 'Look through the gaps' : c.sunAlt > -9 ? 'Still twilight' : lim > 5.7 ? 'A superb dark sky' : lim > 4.6 ? 'Good viewing' : lim > 3.5 ? 'Fair viewing' : 'Only the brightest things'
  if (w && cover <= .87) why.push(w.name); if (cover > .87) { /* nothing else matters */ } else { if (moon) why.push(s.ss.moon.phase > .8 ? 'bright moonlight' : 'some moonlight'); if (c.light < 2) why.push(c.light ? 'suburban glow' : 'city lights') }
  let n = 0; const st = C.stars; while (n < st.n && st.mag[n] < lim) n++; n = Math.round(n * .42) // about the share of the sky well clear of the horizon
  const count = n < 12 ? 'a handful of stars' : `about ${(n < 100 ? Math.round(n / 10) * 10 : n < 1000 ? Math.round(n / 50) * 50 : Math.round(n / 500) * 500).toLocaleString('en')} stars`
  let line = why.length ? `${why.join(', ')}. ` : ''; line = line && line[0].toUpperCase() + line.slice(1)
  if (cover <= .87 && c.sunAlt < -1) line += scope ? (moon ? 'Best for the Moon, planets and double stars.' : c.light < 2 ? 'Clusters and planets will look best.' : 'Dark enough for faint galaxies.') : `Your eyes can reach ${count}${lim > 5.6 && !moon ? ', and the Milky Way' : ''}.`
  const best = hours.reduce((a, h) => !a || h.q > a.q + .04 ? h : a, null), q = Q.quality(lim, w)
  if (best && best.q > q + .12 && Math.abs(best.ms - s.ms) > HR / 2) line += `${line ? ' ' : ''}Better around ${hour(best.ms)}${best.w && cover - best.w.cover > .3 ? ', when the cloud should thin' : moon && !best.moon ? ', once the Moon is down' : ''}.`
  else if (cover > .87) line += 'No clear spell is forecast before dawn.'
  if (waiting) line = `It is light outside. From ${clock(s.ms)}: ${line[0] ? line[0].toLowerCase() + line.slice(1) : ''}`
  return [title, line]
}
