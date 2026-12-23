import * as A from './app.js'
import * as E from './astro/ephem.js'
import { panel, looks } from './tonight.js'
import { S, store } from './state.js'
import { abroad, clock as at, fromWall, nextHour, nextMidnight, offset, say, wall } from './clock.js'
import { I } from './icons.js'
import { TYPES, CATEGORIES } from './catalog.js'
import { layerOf, lyAt, railT, depthColor, dist, shortDist, km, lightLeft, num } from './depth.js'
import { LANDMARKS, slot, toDepth, toSlider } from './rail.js'
import { JOURNEYS } from './objects.js'
import { clamp, sep, norm, mul, dot, cross, smooth, angDiff, lerp } from './astro/math.js'

const $ = s => document.querySelector(s)
const el = (t, c, h) => { const e = document.createElement(t); if (c) e.className = c; if (h !== undefined) e.innerHTML = h; return e }
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c])
const WIND = ['north', 'northeast', 'east', 'southeast', 'south', 'southwest', 'west', 'northwest'], ABBR = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW']
const cap = t => t[0].toUpperCase() + t.slice(1), touch = () => matchMedia('(pointer: coarse)').matches
const wind = (az, a = WIND) => a[Math.round(az / 45) % 8]
const clock = j => at(E.msOf(j))
const plain = s => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[’'ʻ`*]/g, '')

// what people call things, besides the names in the catalogues
const ALSO = { polaris: 'North Star, Pole Star', alphacen: 'Alpha Centauri, Toliman', sirius: 'Dog Star', pleiades: 'Seven Sisters, Subaru, Matariki', beehive: 'Praesepe', venus: 'Evening Star, Morning Star', sgra: 'Milky Way centre, galactic center', algol: 'Demon Star', tcrb: 'Blaze Star', vanmaanen: 'white dwarf', sun: 'Sol', moon: 'Luna' }
const SHAPE = { 'Ursa Major': 'Big Dipper, Plough, Great Bear', 'Ursa Minor': 'Little Dipper, Little Bear', Crux: 'Southern Cross', Cygnus: 'Northern Cross, Swan', Pegasus: 'Great Square', Sagittarius: 'Teapot', Orion: 'Orion’s Belt' }
const GREEK = Object.fromEntries('α alpha β beta γ gamma δ delta ε epsilon ζ zeta η eta θ theta ι iota κ kappa λ lambda μ mu ν nu ξ xi ο omicron π pi ρ rho σ sigma τ tau υ upsilon φ phi χ chi ψ psi ω omega'.split(' ').reduce((a, v, i) => (i % 2 ? a.at(-1).push(v) : a.push([v]), a), []))
const spell = t => /[α-ω]/.test(t) ? t.replace(/[α-ω]/g, c => GREEK[c] ?? c).replace(/[¹²³⁴⁵⁶⁷⁸⁹⁰]/g, '') : ''
/** how many letters apart two words are, counting a swapped pair as one; gives up past 2 */
export const typos = (a, b) => {
  if (Math.abs(a.length - b.length) > 2) return 9; let p = [], q = Array.from({ length: b.length + 1 }, (_, i) => i)
  for (let i = 1; i <= a.length; i++) { const r = [i]; for (let j = 1; j <= b.length; j++) { r[j] = Math.min(q[j] + 1, r[j - 1] + 1, q[j - 1] + (a[i - 1] !== b[j - 1])); if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) r[j] = Math.min(r[j], p[j - 2] + 1) } p = q; q = r }
  return q[b.length]
}

const far = o => o.ly && o.lyKnown !== false ? shortDist(o.ly) : 'distance unknown'
export class UI {
  constructor(C) {
    this.C = C; this.sheet = $('#sheet'); this.body = this.sheet.querySelector('.body'); this.jobs = []; this.pics = new Map(); this.kind = ''; this.cat = ''; this.q = ''
    C.list.forEach(o => { o.key = plain([o.name, ...(o.alt ?? []), ...(o.alt ?? []).concat(o.name).map(spell), ALSO[o.id] ?? '', o.cons !== undefined ? SHAPE[o.name] ?? '' : ''].filter(Boolean).join(' ').replace(/\b(NGC|IC|M) (\d+)/g, '$1 $2 $1$2')) })
    const lab = { search: 'Search', tonight: 'See now', journeys: 'Journeys', view: 'View' }
    document.querySelectorAll('#dock [data-p]').forEach(b => { b.innerHTML = `${I[b.dataset.p]}<span>${lab[b.dataset.p]}</span>`; b.onclick = () => this.panel(b.dataset.p) })
    $('#where').prepend(el('span', 'ic', I.time)); $('#where').onclick = () => this.panel('time'); $('#now').onclick = () => A.glideTo(Date.now(), true)
    $('#btn-cam').innerHTML = I.cam; $('#btn-cam').hidden = !navigator.mediaDevices?.getUserMedia || !touch(); $('#btn-cam').onclick = () => this.camera()
    $('#chip').onclick = () => S.near && A.open(S.near); $('#guide button').onclick = () => { const f = this.bannerFn; this.bannerFn = null; S.guide = null; this.guide(null); f?.() }
    $('#x').innerHTML = I.close; $('#x').onclick = () => this.closeSheet()
    $('#motion').hidden = !touch(); $('#dock').classList.toggle('four', !touch()); $('#motion').onclick = () => S.mode === 'motion' ? A.freeLook() : A.followPhone(); this.motion()
    this.initRail(); this.initSheet(); addEventListener('popstate', () => {
      if (this.leaving) { this.leaving = false; if (this.kind) this.push(); return } // our own step back; a sheet opened meanwhile needs its entry again
      if (this.pushed) { this.pushed = false; this.closeSheet(true) }
    })
  }
  push() { if (!this.pushed && !this.leaving) { history.pushState({ sheet: 1 }, ''); this.pushed = true } }
  /** Fill in what the city list can tell us: a better first guess at the place, or the hours a chosen city keeps. */
  async settle() {
    const L = S.loc; if (!L.rough && !(L.manual && L.tz === undefined)) return; const c = await this.cities(); if (!c || S.loc !== L) return
    if (!L.rough) return A.setLocation(L.lat, L.lon, false, { name: L.name, manual: true, tz: this.zoneAt(L.lat, L.lon) })
    const same = z => { try { return new Intl.DateTimeFormat('en', { timeZone: z }).resolvedOptions().timeZone } catch { return z } }, mine = same(Intl.DateTimeFormat().resolvedOptions().timeZone), tried = new Map(), r = c.find(r => { if (!tried.has(r[5])) tried.set(r[5], same(r[5]) === mine); return tried.get(r[5]) }); if (r) A.setLocation(r[2], r[3], true, {})
  }
  /** Time zone for bare coordinates: undefined (the phone's own) when it is about as near as any, else the nearest city's, else whole hours by longitude. */
  zoneAt(lat, lon) {
    let b = 900, z = '', own = 1e9; const k = Math.cos(lat * Math.PI / 180), y = new Date().getFullYear(), at = [Date.UTC(y, 0, 15), Date.UTC(y, 6, 15)], mine = new Map()
    for (const r of this.cityList ?? []) { const d = Math.hypot(r[2] - lat, (((r[3] - lon + 540) % 360) - 180) * k) * 111; if (d > 900) continue; if (!mine.has(r[5])) mine.set(r[5], at.every(t => offset(t, r[5]) === offset(t, null))); if (mine.get(r[5])) own = Math.min(own, d); if (d < b) { b = d; z = r[5] } }
    if (z) return own <= b * 2.5 ? undefined : z; const h = Math.round(lon / 15); return `Etc/GMT${h > 0 ? '-' : '+'}${Math.abs(h)}`
  }
  /** says whose clock it is when that is not the phone's */
  whose() { return abroad(S.t) ? S.loc.name ? `${S.loc.name} time` : 'local time there' : '' }
  // ------------------------------------------------------------ small live parts
  motion() { const m = $('#motion'), on = S.mode === 'motion'; m.innerHTML = `<i>${I.compass}</i><span>${on ? 'Following' : 'Follow'}</span>`; m.setAttribute('aria-pressed', on); m.setAttribute('aria-label', on ? 'Following your phone. Tap to explore by touch' : 'Follow your phone') }
  async camera() { const on = await A.toggleCamera(); $('#btn-cam').setAttribute('aria-pressed', on); return on }
  /** The name plate under the ring. It holds still while you sweep: short gaps do not hide it. */
  chip(o) {
    const c = $('#chip'); clearTimeout(this.ct); clearTimeout(this.cp)
    if (this.isOpen() || S.guide || this.bannerFn) { c.hidden = true; return }
    if (!o) { this.ct = setTimeout(() => { c.hidden = true }, 420); return }
    const pic = c.children[0], ph = c.children[3]; c.dataset.id = o.id; c.style.setProperty('--depth', depthColor(o.t)); c.children[1].textContent = o.name
    c.children[2].textContent = o.type === 'constellation' ? this.kindOf(o) : `${this.kindOf(o)}, ${far(o)}`; c.setAttribute('aria-label', `${o.name}. Open details`); c.hidden = false
    const paint = p => { if (c.dataset.id !== o.id) return; pic.width = p.width; pic.height = p.height; pic.getContext('2d').drawImage(p, 0, 0); c.classList.add('pic') }, have = this.pics.get(o.id)
    if (have) paint(have); else { c.classList.remove('pic'); this.cp = setTimeout(() => { const p = el('canvas'); this.jobs.unshift([o, p, paint]) }, 380) }
    ph.innerHTML = I.next
  }
  chipBox() { const w = innerWidth, h = innerHeight; return [w / 2 - 140, h - 182, w / 2 + 140, h - 96] }
  guide(name, line = '') { const g = $('#guide'); g.hidden = !name; if (name) { $('#chip').hidden = true; g.querySelector('b').textContent = name; g.querySelector('span').textContent = line; g.querySelector('button').textContent = this.bannerFn ? 'Done' : 'Stop'; g.style.setProperty('--depth', S.guide ? depthColor(S.guide.t) : '#fff0d0') } else if (S.near) this.chip(S.near) }
  /** Slide the whole sky sideways by hand, for phones without a trustworthy compass. */
  align() { this.closeSheet(); S.guide = null; S.aligning = true; this.bannerFn = () => { S.aligning = false; A.toast('Lined up.') }; this.guide('Line up the sky', 'Drag sideways until it matches') }
  /** Three things worth knowing, each shown once, at the moment it is useful. */
  hint(now) {
    const h = $('#hint'), hide = () => { h.classList.remove('on'); this.hAt = now; this.hOn = null }
    if (this.hOn) { if (this.isOpen() || S.guide || now - this.hOn.at > 7000 || this.hOn.done()) hide(); return }
    if (this.isOpen() || this.railEl.classList.contains('open') || !$('#mark').hidden || S.guide || S.sweep || S.fly || S.quiet || this.bannerFn || $('#toast').classList.contains('on') || now - (this.hAt ??= now) < 2600) return
    const seen = store.get('hints', []), f0 = S.fov, d0 = S.focus.to, all = [
      ['tap', () => !$('#chip').hidden, 'Tap the name to see it up close', 'below', () => $('#chip').hidden],
      ['marks', () => seen.includes('tap'), 'Touch a picture to travel there', 'beside', () => S.focus.to !== d0],
      ['zoom', () => seen.includes('marks') && touch(), 'Pinch to zoom in', 'below', () => Math.abs(S.fov - f0) > 4]]
    const n = all.find(x => !seen.includes(x[0]) && x[1]()); if (!n) return
    store.set('hints', [...seen, n[0]]); h.textContent = n[2]; h.className = `on ${n[3]}`; this.hOn = { at: now, done: n[4] }
  }
  frame(now) {
    if (now - (this.at ?? 0) > 180) {
      this.at = now; const v = A.viewENU(), az = (Math.atan2(v[0], v[1]) * 180 / Math.PI + 360) % 360, al = Math.round(Math.asin(clamp(v[2], -1, 1)) * 180 / Math.PI)
      $('#heading b').textContent = cap(wind(az)); $('#heading span').textContent = al < -2 ? 'below horizon' : `${Math.max(0, al)}° up`
      const c = S.live ? at(S.t) : say(S.t, { month: 'short', day: 'numeric', ...(wall(S.t).getUTCFullYear() !== new Date().getFullYear() ? { year: 'numeric' } : {}), hour: 'numeric', minute: '2-digit' }), city = S.live && abroad(S.t) ? S.loc.name || 'there' : ''; if (c + city !== this.said) { this.said = c + city; $('#clock').innerHTML = `${esc(c)}${city ? `<small>${esc(city)}</small>` : ''}` } document.body.classList.toggle('away', !S.live); $('#now').hidden = S.live
      if (S.ready) this.hint(now)
      this.markPill(); if (this.railJobs.length && S.ready && !S.hero && !S.fly && !S.sweep && !this.jobs.length) this.jobs.push(this.railJobs.shift())
      if (this.kind === 'time') this.drawTime()
      if (this.kind === 'tonight' && this.seenFrom !== `${S.loc.lat.toFixed(1)},${S.loc.lon.toFixed(1)}`) this.tonight() // the place arrived while the list was open
      if (this.kind === 'detail' && S.sel && now - (this.nowAt ?? 0) > 2000) { this.nowAt = now; this.liveNow() }
    }
    if (this.jobs.length && !S.hero && !S.fly) { const [o, c, cb, opt] = this.jobs.shift(); if (cb || c.isConnected) { A.thumb(o, c, opt); if (c.width > 1 && !opt) { this.pics.set(o.id, c); if (this.pics.size > 140) this.pics.delete(this.pics.keys().next().value) } cb?.(c) } }
  }
  kindOf(o) {
    if (o.facts?.Kind && o.type !== 'neutron') return o.facts.Kind.split(',')[0]
    if (o.star !== undefined && o.type === 'star') return A.starInfo(o).kind
    if (o.type === 'neutron') return o.facts?.Kind ?? 'Pulsar'
    if (o.type === 'galaxy' && o.hub) return /^E|cD/.test(o.hub) ? 'Elliptical galaxy' : /^S0/.test(o.hub) ? 'Lens-shaped galaxy' : /^S?I/.test(o.hub) ? 'Irregular galaxy' : /^SB/.test(o.hub) ? 'Barred spiral galaxy' : /^S/.test(o.hub) ? 'Spiral galaxy' : 'Galaxy'
    return TYPES[o.type]?.[0] ?? ''
  }

  // ------------------------------------------------------------ depth rail
  initRail() {
    const r = this.railEl = $('#rail'), track = r.querySelector('.track'); let down = null
    const at = e => { const b = track.getBoundingClientRect(); return [clamp((b.bottom - e.clientY) / b.height), b.height] }
    const move = (e, tap) => { // a touch lands on the nearest landmark; a drag runs free between them, with a light pull near each
      const [u, h] = at(e), n = this.marks.length, i = clamp(Math.floor(u * n), 0, n - 1), hold = tap || Math.abs(u - slot(i, n)) * h < Math.min(8, h / n * .3)
      const m = hold ? this.marks[i] : null; if (m && m !== this.mark) navigator.vibrate?.(6); A.focusDepth(m ? m.o.t : toDepth(this.depths(), u)); this.readout(true)
    }
    const up = e => { if (!down) return; const d = down; down = null; r.classList.remove('drag'); if (e.type === 'pointerup' && d.m && !d.moved) this.goMark(d.m); else this.linger() }
    r.onpointerdown = e => {
      S.sweep = false; clearTimeout(this.rt); r.setPointerCapture(e.pointerId); const b = r.classList.contains('open') && e.target.closest('.mk b')
      down = { y: e.clientY, moved: false, m: b ? this.marks.find(m => m.el === b.parentNode) : null }; r.classList.add('drag'); this.railOpen(true); if (!down.m) move(e, true)
    }
    r.onpointermove = e => { if (!down) return; if (!down.moved && Math.abs(e.clientY - down.y) < 5) return; down.moved = true; move(e) }
    r.onpointerup = r.onpointercancel = up
    r.onkeydown = e => {
      if (e.key === 'Escape') { this.railOpen(false); this.readout(false); return A.focusDepth(S.focus.to, false) }
      if (e.key === 'Enter' && this.mark) { e.preventDefault(); return this.goMark(this.mark) }
      const d = { ArrowUp: 1, ArrowRight: 1, PageUp: 1, ArrowDown: -1, ArrowLeft: -1, PageDown: -1 }[e.key], M = this.marks, t = S.focus.to; if (!d && e.key !== 'Home' && e.key !== 'End') return; e.preventDefault()
      const m = e.key === 'Home' ? M[0] : e.key === 'End' ? M.at(-1) : d > 0 ? M.find(m => m.o.t > t + .001) ?? M.at(-1) : M.findLast(m => m.o.t < t - .001) ?? M[0]
      S.sweep = false; A.focusDepth(m.o.t); this.railOpen(true); this.readout(true); this.linger()
    }
    $('#only').onclick = () => A.only(null)
    $('#rail-all').onclick = () => { S.sweep = false; A.focusDepth(S.focus.to, false); this.railOpen(false); this.readout(false) }
    $('#mark').onclick = () => this.mark && this.goMark(this.mark)
    this.buildMarks(); addEventListener('resize', () => this.buildMarks())
  }
  /** Well-known objects strung along the line, evenly spaced, so each is easy to touch. */
  buildMarks() {
    const r = this.railEl, h = r.querySelector('.track').getBoundingClientRect().height, few = h < 290, box = r.querySelector('.marks'); if (this.marks && this.few === few) return
    this.few = few; this.marks = LANDMARKS.filter(l => (l[2] || !few) && this.C.byId.get(l[0])?.t !== undefined).map(l => ({ o: this.C.byId.get(l[0]), name: l[1] })); const n = this.marks.length; this.railJobs = []
    box.replaceChildren(...this.marks.map((m, i) => {
      const e = m.el = el('span', 'mk', `<canvas></canvas><b>${esc(m.name)}</b>`), c = e.firstChild; e.style.bottom = `${slot(i, n) * 100}%`; e.style.setProperty('--c', depthColor(m.o.t))
      const paint = p => { const k = p.width * ({ galaxy: .27, nebula: .17, remnant: .15 }[m.o.type] ?? .09); c.width = c.height = 78; c.getContext('2d').drawImage(p, k, k, p.width - 2 * k, p.height - 2 * k, 0, 0, 78, 78) }, moon = m.o.id === 'moon', have = !moon && this.pics.get(m.o.id)
      if (have) paint(have); else this.railJobs.push([m.o, el('canvas'), paint, moon ? { full: true } : undefined]); return e
    }))
    const ts = this.depths(); r.querySelector('.track').style.background = `linear-gradient(to top,${Array.from({ length: 13 }, (_, i) => depthColor(toDepth(ts, i / 12))).join(',')})`; this.rail()
  }
  depths() { return this.marks.map(m => m.o.t) }
  railOpen(on) { this.railEl.classList.toggle('open', on); this.markPill() }
  linger() { clearTimeout(this.rt); this.rt = setTimeout(() => { this.railOpen(false); this.readout(false) }, 2600) }
  /** Take me there: turn the view to it, or point the way when the view is following the phone. */
  goMark(m) { clearTimeout(this.rt); this.railOpen(false); this.readout(false); A.focusDepth(m.o.t); A.guideTo(m.o); this.markPill() }
  markPill() {
    const p = $('#mark'), m = this.mark, r = this.railEl, on = !!m && !!S.focus.want && !r.classList.contains('open') && !S.guide && !S.fly && !S.sweep && S.near !== m.o && !this.isOpen() && !this.bannerFn
    r.classList.toggle('named', on); p.hidden = !on; if (!on || p.dataset.id === m.o.id && this.pillH === innerHeight) return
    const b = r.querySelector('.track').getBoundingClientRect(); this.pillH = innerHeight; p.dataset.id = m.o.id; p.style.top = `${b.bottom - b.height * slot(this.marks.indexOf(m), this.marks.length) - 25}px`
    p.innerHTML = `<span><b>${esc(m.name)}</b><small>${shortDist(m.o.ly)}</small></span>${I.target}`; p.setAttribute('aria-label', `Find ${m.name} in the sky`)
  }
  markBox() { const p = $('#mark'); if (p.hidden) return []; const y = parseFloat(p.style.top); return [[innerWidth - 62 - p.offsetWidth, y, innerWidth, y + 50]] }
  rail() {
    const f = S.focus, r = this.railEl; if (!r || !this.marks) return; const th = r.querySelector('.thumb'), m = this.mark = f.want ? this.marks.find(m => Math.abs(m.o.t - f.to) < .0012) ?? null : null
    this.marks.forEach(x => x.el.classList.toggle('on', x === m)); th.style.bottom = `${toSlider(this.depths(), f.to) * 100}%`; r.classList.toggle('all', !f.want); $('#rail-all').hidden = !f.want
    th.querySelector('b').textContent = f.want ? shortDist(this.nice(lyAt(f.to))) : ''; document.documentElement.style.setProperty('--depth', f.want ? depthColor(f.to) : '#fff0d0')
    r.setAttribute('aria-valuenow', Math.round(f.to * 100)); r.setAttribute('aria-valuetext', m ? `${m.name}, ${dist(m.o.ly)}` : f.want ? `${layerOf(f.to).name}, ${dist(this.nice(lyAt(f.to)))}` : 'All distances'); this.markPill()
  }
  nice(ly) { const p = 10 ** (Math.floor(Math.log10(ly)) - 1); return Math.round(ly / p) * p }
  readout(on) {
    const d = $('#depth'); d.classList.toggle('on', on); S.reading = on; if (!on) return; document.body.classList.toggle('railing', this.railEl.classList.contains('open')); const m = this.mark, t = S.focus.to, ly = m ? m.o.ly : this.nice(lyAt(t)), l = layerOf(t)
    const gap = !m && ly > .02 && ly < 3.5; d.children[0].textContent = m ? m.name : gap ? 'The gap between' : l.name; d.children[1].innerHTML = dist(ly).split(' ').map(w => `<span>${w}</span>`).join(' '); d.children[2].textContent = gap ? 'Nothing but scattered comets out here, all the way to the next star.' : lightLeft(ly)
  }

  // ------------------------------------------------------------ sheet mechanics
  initSheet() {
    const s = this.sheet, g = s.querySelector('.grab'), side = () => innerWidth > innerHeight; let y0 = 0, dy = 0, on = false, t0 = 0
    const start = y => { on = true; y0 = y; dy = 0; t0 = performance.now(); s.style.transition = 'none' }
    const move = y => { if (!on) return; dy = y - y0; s.style.transform = side() ? '' : `translateY(${dy > 0 ? dy : dy * .12}px)` }
    const end = tap => { if (!on) return; on = false; s.style.transition = ''; s.style.transform = ''; const v = dy / Math.max(1, performance.now() - t0), det = this.kind === 'detail'
      if (dy > 110 || (v > .55 && dy > 24)) { if (det && s.classList.contains('tall') && dy < 260 && v < 1.2) s.classList.remove('tall'); else this.closeSheet() } else if (det && dy < -30) s.classList.add('tall'); else if (tap && Math.abs(dy) < 5) { if (det) s.classList.toggle('tall'); else this.closeSheet() } }
    g.onpointerdown = e => { g.setPointerCapture(e.pointerId); start(e.clientY) }; g.onpointermove = e => move(e.clientY); g.onpointerup = () => end(true); g.onpointercancel = () => end(false); g.onkeydown = e => { if (e.key === 'Enter' || e.key === ' ') this.closeSheet() }
    this.body.addEventListener('scroll', () => s.classList.toggle('scrolled', this.body.scrollTop > 4), { passive: true })
    // the content drags the sheet too: down from its top edge to dismiss, up to open a short sheet fully
    const b = this.body; let a = null
    b.addEventListener('touchstart', e => { a = e.touches.length === 1 && !e.target.closest('#ribbon,input,.cats') ? [e.touches[0].clientX, e.touches[0].clientY, b.scrollTop] : null }, { passive: true })
    b.addEventListener('touchmove', e => { if (!a || side()) return; const y = e.touches[0].clientY, ddx = Math.abs(e.touches[0].clientX - a[0]), ddy = y - a[1]
      if (!on) { if (Math.abs(ddy) < 7 || ddx > Math.abs(ddy)) return; if ((ddy > 0 && b.scrollTop <= 0 && a[2] <= 0) || (ddy < 0 && this.kind === 'detail' && !s.classList.contains('tall'))) start(y); else { a = null; return } }
      if (e.cancelable) e.preventDefault(); move(y) }, { passive: false })
    b.addEventListener('touchend', () => end(false)); b.addEventListener('touchcancel', () => end(false))
  }
  isOpen() { return !!this.kind }
  sheetHeight() { return this.kind ? this.sheet.offsetHeight : 0 }
  show(kind, node, cls = '') {
    this.kind = kind; this.body.replaceChildren(node); this.body.scrollTop = 0; this.sheet.className = `open ${cls}`; this.sheet.inert = false; this.sheet.setAttribute('aria-hidden', 'false'); this.sheet.setAttribute('aria-label', { search: 'Search', tonight: 'See now', journeys: 'Journeys', view: 'View', time: 'Time', place: 'Your place' }[kind] ?? S.sel?.name ?? 'Details')
    if (!this.sheet.contains(document.activeElement)) { const a = document.activeElement; if (a !== document.body) this.opener = a; this.sheet.focus({ preventScroll: true }) }
    $('#chip').hidden = true; this.bannerFn = null; $('#guide').hidden = true; if (S.guide) S.guide = null; document.body.classList.add('sheeted')
    this.push()
    if (!(kind === 'detail')) { document.body.classList.remove('quiet'); S.quiet = false }
  }
  closeSheet(fromPop) {
    if (!this.kind) return; const was = this.kind; this.kind = ''; this.sheet.classList.remove('open', 'tall', 'scrolled'); document.body.classList.remove('sheeted'); this.sheet.inert = true; this.sheet.setAttribute('aria-hidden', 'true'); S.aligning = false; S.near = null; document.activeElement?.blur?.(); if (this.opener?.isConnected) this.opener.focus({ preventScroll: true }); this.opener = null
    if (was === 'detail') A.close(); if (this.pushed && !fromPop) { this.pushed = false; this.leaving = true; history.back() }
  }
  panel(p) { if (this.kind === p) return this.closeSheet(); this[p]() }

  // ------------------------------------------------------------ lists
  row(o, extra) {
    const r = el('button', 'row'), a = o.type === 'constellation' ? null : A.altAz(o.dir), pic = this.pics.get(o.id); let c
    if (o.type === 'constellation') { c = el('span', 'ph', I.stars) } else { c = el('canvas'); c.width = c.height = 1; if (pic) { c.width = c.height = pic.width; c.getContext('2d').drawImage(pic, 0, 0) } }
    const t = el('span', '', `<b>${esc(o.name)}</b><small>${esc(extra ?? (o.type === 'constellation' ? o.alt[0] : `${this.kindOf(o)}, ${far(o)}`))}</small>`), h = A.altAz(o.dir)
    r.append(c, t, el('em', h.alt > 0 ? 'up' : '', extra ? '' : h.alt > 0 ? `${Math.round(h.alt)}° ${wind(h.az, ABBR)}` : 'Not up now')); r.onclick = () => { A.open(o) }
    if (!pic && o.type !== 'constellation') { this.io ??= new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting) { this.io.unobserve(e.target); this.jobs.push([e.target.o, e.target]) } }), { root: this.body, rootMargin: '120px' }); c.o = o; requestAnimationFrame(() => this.io.observe(c)) }
    return r
  }
  search() {
    this.jobs = []; const n = el('div'), f = el('label', 'find', `${I.search}<input type="search" placeholder="Saturn, black hole, M31" autocomplete="off" autocorrect="off" spellcheck="false" enterkeyhint="search" aria-label="Search the sky">`), cats = el('div', 'cats'), list = el('div'), inp = f.querySelector('input')
    inp.value = this.q; inp.oninput = () => { this.q = inp.value; fill() }
    for (const [k, l] of CATEGORIES) { const b = el('button', '', l); b.dataset.k = k; b.onclick = () => { this.cat = this.cat === k ? '' : k; fill() }; cats.append(b) }
    const fill = () => {
      cats.querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', b.dataset.k === this.cat)); const q = plain(this.q.trim()), out = []
      for (const o of this.C.list) {
        if (this.cat && TYPES[o.type][1] !== this.cat) continue; if (o.type === 'planetmoon' && !q && this.cat !== 'planets') continue; let s = o.prio
        if (q) { const i = o.key.indexOf(q), k = plain(`${this.kindOf(o)} ${TYPES[o.type][0]}`); if (i === 0) s += 100 - o.key.length * .1; else if (i > 0 && o.key[i - 1] === ' ') s += 60; else if (i > 0) s += 30; else if (k.includes(q)) s += 10; else if (q.length > 2 && o.type === 'constellation' && plain(o.alt[0]).includes(q)) s += 40; else continue }
        out.push([s, o])
      }
      out.sort((a, b) => b[0] - a[0]); list.replaceChildren(...out.slice(0, 60).map(x => this.row(x[1]))); if (!out.length) { const near = q.length > 4 ? this.C.list.filter(o => o.prio > 0).map(o => [Math.min(...[plain(o.name), ...plain(o.name).split(' ')].map(w => typos(q, w))), o]).filter(x => x[0] <= (q.length > 6 ? 2 : 1)).sort((a, b) => a[0] - b[0] || b[1].prio - a[1].prio).slice(0, 4) : []; list.append(el('p', 'empty', `Nothing called “${esc(this.q)}”. ${near.length ? 'Did you mean one of these?' : 'Try a catalogue number such as M42 or NGC 7000.'}`), ...near.map(x => this.row(x[1]))) } this.body.scrollTop = 0
    }
    n.append(f, cats, list); this.show('search', n); fill(); if (matchMedia('(pointer: fine)').matches) inp.focus()
  }
  journeys() {
    const n = el('div', '', '<h2>Journeys</h2><p class="lead">Short guided flights. Each stop is where it really is in your sky.</p>')
    for (const j of JOURNEYS) { const b = el('button', 'jour', `<b>${j.name}</b><small>${j.sub}</small><span class="dots"></span>`), d = b.querySelector('.dots'); j.stops.forEach(([id]) => { const o = this.C.byId.get(id), i = el('i'); i.style.left = `${o.t * 100}%`; i.style.background = depthColor(o.t); d.append(i) }); b.onclick = () => this.step(j, 0); n.append(b) }
    this.show('journeys', n)
  }
  step(j, i) { const [id] = j.stops[i], o = this.C.byId.get(id); S.journey = { j, i }; A.open(o, { depth: true, ms: 2000 }); A.drone.chime(o.t) }

  // ------------------------------------------------------------ details
  detail(o) {
    const n = el('div'), J = S.journey, info = o.star !== undefined ? A.starInfo(o) : null, con = this.C.cons[o.con]; this.sheet.style.setProperty('--depth', depthColor(o.t || .4))
    if (J) n.append(el('div', 'jhead', `<span>${esc(J.j.name)}, ${J.i + 1} of ${J.j.stops.length}</span><div>${J.j.stops.map((_, k) => `<i class="${k <= J.i ? 'on' : ''}"></i>`).join('')}</div>`))
    const k = this.kindOf(o), alt = (o.alt ?? []).filter(a => a && a !== o.name).join(', ')
    n.append(el('p', 'kind', esc(k + (con && o.type !== 'constellation' && !o.eph && !o.o ? ` in ${con.name}` : ''))), el('h2', '', esc(o.name)))
    if (alt && o.type !== 'constellation') n.append(el('p', 'lead', esc(alt)))
    if (o.type !== 'constellation') {
      const near = o.ly && o.ly < .02, unk = !o.ly || o.lyKnown === false
      n.append(el('p', 'far', unk ? 'Distance not well measured' : (o.lyEst ? 'About ' : '') + esc(dist(o.ly)) + (near ? `<span class="then">, ${km(o.ly)}</span>` : '')))
      if (!unk) { n.append(el('p', 'then', lightLeft(o.ly, new Date(S.t).getFullYear()))); const L = el('div', 'ladder', `<i style="left:${clamp(o.t, .02, .98) * 100}%"></i><span style="left:0">Moon</span><span style="left:31%;transform:translateX(-50%)">Stars</span><span style="left:67%;transform:translateX(-50%)">Galaxies</span><span style="right:0">First light</span>`); L.setAttribute('aria-hidden', 'true'); n.append(L) }
    }
    if (J) {
      const { j, i } = J, nx = j.stops[i + 1], w = el('div', 'acts jnav'), pv = el('button', 'second', I.prev), go = el('button', 'primary', nx ? `<span>Next: ${esc(this.C.byId.get(nx[0]).name)}</span>${I.next}` : 'Finish the journey')
      n.append(el('p', 'jline', esc(j.stops[i][1]))); pv.setAttribute('aria-label', 'Previous stop'); pv.disabled = !i; pv.onclick = () => this.step(j, i - 1); go.onclick = () => nx ? this.step(j, i + 1) : this.closeSheet(); w.append(pv, go); n.append(w)
    }
    n.append(el('p', 'story', esc(o.text ?? this.autoText(o, info))))
    const lk = !J && looks(o); if (lk) n.append(el('div', 'looks', [['By eye', lk.eye], ['Small telescope', lk.scope]].filter(x => x[1]).map(x => `<p><b>${x[0]}</b>${esc(x[1][1])}</p>`).join('')))
    const acts = el('div', 'acts'), a1 = el('button', J ? 'second' : 'primary', `${I.target}${S.mode === 'motion' || matchMedia('(pointer: coarse)').matches ? 'Find in sky' : 'Show in sky'}`), a2 = el('button', 'second', `${I.share}Share`)
    a1.onclick = async () => { const coarse = matchMedia('(pointer: coarse)').matches; this.closeSheet(); if (coarse && S.mode !== 'motion') await A.followPhone(true); A.guideTo(o) }; a2.onclick = () => this.share(o); acts.append(a1, a2); n.append(acts)
    this.nowBox = el('div', 'now'); n.append(this.nowBox)
    const F = Object.entries(this.facts(o, info)); if (F.length) n.append(el('dl', '', F.map(([a, b]) => `<dt>${esc(a)}</dt><dd>${esc(b)}</dd>`).join('')))
    if (S.mode === 'motion' && (o.prio >= 7) && o.type !== 'constellation') { const b = el('button', 'text', 'Sky not lined up? Fix it with this'); b.style.margin = '14px 0 0 -12px'; b.onclick = () => this.alignTo(o); n.append(b) }
    this.show('detail', n, 'detail'); this.nowAt = 0; this.rs = null; this.liveNow()
  }
  autoText(o, i) {
    if (o.type === 'star' && i) { const L = i.L, k = i.kind.toLowerCase(), an = /^[aeiou]/.test(k) ? 'An' : 'A'; return `${an} ${k}: ${i.note}. ${L ? `It shines with the light of ${L >= 1.5 ? `${num(L < 100 ? Math.round(L) : +L.toPrecision(2))} Suns` : `${L < .01 ? 'less than one hundredth' : `about ${Math.max(1, Math.round(L * 100))}%`} of the Sun`}` + (i.R > 3 ? ` and is roughly ${num(+i.R.toPrecision(2))} times as wide.` : '.') : 'Its distance is too great to measure well, so it must be very bright.'}` }
    return { galaxy: 'An island of billions of stars, far outside our own Milky Way. The stars you see around it are all much closer, inside our own galaxy.', galaxygroup: 'Several galaxies held together by their shared gravity.', cluster: 'Stars born together from one cloud of gas, still travelling as a family. In time they will drift apart.', globular: 'A tight ball of ancient stars, most of them more than ten billion years old, circling our galaxy like a satellite.', planetary: 'The glowing shell of a dying star about the size of the Sun. It will fade into space within some tens of thousands of years.', nebula: 'A cloud of gas and dust between the stars, lit from within by hot young suns.', reflection: 'A dust cloud that shines only because a nearby star lights it up.', remnant: 'What is left of an exploded star.', asteroid: 'A leftover building block from when the planets formed, 4.6 billion years ago. The shape shown here is an artist’s guess.', comet: 'A lump of ice and dust that grows a glowing coma and tails when the Sun warms it. The view here shows it at its best, whatever it is doing today.', tno: 'A frozen world beyond Neptune, barely more than a dot even in the largest telescopes. Its look here is a guess.', dwarf: 'A small round world that shares its orbit with other bodies.' }[o.type] ?? ''
  }
  facts(o, i) {
    const f = {}, e = o.eph
    if (e && o.type === 'moon') { f.Phase = this.phaseName(e); f.Lit = `${Math.round(e.phase * 100)}%` } else if (e?.phase < .97 && o.type === 'planet') f['Sunlit side'] = `${Math.round(e.phase * 100)}% facing us`
    Object.assign(f, o.facts)
    if (o.mag !== undefined && o.type !== 'constellation') f.Brightness = `Magnitude ${o.mag.toFixed(1).replace('-', '−')}`
    if (i && o.type === 'star' && o.star !== undefined) { f['Surface'] = `about ${num(Math.round(i.T / 100) * 100)} K`; const r = o.names; if (r?.[4]) f['Spectral type'] = r[4] }
    if (o.arcmin > 25) f['Size in the sky'] = `${(o.arcmin / 31).toFixed(1).replace(/\.0$/, '')} full Moons wide`; if (o.helio) f['From the Sun'] = `${Math.hypot(...o.helio).toFixed(2)} times Earth’s distance`
    return f
  }
  phaseName(m) { const p = m.phase, w = m.waxing; return p < .02 ? 'New Moon' : p > .985 ? 'Full Moon' : Math.abs(p - .5) < .06 ? (w ? 'First quarter' : 'Last quarter') : p < .5 ? (w ? 'Waxing crescent' : 'Waning crescent') : w ? 'Waxing gibbous' : 'Waning gibbous' }
  dirAt(o) { if (o.id === 'moon') return (t, f) => norm(E.moon(t + E.deltaT(t)).map((v, i) => v - f.pos[i])); if (o.id === 'sun') return t => norm(mul(E.helio('earth', t + E.deltaT(t)), -1)); const d = o.dir; return () => d }
  liveNow() {
    const o = S.sel ?? (this.kind === 'detail' ? null : null); if (!this.nowBox || !o) { if (this.nowBox && !o) this.nowBox.remove(); return }
    const h = A.altAz(o.dir), up = h.alt > 0; const moved = this.rs && (S.t < this.rsAt - 6e5 || S.t > this.rsAt + 36e5 || [this.rs.rise, this.rs.set].some(j => j && E.msOf(j) < S.t) || this.rsLoc !== S.loc); if (moved || !this.rs) { this.rs = null; this.rsAt = S.t; this.rsLoc = S.loc }
    this.rs ??= E.riseSet(this.dirAt(o), A.jd(), S.loc.lat, S.loc.lon, o.id === 'sun' ? -.833 : o.id === 'moon' ? .125 : -.567)
    const r = this.rs, high = h.alt > 60 ? 'Almost overhead' : h.alt > 35 ? 'High' : h.alt > 12 ? 'Partway up' : 'Low'
    const next = r.always === 'down' ? 'It never rises from where you are.' : r.always === 'up' ? 'It never sets from where you are.' : up ? (r.set ? `Sets at ${clock(r.set)}.` : '') : r.rise ? `Rises at ${clock(r.rise)}.` : ''
    this.nowBox.innerHTML = `<p><b>${up ? `${high} in the ${wind(h.az)}, ${Math.round(h.alt)}° up.` : `Below the ${wind(h.az)}ern horizon right now.`}</b> ${next}</p><p>${this.seeing(o)}</p>`
  }
  seeing(o) {
    if (o.type === 'sun') return 'Never look at the Sun without a proper solar filter.'
    if (o.type === 'blackhole' && o.mag === undefined) return 'No telescope shows the black hole itself. Astra draws it far larger than it looks from here.'
    const m = o.mag; if (m === undefined) return o.type === 'neutron' || o.type === 'remnant' ? 'Seen mainly by radio and X-ray telescopes.' : 'Too faint or spread out for the eye alone.'
    const sun = o.eph && o.type !== 'sun' ? sep(o.dir, A.ephem().sun.dir) : 180; if (o.type === 'moon' && sun < 9) return 'New Moon. It is too close to the Sun to see right now.'; if (sun < 11) return 'Too close to the Sun to see right now.'
    const x = o.arcmin > 8 ? m + 1.3 : m; return x < 3.5 ? 'Easy to see with your eyes alone, even from a city.' : x < 6 ? 'Visible to the naked eye under a dark sky.' : x < 9.5 ? 'Within reach of binoculars.' : x < 13.5 ? 'Needs a backyard telescope.' : x < 20 ? 'Needs a large telescope.' : 'Only the largest observatories can see it.'
  }
  alignTo(o) { this.closeSheet(); this.bannerFn = () => { const v = A.viewENU(), az = Math.atan2(v[0], v[1]) * 180 / Math.PI; A.motion.user += angDiff(A.altAz(o.dir).az, az); A.toast('Lined up.') }; this.guide(o.name, 'Aim the ring at the real one') }

  // ------------------------------------------------------------ tonight
  tonight() { panel(this) }
  /** meteor showers and close pairings on that night */
  events(n, ms) {
    const C = this.C, now = E.jdOf(ms), f = E.observerFrame(now, S.loc.lat, S.loc.lon), ss = E.solarSystem(now, f.pos), altAt = d => E.altitude(d, f.up), azAt = d => (Math.atan2(dot(d, f.east), dot(d, f.north)) * 180 / Math.PI + 360) % 360
    const ev = [], names = ['moon', 'mercury', 'venus', 'mars', 'jupiter', 'saturn']; for (let i = 0; i < names.length; i++) for (let j = i + 1; j < names.length; j++) { const s = sep(ss[names[i]].dir, ss[names[j]].dir); if (s < 6 && altAt(ss[names[i]].dir) > 0) ev.push([`${C.byId.get(names[i]).name} and ${C.byId.get(names[j]).name} are close together`, `Only ${s.toFixed(1)}° apart in the ${wind(azAt(ss[names[i]].dir))}.`, C.byId.get(names[j])]) }
    const d = new Date(wall(ms).toISOString().slice(0, 19)), doy = (mo, da) => mo * 31 + da, td = doy(d.getMonth() + 1, d.getDate())
    for (const s of C.showers) { const a = doy(...s.from), b = doy(...s.to), wrap = a > b; if (wrap ? td >= a || td <= b : td >= a && td <= b) { const pk = new Date(d.getFullYear() + (wrap && td >= a && s.peak[0] < 6 ? 1 : 0), s.peak[0] - 1, s.peak[1]), dd = Math.round((pk - d) / 864e5); ev.push([`${s.name} meteor shower`, `${dd > 1 ? `Peaks in ${dd} days` : dd >= -1 ? 'Peaking now' : 'Past its peak'}, up to ${s.rate} an hour. From ${s.src}.`, { shower: s }]) } }
    if (ev.length) { n.append(el('h3', '', 'Also happening')); for (const [a, b, o] of ev) { const r = el('button', 'row', `<span class="ph">${I.tonight}</span><span><b>${a}</b><small>${b}</small></span>`); r.onclick = () => { if (o.shower) { const w = { dir: o.shower.dir, name: o.shower.name, t: .1, prio: 9 }; this.closeSheet(); if (S.mode === 'motion') return A.guideTo(w); A.flyTo(w, 60); A.letGo(w, 2500); A.toast(`${o.shower.name} seem to stream from here.`) } else A.open(o) }; n.append(r) } }
  }
  // ------------------------------------------------------------ time
  time() {
    const n = el('div', '', `<div class="tnow"><strong></strong><span></span></div><p class="whose" hidden></p><div id="ribbon" role="slider" tabindex="0" aria-label="Drag to change the time" aria-valuenow="0"><canvas></canvas></div>`), jumps = el('div', 'jumps')
    const sun = E.riseSet(this.dirAt(this.C.byId.get('sun')), A.jd(), S.loc.lat, S.loc.lon, -.833), mid = nextMidnight(S.t)
    const J = [['Now', null], sun.set && ['Sunset', E.msOf(sun.set)], sun.set && ['Nightfall', E.msOf(sun.set) + 85 * 6e4], ['Midnight', mid], sun.rise && ['Sunrise', E.msOf(sun.rise)]].filter(Boolean)
    J.sort((a, b) => (a[1] ?? 0) - (b[1] ?? 0)).forEach(([l, t]) => { const b = el('button', '', l); b.onclick = () => A.glideTo(t ?? Date.now(), t === null); jumps.append(b) })
    const seg = el('div', 'seg'); [['Paused', 0], ['1 min/s', 60], ['1 hr/s', 3600], ['1 day/s', 86400]].forEach(([l, r]) => { const b = el('button', '', l); b.onclick = () => { S.glide = null; S.live = false; S.rate = r; this.drawTime() }; b.dataset.r = r; seg.append(b) })
    const w = el('div', 'when', '<input type="datetime-local" min="1000-01-01T00:00" max="2999-12-31T23:59" aria-label="Jump to a date and time">'), i = w.firstElementChild; i.onchange = () => { const t = Date.parse(`${i.value}Z`), y = parseInt(i.value); if (isNaN(t)) return; if (y < 1000 || y > 2999) return A.toast('Astra covers the years 1000 to 2999.'); A.glideTo(fromWall(t)) }
    n.append(jumps, el('h3', '', 'Let time run'), seg, el('h3', '', 'Pick a date'), w); this.show('time', n, 'time')
    const r = n.querySelector('#ribbon'); let x = null; r.onpointerdown = e => { x = e.clientX; r.setPointerCapture(e.pointerId); S.glide = null; S.live = false; S.rate = 0 }; r.onpointermove = e => { if (x === null) return; A.setTime(S.t - (e.clientX - x) * 9e4); x = e.clientX; this.drawTime() }; r.onpointerup = r.onpointercancel = () => { x = null; S.near = null }
    r.onkeydown = e => { const d = { ArrowLeft: -10, ArrowRight: 10, PageUp: 60, PageDown: -60 }[e.key]; if (d) { e.preventDefault(); S.glide = null; A.setTime(S.t + d * 6e4); S.rate = 0; this.drawTime() } }; this.drawTime()
  }
  drawTime() {
    const s = this.body.querySelector('.tnow'); if (!s) return; s.children[0].textContent = at(S.t); s.children[1].textContent = say(S.t, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' }); const who = this.body.querySelector('.whose'), w0 = this.whose(); who.hidden = !w0; who.textContent = w0 && cap(w0)
    const inp = this.body.querySelector('.when input'), v = wall(S.t).toISOString().slice(0, 16); if (document.activeElement !== inp && inp.value !== v) inp.value = v
    this.body.querySelectorAll('.seg button').forEach(b => b.setAttribute('aria-pressed', !S.live && !S.glide && +b.dataset.r === S.rate))
    const c = this.body.querySelector('#ribbon canvas'), w = c.clientWidth, h = c.clientHeight, k = 2; if (c.width !== w * k) { c.width = w * k; c.height = h * k } const g = c.getContext('2d'); g.setTransform(k, 0, 0, k, 0, 0); const px = 9e4, T = x => S.t + (x - w / 2) * px
    // the strip is painted with real daylight, twilight and night
    const gr = g.createLinearGradient(0, 0, w, 0), N = 36; for (let i = 0; i <= N; i++) { const j = E.jdOf(T(i / N * w)), f = E.observerFrame(j, S.loc.lat, S.loc.lon), a = E.altitude(norm(mul(E.helio('earth', j), -1)), f.up), day = smooth(-2, 10, a), dusk = Math.exp(-(((a + 3) / 6) ** 2)); gr.addColorStop(i / N, `rgb(${Math.round(16 + 62 * day + 170 * dusk)},${Math.round(22 + 108 * day + 74 * dusk)},${Math.round(44 + 142 * day + 26 * dusk)})`) }
    g.fillStyle = gr; g.fillRect(0, 0, w, h); g.fillStyle = 'rgba(244,239,228,.9)'; g.textAlign = 'center'; g.font = '500 13px Figtree'; const hr = 36e5, t0 = nextHour(T(0)) - hr
    for (let t = t0; t < T(w); t += hr) { const H = wall(t).getUTCHours(), x = w / 2 + (t - S.t) / px; g.globalAlpha = H % 3 ? .4 : .9; g.fillRect(x, h - (H % 3 ? 9 : 16), 1.2, 20); if (H % 3 === 0) g.fillText(H ? say(t, { hour: 'numeric' }) : say(t, { weekday: 'short', day: 'numeric' }), x, 26) } g.globalAlpha = 1; g.fillStyle = '#fff'; g.fillRect(w / 2 - 1, 0, 2, h)
  }

  // ------------------------------------------------------------ view and settings
  view() {
    const n = el('div', '', '<h2>View</h2>'), show = k => [() => S.show[k], v => { S.show[k] = v; A.saveShow() }]
    const quick = el('div', 'quick'), q = (icon, l, get, set) => { const b = el('button', '', `<i>${icon}</i><span>${l}</span>`), u = () => get && b.setAttribute('aria-pressed', !!get()); b.onclick = async () => { await set(!get?.()); u() }; u(); quick.append(b) }
    q(I.night, 'Night vision', () => S.red, v => { S.red = v; document.body.classList.toggle('red', v) }); if (!$('#btn-cam').hidden) q(I.cam, 'Camera', () => S.ar, async () => { if (await this.camera()) this.closeSheet() })
    q(I.sound, 'Sound', () => S.sound, v => { S.sound = v; v ? A.drone.start() : A.drone.stop() }); q(I.shot, 'Picture', null, () => { this.closeSheet(); setTimeout(() => this.shoot(), 450) })
    const tiles = el('div', 'tiles'), tile = (l, k) => { const [get, set] = show(k), b = el('button', '', l), u = () => b.setAttribute('aria-checked', !!get()); b.setAttribute('role', 'switch'); b.onclick = () => { set(!get()); u() }; u(); tiles.append(b) }
    tile('Constellations', 'lines'); tile('Names', 'names'); tile('Milky Way', 'milky'); tile('Deep sky', 'deep'); tile('Asteroids and comets', 'minor'); tile('Horizon', 'horizon'); tile('Twinkling', 'twinkle'); tile('Direction grid', 'grid'); tile('Path of the Sun', 'ecliptic')
    const L = S.loc, link = (icon, a, b, f) => { const r = el('button', 'link', `${icon}<span><b>${esc(a)}</b><small>${esc(b)}</small></span>${I.next}`); r.onclick = f; return r }
    n.append(quick, el('h3', '', 'Show in the sky'), tiles, el('h3', '', 'Your sky'), link(I.place, this.placeText(), L.rough ? 'Guessed from your time zone. Tap to set it.' : L.manual ? 'Chosen by you' : 'From your phone', () => this.place()))
    if (touch()) n.append(link(I.compass, 'Line up the sky', 'If it looks turned to one side', () => { if (S.mode !== 'motion') A.followPhone(); this.align() }))
    const ab = el('details', 'about', '<summary>About Astra</summary>'); ab.append(el('p', 'credits', `Astra computes the Sun, Moon, planets, ${this.C.minor.length} asteroids and comets and ${this.C.stars.n.toLocaleString('en')} stars on your device, to well within what the eye can tell. Planets and deep-sky objects are drawn larger than life until you zoom in, and every picture is painted by code, guided by what telescopes have seen. Nothing about you is tracked. To check for cloud, See now sends your position, rounded to about 10 km, to the free Open-Meteo weather service. Nothing else leaves your device.`), el('p', 'credits', 'Catalogues: <a href="https://github.com/astronexus/HYG-Database" target="_blank" rel="noopener">HYG 4.1</a> and <a href="https://github.com/mattiaverga/OpenNGC" target="_blank" rel="noopener">OpenNGC</a> (CC BY-SA 4.0), constellation figures from <a href="https://github.com/ofrohn/d3-celestial" target="_blank" rel="noopener">d3-celestial</a> (BSD), orbital elements from the Minor Planet Center via Stellarium, planetary theory VSOP87, magnetic model WMM2025, city names from <a href="https://www.geonames.org" target="_blank" rel="noopener">GeoNames</a> (CC BY 4.0). Typefaces: Figtree and Jost (OFL).')); ab.lastChild.style.marginTop = '10px'; n.append(ab)
    this.show('view', n)
  }
  async cities() { return this.cityList ??= await fetch('data/cities.json').then(r => r.json()).catch(() => null) ?? undefined }
  async namePlace() { const { lat, lon } = S.loc, c = await this.cities(); if (!c || S.loc.name) return; let b = 160, n = ''; const k = Math.cos(lat * Math.PI / 180); for (const r of c) { const d = Math.hypot(r[2] - lat, (((r[3] - lon + 540) % 360) - 180) * k) * 111; if (d < b) { b = d; n = r[0] } } if (S.loc.lat === lat && S.loc.lon === lon) { S.loc.name = n; store.set('loc', S.loc) } }
  placeText() { const L = S.loc, d = (v, a, b) => `${Math.abs(v).toFixed(1)}° ${v < 0 ? b : a}`; return L.rough ? 'Place not set' : L.name ? (L.manual ? L.name : `Near ${L.name}`) : `${d(L.lat, 'N', 'S')}, ${d(L.lon, 'E', 'W')}` }
  async place() {
    const n = el('div', '', '<h2>Your place</h2><p class="lead">The sky depends on where you stand.</p>'), gps = el('button', 'primary wide', `${I.place}Use my location`), f = el('label', 'find', `${I.search}<input type="search" placeholder="Or search for a city" autocomplete="off" autocorrect="off" spellcheck="false" aria-label="Search for a city">`), list = el('div', 'places'), inp = f.querySelector('input')
    const done = t => { this.closeSheet(); A.toast(`This is the sky over ${t}.`) }
    gps.onclick = async () => { gps.disabled = true; const ok = await A.locate(); gps.disabled = false; if (ok) { await this.namePlace(); done(S.loc.name || 'you') } else A.toast('Location is blocked. Search for your city instead, or allow access in your browser settings.') }
    n.append(gps, f, list); this.show('place', n); const c = await this.cities(); if (!c) { list.append(el('p', 'empty', 'The city list did not load. Check your connection.')); return }
    const row = r => { const b = el('button', 'city', `<b>${esc(r[0])}</b><small>${esc(r[1])}</small>`); b.onclick = () => { A.setLocation(r[2], r[3], false, { name: r[0], manual: true, tz: r[5] }); done(r[0]) }; return b }
    const fill = () => { const q = plain(inp.value.trim()), hit = q ? c.filter(r => plain(r[0]).startsWith(q)).concat(c.filter(r => plain(r[0]).includes(` ${q}`) || (q.length > 3 && plain(r[1]) === q))).slice(0, 24) : []; list.replaceChildren(...hit.map(row)); if (!q) { const k = Math.cos(S.loc.lat * Math.PI / 180), near = r => Math.hypot(r[2] - S.loc.lat, (((r[3] - S.loc.lon + 540) % 360) - 180) * k); if (!S.loc.rough) list.append(el('h3', '', 'Nearby'), ...[...c].sort((a, b) => near(a) - near(b)).slice(0, 5).map(row)) } if (q && !hit.length) list.append(el('p', 'empty', 'No city by that name. Try the nearest larger one, or type coordinates such as 40.7, -74.0.')) }
    inp.oninput = () => { const m = inp.value.match(/^\s*(-?\d+(?:\.\d+)?)\s*[, ]\s*(-?\d+(?:\.\d+)?)\s*$/); if (m && Math.abs(m[1]) <= 90 && Math.abs(m[2]) <= 180) { const b = el('button', 'city', `<b>${esc(m[1])}, ${esc(m[2])}</b><small>Latitude, longitude</small>`); b.onclick = () => { A.setLocation(+m[1], +m[2], false, { manual: true, tz: this.zoneAt(+m[1], +m[2]) }); done('that spot') }; list.replaceChildren(b) } else fill() }; fill()
  }

  // ------------------------------------------------------------ pictures
  async shoot() { const b = await A.capture(); this.give(b, `astra-${new Date(S.t).toISOString().slice(0, 16).replace(':', '')}.jpg`, 'The sky above me, from Astra') }
  async share(o) {
    const b = await A.capture(), url = `${location.origin}${location.pathname}?o=${encodeURIComponent(o.id)}`; this.give(b, `${plain(o.name).replace(/\W+/g, '-')}.jpg`, o.ly && o.lyKnown !== false ? `${o.name}, ${o.lyEst ? 'about ' : ''}${dist(o.ly)} away` : `${o.name}, seen in Astra`, url)
  }
  async give(b, name, text, url) {
    const f = new File([b], name, { type: 'image/jpeg' }); if (navigator.canShare?.({ files: [f] }) && matchMedia('(pointer: coarse)').matches) { try { await navigator.share({ files: [f], text: url ? `${text}\n${url}` : text }) } catch (e) { if (e.name !== 'AbortError') A.toast('Sharing did not work. Take a screenshot instead.') } return }
    const a = el('a'); a.href = URL.createObjectURL(b); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 4000); A.toast('Picture saved.')
  }
}
