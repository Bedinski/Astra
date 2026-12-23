"""Paints the Milky Way panorama (galactic coordinates, l=0 at the centre).

Overall shape comes from surveyed brightness contours; clouds, dust lanes and colour are
synthesised here from layered noise. usage: bake_milkyway.py mw.json out.webp [width]
"""
import json, sys, numpy as np
from multiprocessing import Pool
from PIL import Image, ImageDraw
from scipy.ndimage import gaussian_filter

W = int(sys.argv[3]) if len(sys.argv) > 3 else 4096
H = W // 2

def lattice(seed, n=64):
    return np.random.default_rng(seed).random((n, n, n), dtype=np.float32)

def noise(P, seed):
    g = lattice(seed); n = 64
    i = np.floor(P).astype(np.int32); f = (P - i).astype(np.float32); f = f * f * f * (f * (f * 6 - 15) + 10); i %= n
    j = (i + 1) % n; x, y, z = f[..., 0], f[..., 1], f[..., 2]
    G = lambda a, b, c: g[a[..., 0], b[..., 1], c[..., 2]]
    a = G(i, i, i) * (1 - x) + G(j, i, i) * x; b = G(i, j, i) * (1 - x) + G(j, j, i) * x
    c = G(i, i, j) * (1 - x) + G(j, i, j) * x; d = G(i, j, j) * (1 - x) + G(j, j, j) * x
    return ((a * (1 - y) + b * y) * (1 - z) + (c * (1 - y) + d * y) * z) * 2 - 1

def fbm(P, seed, octaves, gain=0.5, ridged=False):
    s = 0; amp = 1; tot = 0
    for o in range(octaves):
        n = noise(P * 2.03 ** o + 17.3 * o, seed + o)
        s = s + amp * ((1 - np.abs(n) * 2) if ridged else n); tot += amp; amp *= gain
    return s / tot

def rows(a):
    y0, y1 = a
    lon = (np.arange(W) + 0.5) / W * 2 * np.pi - np.pi; lat = (np.arange(y0, y1) + 0.5) / H * np.pi - np.pi / 2
    L, B = np.meshgrid(lon, lat)
    P = np.stack([np.cos(B) * np.cos(L), np.cos(B) * np.sin(L), np.sin(B)], -1).astype(np.float32)
    wx = fbm(P * 5, 100, 4); wy = fbm(P * 5, 110, 4); wz = fbm(P * 5, 120, 4)
    Q = P + 0.09 * np.stack([wx, wy, wz], -1)
    S = Q * np.array([1, 1, 1.8], np.float32)  # dust stretches along the plane
    return [a.astype(np.float32) for a in (fbm(Q * 9, 1, 7, 0.55), fbm(S * 11, 20, 8, 0.56, True), fbm(S * 4, 40, 4), fbm(Q * 34, 60, 5, 0.6), fbm(P * 2.2, 80, 3))]

def main():
    R = np.array([[-0.0548755604, -0.8734370902, -0.4838350155], [0.4941094279, -0.4448296300, 0.7469822445], [-0.8676661490, -0.1980763734, 0.4559837762]])
    # contours -> brightness, rasterised in galactic coordinates
    img = np.zeros((H, W), np.float32)
    for k, ft in enumerate(json.load(open(sys.argv[1]))['features']):
        acc = np.zeros((H, W), bool)
        for poly in ft['geometry']['coordinates']:
            for r in poly:
                ra, de = np.radians(np.array(r)).T
                g = np.stack([np.cos(de) * np.cos(ra), np.cos(de) * np.sin(ra), np.sin(de)], -1) @ R.T
                x = np.unwrap(np.arctan2(g[:, 1], g[:, 0])) / 2 / np.pi * W + W / 2
                y = (np.arcsin(np.clip(g[:, 2], -1, 1)) + np.pi / 2) / np.pi * H
                winds = abs(x[-1] - x[0]) > W / 2
                m = Image.new('1', (W, H), 0)
                for o in (-2, -1, 0, 1, 2):
                    pts = list(zip(x + o * W, y))
                    if winds:  # curve circles the sky: fill everything south of it, xor makes the band
                        pts += [(pts[-1][0], -5), (pts[0][0], -5)]
                    ImageDraw.Draw(m).polygon(pts, fill=1)
                acc ^= np.array(m)
        if acc[H - 5].mean() > .5: acc = ~acc
        img += acc * [0.16, 0.17, 0.2, 0.22, 0.25][k]
    lon = (np.arange(W) + 0.5) / W * 2 * np.pi - np.pi; lat = (np.arange(H) + 0.5) / H * np.pi - np.pi / 2
    l, b = np.meshgrid(lon, lat)
    iso = gaussian_filter(img, 3, mode=('nearest', 'wrap'))
    s = W / 4096
    soft = gaussian_filter(iso, 26 * s, mode=('nearest', 'wrap')); mid = gaussian_filter(iso, 7 * s, mode=('nearest', 'wrap'))
    with Pool(4) as p:
        parts = p.map(rows, [(y, min(H, y + H // 32)) for y in range(0, H, H // 32)])
    cloud, ridge, patch, fine, large = [np.concatenate([q[i] for q in parts]) for i in range(5)]
    ld, bd = np.degrees(l), np.degrees(b)
    # smooth disc and bulge light underneath the surveyed contours
    disc = np.exp(-np.abs(bd) / (5.5 + 3 * np.cos(l))) * (0.32 + 0.36 * np.exp(-(ld / 62) ** 2)) + 0.05 * np.exp(-np.abs(bd) / 24)
    bulge = np.exp(-np.sqrt((ld / 13) ** 2 + (bd / 7.5) ** 2) * 1.25)
    lum = 0.50 * soft + 0.62 * mid + 0.5 * disc + 1.0 * bulge
    near = np.clip(lum * 1.4, 0, 1)
    lum *= np.exp(near * (0.95 * cloud + 0.55 * fine + 0.35 * large))
    # dust: ridged filaments hugging the plane, plus the Great Rift from Cygnus to Centaurus
    env = np.exp(-((bd - 1.2 * np.sin(l * 2 + 1)) / 4.6) ** 2) * (0.45 + 0.55 * np.exp(-(ld / 75) ** 2))
    rift_b = 2.4 * np.sin(np.radians(ld * 2.1 + 12)) + 1.3 * patch * 3
    rift = np.exp(-((bd - rift_b) / (1.5 + 1.5 * np.clip(patch + .5, 0, 1))) ** 2) * np.exp(-((ld - 18) / 46) ** 2)
    dust = np.clip(ridge * 1.5 + patch * 1.1 - 0.05, 0, None) * env * 2.3 + rift * (0.9 + 0.9 * cloud)
    dust += np.clip(ridge + 0.6 * patch - 0.25, 0, None) * np.exp(-(bd / 13) ** 2) * 1.0
    for L0, B0, r, k in ((-57, -0.5, 2.6, 2.6), (0, 6.5, 3.4, 1.0), (-7, 17, 4.5, .9), (171, -15, 5, 1.0), (80, 1, 4, .6), (28, 3, 4, .9)):  # Coalsack, Pipe, rho Oph, Taurus, Cygnus, Aquila
        dl = (ld - L0 + 180) % 360 - 180
        dust += k * np.exp(-((dl * np.cos(b)) ** 2 + (bd - B0) ** 2) / r ** 2) * np.clip(0.75 + 1.1 * cloud + .5 * ridge, 0, 2)
    dust = np.clip(dust, 0, 4)
    warm = np.clip(bulge * 1.5 + 0.55 * np.exp(-(ld / 55) ** 2) * np.exp(-np.abs(bd) / 9), 0, 1)[..., None]
    col = (1 - warm) * np.array([0.58, 0.76, 1.14]) + warm * np.array([1.2, 0.86, 0.54])
    rgb = lum[..., None] * col * np.exp(-dust[..., None] * np.array([0.72, 1.0, 1.36]))
    rgb += (np.clip(dust, 0, 1.6) * near * 0.05)[..., None] * np.array([1.0, 0.55, 0.32])
    # rose-coloured star-forming patches where dust meets the bright plane
    hii = np.clip(fine * 1.5 + ridge * .8 - 0.72, 0, 1) * np.exp(-(bd / 2.6) ** 2) * near
    rgb += hii[..., None] * np.array([0.85, 0.20, 0.30]) * 0.9
    # Magellanic Clouds
    for L0, B0, rx, ry, k in ((-79.5, -32.9, 3.0, 2.2, .75), (-57.2, -44.3, 1.6, 1.0, .5)):
        dl = ((ld - L0 + 180) % 360 - 180) * np.cos(b); db = bd - B0
        q = (dl * .8 + db * .6) ** 2 / rx ** 2 + (db * .8 - dl * .6) ** 2 / ry ** 2
        rgb += (k * np.exp(-q ** .8) * np.clip(1 + 1.4 * cloud + fine, 0, 3))[..., None] * np.array([.85, .92, 1.1])
    rgb = 1 - np.exp(-np.clip(rgb, 0, None) * 1.05)
    rgb = np.clip(rgb, 0, 1) ** (1 / 2.0)  # shader squares it back
    Image.fromarray((rgb[::-1] * 255 + 0.5).astype(np.uint8)).save(sys.argv[2], quality=93, method=6)

if __name__ == '__main__': main()
