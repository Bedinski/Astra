import * as A from './app.js'
import * as E from './astro/ephem.js'
import { S } from './state.js'
import { I } from './icons.js'
import { TYPES, CATEGORIES } from './catalog.js'
import { LAYERS, layerOf, lyAt, railT, depthColor, dist, shortDist, km, lightLeft, num } from './depth.js'
import { JOURNEYS } from './objects.js'
import { clamp, sep, norm, mul, dot, cross, smooth, angDiff, lerp } from './astro/math.js'

const $ = s => document.querySelector(s)
const el = (t, c, h) => { const e = document.createElement(t); if (c) e.className = c; if (h !== undefined) e.innerHTML = h; return e }
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c])
const WIND = ['north', 'northeast', 'east', 'southeast', 'south', 'southwest', 'west', 'northwest'], ABBR = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW']
const wind = (az, a = WIND) => a[Math.round(az / 45) % 8]
const clock = j => new Date(E.msOf(j)).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })
const plain = s => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[’'ʻ`*]/g, '')

const far = o => o.ly && o.lyKnown !== false ? shortDist(o.ly) : 'distance unknown'
export class UI {
  constructor(C) {
    this.C = C; this.sheet = $('#sheet'); this.body = this.sheet.querySelector('.body'); this.jobs = []; this.pics = new Map(); this.kind = ''; this.cat = ''; this.q = ''
    C.list.forEach(o => { o.key = plain([o.name, ...(o.alt ?? []), o.cons !== undefined ? '' : ''].join(' ').replace(/\b(NGC|IC|M) (\d+)/g, '$1 $2 $1$2')) })
    const lab = { search: 'Search', tonight: 'Tonight', journeys: 'Journeys', time: 'Time', view: 'View' }
    document.querySelectorAll('#dock button').forEach(b => { b.innerHTML = `${I[b.dataset.p]}<span>${lab[b.dataset.p]}</span>`; b.setAttribute('aria-label', lab[b.dataset.p]); b.onclick = () => this.panel(b.dataset.p) })
    $('#btn-cam').innerHTML = I.cam; $('#btn-shot').innerHTML = I.shot; $('#where').onclick = () => this.panel('time')
    $('#btn-cam').hidden = !navigator.mediaDevices?.getUserMedia || !matchMedia('(pointer: coarse)').matches
    $('#btn-cam').onclick = async e => e.currentTarget.setAttribute('aria-pressed', await A.toggleCamera())
    $('#btn-shot').onclick = () => this.shoot()
    $('#chip').onclick = () => S.near && A.open(S.near); $('#guide button').onclick = () => { S.guide = null; this.guide(null) }
    $('#motion').onclick = () => S.mode === 'motion' ? A.freeLook() : A.followPhone(); this.motion()
    this.initRail(); this.initSheet(); addEventListener('popstate', () => { if (this.pushed) { this.pushed = false; this.closeSheet(true) } })
  }
  // ------------------------------------------------------------ small live parts
  motion() { const m = $('#motion'), on = S.mode === 'motion'; m.hidden = on || !matchMedia('(pointer: coarse)').matches; m.innerHTML = `${I.compass}Follow phone`; m.setAttribute('aria-pressed', on) }
  chip(o) {
    const c = $('#chip'); if (!o || this.isOpen()) { c.hidden = true; return }
    if (c.dataset.id !== o.id || c.hidden) { c.hidden = true; void c.offsetWidth; c.hidden = false }
    c.dataset.id = o.id; c.style.setProperty('--depth', depthColor(o.t)); c.children[1].textContent = o.name
    c.children[2].textContent = o.type === 'constellation' ? this.kindOf(o) : `${this.kindOf(o)}, ${far(o)}`; c.setAttribute('aria-label', `${o.name}. Open details`)
  }
  guide(t) { const g = $('#guide'); g.hidden = !t; if (t) { g.firstElementChild.textContent = t; if (S.guide) g.style.setProperty('--depth', depthColor(S.guide.t)) } }
  frame(now) {
    if (now - (this.at ?? 0) > 180) {
      this.at = now; const v = A.viewENU(), az = (Math.atan2(v[0], v[1]) * 180 / Math.PI + 360) % 360, al = Math.round(Math.asin(clamp(v[2], -1, 1)) * 180 / Math.PI)
      $('#bearing').textContent = `${wind(az, ABBR)} ${al}°`; const d = new Date(S.t)
      $('#clock').textContent = S.live ? d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }) : d.toLocaleString([], { month: 'short', day: 'numeric', ...(d.getFullYear() !== new Date().getFullYear() ? { year: 'numeric' } : {}), hour: 'numeric', minute: '2-digit' }); $('#clock').style.color = S.live ? '' : 'var(--depth)'
      if (this.kind === 'time') this.drawTime()
      if (this.kind === 'detail' && S.sel && now - (this.nowAt ?? 0) > 2000) { this.nowAt = now; this.liveNow() }
    }
    if (this.jobs.length && !S.hero) { const [o, c] = this.jobs.shift(); if (c.isConnected) { A.thumb(o, c); if (c.width > 1) this.pics.set(o.id, c) } }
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
    const r = this.railEl = $('#rail'), tk = r.querySelector('.ticks')
    LAYERS.forEach(l => { const i = el('i'); i.style.bottom = `${l.t * 100}%`; tk.append(i) })
    let on = false
    const set = e => { const b = r.querySelector('.track').getBoundingClientRect(); let t = clamp((b.bottom - e.clientY) / b.height); const s = LAYERS.find(l => Math.abs(l.t - t) < .012); if (s) { if (this.snap !== s) navigator.vibrate?.(6); t = s.t } this.snap = s; A.focusDepth(t); this.readout(true) }
    r.onpointerdown = e => { S.sweep = false; on = true; r.setPointerCapture(e.pointerId); r.classList.add('drag'); set(e) }
    r.onpointermove = e => on && set(e); r.onpointerup = r.onpointercancel = () => { on = false; r.classList.remove('drag'); clearTimeout(this.rt); this.rt = setTimeout(() => this.readout(false), 1500) }
    r.onkeydown = e => { const d = { ArrowUp: .02, ArrowRight: .02, ArrowDown: -.02, ArrowLeft: -.02, PageUp: .15, PageDown: -.15 }[e.key]; if (!d) { if (e.key === 'Escape') A.focusDepth(S.focus.to, false); return } e.preventDefault(); A.focusDepth(S.focus.to + d); this.readout(true); clearTimeout(this.rt); this.rt = setTimeout(() => this.readout(false), 1500) }
    $('#rail-all').onclick = () => { S.sweep = false; A.focusDepth(S.focus.to, false); this.readout(false) }; this.rail()
  }
  rail() {
    const f = S.focus, r = this.railEl; if (!r) return; const th = r.querySelector('.thumb'); th.style.bottom = `${f.to * 100}%`; r.classList.toggle('all', !f.want); $('#rail-all').classList.toggle('on', !f.want)
    th.querySelector('b').textContent = f.want ? shortDist(this.nice(lyAt(f.to))) : ''; document.documentElement.style.setProperty('--depth', f.want ? depthColor(f.to) : '#fff0d0')
    r.setAttribute('aria-valuenow', Math.round(f.to * 100)); r.setAttribute('aria-valuetext', f.want ? `${layerOf(f.to).name}, ${dist(this.nice(lyAt(f.to)))}` : 'All distances')
  }
  nice(ly) { const p = 10 ** (Math.floor(Math.log10(ly)) - 1); return Math.round(ly / p) * p }
  readout(on) {
    const d = $('#depth'); d.classList.toggle('on', on); S.reading = on; if (!on) return; const t = S.focus.to, ly = this.nice(lyAt(t)), l = layerOf(t)
    const gap = ly > .02 && ly < 3.5; d.children[0].textContent = gap ? 'The gap between' : l.name; d.children[1].textContent = dist(ly); d.children[2].textContent = gap ? 'Nothing but scattered comets out here, all the way to the next star.' : lightLeft(ly)
  }

  // ------------------------------------------------------------ sheet mechanics
  initSheet() {
    const s = this.sheet, g = s.querySelector('.grab'); let y0 = 0, dy = 0, on = false, t0 = 0
    const down = e => { on = true; y0 = e.clientY; dy = 0; t0 = performance.now(); s.style.transition = 'none'; g.setPointerCapture(e.pointerId) }
    const move = e => { if (!on) return; dy = e.clientY - y0; s.style.transform = innerWidth > innerHeight && innerHeight <= 520 ? '' : `translateY(${dy > 0 ? dy : dy * .12}px)` }
    const up = () => { if (!on) return; on = false; s.style.transition = ''; s.style.transform = ''; const v = dy / (performance.now() - t0); if (dy > 90 || v > .6) this.closeSheet(); else if (this.kind === 'detail' && (dy < -30 || Math.abs(dy) < 5)) s.classList.toggle('tall', dy < 0 || !s.classList.contains('tall')); else if (Math.abs(dy) < 5) this.closeSheet() }
    g.onpointerdown = down; g.onpointermove = move; g.onpointerup = g.onpointercancel = up; g.onkeydown = e => { if (e.key === 'Enter' || e.key === ' ') this.closeSheet() }
  }
  isOpen() { return !!this.kind }
  sheetHeight() { return this.kind ? this.sheet.offsetHeight : 0 }
  show(kind, node, cls = '') {
    this.kind = kind; this.body.replaceChildren(node); this.body.scrollTop = 0; this.sheet.className = `open ${cls}`; this.sheet.inert = false; this.sheet.setAttribute('aria-hidden', 'false'); $('#chip').hidden = true
    if (!this.pushed) { history.pushState({ sheet: 1 }, ''); this.pushed = true }
    if (!(kind === 'detail')) { document.body.classList.remove('quiet'); S.quiet = false }
  }
  closeSheet(fromPop) {
    if (!this.kind) return; const was = this.kind; this.kind = ''; this.sheet.classList.remove('open', 'tall'); this.sheet.inert = true; this.sheet.setAttribute('aria-hidden', 'true'); S.aligning = false; S.near = null; document.activeElement?.blur?.()
    if (was === 'detail') A.close(); if (this.pushed && !fromPop) { this.pushed = false; history.back() }
  }
  panel(p) { if (this.kind === p) return this.closeSheet(); this[p]() }

  // ------------------------------------------------------------ lists
  row(o, extra) {
    const r = el('button', 'row'), a = o.type === 'constellation' ? null : A.altAz(o.dir), pic = this.pics.get(o.id); let c
    if (o.type === 'constellation') { c = el('span', 'ph', I.stars) } else { c = el('canvas'); c.width = c.height = 1; if (pic) { c.width = c.height = pic.width; c.getContext('2d').drawImage(pic, 0, 0) } }
    const t = el('span', '', `<b>${esc(o.name)}</b><small>${esc(extra ?? (o.type === 'constellation' ? o.alt[0] : `${this.kindOf(o)}, ${far(o)}`))}</small>`), h = A.altAz(o.dir)
    r.append(c, t, el('em', h.alt > 0 ? 'up' : '', h.alt > 0 ? `${Math.round(h.alt)}° ${wind(h.az, ABBR)}` : 'Below horizon')); r.onclick = () => { A.open(o) }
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
      out.sort((a, b) => b[0] - a[0]); list.replaceChildren(...out.slice(0, 60).map(x => this.row(x[1]))); if (!out.length) list.append(el('p', 'empty', `Nothing called “${esc(this.q)}”. Try a catalogue number such as M42 or NGC 7000.`)); this.body.scrollTop = 0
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
    if (J) {
      const { j, i } = J, s = el('div', 'jstep', `<p><small>${j.name}, ${i + 1} of ${j.stops.length}</small>${j.stops[i][1]}</p>`), pv = el('button', '', I.prev), nx = el('button', 'nx', I.next)
      pv.setAttribute('aria-label', 'Previous stop'); nx.setAttribute('aria-label', 'Next stop'); pv.disabled = !i; nx.disabled = i === j.stops.length - 1; pv.onclick = () => this.step(j, i - 1); nx.onclick = () => this.step(j, i + 1); s.append(pv, nx); n.append(s)
    }
    const k = this.kindOf(o), alt = (o.alt ?? []).filter(a => a && a !== o.name).join(', ')
    n.append(el('p', 'kind', esc(k + (con && o.type !== 'constellation' && !o.eph && !o.o ? ` in ${con.name}` : ''))), el('h2', '', esc(o.name)))
    if (alt && o.type !== 'constellation') n.append(el('p', 'lead', esc(alt)))
    if (o.type !== 'constellation') {
      const near = o.ly && o.ly < .02, unk = !o.ly || o.lyKnown === false
      n.append(el('p', 'far', unk ? 'Distance not well measured' : (o.lyEst ? 'About ' : '') + esc(dist(o.ly)) + (near ? `<span class="then">, ${km(o.ly)}</span>` : '')))
      if (!unk) { n.append(el('p', 'then', lightLeft(o.ly, new Date(S.t).getFullYear()))); const L = el('div', 'ladder', `<i style="left:${clamp(o.t, .02, .98) * 100}%"></i><span style="left:0">Moon</span><span style="left:31%;transform:translateX(-50%)">Stars</span><span style="left:67%;transform:translateX(-50%)">Galaxies</span><span style="right:0">First light</span>`); L.setAttribute('aria-hidden', 'true'); n.append(L) }
    }
    n.append(el('p', 'story', esc(o.text ?? this.autoText(o, info))))
    const acts = el('div', 'acts'), a1 = el('button', 'primary', `${I.target}${S.mode === 'motion' || matchMedia('(pointer: coarse)').matches ? 'Find in sky' : 'Show in sky'}`), a2 = el('button', 'second', `${I.share}Share`)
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
    const h = A.altAz(o.dir), up = h.alt > 0; this.rs ??= E.riseSet(this.dirAt(o), A.jd(), S.loc.lat, S.loc.lon, o.id === 'sun' ? -.833 : o.id === 'moon' ? .125 : -.567)
    const r = this.rs, high = h.alt > 60 ? 'Almost overhead' : h.alt > 35 ? 'High' : h.alt > 12 ? 'Partway up' : 'Low'
    const next = r.always === 'down' ? 'It never rises from where you are.' : r.always === 'up' ? 'It never sets from where you are.' : up ? (r.set ? `Sets at ${clock(r.set)}.` : '') : r.rise ? `Rises at ${clock(r.rise)}.` : ''
    this.nowBox.innerHTML = `<p><b>${up ? `${high} in the ${wind(h.az)}, ${Math.round(h.alt)}° up.` : `Below the ${wind(h.az)}ern horizon right now.`}</b> ${next}</p><p>${this.seeing(o)}</p>`
  }
  seeing(o) {
    if (o.type === 'sun') return 'Never look at the Sun without a proper solar filter.'
    if (o.type === 'blackhole' && o.mag === undefined) return 'No telescope shows the black hole itself. Astra draws it far larger than it looks from here.'
    const m = o.mag; if (m === undefined) return o.type === 'neutron' || o.type === 'remnant' ? 'Seen mainly by radio and X-ray telescopes.' : 'Too faint or spread out for the eye alone.'
    const x = o.arcmin > 8 ? m + 1.3 : m; return x < 3.5 ? 'Easy to see with your eyes alone, even from a city.' : x < 6 ? 'Visible to the naked eye under a dark sky.' : x < 9.5 ? 'Within reach of binoculars.' : x < 13.5 ? 'Needs a backyard telescope.' : x < 20 ? 'Needs a large telescope.' : 'Only the largest observatories can see it.'
  }
  alignTo(o) { this.closeSheet(); const b = $('#guide'); A.toast(`Point the ring at the real ${o.name} in the sky, then tap Set.`); b.hidden = false; b.firstElementChild.textContent = `Aim at the real ${o.name}`; const x = b.querySelector('button'), old = x.onclick; x.textContent = 'Set'; x.onclick = () => { const v = A.viewENU(), az = Math.atan2(v[0], v[1]) * 180 / Math.PI; A.motion.user += angDiff(A.altAz(o.dir).az, az); x.textContent = 'Stop'; x.onclick = old; b.hidden = true; A.toast('Lined up.') } }

  // ------------------------------------------------------------ tonight
  tonight() {
    const C = this.C, now = A.jd(), { lat, lon } = S.loc, sun = E.riseSet(this.dirAt(C.byId.get('sun')), now, lat, lon, -.833), moon = C.byId.get('moon'), ss = A.ephem(), sunAlt = A.altAz(ss.sun.dir).alt
    const dark = sunAlt < -9, at = dark ? now : sun.set ? sun.set + 1.4 / 24 : now, f = E.observerFrame(at, lat, lon), altAt = d => E.altitude(d, f.up), azAt = d => (Math.atan2(d[0] * f.east[0] + d[1] * f.east[1] + d[2] * f.east[2], d[0] * f.north[0] + d[1] * f.north[1] + d[2] * f.north[2]) * 180 / Math.PI + 360) % 360
    const n = el('div', '', `<h2>${dark ? 'Up right now' : 'Coming up tonight'}</h2><p class="lead">${dark ? (sun.rise ? `Sunrise at ${clock(sun.rise)}.` : 'The Sun stays down today.') : sun.set ? `Sunset at ${clock(sun.set)}. Properly dark by about ${clock(sun.set + 1.4 / 24)}.` : 'The Sun does not set today, so look for the Moon and planets.'}</p>`)
    const mr = E.riseSet(this.dirAt(moon), now, lat, lon, .125), m = el('button', 'moonrow'), mc = el('canvas'); m.style.cssText += ';text-align:left;width:100%'; m.append(mc, el('div', '', `<b style="font-weight:500;font-size:20px">${this.phaseName(ss.moon)}</b><p class="then">${Math.round(ss.moon.phase * 100)}% lit. ${A.altAz(moon.dir).alt > 0 ? (mr.set ? `Sets at ${clock(mr.set)}.` : '') : mr.rise ? `Rises at ${clock(mr.rise)}.` : ''} ${ss.moon.phase > .7 ? 'Its glare will hide faint things.' : ss.moon.phase < .2 ? 'A dark night, good for galaxies.' : ''}</p>`)); m.onclick = () => A.open(moon); n.append(m); requestAnimationFrame(() => this.moonPic(mc, ss.moon))
    // events
    const ev = [], names = ['moon', 'mercury', 'venus', 'mars', 'jupiter', 'saturn']; for (let i = 0; i < names.length; i++) for (let j = i + 1; j < names.length; j++) { const s = sep(ss[names[i]].dir, ss[names[j]].dir); if (s < 6 && altAt(ss[names[i]].dir) > 0) ev.push([`${C.byId.get(names[i]).name} and ${C.byId.get(names[j]).name} are close together`, `Only ${s.toFixed(1)}° apart in the ${wind(azAt(ss[names[i]].dir))}.`, C.byId.get(names[j])]) }
    const d = new Date(S.t), doy = (mo, da) => mo * 31 + da, td = doy(d.getMonth() + 1, d.getDate())
    for (const s of C.showers) { const a = doy(...s.from), b = doy(...s.to), wrap = a > b; if (wrap ? td >= a || td <= b : td >= a && td <= b) { const pk = new Date(d.getFullYear() + (wrap && td >= a && s.peak[0] < 6 ? 1 : 0), s.peak[0] - 1, s.peak[1]), dd = Math.round((pk - d) / 864e5); ev.push([`${s.name} meteor shower`, `${dd > 1 ? `Peaks in ${dd} days` : dd >= -1 ? 'Peaking now' : 'Past its peak'}, up to ${s.rate} an hour. From ${s.src}.`, { shower: s }]) } }
    if (ev.length) { n.append(el('h3', '', 'Worth catching')); for (const [a, b, o] of ev) { const r = el('button', 'row', `<span class="ph">${I.tonight}</span><span><b>${a}</b><small>${b}</small></span>`); r.onclick = () => { if (o.shower) { this.closeSheet(); A.flyTo({ dir: o.shower.dir, name: o.shower.name, t: .1, prio: 9 }, 60); A.toast(`${o.shower.name} seem to stream from here.`); setTimeout(() => { S.follow = null }, 2500) } else A.open(o) }; n.append(r) } }
    const pl = ['mercury', 'venus', 'mars', 'jupiter', 'saturn', 'uranus', 'neptune'].map(k => C.byId.get(k)).filter(o => altAt(o.dir) > 3)
    n.append(el('h3', '', 'Planets')); if (pl.length) pl.forEach(o => n.append(this.row(o, `${Math.round(altAt(o.dir))}° up in the ${wind(azAt(o.dir))}${dark ? '' : ' after dark'}`))); else n.append(el('p', 'lead', 'None are up at that hour. Drag time forward to find when they rise.'))
    const best = C.list.filter(o => o.prio >= 6 && o.mag < 9.6 && !o.eph && !o.o && altAt(o.dir) > 22).sort((a, b) => b.prio + altAt(b.dir) / 30 - a.prio - altAt(a.dir) / 30), pick = [], cnt = {}; for (const o of best) { const c = TYPES[o.type][1]; if ((cnt[c] = (cnt[c] ?? 0) + 1) <= 3) pick.push(o); if (pick.length > 11) break }
    n.append(el('h3', '', 'Best of the deep sky')); pick.forEach(o => n.append(this.row(o))); this.show('tonight', n)
  }
  moonPic(c, m) { // the real Moon tonight: right phase, right face, tilted the way it hangs in your sky
    const up0 = E.observerFrame(A.jd(), S.loc.lat, S.loc.lon).up, z = mul(m.dir, -1), x = norm(cross(up0, z)), y = cross(z, x), view = v => [dot(v, x), dot(v, y), dot(v, z)]
    A.thumb(this.C.byId.get('moon'), c, { light: view(norm(mul(m.helio, -1))), rot: A.axesOf('moon', m).map(view) })
  }

  // ------------------------------------------------------------ time
  time() {
    const n = el('div', '', `<div class="tnow"><strong></strong><span></span></div><div id="ribbon" role="slider" tabindex="0" aria-label="Drag to change the time" aria-valuenow="0"><canvas></canvas></div>`), seg = el('div', 'seg'), sp = [['Live', 1, true], ['Pause', 0], ['Minutes', 60], ['Hours', 3600], ['Days', 86400]]
    sp.forEach(([l, r, live]) => { const b = el('button', '', l); b.onclick = () => { if (live) A.setTime(Date.now(), true); else { S.live = false; S.rate = r } this.drawTime() }; b.dataset.r = live ? 'live' : r; seg.append(b) })
    const w = el('div', 'when', '<input type="datetime-local" aria-label="Jump to a date and time">'), i = w.firstElementChild; i.onchange = () => { const t = new Date(i.value); if (!isNaN(t)) { S.rate = 0; A.setTime(+t); S.rate = 0; this.drawTime() } }; const loc = new Date(S.t - new Date(S.t).getTimezoneOffset() * 6e4); i.value = loc.toISOString().slice(0, 16)
    n.append(seg, w, el('p', 'lead', 'Speeds run per second: “Hours” turns the sky an hour every second.')); n.lastChild.style.marginTop = '12px'; this.show('time', n, 'time')
    const r = n.querySelector('#ribbon'); let x = null, was = 1; r.onpointerdown = e => { x = e.clientX; r.setPointerCapture(e.pointerId); S.live = false; S.rate = 0 }; r.onpointermove = e => { if (x === null) return; A.setTime(S.t - (e.clientX - x) * 9e4); x = e.clientX; this.drawTime() }; r.onpointerup = r.onpointercancel = () => { x = null; S.near = null }
    r.onkeydown = e => { const d = { ArrowLeft: -10, ArrowRight: 10, PageUp: 60, PageDown: -60 }[e.key]; if (d) { S.rate = 0; A.setTime(S.t + d * 6e4); S.rate = 0; this.drawTime() } }; this.drawTime()
  }
  drawTime() {
    const s = this.body.querySelector('.tnow'); if (!s) return; const d = new Date(S.t); s.children[0].textContent = d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }); s.children[1].textContent = d.toLocaleDateString([], { weekday: 'short', day: 'numeric', month: 'long', year: 'numeric' })
    this.body.querySelectorAll('.seg button').forEach(b => b.setAttribute('aria-pressed', S.live ? b.dataset.r === 'live' : +b.dataset.r === S.rate))
    const c = this.body.querySelector('#ribbon canvas'), w = c.clientWidth, h = c.clientHeight, k = 2; if (c.width !== w * k) { c.width = w * k; c.height = h * k } const g = c.getContext('2d'); g.setTransform(k, 0, 0, k, 0, 0); const px = 9e4, T = x => S.t + (x - w / 2) * px
    // the strip is painted with real daylight, twilight and night
    const gr = g.createLinearGradient(0, 0, w, 0), N = 36; for (let i = 0; i <= N; i++) { const j = E.jdOf(T(i / N * w)), f = E.observerFrame(j, S.loc.lat, S.loc.lon), a = E.altitude(norm(mul(E.helio('earth', j), -1)), f.up), day = smooth(-2, 10, a), dusk = Math.exp(-(((a + 3) / 6) ** 2)); gr.addColorStop(i / N, `rgb(${Math.round(16 + 62 * day + 170 * dusk)},${Math.round(22 + 108 * day + 74 * dusk)},${Math.round(44 + 142 * day + 26 * dusk)})`) }
    g.fillStyle = gr; g.fillRect(0, 0, w, h); g.fillStyle = 'rgba(244,239,228,.9)'; g.textAlign = 'center'; g.font = '400 13px Jost'; const hr = 36e5, t0 = Math.floor(T(0) / hr) * hr
    for (let t = t0; t < T(w); t += hr) { const D = new Date(t), H = D.getHours(), x = w / 2 + (t - S.t) / px; g.globalAlpha = H % 3 ? .4 : .9; g.fillRect(x, h - (H % 3 ? 9 : 16), 1.2, 20); if (H % 3 === 0) g.fillText(H ? D.toLocaleTimeString([], { hour: 'numeric' }) : D.toLocaleDateString([], { weekday: 'short', day: 'numeric' }), x, 26) } g.globalAlpha = 1; g.fillStyle = '#fff'; g.fillRect(w / 2 - 1, 0, 2, h)
  }

  // ------------------------------------------------------------ view and settings
  view() {
    const n = el('div', '', '<h2>View</h2>'), tog = (l, s, get, set) => { const b = el('button', 'tog', `<span>${l}${s ? `<small>${s}</small>` : ''}</span>`); b.setAttribute('role', 'switch'); const u = () => b.setAttribute('aria-checked', !!get()); b.onclick = async () => { await set(!get()); u() }; u(); return b }
    const T = (k, l, s) => tog(l, s, () => S.show[k], v => { S.show[k] = v; A.saveShow() })
    n.append(T('lines', 'Constellations'), T('names', 'Names'), T('milky', 'Milky Way'), T('deep', 'Deep sky', 'Nebulae, galaxies, black holes and more'), T('minor', 'Asteroids and comets'), T('horizon', 'Horizon and atmosphere'), T('grid', 'Height and direction grid'), T('ecliptic', 'Path of the Sun and celestial equator'), T('twinkle', 'Twinkling'),
      tog('Night vision', 'Red light, so your eyes stay used to the dark', () => S.red, v => { S.red = v; document.body.classList.toggle('red', v) }), tog('Sound', 'A soft drone that deepens with distance', () => S.sound, v => { S.sound = v; v ? A.drone.start() : A.drone.stop() }))
    n.append(el('h3', '', 'Your place')); const L = S.loc, w = el('div', 'when', `<input inputmode="text" aria-label="Latitude" value="${L.lat.toFixed(3)}"><input inputmode="text" aria-label="Longitude" value="${L.lon.toFixed(3)}">`), [a, b] = w.children; a.onchange = b.onchange = () => { const x = parseFloat(a.value), y = parseFloat(b.value); if (Math.abs(x) <= 90 && Math.abs(y) <= 180) { A.setLocation(x, y); A.toast('Place updated.') } else A.toast('Latitude runs from −90 to 90, longitude from −180 to 180.') }
    const lb = el('button', 'second', `${I.compass}Use my location`); lb.style.cssText = 'width:100%;margin-top:10px'; lb.onclick = async () => { const ok = await A.locate(); if (ok) { a.value = S.loc.lat.toFixed(3); b.value = S.loc.lon.toFixed(3) } A.toast(ok ? 'Location updated.' : 'Location is blocked. Type your latitude and longitude, or allow access in your browser settings.') }
    n.append(el('p', 'lead', L.rough ? 'This is a rough guess from your time zone.' : 'Latitude and longitude. Stored only on this device.'), w, lb); w.previousSibling.style.marginBottom = '10px'
    if (matchMedia('(pointer: coarse)').matches) { n.append(el('h3', '', 'Align')); n.append(el('p', 'lead', 'If the sky looks turned to one side, a magnet or metal nearby is bending your compass. Slide it back into place.')); const r = el('button', 'second', 'Slide the sky sideways'); r.style.cssText = 'width:100%;margin-top:10px'; r.onclick = () => { this.closeSheet(); S.aligning = true; A.toast('Drag left or right until the sky matches. Open any panel when done.') }; const z = el('button', 'text', 'Reset alignment'); z.style.marginLeft = '-12px'; z.onclick = () => { A.motion.user = 0; A.toast('Alignment reset.') }; n.append(r, z) }
    n.append(el('h3', '', 'About'), el('p', 'credits', `Astra computes the Sun, Moon, planets, ${this.C.minor.length} asteroids and comets and ${this.C.stars.n.toLocaleString('en')} stars on your device, to well within what the eye can tell. Planets and deep-sky objects are drawn larger than life until you zoom in, and every picture is painted by code, guided by what telescopes have seen. Nothing is tracked or sent anywhere.`), el('p', 'credits', 'Catalogues: <a href="https://github.com/astronexus/HYG-Database" target="_blank" rel="noopener">HYG 4.1</a> and <a href="https://github.com/mattiaverga/OpenNGC" target="_blank" rel="noopener">OpenNGC</a> (CC BY-SA 4.0), constellation figures from <a href="https://github.com/ofrohn/d3-celestial" target="_blank" rel="noopener">d3-celestial</a> (BSD), orbital elements from the Minor Planet Center via Stellarium, planetary theory VSOP87, magnetic model WMM2025. Typeface: Jost (OFL).')); n.lastChild.style.marginTop = '10px'
    this.show('view', n)
  }

  // ------------------------------------------------------------ pictures
  async shoot() { const b = await A.capture(); this.give(b, `astra-${new Date(S.t).toISOString().slice(0, 16).replace(':', '')}.jpg`, 'The sky above me, from Astra') }
  async share(o) {
    const b = await A.capture(), url = `${location.origin}${location.pathname}?o=${encodeURIComponent(o.id)}`; this.give(b, `${plain(o.name).replace(/\W+/g, '-')}.jpg`, `${o.name}, ${dist(o.ly)} away`, url)
  }
  async give(b, name, text, url) {
    const f = new File([b], name, { type: 'image/jpeg' }); if (navigator.canShare?.({ files: [f] }) && matchMedia('(pointer: coarse)').matches) { try { await navigator.share({ files: [f], text: url ? `${text}\n${url}` : text }) } catch (e) { if (e.name !== 'AbortError') A.toast('Sharing did not work. Take a screenshot instead.') } return }
    const a = el('a'); a.href = URL.createObjectURL(b); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 4000); A.toast('Picture saved.')
  }
}
