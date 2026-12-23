// Planet surfaces, painted once per body into an equirectangular texture (albedo rgb, height a).
// Real features sit at their real longitudes and latitudes.
import { compile, QUAD_VS, texture } from './core.js'

const ID = { mercury: 0, venus: 1, moon: 2, mars: 3, jupiter: 4, saturn: 5, uranus: 6, neptune: 7, pluto: 8, io: 9, europa: 10, ganymede: 11, callisto: 12, ceres: 13, titan: 14, browndwarf: 15 }
const FS = `precision highp float; precision highp int; in vec2 vP; out vec4 o; uniform int uK;
#define PI 3.14159265
vec3 h3(vec3 p){p=fract(p*vec3(.1031,.1030,.0973));p+=dot(p,p.yxz+33.33);return fract((p.xxy+p.yxx)*p.zyx);}
float gn(vec3 p){vec3 i=floor(p),f=p-i,u=f*f*f*(f*(f*6.-15.)+10.);float r=0.;for(int k=0;k<8;k++){vec3 c=vec3(float(k&1),float((k>>1)&1),float(k>>2));vec3 g=normalize(h3(i+c+40.)*2.-1.);vec3 w=mix(1.-u,u,c);r+=w.x*w.y*w.z*dot(g,f-c);}return r*1.5;}
float fb(vec3 p,int n){float a=.5,s=0.;for(int i=0;i<n;i++){s+=a*gn(p);p=p*2.03+7.1;a*=.5;}return s;}
float rid(vec3 p,int n){float a=.5,s=0.;for(int i=0;i<n;i++){s+=a*(1.-abs(gn(p))*2.);p=p*2.07+3.3;a*=.5;}return s;}
vec3 at(float lon,float lat){lon*=PI/180.;lat*=PI/180.;return vec3(cos(lat)*cos(lon),cos(lat)*sin(lon),sin(lat));}
float ang(vec3 a,vec3 b){return acos(clamp(dot(a,b),-1.,1.))*180./PI;}
// crater field: height and fresh-ray brightness
vec2 craters(vec3 n,float f,float dens){vec3 q=n*f,i=floor(q);float h=0.,b=0.;for(int x=-1;x<2;x++)for(int y=-1;y<2;y++)for(int z=-1;z<2;z++){vec3 c=i+vec3(x,y,z),r=h3(c+f);if(r.x>dens)continue;
  vec3 p=normalize(c+.2+.6*h3(c*1.7+f));float R=(.16+.34*r.y*r.y)/f;float d=length(p-n)/R;if(d>2.6)continue;
  float bowl=d<1.?(d*d-1.)*.9+.35:.35*exp(-(d-1.)*3.2);bowl+=.3*exp(-d*d*28.)*step(.6,r.y);h+=bowl*R*f*1.6;b+=step(.86,r.z)*exp(-d*1.1);}return vec2(h,b);}
float blob(vec3 n,float lon,float lat,float r,float soft){return smoothstep(r+soft,r-soft,ang(n,at(lon,lat)));}
void main(){float lon=vP.x*PI,lat=vP.y*PI*.5;vec3 n=vec3(cos(lat)*cos(lon),cos(lat)*sin(lon),sin(lat));vec3 c=vec3(.5);float h=.5;float la=lat*180./PI;
 if(uK==2){ // Moon
  vec3 w=vec3(gn(n*5.),gn(n*5.+9.),gn(n*5.+21.))*.085+vec3(gn(n*17.),gn(n*17.+9.),gn(n*17.+21.))*.022;vec3 q=normalize(n+w);float m=0.;
  const vec3 S[21]=vec3[21](vec3(-16,34,17.5),vec3(18,28,10.5),vec3(30,9,12.5),vec3(59,17,7.8),vec3(51,-6,10.5),vec3(34,-15,5.5),vec3(-16,-20,10.5),vec3(-38.6,-24.4,6.3),vec3(-24,-10,6.5),vec3(-57,20,14.5),vec3(-50,38,9.5),vec3(-46,4,14.),vec3(-58,-6,9.),vec3(4,13,4.),vec3(-30,7,7.),vec3(-30,56,5.5),vec3(-8,57,5.),vec3(14,56,5.),vec3(33,54,4.),vec3(87,0,5.5),vec3(148,27,4.));
  for(int i=0;i<21;i++)m=max(m,blob(q,S[i].x,S[i].y,S[i].z*1.07,3.4)*(i==1||i==2?1.:.92));m=max(m,.78*blob(q,-46.,20.,21.,8.));m=max(m,.7*blob(q,-22.,-4.,13.,8.));m=max(m,.6*blob(q,24.,18.,8.,6.));m=max(m,blob(q,-93.,-19.,4.5,2.));m=max(m,.6*blob(q,-160.,-50.,16.,8.));
  vec2 k=craters(n,7.,.5)*vec2(1.,.6)+craters(n,15.,.6)*vec2(.7,.8)+craters(n,34.,.6)*vec2(.42,1.)+craters(n,75.,.55)*vec2(.2,.8);
  float hi=.585+.20*fb(n*6.,6)+.10*fb(n*30.,4);float g=mix(hi,.255+.13*fb(n*8.+4.,6),m);h=.5+k.x*.16*mix(1.,.28,m)+fb(n*24.,5)*.09*(1.-m*.8);g+=k.y*.07;
  float ry=0.;const vec4 Y[5]=vec4[5](vec4(-11.4,-43.3,1.5,60.),vec4(-20.,9.6,1.7,17.),vec4(-38.,8.1,.9,12.),vec4(-47.5,23.7,1.,8.),vec4(39.,-8.,.6,10.));
  for(int i=0;i<5;i++){vec3 C=at(Y[i].x,Y[i].y);float d=ang(n,C);vec3 e=normalize(cross(C,vec3(0,0,1))),f=cross(C,e);float a=atan(dot(n,e),dot(n,f));
    float st=pow(.5+.5*gn(vec3(cos(a)*4.,sin(a)*4.,float(i)*3.)),2.5)*1.6;st*=.6+.7*gn(vec3(cos(a)*9.,sin(a)*9.,d*.12));ry+=max(0.,st)*exp(-d/Y[i].w*2.2)*(i==0?.95:.8)+.75*smoothstep(Y[i].z*2.2,Y[i].z*.7,d);h+=.12*(smoothstep(Y[i].z*1.3,Y[i].z,d)-1.8*smoothstep(Y[i].z,Y[i].z*.6,d));}
  g+=ry*.26;g*=1.-.62*blob(n,-9.3,51.6,1.4,.4);g*=1.-.5*blob(n,-68.,-5.5,1.9,.5);c=vec3(g)*mix(vec3(1.,.965,.92),vec3(.93,.96,1.),m*.8*smoothstep(-.1,.2,gn(n*3.)));
 }else if(uK==0){vec2 k=craters(n,6.,.6)+craters(n,14.,.65)*vec2(.7,1.)+craters(n,32.,.65)*vec2(.4,1.)+craters(n,70.,.6)*vec2(.2,1.);float g=.40+.16*fb(n*4.,6)+k.y*.24;h=.5+k.x*.17+fb(n*20.,5)*.08;c=vec3(g)*mix(vec3(1.03,.965,.89),vec3(.95,.965,.99),smoothstep(-.45,.45,gn(n*2.5)));
 }else if(uK==1){vec3 q=n+.25*vec3(gn(n*vec3(2,2,4)),gn(n*3.+5.),0.);float v=fb(vec3(q.xy*1.6,q.z*5.5+abs(n.z)*2.),6);float s=fb(vec3(q.xy*4.,q.z*15.),5);c=mix(vec3(.80,.60,.34),vec3(.99,.91,.70),.55+v*.9+s*.35);c=mix(c,vec3(.98,.93,.80),smoothstep(.75,.95,abs(n.z)));
 }else if(uK==3){vec3 w=vec3(gn(n*4.),gn(n*4.+7.),gn(n*4.+15.))*.14+vec3(gn(n*13.),gn(n*13.+7.),gn(n*13.+15.))*.045;vec3 q=normalize(n+w);float d=0.;
  const vec4 M[14]=vec4[14](vec4(69,9,9,1.),vec4(66,-3,7,.8),vec4(-30,47,16,.8),vec4(-3,-5,6,.9),vec4(25,-10,11,.7),vec4(45,-14,9,.7),vec4(-155,-28,16,.8),vec4(160,-22,15,.85),vec4(130,-14,13,.8),vec4(95,-22,11,.65),vec4(-50,-28,13,.8),vec4(-85,-26,9,.9),vec4(110,48,18,.55),vec4(20,-45,13,.5));
  for(int i=0;i<14;i++)d=max(d,M[i].w*blob(q,M[i].x,M[i].y,M[i].z,5.));d=clamp(d+.35*fb(n*7.,6),0.,1.);vec2 k=craters(n,13.,.4)+craters(n,30.,.45)*vec2(.5,1.);
  c=mix(vec3(.86,.47,.27),vec3(.30,.175,.135),d*.95);c*=1.+.28*fb(n*9.,6);c=mix(c,vec3(.93,.60,.37),.75*blob(n,70.,-42.,17.,6.));h=.5+k.x*.09+fb(n*10.,7)*.32-.35*blob(n,70.,-42.,18.,4.);
  const vec3 V[4]=vec3[4](vec3(-134,18,5.5),vec3(-113,1,3.2),vec3(-121,-9,3.2),vec3(-104,11,3.2));for(int i=0;i<4;i++){float a=ang(n,at(V[i].x,V[i].y));h+=.45*smoothstep(V[i].z,0.,a)-.4*smoothstep(V[i].z*.16,V[i].z*.1,a);c=mix(c,vec3(.92,.57,.34),.5*smoothstep(V[i].z,V[i].z*.2,a));}
  float vl=la+8.5+3.2*sin(lon*4.2)+gn(n*18.)*3.4;float lo=lon*180./PI;float vm=exp(-vl*vl/2.6)*smoothstep(-98.,-88.,lo)*smoothstep(-34.,-46.,lo);h-=vm*.42;c*=1.-vm*.45;
  float np=smoothstep(79.,82.,la+gn(n*14.)*5.),sp=smoothstep(82.,85.,-la+gn(n*14.)*5.);c=mix(c,vec3(.98,.97,.96),max(np,sp));
 }else if(uK==4||uK==5||uK==15){float jov=uK==4?1.:uK==5?.38:1.2;float z=n.z;
  vec3 sw=vec3(gn(vec3(n.xy*3.,z*16.)),gn(vec3(n.xy*3.+8.,z*16.)),0.);float turb=fb(vec3(n.xy*4.+sw.xy*.9,z*30.+sw.x*1.4),6);float edge=gn(vec3(n.xy*7.,z*10.))*.014+turb*.026*jov;float y=z+edge;
  float b=.5+.28*sin(y*21.+.6)+.20*sin(y*47.+1.3)+.12*sin(y*89.);if(uK==4){b=0.;const vec4 B[9]=vec4[9](vec4(.17,.055,1.,0),vec4(-.20,.075,.95,0),vec4(.40,.022,.55,0),vec4(-.46,.028,.55,0),vec4(.56,.03,.45,0),vec4(-.62,.03,.42,0),vec4(.03,.012,.30,0),vec4(.74,.1,.55,0),vec4(-.80,.1,.55,0));for(int i=0;i<9;i++)b+=B[i].z*smoothstep(B[i].y*1.35,B[i].y*.7,abs(y-B[i].x));b=1.-clamp(b,0.,1.);}
  float fil=rid(vec3(n.xy*6.+sw.xy*1.7,z*44.+sw.y*2.),5);
  if(uK==4){c=mix(vec3(.72,.47,.31),vec3(.985,.93,.83),b);c=mix(c,vec3(.55,.34,.24),(1.-b)*smoothstep(.35,.8,fil)*.65);c*=1.+.30*turb;c=mix(c,vec3(.60,.62,.66),smoothstep(.72,.98,abs(z))*.7);
    vec2 g=vec2(mod(lon*180./PI-120.+540.,360.)-180.,la+22.);g/=vec2(9.5,5.6);float r=length(g+vec2(gn(n*9.),gn(n*9.+4.))*.10);float a=atan(g.y,g.x);float s=gn(vec3(cos(a+r*5.)*1.5,sin(a+r*5.)*1.5,r*4.));
    c=mix(c,vec3(.98,.92,.84),smoothstep(1.75,1.25,r)*.8);c=mix(c,vec3(.80,.36,.22)*(1.+s*.45),smoothstep(1.08,.86,r));
    for(int i=0;i<9;i++){vec2 q=vec2(mod(lon*180./PI-float(i)*38.+540.,360.)-180.,la+33.5+sin(float(i)*3.)*1.2);q/=vec2(2.6,1.9);c=mix(c,vec3(1.,.97,.93),smoothstep(1.1,.6,length(q))*.75);}}
  else if(uK==5){c=mix(vec3(.80,.66,.46),vec3(.985,.89,.69),clamp(b,0.,1.));c*=1.+.10*turb;c=mix(c,vec3(.72,.70,.60),smoothstep(.80,.985,abs(z))*.6);}
  else{c=mix(vec3(.16,.05,.10),vec3(.95,.34,.20),clamp(b*.8+turb*.9,0.,1.));}
 }else if(uK==6){float t=fb(vec3(n.xy*2.,n.z*9.),4);c=mix(vec3(.60,.86,.90),vec3(.78,.94,.95),smoothstep(.1,.95,n.z+t*.25))*(1.+.05*t);
 }else if(uK==7){vec3 sw=vec3(gn(vec3(n.xy*3.,n.z*9.)),gn(n*4.),0.);float t=fb(vec3(n.xy*3.+sw.xy*.5,n.z*16.),5);c=mix(vec3(.27,.46,.80),vec3(.52,.74,.95),.5+t);vec2 g=vec2(mod(lon*180./PI-40.+540.,360.)-180.,la+20.)/vec2(13.,6.5);c=mix(c,vec3(.17,.29,.60),smoothstep(1.15,.6,length(g))*.85);
  float cl=smoothstep(.20,.5,fb(vec3(n.xy*5.,n.z*38.),5))*(exp(-pow((la+27.)/5.,2.))+exp(-pow((la-30.)/4.,2.))+.7*exp(-pow((la+70.)/4.,2.)));c=mix(c,vec3(1.),clamp(cl*1.8,0.,.9));
 }else if(uK==8){vec3 q=normalize(n+.13*vec3(gn(n*5.),gn(n*5.+7.),gn(n*5.+13.)));vec2 k=craters(n,14.,.4)+craters(n,30.,.4)*.5;float t=fb(n*5.,6);c=mix(vec3(.72,.53,.38),vec3(.90,.79,.66),.5+t);c=mix(c,vec3(.36,.19,.12),smoothstep(17.,5.,abs(la+6.+gn(n*4.)*13.))*smoothstep(.0,.6,abs(ang(n,at(175.,10.))/60.))*.9);
  float hrt=max(blob(q,170.,26.,17.,2.),max(blob(q,-166.,22.,15.,4.),blob(q,-178.,6.,15.,3.)));c=mix(c,vec3(.985,.95,.89),hrt);h=.5+(k.x*.12+fb(n*16.,6)*.3)*(1.-hrt*.85);c=mix(c,vec3(.93,.80,.62),smoothstep(55.,70.,la)*.7);
 }else if(uK==9){vec2 k=craters(n,8.,.5);float t=fb(n*5.,6);c=mix(vec3(.94,.82,.36),vec3(.98,.94,.72),.5+t);c=mix(c,vec3(.80,.42,.16),smoothstep(.12,.42,fb(n*3.+5.,5)));c=mix(c,vec3(.12,.09,.07),smoothstep(-.25,-.55,k.x));c=mix(c,vec3(.86,.34,.14),.8*smoothstep(4.,0.,abs(ang(n,at(-105.,-18.))-10.)));
 }else if(uK==10){float l=smoothstep(.82,.97,rid(n*3.+.3*gn(n*4.),3))+.7*smoothstep(.84,.97,rid(n*7.,3));c=mix(vec3(.95,.92,.86),vec3(.62,.38,.25),clamp(l,0.,1.)*.85);c*=1.+.14*fb(n*4.,5);h=.5+l*.12;
 }else if(uK==11||uK==12){vec2 k=craters(n,8.,.6)+craters(n,18.,.6)*vec2(.6,1.)+craters(n,42.,.6)*vec2(.3,1.);float t=fb(n*3.,6);c=uK==11?mix(vec3(.40,.35,.30),vec3(.80,.77,.71),smoothstep(-.15,.2,t)):vec3(.36,.32,.28)*(1.+t*.5);c+=k.y*vec3(.40);h=.5+k.x*.12;
 }else if(uK==14){float t=fb(vec3(n.xy*2.,n.z*4.),4);c=mix(vec3(.86,.60,.25),vec3(.95,.74,.38),.5+t*.6);
 }else{vec2 k=craters(n,7.,.6)+craters(n,16.,.65)*.7+craters(n,38.,.6)*.4;c=vec3(.46,.44,.42)*(1.+.4*fb(n*5.,6))+k.y*.04;h=.5+k.x*.17+fb(n*18.,5)*.1;c=mix(c,vec3(1.),smoothstep(1.4,.5,ang(n,at(-120.,20.)))+.6*smoothstep(1.,.3,ang(n,at(-113.,19.))));}
 o=vec4(sqrt(clamp(c,0.,1.)),clamp(h,0.,1.));}`

export class PlanetMaps {
  constructor(gl) { this.gl = gl; this.t = {}; this.pr = compile(gl, QUAD_VS, FS, 'maps') }
  has(k) { return k in ID }
  /** width 1024 for the sky, 2048 for close-ups; larger replaces smaller */
  get(k, w = 1024) {
    const c = this.t[k]
    if (c && c.w >= w) return c.tex
    const gl = this.gl, prev = gl.getParameter(gl.FRAMEBUFFER_BINDING), vp = gl.getParameter(gl.VIEWPORT), blend = gl.isEnabled(gl.BLEND)
    const tex = texture(gl, w, w / 2, { mips: true, wrapS: gl.REPEAT }), fb = gl.createFramebuffer()
    gl.bindFramebuffer(gl.FRAMEBUFFER, fb); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0)
    gl.viewport(0, 0, w, w / 2); gl.disable(gl.BLEND)
    this.pr.use({ uCenter: [0, 0], uHalf: [1, 1], uK: ID[k] ?? 13 }); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4)
    gl.bindFramebuffer(gl.FRAMEBUFFER, prev); gl.deleteFramebuffer(fb); gl.viewport(...vp); if (blend) gl.enable(gl.BLEND)
    gl.bindTexture(gl.TEXTURE_2D, tex); gl.generateMipmap(gl.TEXTURE_2D)
    const ex = gl.getExtension('EXT_texture_filter_anisotropic'); if (ex) gl.texParameterf(gl.TEXTURE_2D, ex.TEXTURE_MAX_ANISOTROPY_EXT, 4)
    if (c) gl.deleteTexture(c.tex)
    this.t[k] = { tex, w }
    return tex
  }
}
