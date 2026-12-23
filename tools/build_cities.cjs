// node tools/build_cities.cjs <all-the-cities/cities.pbf> <path to pbf module> data/cities.json
// GeoNames places above 60,000 people: [name, region or country, latitude, longitude, thousands of people], largest first.
const [, , src, pbf, out] = process.argv, fs = require('fs'), Pbf = require(pbf), p = new Pbf(fs.readFileSync(src)), all = []; let lat = 0, lon = 0
const read = (tag, c, b) => { if (tag === 2) c.n = b.readString(); else if (tag === 3) c.c = b.readString(); else if (tag === 7) c.f = b.readString(); else if (tag === 8) c.a = b.readString(); else if (tag === 9) c.p = b.readVarint(); else if (tag === 10) { lon += b.readSVarint(); c.lon = lon / 1e5 } else if (tag === 11) { lat += b.readSVarint(); c.lat = lat / 1e5 } }
while (p.pos < p.length) all.push(p.readMessage(read, { p: 0 }))
const land = new Intl.DisplayNames(['en'], { type: 'region' }), seen = new Set()
const rows = all.filter(c => c.p >= 60000 && c.f !== 'PPLX').sort((a, b) => b.p - a.p).map(c => [c.n, c.c === 'US' && /^[A-Z]{2}$/.test(c.a) ? `${c.a}, USA` : land.of(c.c), +c.lat.toFixed(2), +c.lon.toFixed(2), Math.round(c.p / 1000)]).filter(r => { const k = r[0] + r[1]; return !seen.has(k) && seen.add(k) })
fs.writeFileSync(out, JSON.stringify(rows)); console.log(rows.length, 'cities')
