// node tools/build_cities.cjs <all-the-cities/cities.pbf> <path to pbf module> <path to tz-lookup's tz.js> data/cities.json
// Needs /usr/share/zoneinfo/zone.tab, the official list of each country's zones: tz-lookup works on a coarse grid and strays near borders.
// GeoNames places above 60,000 people: [name, region or country, latitude, longitude, thousands of people, time zone], largest first.
const [, , src, pbf, tz, out] = process.argv, fs = require('fs'), zone = require(tz), Pbf = require(pbf), p = new Pbf(fs.readFileSync(src)), all = []; let lat = 0, lon = 0
const read = (tag, c, b) => { if (tag === 2) c.n = b.readString(); else if (tag === 3) c.c = b.readString(); else if (tag === 7) c.f = b.readString(); else if (tag === 8) c.a = b.readString(); else if (tag === 9) c.p = b.readVarint(); else if (tag === 10) { lon += b.readSVarint(); c.lon = lon / 1e5 } else if (tag === 11) { lat += b.readSVarint(); c.lat = lat / 1e5 } }
while (p.pos < p.length) all.push(p.readMessage(read, { p: 0 }))
const land = new Intl.DisplayNames(['en'], { type: 'region' }), seen = new Set()
const own = {}; for (const l of fs.readFileSync('/usr/share/zoneinfo/zone.tab', 'utf8').split('\n')) if (l && l[0] !== '#') { const [c, , z] = l.split('\t'); (own[c] ??= []).push(z) }
const year = [...Array(12)].map((_, m) => Date.UTC(2026, m, 15)), hours = {}, clock = z => hours[z] ??= year.map(t => new Date(t).toLocaleString('en-US', { timeZone: z })).join()
const big = all.filter(c => c.p >= 60000 && c.f !== 'PPLX')
for (const c of big) { const L = own[c.c] ?? [], z = zone(c.lat, c.lon); c.z = L.length === 1 ? L[0] : L.includes(z) ? z : null; c.guess = z }
for (const c of big) if (!c.z) { const L = own[c.c] ?? []; const n = big.filter(o => o.z && o.c === c.c && L.includes(o.z)).map(o => [Math.hypot(o.lat - c.lat, (o.lon - c.lon) * Math.cos(c.lat * Math.PI / 180)), o.z]).sort((a, b) => a[0] - b[0])[0]; const z = L.find(x => clock(x) === clock(c.guess)) ?? n?.[1] ?? c.guess; if (clock(z) !== clock(c.guess)) console.log(c.n, c.c, c.guess, '->', z); c.z = z }
const rows = big.sort((a, b) => b.p - a.p).map(c => [c.n, c.c === 'US' && /^[A-Z]{2}$/.test(c.a) ? `${c.a}, USA` : land.of(c.c), +c.lat.toFixed(2), +c.lon.toFixed(2), Math.round(c.p / 1000), c.z]).filter(r => { const k = r[0] + r[1]; return !seen.has(k) && seen.add(k) })
fs.writeFileSync(out, JSON.stringify(rows)); console.log(rows.length, 'cities')
