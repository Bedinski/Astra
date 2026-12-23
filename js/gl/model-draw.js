// Turns a model description ({m:'nebula', ...}) into a draw call.
import { compile, QUAD_VS, m3 } from './core.js'
import { MODELS, CLUSTER_VS, CLUSTER_FS } from './models.js'
import { PlanetMaps } from './maps.js'
import { matmul, rotX, rotY, rotZ, transpose } from '../astro/math.js'

/** blackbody-ish display colour for a temperature in kelvin, linear, normalised */
export function kelvin(T) {
  const t = Math.max(1000, Math.min(40000, T)) / 100
  let r = t <= 66 ? 255 : 329.7 * (t - 60) ** -0.1332
  let g = t <= 66 ? 99.47 * Math.log(t) - 161.12 : 288.12 * (t - 60) ** -0.0755
  let b = t >= 66 ? 255 : t <= 19 ? 0 : 138.52 * Math.log(t - 10) - 305.04
  return [r, g, b].map(c => (Math.max(0, Math.min(255, c)) / 255) ** 2.2)
}
const hex = s => [1, 3, 5].map(i => (parseInt(s.slice(i, i + 2), 16) / 255) ** 2.2)
const col = (c, d) => c === undefined ? d : typeof c === 'number' ? kelvin(c) : typeof c === 'string' ? hex(c) : c

export const RINGS = { saturn: [1.239, 2.27, 1, 0], uranus: [1.6, 2.01, .55, 1] }
const BODY = {
  // bump, atmosphere, ambient, atmosphere colour, flow, gain
  mercury: [1, 0, 0, '#000000', 0, 1.7], venus: [0, .8, 0, '#ffe2a8', .4, 1.35], moon: [1, 0, 0, '#000000', 0, 1.6], mars: [.8, .4, 0, '#ff9a60', 0, 1.8],
  jupiter: [0, .45, 0, '#ffd9b0', 1, 1.5], saturn: [0, .4, 0, '#ffe3b0', .6, 1.15], uranus: [0, .8, 0, '#a8f0ff', 0, 1.25], neptune: [0, .9, 0, '#6fb0ff', .5, 1.7],
  pluto: [.8, .16, 0, '#9ec4ff', 0, 1.6], titan: [0, 1, 0, '#ffb45a', 0, 1], browndwarf: [0, .7, .55, '#ff5a30', 1.6, 1.3]
}

export class Models {
  constructor(gl, noise) {
    this.gl = gl; this.noise = noise; this.pr = {}; this.maps = new PlanetMaps(gl); this.milky = null
    this.empty = gl.createVertexArray()
  }
  prog(m) {
    return this.pr[m] ??= m === 'cluster' ? compile(this.gl, CLUSTER_VS, CLUSTER_FS, m) : compile(this.gl, QUAD_VS, MODELS[m], m)
  }
  /** default tilt for each description, then the visitor's own rotation */
  static view(s, yaw = 0, pitch = 0) {
    if (s.m === 'body') return matmul(rotZ((s.yaw ?? .5) + yaw), rotX((s.tilt ?? .3) + pitch - Math.PI / 2 * -1))
    return matmul(rotY((s.yaw ?? .5) + yaw), rotX((s.tilt ?? .35) + pitch))
  }
  /**
   * s: model description. v: {center, half, rot(view->object mat3), time, steps, px, light, mapW, scale}
   * Blending is expected to be premultiplied.
   */
  draw(s, v) {
    const gl = this.gl, p = this.prog(s.m), N = [0, gl.TEXTURE_3D, this.noise]
    const u = {
      uNoise: N, uCenter: v.center ?? [0, 0], uHalf: v.half ?? [1, 1], uRot: m3(v.rot), uTime: v.time ?? 0, uSeed: s.seed ?? 1, uSteps: v.steps ?? 40,
      uCol0: col(s.c0, [1, 1, 1]), uCol1: col(s.c1, [1, .5, .3]), uCol2: col(s.c2, [.4, .6, 1])
    }
    gl.bindVertexArray(this.empty)
    if (s.m === 'cluster') {
      p.use({ ...u, uA: [s.open ? 1 : 0, s.core ?? .16, 0, s.gain ?? 1], uPx: v.px ?? 1 })
      gl.drawArrays(gl.POINTS, 0, v.count ?? (s.open ? s.n ?? 160 : 7000)); return
    }
    if (s.m === 'nebula') Object.assign(u, {
      uA: [s.kind ?? 0, s.R ?? .5, s.th ?? .12, s.turb ?? .4], uB: [s.fil ?? .4, s.gain ?? 1, s.star ?? .6, s.dust ?? .4], uC: [...(s.stretch ?? [1, 1, 1]), s.twist ?? 0]
    })
    else if (s.m === 'galaxy') Object.assign(u, {
      uA: [s.arms ?? 2, s.pitch ?? .3, s.bulge ?? .22, s.bar ?? 0], uB: [s.contrast ?? .8, s.dust ?? .8, s.knots ?? .5, s.h ?? .05], uC: [s.kind ?? 0, s.flat ?? .8, s.jet ?? 0, s.wind ?? 0]
    })
    else if (s.m === 'blackhole') Object.assign(u, {
      uA: [s.disc ?? 1, s.inner ?? 2.7, s.outer ?? 9, s.jet ?? 0], uB: [s.heat ?? 1, s.gain ?? 1, 0, s.companion ? 1 : 0], uMilky: [1, gl.TEXTURE_2D, this.milky]
    })
    else if (s.m === 'star') Object.assign(u, {
      uA: [s.R ?? .62, s.gran ?? 3, s.act ?? .5, s.corona ?? .6], uB: [s.limb ?? .6, s.spots ?? .3, s.wind ?? 0, s.pulse ?? 0], uC: [s.r2 ?? 0, s.sep ?? 1, s.spd ?? .25, s.stream ?? 0]
    })
    else if (s.m === 'pulsar') Object.assign(u, { uA: [s.spin ?? 2, s.beam ?? .1, s.field ?? .7, s.neb ?? 0] })
    else if (s.m === 'rock') Object.assign(u, {
      uA: [...(s.axes ?? [.8, .6, .6]), s.rough ?? .8], uB: [s.binary ?? 0, s.crater ?? .8, s.albedo ?? .5, s.coma ?? 0], uC: [s.tail ?? 0, s.dustTail ?? 0, s.ridge ?? 0, 0], uLight: v.light ?? [.8, .35, .55]
    })
    else if (s.m === 'body') {
      const k = s.body, b = BODY[k] ?? BODY.moon, R = RINGS[k], fit = v.R ?? (k === 'saturn' ? .42 : R ? .46 : .82)
      Object.assign(u, {
        uMap: [1, gl.TEXTURE_2D, this.maps.get(k, v.mapW ?? 1024)], uLight: v.light ?? [.75, .3, .6], uAtmo: col(b[3]), uRing: R ?? [0, 0, 0, 0],
        uA: [fit, b[0], b[1], b[2]], uB: [b[4], s.spec ?? 0, v.earthshine ?? 0, b[5] * (v.gain ?? 1)]
      })
    }
    p.use(u); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4)
  }
}
export { transpose }
