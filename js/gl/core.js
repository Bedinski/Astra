// Small WebGL2 helpers. No library underneath.
export function compile(gl, vs, fs, name = '') {
  const mk = (t, src) => {
    const s = gl.createShader(t); gl.shaderSource(s, '#version 300 es\n' + src); gl.compileShader(s); return s
  }
  const p = gl.createProgram(), v = mk(gl.VERTEX_SHADER, vs), f = mk(gl.FRAGMENT_SHADER, fs)
  gl.attachShader(p, v); gl.attachShader(p, f); gl.linkProgram(p)
  let locs = null
  const ready = () => {
    if (locs) return
    if (!gl.getProgramParameter(p, gl.LINK_STATUS) && !gl.isContextLost())
      throw new Error(`${name}: ${gl.getShaderInfoLog(v) || ''}${gl.getShaderInfoLog(f) || ''}${gl.getProgramInfoLog(p) || ''}`)
    locs = {}
    for (let i = 0, n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i < n; i++) {
      const u = gl.getActiveUniform(p, i), k = u.name.replace('[0]', '')
      locs[k] = [gl.getUniformLocation(p, u.name), u.type, u.size]
    }
  }
  return {
    p, name,
    /** binds the program and sets uniforms by name; textures are [unit, target, texture] */
    use(u) {
      ready(); gl.useProgram(p); this.set(u)
    },
    set(u) {
      for (const k in u) {
        const l = locs[k], v = u[k]
        if (!l || v === undefined) continue
        switch (l[1]) {
          case gl.FLOAT: v.length ? gl.uniform1fv(l[0], v) : gl.uniform1f(l[0], v); break
          case gl.FLOAT_VEC2: gl.uniform2fv(l[0], v); break
          case gl.FLOAT_VEC3: gl.uniform3fv(l[0], v); break
          case gl.FLOAT_VEC4: gl.uniform4fv(l[0], v); break
          case gl.INT: gl.uniform1i(l[0], v); break
          case gl.FLOAT_MAT3: gl.uniformMatrix3fv(l[0], false, v); break
          default: gl.activeTexture(gl.TEXTURE0 + v[0]); gl.bindTexture(v[1], v[2]); gl.uniform1i(l[0], v[0])
        }
      }
    }
  }
}
/** row-major nested mat3 -> column-major flat, for GLSL */
export const m3 = m => [m[0][0], m[1][0], m[2][0], m[0][1], m[1][1], m[2][1], m[0][2], m[1][2], m[2][2]]

export function texture(gl, w, h, { internal = gl.RGBA8, format = gl.RGBA, type = gl.UNSIGNED_BYTE, data = null, mips = false, wrapS = gl.CLAMP_TO_EDGE, linear = true } = {}) {
  const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t)
  gl.texImage2D(gl.TEXTURE_2D, 0, internal, w, h, 0, format, type, data)
  const f = linear ? gl.LINEAR : gl.NEAREST
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, mips ? gl.LINEAR_MIPMAP_LINEAR : f)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, f)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wrapS); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
  return t
}
export function target(gl, w, h, hdr) {
  const tex = texture(gl, w, h, hdr ? { internal: gl.RGBA16F, type: gl.HALF_FLOAT } : {})
  const fb = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, fb)
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0)
  return { tex, fb, w, h, free() { gl.deleteTexture(tex); gl.deleteFramebuffer(fb) } }
}
/** vertex array from [{loc,size,data,div,type,norm}] */
export function vao(gl, attrs) {
  const a = gl.createVertexArray(); gl.bindVertexArray(a)
  const bufs = attrs.map(({ loc, size, data, div = 0, type = gl.FLOAT, norm = false, usage = gl.STATIC_DRAW }) => {
    const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, data, usage)
    gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, size, type, norm, 0, 0); gl.vertexAttribDivisor(loc, div)
    return b
  })
  gl.bindVertexArray(null)
  return { a, bufs }
}

export const NOISE_GLSL = `
precision highp float; precision highp sampler3D; precision highp sampler2DArray;
uniform sampler3D uNoise;
#define PI 3.14159265
float hash1(vec3 p){p=fract(p*.1031);p+=dot(p,p.zyx+31.32);return fract((p.x+p.y)*p.z);}
vec3 hash3(vec3 p){p=fract(p*vec3(.1031,.1030,.0973));p+=dot(p,p.yxz+33.33);return fract((p.xxy+p.yxx)*p.zyx);}
vec4 n4(vec3 p){return textureLod(uNoise,p,0.);}
float ns(vec3 p){return textureLod(uNoise,p,0.).r*2.-1.;}
float fb(vec3 p){return ns(p)*.6+ns(p*2.13+.37)*.3+ns(p*4.31+.71)*.16;}
float ign(vec2 p){return fract(52.9829189*fract(dot(p,vec2(.06711056,.00583715))));}
mat2 rot(float a){float c=cos(a),s=sin(a);return mat2(c,-s,s,c);}
`
export const QUAD_VS = `precision highp float;
uniform vec2 uCenter,uHalf; out vec2 vP;
void main(){vec2 c=vec2(float(gl_VertexID&1),float(gl_VertexID>>1))*2.-1.;vP=c;gl_Position=vec4(uCenter+c*uHalf,0.,1.);}`

/** 64³ tiling noise: R perlin fbm, G worley fbm, B ridged perlin, A fine perlin. Painted slice by slice on the GPU. */
export function noiseVolume(gl) {
  const N = 64, t = gl.createTexture()
  gl.bindTexture(gl.TEXTURE_3D, t); gl.texStorage3D(gl.TEXTURE_3D, 1, gl.RGBA8, N, N, N)
  for (const [k, v] of [['MIN_FILTER', 'LINEAR'], ['MAG_FILTER', 'LINEAR'], ['WRAP_S', 'REPEAT'], ['WRAP_T', 'REPEAT'], ['WRAP_R', 'REPEAT']])
    gl.texParameteri(gl.TEXTURE_3D, gl['TEXTURE_' + k], gl[v])
  const pr = compile(gl, QUAD_VS, `precision highp float; in vec2 vP; uniform float uZ; out vec4 o;
  vec3 h(vec3 p){p=fract(p*vec3(.1031,.1030,.0973));p+=dot(p,p.yxz+33.33);return fract((p.xxy+p.yxx)*p.zyx);}
  float gn(vec3 p,float n){vec3 i=floor(p),f=p-i,u=f*f*f*(f*(f*6.-15.)+10.);float r=0.;
    for(int k=0;k<8;k++){vec3 c=vec3(float(k&1),float((k>>1)&1),float(k>>2));vec3 g=normalize(h(mod(i+c,n)+n*3.7)*2.-1.);
      vec3 w=mix(1.-u,u,c);r+=w.x*w.y*w.z*dot(g,f-c);}return r;}
  float wo(vec3 p,float n){vec3 i=floor(p),f=p-i;float d=9.;for(int x=-1;x<2;x++)for(int y=-1;y<2;y++)for(int z=-1;z<2;z++){vec3 c=vec3(x,y,z);
      vec3 q=c+h(mod(i+c,n)+n*1.3)-f;d=min(d,dot(q,q));}return 1.-min(1.,sqrt(d));}
  void main(){vec3 p=vec3(vP*.5+.5,uZ);
    float a=gn(p*4.,4.)*.62+gn(p*8.,8.)*.3+gn(p*16.,16.)*.15;
    float w=wo(p*5.,5.)*.6+wo(p*10.,10.)*.3+wo(p*20.,20.)*.15;
    float r=1.-abs(gn(p*6.,6.))*2.6;r=r*.6+.4*(1.-abs(gn(p*13.,13.))*2.6);
    o=vec4(a*1.15+.5,w,clamp(r,0.,1.),gn(p*18.,18.)*.8+.5);}`, 'noise')
  const fb = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, fb); gl.viewport(0, 0, N, N); gl.disable(gl.BLEND)
  for (let z = 0; z < N; z++) {
    gl.framebufferTextureLayer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, t, 0, z)
    pr.use({ uCenter: [0, 0], uHalf: [1, 1], uZ: (z + .5) / N }); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4)
  }
  gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.deleteFramebuffer(fb); gl.deleteProgram(pr.p)
  return t
}
