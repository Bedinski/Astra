"""Packs open catalogues into the compact files Astra ships.

usage: python3 tools/build_data.py <raw-dir> <out-dir>
raw-dir needs: hyg.csv ngc.csv ngc_add.csv lines.json cons.json ssminor.ini
"""
import csv, json, math, struct, sys, configparser, re

RAW, OUT = sys.argv[1], sys.argv[2]
EPOCH = 2027.0
LY = 3.261563777
MAG_LIMIT = 9.0
CONS = None

def dump(name, obj):
    s = json.dumps(obj, ensure_ascii=False, separators=(',', ':'))
    open(f'{OUT}/{name}', 'w').write(s)
    print(name, len(s) // 1024, 'KB')

def f(v, d=None):
    try: return float(v)
    except (TypeError, ValueError): return d

# ---------- constellations
cons = json.load(open(RAW + '/cons.json'))['features']
lines = json.load(open(RAW + '/lines.json'))['features']
seg = {}
for l in lines:
    seg.setdefault(l['id'], []).extend(l['geometry']['coordinates'])
out = []
for c in cons:
    p = c['properties']
    ra, de = c['geometry']['coordinates']
    if any(o['id'] == c['id'] for o in out):
        continue
    out.append(dict(id=c['id'], name=p['name'], en=p.get('en', ''), gen=p.get('gen', ''), rank=int(p.get('rank', 3)),
                    ra=round(ra % 360, 2), de=round(de, 2),
                    lines=[[[round(x % 360, 3), round(y, 3)] for x, y in s] for s in seg.get(c['id'], [])]))
CONS = [o['id'] for o in out]
dump('constellations.json', out)

# ---------- stars
GREEK = dict(Alp='α', Bet='β', Gam='γ', Del='δ', Eps='ε', Zet='ζ', Eta='η', The='θ', Iot='ι', Kap='κ', Lam='λ', Mu='μ',
             Nu='ν', Xi='ξ', Omi='ο', Pi='π', Rho='ρ', Sig='σ', Tau='τ', Ups='υ', Phi='φ', Chi='χ', Psi='ψ', Ome='ω')
SUP = str.maketrans('0123456789', '⁰¹²³⁴⁵⁶⁷⁸⁹')
con_i = {c.lower(): i for i, c in enumerate(CONS)}
SKIP = {'Sol', '3C 273', 'Red Rectangle', 'Cygnus X-1'}
stars = []
for r in csv.DictReader(open(RAW + '/hyg.csv')):
    mag = f(r['mag'], 99)
    if r['proper'] in SKIP or (mag > MAG_LIMIT and not r['proper']):
        continue
    dt = EPOCH - 2000
    de = f(r['dec']); ra = f(r['ra']) * 15
    de2 = max(-90, min(90, de + f(r['pmdec'], 0) / 3.6e6 * dt))
    ra2 = (ra + f(r['pmra'], 0) / 3.6e6 * dt / max(math.cos(math.radians(de)), 1e-3)) % 360
    d = f(r['dist'], 1e5)
    stars.append((mag, ra2, de2, d * LY if 0 < d < 99999 else 0, f(r['ci'], 0.5), r))
stars.sort(key=lambda s: s[0])
core, meta, names = bytearray(), bytearray(), []
SP = 'OBAFGKMWCSRND'
for i, (mag, ra, de, ly, ci, r) in enumerate(stars):
    core += struct.pack('<IiHBB', int(ra / 360 * 4294967295), int(de / 90 * 2147483647),
                        round(math.log10(ly) * 10000) if ly >= 1 else 0,
                        max(0, min(255, round((mag + 2) * 20))), max(0, min(255, round((ci + 0.5) * 80))))
    con = con_i.get(r['con'].lower(), 255)
    sp = r['spect'].strip()
    m = re.search('[OBAFGKMWCSRND]', sp)
    meta += struct.pack('<IBB', int(r['hip'] or 0), con, SP.index(m.group()) if m else 255)
    if r['proper'] or mag < 5.2:
        b = r['bayer']; bay = ''
        if b:
            base, _, n = b.partition('-')
            bay = GREEK.get(base, base) + (n.translate(SUP) if n else '')
        absm = f(r['absmag'])
        names.append([i, r['proper'], bay, r['flam'], sp, round(ly, 2 if ly < 100 else 0) if ly else 0, round(mag, 2),
                      round(absm, 2) if ly and absm is not None else None, round(ci, 2)])
open(OUT + '/stars.bin', 'wb').write(core)
open(OUT + '/stars-meta.bin', 'wb').write(meta)
print('stars', len(stars), len(core) // 1024, 'KB +', len(meta) // 1024, 'KB')
dump('star-names.json', names)

# ---------- deep sky
def sex(s, h):
    sg = -1 if s.startswith('-') else 1
    a, b, c = s.lstrip('+-').split(':')
    return sg * (float(a) + float(b) / 60 + float(c) / 3600) * (15 if h else 1)
KEEP = dict(G=12.9, OCl=9.5, GCl=12.5, PN=13, HII=99, Neb=99, EmN=99, RfN=99, SNR=99, **{'Cl+N': 99, 'GGroup': 99})
rows = []
from distances import KPC, MPC
for fn in ('ngc.csv', 'ngc_add.csv'):
    for r in csv.DictReader(open(f'{RAW}/{fn}'), delimiter=';'):
        t = r['Type']
        if t not in KEEP or not r['RA']:
            continue
        v, b = f(r['V-Mag']), f(r['B-Mag'])
        mag = v if v is not None else (b - 0.7 if b is not None else None)
        special = r['M'] or r['Common names']
        if not special and (mag if mag is not None else (0 if t not in ('G', 'OCl', 'GCl', 'PN') else 99)) > KEEP[t]:
            continue
        maj = f(r['MajAx'])
        if not special and t in ('HII', 'Neb', 'EmN', 'RfN') and (maj or 0) < 4:
            continue
        nm = r['Name']
        m = re.match(r'(NGC|IC)0*(\d+)(.*)', nm)
        num = int(m[2]) if m and m[1] == 'NGC' else 0
        nm = f'{m[1]} {m[2]}{m[3].strip()}' if m else nm
        # distance: published value, then Gaia parallax or Hubble flow; 0 means unknown, est = 1 means a redshift estimate
        ly, est, ra0, de0 = 0, 0, sex(r['RA'], 1), sex(r['Dec'], 0)
        px, z = f(r['Pax']), f(r['Redshift'])
        if nm in KPC: ly = KPC[nm] * 1e3 * LY
        elif nm in MPC: ly = MPC[nm] * 1e6 * LY
        elif t in ('G', 'GGroup') and z is not None:
            v = z * 299792.458
            if 186 < ra0 < 192.5 and 2 < de0 < 19 and v < 2600: ly = 16.5e6 * LY  # Virgo Cluster: members' own motions swamp the Hubble flow
            else:
                d2 = math.pi / 180  # velocity relative to the Local Group: v + 300 sin(l) cos(b)
                cx, cy, cz = math.cos(de0 * d2) * math.cos(ra0 * d2), math.cos(de0 * d2) * math.sin(ra0 * d2), math.sin(de0 * d2)
                v += 300 * (cx * .49411 + cy * -.44483 + cz * .74698)
                if v > 350: ly, est = v / 70 * 1e6 * LY, 1
        elif t == 'GCl' and r['Const'] in ('Dor', 'Men', 'Hor', 'Tuc', 'Hyi') and num:
            ly = 163000 if num > 1400 else 200000  # clusters of the Magellanic Clouds
        elif px and px > (0.3 if t == 'GCl' else 0.1):
            ly = 1000 / px * LY
        rows.append([nm, int(r['M']) if r['M'] else 0, r['Common names'].split(',')[0], t, round(sex(r['RA'], 1), 4),
                     round(sex(r['Dec'], 0), 4), maj or 0, f(r['MinAx'], 0) or 0, f(r['PosAng'], 0) or 0,
                     round(mag, 1) if mag is not None else None, float(f'{ly:.3g}'), r['Hubble'],
                     con_i.get({'Se1': 'ser', 'Se2': 'ser'}.get(r['Const'], r['Const'].lower()), 255), est])
print('dso', len(rows))
dump('dso.json', rows)

# ---------- asteroids and comets
c = configparser.ConfigParser(strict=False, interpolation=None)
c.read(RAW + '/ssminor.ini')
minor = []
for s in c.sections():
    o = c[s]; g = lambda k: f(o.get('orbit_' + k))
    t = o.get('type', 'asteroid')
    name = o.get('name') or o.get('iau_designation') or s
    e = g('Eccentricity')
    if e is None: continue
    q = g('PericenterDistance'); a = g('SemiMajorAxis')
    if q is None:
        if a is None: continue
        q = a * (1 - e)
    tp = g('TimeAtPericenter')
    if tp is None:
        M, n = g('MeanAnomaly'), g('MeanMotion')
        if M is None: continue
        if n is None: n = 0.9856076686 / abs(q / (1 - e)) ** 1.5
        if M > 180 and e < 1: M -= 360
        tp = g('Epoch') - M / n
    num = o.get('minor_planet_number')
    minor.append([name, t, int(num) if num else 0, o.get('iau_designation') or '', q, e, g('Inclination'), g('AscendingNode'),
                  g('ArgOfPericenter'), round(tp, 5), f(o.get('absolute_magnitude'), 10), f(o.get('slope_parameter'), 0.15),
                  round(f(o.get('radius'), 0) or 0, 2), o.get('discovery', ''), o.get('discoverer', '')])
print('minor', len(minor)); print([m for m in minor if m[5] > 1][:6]); print([m[:2] + m[3:4] for m in minor if m[1] == 'comet' and '/' not in m[0]])
dump('minor.json', minor)
