// The sky itself: panorama, horizon, stars, deep-sky sprites, planets, bloom and grading.
import { compile, QUAD_VS, NOISE_GLSL, m3, noiseVolume, target, texture, vao } from './core.js'
import { Models } from './model-draw.js'
import { D2R, R2D, clamp, smooth, lerp, dot, cross, norm, apply, transpose, matmul, rotX, rotY, rotZ, sub } from '../astro/math.js'

const TILE = 256
// J2000 equatorial -> galactic
export const GAL = [[-0.0548755604, -0.8734370902, -0.4838350155], [0.4941094279, -0.44482963, 0.7469822445], [-0.867666149, -0.1980763734, 0.4559837762]]

const FOCUS = `uniform vec3 uFocus; float focus(float t,float lo){float d=(t-uFocus.x)/uFocus.y;return mix(1.,max(lo,exp(-d*d)),uFocus.z);}`
const RIDGE = `float ridge(vec2 a){vec3 p=vec3(a*.55,.13);return .012+.040*textureLod(uNoise,p,0.).r+.012*textureLod(uNoise,p*3.7+.3,0.).r-.012;}`

const BG_FS = NOISE_GLSL + `
in vec2 vP; out vec4 o; uniform vec2 uF; uniform mat3 uC2W,uGal,uENU; uniform sampler2D uMilky; uniform float uMw,uPx,uTime,uGround,uAtm,uGridA,uEcl,uFar,uDetail; uniform vec3 uHor,uGlow,uZen,uSun,uPole,uEclP;
${RIDGE}
float line(float v,float w){return smoothstep(w*1.4,0.,abs(v));}
void main(){vec3 d=normalize(uC2W*vec3(vP/uF,-1.));vec3 g=uGal*d;vec2 uv=vec2(atan(g.y,g.x)/(2.*PI)+.5,asin(clamp(g.z,-1.,1.))/PI+.5);
  float lod=max(0.,log2(uPx*4096./(2.*PI)));vec3 m=textureLod(uMilky,uv,lod).rgb;m=max(m*m-.0035,0.);float l=dot(m,vec3(.33));float cg=g.x*.5+.5;m*=mix(.42,1.25,smoothstep(.03,.42,l))*mix(.62,1.12,cg);m=mix(vec3(l),m,1.22);
  // finer structure and unresolved suns, so the band stays rich when zoomed
  vec4 n=n4(g*3.1);vec4 n2=n4(g*11.3);float det=(n.b*.8+n.a*.4+n2.b*.6-.95);m*=1.+det*.75*smoothstep(.01,.2,l)*(1.+uDetail);
  for(int i=0;i<2;i++){float N=i==0?210.:520.;vec3 q=d*N,h=hash3(floor(q));vec3 f=fract(q)-.5-(h-.5)*.5;float w=max(uPx*N*1.1,.06);float b=step(1.-clamp(l*.8+.006,0.,.4),h.x)*exp(-dot(f,f)/(w*w))*(.10+.5*h.y*h.y);m+=b*mix(vec3(1.,.82,.62),vec3(.72,.86,1.),h.z)*(i==0?.8:.5)*smoothstep(1.2,.3,w);}
  vec3 e=uENU*d;float alt=e.z;float r=ridge(normalize(e.xy+1e-6));float up=max(alt,0.);
  float ext=mix(1.,smoothstep(-.01,.24,alt)*.92+.08,uAtm);
  float dn=exp(min(alt,0.)*7.);m/=1.+3.2*max(0.,dot(m,vec3(.3,.5,.2))-.07);vec3 c=m*uMw*ext+uZen*(1.-.4*up)*uAtm*dn;
  float sd=dot(normalize(e.xy+1e-6),normalize(uSun.xy+1e-6))*.5+.5;
  vec3 hz=mix(uHor,uGlow,pow(sd,3.));hz*=dn;c+=hz*(exp(-up*9.)*.85+exp(-up*2.8)*.20)*uAtm;
  float sg=max(0.,dot(e,uSun));c+=uGlow*(pow(sg,60.)*.35+pow(sg,7.)*.10)*uAtm*smoothstep(-.3,.02,uSun.z);
  // equatorial/horizon guides
  if(uGridA>0.){float al=asin(clamp(e.z,-1.,1.))*180./PI/15.,az=atan(e.x,e.y)*180./PI/15.;float w=uPx*180./PI/15.;float ca=max(sqrt(1.-e.z*e.z),.02);
    float gl=line(abs(fract(al+.5)-.5),w)+line(abs(fract(az+.5)-.5),w/ca)*step(abs(e.z),.985);c+=vec3(.35,.62,.85)*gl*.13*uGridA;}
  if(uEcl>0.){c+=vec3(1.,.72,.35)*line(dot(d,uEclP),uPx*1.1)*.30*uEcl*step(.35,fract(atan(dot(d,cross(uEclP,vec3(1,0,0))),dot(d,normalize(vec3(1,0,0)-uEclP*uEclP.x)))*60./PI));c+=vec3(.45,.7,1.)*line(dot(d,uPole),uPx*1.1)*.16*uEcl;}
  if(uAtm>0.){ // three receding ridges, then the ground you can look through
    vec2 a=normalize(e.xy+1e-6);float below=0.;vec3 gc=uHor*.05+vec3(.004,.007,.011);
    for(int i=0;i<3;i++){float f=float(i);float h=ridge(rot(f*1.9+.4)*a)*(1.-f*.30)-f*.010;float s=smoothstep(uPx*1.5,-uPx*1.5,alt-h);vec3 rc=mix(hz*.34,gc,(f+1.)/3.)+hz*.30*exp(-max(0.,h-alt)*38.)*(1.-f*.32);below=max(below,s);c=mix(c,rc*(1.-.2*f),s*mix(1.,.0,uGround));}
    float deep=smoothstep(0.,-.35,alt);c=mix(c,c*.62+gc*.5,below*uGround*(1.-deep*.7));}
  o=vec4(c*uFar,1.);}`

const STAR_VS = NOISE_GLSL + FOCUS + RIDGE + `
layout(location=0) in vec3 aDir; layout(location=1) in vec2 aMD; layout(location=2) in vec4 aCol; layout(location=3) in float aT;
uniform mat3 uV,uENU; uniform vec2 uF; uniform vec3 uShift; uniform float uLim,uDpr,uTime,uAtm,uTwk,uGround,uGain; out vec4 vC; out vec2 vK;
void main(){vec3 d=normalize(aDir*aMD.y+uShift);vec3 c=uV*d;gl_Position=vec4(c.xy*uF,0.,-c.z);
  float alt=dot(uENU[0]*d.x+uENU[1]*d.y+uENU[2]*d.z,vec3(0,0,1));float mag=aMD.x;vec3 e=uENU*d;
  float x=uAtm*exp(-max(alt,0.)*11.);mag+=x*1.9;float hor=mix(1.,mix(.30,.85,uGround),uAtm*smoothstep(.004,-.004,alt-ridge(normalize(e.xy+1e-6))));
  float fl=pow(10.,-.4*(mag-uLim));float a=clamp(pow(fl,.62)*.62,0.,1.6)*smoothstep(.06,.25,fl);
  float br=clamp((3.2-mag)/4.6,0.,1.);float s=1.25+2.1*clamp((uLim-mag)/5.,0.,1.)+4.6*br*br;
  float hs=hash1(vec3(float(gl_VertexID),3.,7.));float tw=sin(uTime*(3.+5.*hs)+hs*60.)*.5+sin(uTime*(7.1+6.*hs)+hs*20.)*.5;float ta=uTwk*(.06+.34*x+.08*br);
  a*=1.+tw*ta;vec3 col=aCol.rgb;col=mix(col,col*vec3(1.,.72,.45),x*.8);col*=1.+vec3(tw,-.4*tw,-tw)*ta*br*.9;
  float w=focus(aT,.07);a*=w*hor*uGain;s*=mix(1.,1.35,uFocus.z*w);
  float halo=br*br*46.+smoothstep(4.5,1.5,mag)*7.;gl_PointSize=min((s*2.6+halo)*uDpr,300.);vK=vec2(s*uDpr/gl_PointSize,br);vC=vec4(col*a,1.);
  if(a<.004||-c.z<.01)gl_Position=vec4(2.,2.,2.,1.);}`
const STAR_FS = `precision highp float; in vec4 vC; in vec2 vK; out vec4 o; void main(){vec2 p=gl_PointCoord*2.-1.;float r2=dot(p,p);if(r2>1.)discard;float q=r2/(vK.x*vK.x);
  float core=exp(-q*1.5)*(1.+2.6*vK.y);float f=(1.-r2);float hl=vK.y*(.05/(.05+r2*5.)*f*f*.34);vec2 a=abs(p);float sp=vK.y*vK.y*(exp(-a.x*70.)*exp(-a.y*5.)+exp(-a.y*70.)*exp(-a.x*5.))*f*.5;
  vec3 c=vC.rgb;o=vec4(mix(c,vec3(max(c.r,max(c.g,c.b))),.45*exp(-q*3.)*min(1.,.4+vK.y))*core+c*(hl+sp),0.);}`

const SPR_VS = NOISE_GLSL + FOCUS + RIDGE + `
layout(location=0) in vec3 aDir; layout(location=1) in vec4 aP; layout(location=2) in vec4 aQ; // P: layer,size,minPx,t  Q: ratio,pa,gain,mag
uniform mat3 uV,uENU; uniform vec2 uF; uniform float uPx,uLim,uAtm,uGround,uDim; out vec3 vU; out float vA;
void main(){vec2 c=vec2(float(gl_VertexID&1),float(gl_VertexID>>1))*2.-1.;vec3 E=normalize(vec3(-aDir.y,aDir.x,1e-6)),N=cross(aDir,E);
  float s=sin(aQ.y),k=cos(aQ.y);vec3 mj=N*k+E*s,mn=E*k-N*s;float w=focus(aP.w,.05);
  float mp=aP.z*uPx*.5*mix(1.,1.45,uFocus.z*w);float a=max(aP.y*.72,mp);
  vec3 d=aDir+(mj*c.y+mn*c.x*aQ.x)*a;vec3 v=uV*d;gl_Position=vec4(v.xy*uF,0.,-v.z);vU=vec3(c*vec2(-1.,1.)*.5+.5,aP.x);
  float vis=smoothstep(-.6,1.4,uLim+uFocus.z*w*7.-aQ.w);vec3 e=uENU*aDir;
  float hor=mix(1.,mix(.34,.85,uGround),uAtm*smoothstep(.004,-.004,e.z-ridge(normalize(e.xy+1e-6))));
  vA=vis*w*aQ.z*hor*uDim*mix(1.,.72,smoothstep(.12,.7,a));
  if(vA<.004||dot(uV*aDir,vec3(0,0,-1.))<.05)gl_Position=vec4(2.,2.,2.,1.);}`
const SPR_FS = `precision highp float; precision highp sampler2DArray; in vec3 vU; in float vA; out vec4 o; uniform sampler2DArray uAtlas;
void main(){vec4 t=texture(uAtlas,vU);vec3 c=t.rgb*t.rgb*3.2;o=vec4(c*vA,t.a*min(1.,vA));}`

const LINE_VS = FOCUS.replace('uniform', 'precision highp float; uniform') + `
layout(location=0) in vec3 aA; layout(location=1) in vec3 aB; layout(location=2) in vec4 aC; // rgb-ish: kind, id, alpha, gap
uniform mat3 uV,uENU; uniform vec2 uF,uRes; uniform float uDpr,uHi,uAlpha,uAtm; out vec4 vC; out vec3 vE;
void main(){vec3 a=uV*aA,b=uV*aB;if(a.z>-.03||b.z>-.03){gl_Position=vec4(2.,2.,2.,1.);return;}
  vec2 p=a.xy*uF/-a.z,q=b.xy*uF/-b.z;vec2 d=(q-p)*uRes*.5;float L=length(d);vec2 n=vec2(-d.y,d.x)/max(L,1e-3);
  float t=float(gl_VertexID&1),s=float(gl_VertexID>>1)*2.-1.;float hi=1.-min(1.,abs(aC.y-uHi));float w=(1.1+.25*hi)*uDpr;vec2 x=mix(p,q,t)+n*s*(w+1.)/(uRes*.5);
  gl_Position=vec4(x,0.,1.);vE=vec3(t*L,L,s*(w+1.));vec3 col=mix(vec3(.42,.60,.95),vec3(1.,.86,.62),hi);if(aC.x>.5)col=vec3(1.,.72,.42);
  float alt=(uENU*aA).z;vC=vec4(col*uAlpha*aC.z*(.24+.36*hi)*mix(1.,.45,uAtm*smoothstep(.01,-.01,alt)),w);if(aC.w<.5)vE.y=-1.;}`
const LINE_FS = `precision highp float; in vec4 vC; in vec3 vE; uniform float uDpr; out vec4 o; void main(){float a=smoothstep(vC.w+1.,vC.w-1.,abs(vE.z)*1.6);if(vE.y>0.){float g=min(9.*uDpr,vE.y*.25);a*=smoothstep(g*.6,g*1.4,min(vE.x,vE.y-vE.x));}o=vec4(vC.rgb*a,0.);}`

const COPY_FS = `precision highp float; in vec2 vP; out vec4 o; uniform sampler2D uT; uniform float uK; void main(){o=texture(uT,vP*.5+.5)*uK;}`
const VEIL_FS = `precision highp float; out vec4 o; uniform float uK; void main(){o=vec4(0,0,0,uK);}`
const DOWN_FS = `precision highp float; in vec2 vP; out vec4 o; uniform sampler2D uT; uniform float uTh; void main(){vec2 u=vP*.5+.5,p=1./vec2(textureSize(uT,0));vec3 c=vec3(0);
  c+=texture(uT,u).rgb*4.;c+=texture(uT,u+p*vec2(1,1)).rgb+texture(uT,u+p*vec2(-1,1)).rgb+texture(uT,u+p*vec2(1,-1)).rgb+texture(uT,u+p*vec2(-1,-1)).rgb;c/=8.;
  if(uTh>0.){c=min(c,vec3(9.));float l=max(c.r,max(c.g,c.b));c*=smoothstep(uTh*.35,uTh*1.8,l);}o=vec4(c,1.);}`
const UP_FS = `precision highp float; in vec2 vP; out vec4 o; uniform sampler2D uT; uniform float uK; void main(){vec2 u=vP*.5+.5,p=1./vec2(textureSize(uT,0));vec3 c=texture(uT,u).rgb*4.;
  c+=(texture(uT,u+p*vec2(1,0)).rgb+texture(uT,u-p*vec2(1,0)).rgb+texture(uT,u+p*vec2(0,1)).rgb+texture(uT,u-p*vec2(0,1)).rgb)*2.;
  c+=texture(uT,u+p).rgb+texture(uT,u-p).rgb+texture(uT,u+p*vec2(1,-1)).rgb+texture(uT,u+p*vec2(-1,1)).rgb;o=vec4(c/16.*uK,1.);}`
const POST_FS = `precision highp float; in vec2 vP; out vec4 o; uniform sampler2D uT,uB; uniform float uBloom,uRed,uTime,uAR; uniform vec2 uRes;
float h(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
void main(){vec2 u=vP*.5+.5;vec3 c=texture(uT,u).rgb+texture(uB,u).rgb*uBloom;vec2 q=vP;c*=1.-.28*smoothstep(.55,1.5,length(q))*(1.-uAR);
  c*=1.18;c=c*(2.51*c+.03)/(c*(2.43*c+.59)+.14);c=pow(clamp(c,0.,1.),vec3(1./2.2));c=mix(c,vec3(dot(c,vec3(.45,.4,.15)),0.,0.)*.8,uRed);
  c+=(h(gl_FragCoord.xy+fract(uTime)*61.)-.5)/160.;o=vec4(c,mix(1.,.30,uAR));}`

export function starColor(bv) {
  const T = 4600 * (1 / (0.92 * bv + 1.7) + 1 / (0.92 * bv + 0.62))
  const t = clamp(T, 1800, 30000) / 100
  const c = [t <= 66 ? 1 : 1.292 * (t - 60) ** -0.1332, t <= 66 ? 0.39 * Math.log(t) - 0.632 : 1.13 * (t - 60) ** -0.0755, t >= 66 ? 1 : t <= 19 ? 0 : 0.543 * Math.log(t - 10) - 1.196].map(x => clamp(x) ** 2.2)
  const m = Math.max(...c), avg = (c[0] + c[1] + c[2]) / 3
  return c.map(x => clamp((avg + (x - avg) * 1.45) / m, 0.05, 1))
}

export class Sky {
  constructor(canvas) {
    this.canvas = canvas
    const gl = this.gl = canvas.getContext('webgl2', { alpha: true, premultipliedAlpha: true, antialias: false, powerPreference: 'high-performance', preserveDrawingBuffer: false })
    if (!gl) throw new Error('no-webgl2')
    this.hdr = !!(gl.getExtension('EXT_color_buffer_float') || gl.getExtension('EXT_color_buffer_half_float'))
    this.noise = noiseVolume(gl); this.models = new Models(gl, this.noise)
    const P = (v, f, n) => compile(gl, v, f, n)
    this.p = {
      bg: P(QUAD_VS, BG_FS, 'bg'), star: P(STAR_VS, STAR_FS, 'star'), spr: P(SPR_VS, SPR_FS, 'sprite'), line: P(LINE_VS, LINE_FS, 'line'), copy: P(QUAD_VS, COPY_FS, 'copy'),
      veil: P(QUAD_VS, VEIL_FS, 'veil'), down: P(QUAD_VS, DOWN_FS, 'down'), up: P(QUAD_VS, UP_FS, 'up'), post: P(QUAD_VS, POST_FS, 'post')
    }
    this.empty = gl.createVertexArray(); this.black = texture(gl, 1, 1, { data: new Uint8Array(4) }); this.milky = this.models.milky = this.black
    this.N3 = [0, gl.TEXTURE_3D, this.noise]; this.queue = []; this.bodies = null
  }
  resize(w, h) {
    if (w === this.w && h === this.h) return
    const gl = this.gl; this.w = this.canvas.width = w; this.h = this.canvas.height = h
    this.t?.forEach(t => t.free()); this.scene?.free()
    this.scene = target(gl, w, h, this.hdr); this.t = []
    for (let i = 1; i <= 6; i++) this.t.push(target(gl, Math.max(2, w >> i), Math.max(2, h >> i), this.hdr))
  }
  setMilkyWay(img) {
    const gl = this.gl, max = gl.getParameter(gl.MAX_TEXTURE_SIZE)
    if (img.width > max) { const c = document.createElement('canvas'); c.width = max; c.height = max / 2; c.getContext('2d').drawImage(img, 0, 0, c.width, c.height); img = c }
    const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t)
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB8, gl.RGB, gl.UNSIGNED_BYTE, img); gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false)
    gl.generateMipmap(gl.TEXTURE_2D)
    for (const [k, v] of [['MIN_FILTER', gl.LINEAR_MIPMAP_LINEAR], ['MAG_FILTER', gl.LINEAR], ['WRAP_S', gl.REPEAT], ['WRAP_T', gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, gl['TEXTURE_' + k], v)
    this.milky = this.models.milky = t
  }
  /** {dir:Float32Array(3n), md:Float32Array(2n mag,pc), col:Uint8Array(4n), t:Float32Array(n)} sorted by magnitude */
  setStars(s) {
    const gl = this.gl; this.starMag = s.mag; this.starN = s.t.length
    this.starVAO = vao(gl, [{ loc: 0, size: 3, data: s.dir }, { loc: 1, size: 2, data: s.md }, { loc: 2, size: 4, data: s.col, type: gl.UNSIGNED_BYTE, norm: true }, { loc: 3, size: 1, data: s.t }])
  }
  /** Moving minor bodies share the star shader, refilled whenever positions change. */
  setMinor(s) {
    const gl = this.gl; this.minorN = s.t.length
    const arr = [s.dir, s.md, s.col, s.t]
    if (!this.minorVAO || this.minorCap !== s.t.length) {
      this.minorCap = s.t.length
      this.minorVAO = vao(gl, [{ loc: 0, size: 3, data: s.dir, usage: gl.DYNAMIC_DRAW }, { loc: 1, size: 2, data: s.md, usage: gl.DYNAMIC_DRAW }, { loc: 2, size: 4, data: s.col, type: gl.UNSIGNED_BYTE, norm: true }, { loc: 3, size: 1, data: s.t }])
    } else arr.forEach((d, i) => { gl.bindBuffer(gl.ARRAY_BUFFER, this.minorVAO.bufs[i]); gl.bufferSubData(gl.ARRAY_BUFFER, 0, d) })
  }
  /** specs: model descriptions, one atlas layer each. items: {dir,layer,size(rad),minPx,t,ratio,pa,gain,mag} */
  setSprites(specs, items) {
    const gl = this.gl, layers = Math.min(specs.length, gl.getParameter(gl.MAX_ARRAY_TEXTURE_LAYERS)), lv = Math.log2(TILE) + 1
    this.atlas = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D_ARRAY, this.atlas); gl.texStorage3D(gl.TEXTURE_2D_ARRAY, lv, gl.RGBA8, TILE, TILE, layers)
    for (const [k, v] of [['MIN_FILTER', gl.LINEAR_MIPMAP_LINEAR], ['MAG_FILTER', gl.LINEAR], ['WRAP_S', gl.CLAMP_TO_EDGE], ['WRAP_T', gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl['TEXTURE_' + k], v)
    this.tile = target(gl, TILE, TILE, this.hdr); this.tileFb = gl.createFramebuffer()
    this.enc = compile(gl, QUAD_VS, `precision highp float; in vec2 vP; out vec4 o; uniform sampler2D uT; void main(){vec4 c=texture(uT,vP*.5+.5);vec2 e=smoothstep(vec2(1.),vec2(.92),abs(vP));o=vec4(sqrt(clamp(c.rgb/3.2,0.,1.)),c.a)*e.x*e.y;}`, 'encode')
    this.specs = specs; this.layers = layers; this.queue = specs.map((s, i) => i).slice(0, layers)
    const n = items.length, d = new Float32Array(n * 3), p = new Float32Array(n * 4), q = new Float32Array(n * 4)
    items.forEach((s, i) => { d.set(s.dir, i * 3); p.set([s.layer, s.size, s.minPx, s.t], i * 4); q.set([s.ratio, s.pa, s.gain, s.mag], i * 4) })
    this.items = items; this.sprN = n; this.sprVAO = vao(gl, [{ loc: 0, size: 3, data: d, div: 1 }, { loc: 1, size: 4, data: p, div: 1 }, { loc: 2, size: 4, data: q, div: 1 }]); this.sprP = p
  }
  /** Draw only some of the pictures; null brings them all back. */
  only(ids) {
    const gl = this.gl; if (this.sub) { gl.deleteVertexArray(this.sub.a); this.sub.bufs.forEach(b => gl.deleteBuffer(b)); this.sub = null } if (!ids || !this.items) return
    const it = this.items.filter(s => ids.has(s.o)), n = it.length, d = new Float32Array(n * 3 + 3), p = new Float32Array(n * 4 + 4), q = new Float32Array(n * 4 + 4)
    it.forEach((s, i) => { d.set(s.dir, i * 3); p.set([s.layer, s.size, s.minPx, s.t], i * 4); q.set([s.ratio, s.pa, s.gain, -9], i * 4) })
    this.sub = { n, ...vao(gl, [{ loc: 0, size: 3, data: d, div: 1 }, { loc: 1, size: 4, data: p, div: 1 }, { loc: 2, size: 4, data: q, div: 1 }]) }
  }
  /** Paints pending atlas tiles, a few per frame, so startup never stalls. */
  bake(count) {
    if (!this.queue.length || this.milky === this.black) return
    const gl = this.gl
    for (let i = 0; i < count && this.queue.length; i++) {
      const l = this.queue.shift(), s = this.specs[l]
      gl.bindFramebuffer(gl.FRAMEBUFFER, this.tile.fb); gl.viewport(0, 0, TILE, TILE); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA)
      this.models.draw(s, { rot: Models.view(s), time: 4, steps: 36, px: .62, count: s.open ? undefined : 2600 })
      gl.bindFramebuffer(gl.FRAMEBUFFER, this.tileFb); gl.framebufferTextureLayer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, this.atlas, 0, l); gl.disable(gl.BLEND)
      this.quad(this.enc, { uT: [1, gl.TEXTURE_2D, this.tile.tex] })
    }
    gl.bindTexture(gl.TEXTURE_2D_ARRAY, this.atlas); gl.generateMipmap(gl.TEXTURE_2D_ARRAY)
  }
  /** segments: [{a,b,kind,id,alpha,gap}] */
  setLines(key, segs) {
    const gl = this.gl, n = segs.length, a = new Float32Array(n * 3), b = new Float32Array(n * 3), c = new Float32Array(n * 4)
    segs.forEach((s, i) => { a.set(s.a, i * 3); b.set(s.b, i * 3); c.set([s.kind, s.id, s.alpha ?? 1, s.gap ? 1 : 0], i * 4) })
    const old = this.lines?.[key]; if (old) { old.bufs.forEach(x => gl.deleteBuffer(x)); gl.deleteVertexArray(old.a) }
    const v = vao(gl, [{ loc: 0, size: 3, data: a, div: 1 }, { loc: 1, size: 3, data: b, div: 1 }, { loc: 2, size: 4, data: c, div: 1 }]); v.n = n; (this.lines ??= {})[key] = v
  }
  quad(p, u) {
    const gl = this.gl; gl.bindVertexArray(this.empty); p.use({ uCenter: [0, 0], uHalf: [1, 1], ...u }); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4)
  }
  /** 50% point of the star list down to a magnitude */
  countTo(mag) { let a = 0, b = this.starN; const m = this.starMag; while (a < b) { const c = (a + b) >> 1; m[c] <= mag ? a = c + 1 : b = c } return a }

  /**
   * f: {c2w mat3 rows, enu mat3 rows, fov (vertical rad), time, sunENU, focus:{t,w,on}, shift, lim, dpr, bodies, show, hero, ar, red, lookDown}
   */
  render(f) {
    const gl = this.gl, { w, h } = this, fy = 1 / Math.tan(f.fov / 2), F = [fy * h / w, fy], px = 2 * Math.tan(f.fov / 2) / h
    this.bake(f.fast ? 1 : 2)
    const V = transpose(f.c2w), uV = m3(V), uENU = m3(f.enu), foc = [f.focus.t, f.focus.w, f.focus.on], atm = f.show.horizon && !f.ar ? 1 : 0, S = skyTint(f.sunENU[2])
    const far = 1 - f.focus.on * .84 * (1 - Math.exp(-(((f.focus.t - .66) / .2) ** 2)))
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.scene.fb); gl.viewport(0, 0, w, h); gl.disable(gl.BLEND); gl.disable(gl.DEPTH_TEST)
    this.quad(this.p.bg, {
      uNoise: this.N3, uMilky: [1, gl.TEXTURE_2D, this.milky], uF: F, uC2W: m3(f.c2w), uGal: m3(GAL), uENU, uMw: f.show.milky ? (f.ar ? .55 : 1.0) * S.mw : 0, uPx: px, uTime: f.time, uGround: f.lookDown, uAtm: atm,
      uGridA: f.show.grid ? 1 : 0, uEcl: f.show.ecliptic ? 1 : 0, uFar: far, uDetail: smooth(50, 12, f.fov * R2D), uHor: S.hor, uGlow: S.glow, uZen: S.zen, uSun: f.sunENU, uPole: [0, 0, 1], uEclP: [0, -0.3977771559, 0.9174820621]
    })
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA)
    if (this.sprVAO && f.show.deep) {
      gl.bindVertexArray(this.sub ? this.sub.a : this.sprVAO.a)
      this.p.spr.use({ uNoise: this.N3, uAtlas: [2, gl.TEXTURE_2D_ARRAY, this.atlas], uV, uENU, uF: F, uPx: px * f.dpr, uLim: f.lim + 1.2, uAtm: atm, uGround: f.lookDown, uFocus: foc, uDim: f.dim ?? (f.ar ? .9 : 1) })
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, this.sub ? this.sub.n : this.sprN)
    }
    const line = (k, a, hi) => {
      const L = this.lines?.[k]; if (!L || a <= 0) return
      gl.bindVertexArray(L.a); this.p.line.use({ uV, uENU, uF: F, uRes: [w, h], uDpr: f.dpr, uHi: hi, uAlpha: a, uAtm: atm, uFocus: foc }); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, L.n)
    }
    line('con', f.show.lines ? (1 - f.focus.on * .75) * (1 - (f.hero?.k ?? 0)) : 0, f.con)
    line('orbits', f.orbits ?? 0, -9)
    const su = { uNoise: this.N3, uV, uENU, uF: F, uShift: f.shift, uLim: f.lim, uDpr: f.dpr, uTime: f.time, uAtm: atm, uTwk: f.show.twinkle ? 1 : 0, uGround: f.lookDown, uFocus: foc, uGain: 1 }
    if (this.starVAO) { gl.bindVertexArray(this.starVAO.a); this.p.star.use(su); gl.drawArrays(gl.POINTS, 0, this.countTo(f.lim + 1.2)) }
    if (this.minorVAO && f.show.minor) { gl.bindVertexArray(this.minorVAO.a); this.p.star.use({ ...su, uShift: [0, 0, 0], uTwk: 0, uLim: 6.5 }); gl.drawArrays(gl.POINTS, 0, this.minorN) }
    for (const b of f.bodies) this.body(b, V, F, f, atm)
    if (f.hero && f.hero.k > .001) this.hero(f)
    // bloom
    gl.disable(gl.BLEND)
    let src = this.scene.tex
    this.t.forEach((t, i) => { gl.bindFramebuffer(gl.FRAMEBUFFER, t.fb); gl.viewport(0, 0, t.w, t.h); this.quad(this.p.down, { uT: [1, gl.TEXTURE_2D, src], uTh: i ? 0 : .62 }); src = t.tex })
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE)
    for (let i = this.t.length - 1; i > 0; i--) { const t = this.t[i - 1]; gl.bindFramebuffer(gl.FRAMEBUFFER, t.fb); gl.viewport(0, 0, t.w, t.h); this.quad(this.p.up, { uT: [1, gl.TEXTURE_2D, this.t[i].tex], uK: .92 }) }
    gl.disable(gl.BLEND); gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, w, h)
    this.quad(this.p.post, { uT: [1, gl.TEXTURE_2D, this.scene.tex], uB: [2, gl.TEXTURE_2D, this.t[0].tex], uBloom: .20, uRed: f.red ? 1 : 0, uTime: f.time, uAR: f.ar ? 1 : 0, uRes: [w, h] })
  }

  /** b: {dir, model, size (true angular radius, rad), minPx, sun (direction from body to Sun, world), axes (world->body rows), t, gain} */
  body(b, V, F, f, atm) {
    const c = apply(V, b.dir); if (c[2] > -.05) return
    const gl = this.gl, { w, h } = this, x = c[0] / -c[2] * F[0], y = c[1] / -c[2] * F[1]
    const foc = lerp(1, Math.max(.06, Math.exp(-(((b.t - f.focus.t) / (f.focus.w * 1.6)) ** 2))), f.focus.on)
    const pxPerRad = F[1] * h / 2, R = b.fit ?? .82, r = Math.max(b.size * pxPerRad, b.minPx * f.dpr * (1 + .3 * f.focus.on * foc) / 2) / R
    if (Math.abs(x) > 1 + r * 2 / w || Math.abs(y) > 1 + r * 2 / h) return
    // local view frame: z towards the viewer, y along screen up
    const zv = b.dir.map(v => -v), right = norm(cross(f.c2w.map(m => m[1]), zv)), up = cross(zv, right)
    const toView = v => [dot(v, right), dot(v, up), dot(v, zv)]
    const alt = dot(b.dir, f.enu[2]), dim = foc * lerp(1, lerp(.4, .9, f.lookDown), atm * smooth(.02, -.01, alt))
    // view -> object
    const rot = b.axes ? b.axes.map(a => toView(a)) : Models.view(b.model)
    if (b.axes && foc < .999 || dim < .99) { gl.blendColor(dim, dim, dim, dim); gl.blendFunc(gl.CONSTANT_COLOR, gl.ONE_MINUS_SRC_ALPHA) }
    this.models.draw(b.model, { center: [x, y], half: [r * 2 / w, r * 2 / h], rot, light: b.sun ? toView(b.sun) : undefined, time: f.time, steps: 20, px: r / 320, earthshine: (b.earthshine ?? 0) + (b.axes ? .02 + .05 * smooth(-.1, .1, f.sunENU[2]) : 0), R: b.fit, gain: b.gain, mapW: r > 260 ? 2048 : 1024 })
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA)
  }

  /** f.hero: {model, k (0..1), yaw, pitch, cx, cy (ndc), size (ndc half height), res} */
  hero(f) {
    const gl = this.gl, H = f.hero, { w, h } = this, k = H.k
    this.quad(this.p.veil, { uK: .80 * smooth(0, .8, k) })
    const n = Math.round(clamp(H.size * h * H.res, 160, 900) / 32) * 32
    if (!this.ht || this.ht.w !== n) { this.ht?.free(); this.ht = target(gl, n, n, this.hdr) }
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.ht.fb); gl.viewport(0, 0, n, n); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT)
    this.models.draw(H.model, { gain: H.gain, rot: H.base ? matmul(H.base, matmul(rotY(H.yaw), rotX(H.pitch))) : Models.view(H.model, H.yaw, H.pitch), time: H.time, steps: H.steps, px: n / 560, light: H.light, mapW: 2048 })
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.scene.fb); gl.viewport(0, 0, w, h)
    const s = H.size * lerp(.25, 1, k)
    this.quad(this.p.copy, { uT: [1, gl.TEXTURE_2D, this.ht.tex], uCenter: [lerp(H.fx, H.cx, k), lerp(H.fy, H.cy, k)], uHalf: [s * h / w, s], uK: smooth(0, .55, k) })
  }
}

/** Horizon colours from the Sun's altitude (z of its ENU direction). */
function skyTint(z) {
  const a = Math.asin(clamp(z, -1, 1)) * R2D
  const stops = [
    [-18, [.018, .040, .055], [.020, .042, .060], [.0016, .0028, .0068], 1],
    [-11, [.030, .058, .115], [.110, .080, .110], [.0022, .0042, .0120], 1],
    [-5, [.090, .085, .190], [.620, .230, .100], [.0040, .0080, .0240], .92],
    [0, [.170, .150, .270], [1.05, .430, .150], [.0070, .0170, .0480], .80],
    [8, [.150, .270, .460], [.560, .500, .420], [.0100, .0300, .0800], .70],
    [90, [.150, .310, .540], [.260, .400, .560], [.0100, .0330, .0900], .68]]
  let i = 0; while (i < stops.length - 2 && a > stops[i + 1][0]) i++
  const [p, q] = [stops[i], stops[i + 1]], t = clamp((a - p[0]) / (q[0] - p[0])), m = j => p[j].map((v, n) => lerp(v, q[j][n], t))
  return { hor: m(1), glow: m(2), zen: m(3), mw: lerp(p[4], q[4], t) }
}
