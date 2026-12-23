// Every close-up in Astra: planets, stars, pulsars, nebulae, galaxies, black holes, rocks and comets.
// Each model paints a square, premultiplied, HDR. vP runs -1..1; uRot takes view space to object space.
import { NOISE_GLSL } from './core.js'

const HEAD = NOISE_GLSL + `
in vec2 vP; out vec4 o;
uniform float uTime,uSeed,uSteps; uniform mat3 uRot; uniform vec4 uA,uB,uC; uniform vec3 uCol0,uCol1,uCol2;
vec2 sphereHit(vec3 ro,vec3 rd,float r){float b=dot(ro,rd),c=dot(ro,ro)-r*r,h=b*b-c;if(h<0.)return vec2(1e5,-1e5);h=sqrt(h);return vec2(-b-h,-b+h);}
void ray(out vec3 ro,out vec3 rd){ro=uRot*vec3(0,0,3.6);rd=uRot*normalize(vec3(vP*1.5,-3.6));}
float edge(){return smoothstep(1.,.72,length(vP));}
vec3 floorv(vec3 c){float m=max(c.r,max(c.g,c.b));return c*smoothstep(.002,.075,m);}
// parallax star layers that turn with the object
vec3 dust(vec3 ro,vec3 rd,float amt){vec3 c=vec3(0);for(int i=0;i<3;i++){float R=1.6+float(i)*.9;vec2 h=sphereHit(ro,rd,R);vec3 p=(ro+rd*h.y)/R;float k=26.+float(i)*14.;
  vec3 q=p*k,id=floor(q),r=hash3(id+uSeed+float(i)*7.);vec3 f=fract(q)-.5-(r-.5)*.6;float s=step(1.-amt,r.x*.5+r.y*.5);
  c+=s*mix(vec3(1.,.75,.5),vec3(.6,.8,1.),r.z)*exp(-dot(f,f)*160.)*(.4+2.*r.y*r.y);}return c;}
`
const NEBULA = HEAD + `
// uA: kind, radius, thickness, turbulence | uB: filaments, gain, star glow, dust | uC: stretch xyz, twist
// kinds: 0 star-forming cloud, 1 shell, 2 bipolar, 3 filament remnant, 4 reflection veil, 5 dark cloud, 6 triple ring
float cap(vec2 p,vec2 a,vec2 b,float ra,float rb){vec2 v=b-a;float h=clamp(dot(p-a,v)/dot(v,v),0.,1.);return length(p-a-v*h)-mix(ra,rb,h);}
float field(vec3 p,out float ion){
  vec3 q=p/uC.xyz;q.xz=rot(uC.w*q.y)*q.xz;
  vec3 s=vec3(uSeed*.173,uSeed*.317,uSeed*.071);
  vec4 w=n4(q*.23+s);vec3 wq=q+(w.rgb-vec3(.5,.45,.5))*uA.w*1.5;
  float r=length(wq),r0=length(q);ion=r0;int k=int(uA.x);
  float f=fb(wq*.42+s*1.7+uTime*.0015),fine=n4(wq*1.35+s).b,cell=n4(wq*.8-s).g;
  if(k==0){float cav=smoothstep(.0,uA.y,r);float d=smoothstep(1.05,.25,r)*1.05+f*1.5-.42+fine*.18*uB.x;d=max(0.,d)*mix(.3,1.,cav);float n2=n4(wq*2.7+s).b;d*=.22+cell*.9+.55*pow(fine,2.)+.35*pow(n2,2.);return d*d*2.5;}
  if(k==1){float R=uA.y*(1.+f*.16*uA.w*2.);float x=(r-R)/uA.z;float ff=n4(vec3(normalize(q)*1.15+r*.22)+s).b,f2=n4(vec3(normalize(q)*2.3-r*.35)+s).b;float sh=exp(-x*x)+.09*smoothstep(R,R*.25,r)+.17*exp(-pow((r-R*1.42)/(uA.z*1.9),2.))*ff*1.6;
    return sh*mix(1.,.12+2.2*pow(ff,2.5)+1.1*pow(f2,3.)+.35*cell,uB.x)*.62;}
  if(k==2){float a=abs(q.y);float rr=length(wq.xz),prof=uA.y*(.16+.95*sqrt(a+.001)*smoothstep(1.15,.35,a));float x=(rr-prof)/uA.z;
    float d=exp(-x*x)*smoothstep(1.2,.7,a)+.35*exp(-r*r*18.)+.10*smoothstep(prof,0.,rr)*smoothstep(1.1,.4,a);ion=a*1.05;return d*mix(1.,.15+1.9*pow(fine,2.2)+.6*cell,uB.x)*.85;}
  if(k==3){float R=uA.y;float sh=exp(-pow((r-R)/uA.z,2.));float n1=n4(wq*.52+s).b,n2=n4(wq*1.25-s).b,n3=n4(wq*2.6+s).b;float ri=pow(n1,9.)*3.4*(.35+n2)+pow(n2,11.)*2.6*(.4+n3)+pow(n3,12.)*.8;
    return (sh*ri*3.4+.055*smoothstep(R*1.02,R*.1,r)*(1.-uB.x)*(.5+cell)+sh*.05+ri*1.1*smoothstep(R*1.1,R*.2,r)*uB.w);}
  if(k==4){vec3 st=wq*vec3(.35,1.5,.6);float v=n4(st*.8+s).b*.6+n4(st*1.9-s).b*.4;return max(0.,smoothstep(1.1,.0,r)*(.35+v*1.2)+f*.6-.35)*1.1;}
  if(k==5){vec2 u=q.xy+(w.rg-.5)*.20+(n4(q*2.1+s).rg-.5)*.07;float s1=cap(u,vec2(.20,-1.2),vec2(.07,.05),.30,.17),s2=cap(u,vec2(.05,.13),vec2(-.27,.02),.150,.085),s3=cap(u,vec2(.06,.20),vec2(.03,.34),.07,.02),h=min(min(s1,s2),s3);
    float d=smoothstep(.05,-.06,h+q.z*q.z*1.1);d=max(d,.16*smoothstep(-.42,-.80,q.y+f*.42+u.x*.12)*smoothstep(1.25,.5,length(q.xz)));return d*(1.5+cell*1.4+f);}
  float a1=length(q.xz),d=0.;d+=1.6*exp(-(pow((a1-.42)*22.,2.)+pow(q.y*20.,2.)))*(.6+cell);
  d+=.42*exp(-(pow((a1-.8)*30.,2.)+pow((q.y-.55)*26.,2.)))+.42*exp(-(pow((a1-.8)*30.,2.)+pow((q.y+.55)*26.,2.)));
  d+=.5*exp(-r0*r0*90.)+.03*smoothstep(1.,0.,r0);return d*1.6;
}
void main(){vec3 ro,rd;ray(ro,rd);vec2 h=sphereHit(ro,rd,1.42);vec3 col=vec3(0);float T=1.;
  vec3 bg=dust(ro,rd,.13);bool dark=int(uA.x)==5;
  if(h.y>0.){float n=uSteps,dt=(h.y-h.x)/n,t=h.x+dt*ign(gl_FragCoord.xy+uTime*60.*0.);
    for(float i=0.;i<n;i++){vec3 p=ro+rd*t;float ion,d=field(p,ion);
      if(d>.003){float g=n4(p*.31+uSeed*.11).r;
        vec3 e=mix(uCol0,uCol1,smoothstep(.12,.62,ion+(g-.5)*.9));e=mix(e,uCol2,smoothstep(.55,1.05,ion+(g-.5)*.8));
        float lit=.25+1.1/(1.+ion*ion*6.);
        if(dark){T*=exp(-d*dt*9.*vec3(1.).x);col+=T*uCol2*d*dt*.10;}
        else{col+=T*e*d*lit*dt*uB.y*2.4;T*=exp(-d*dt*(.35+uB.w*2.6));}}
      if(dark){float st=n4(vec3(p.x*.9+p.y*.12,p.y*.16,.2)+uSeed*.2).b,cl=n4(vec3(p.xy*.45,.3)+uSeed*.3).r,e=length(p.xy*vec2(.92,1.))+(cl-.5)*1.25+(n4(vec3(p.xy*1.3,.7)).r-.5)*.35;
        col+=T*mix(uCol0,uCol1,smoothstep(.35,.7,cl))*(.22+1.5*st*st+.5*cl)*dt*uB.y*.95*(exp(-e*e*2.6)+.10*exp(-e*e*1.1))*smoothstep(1.3,.9,length(p.xy))*smoothstep(.05,-.35,p.z)*mix(.45,1.,smoothstep(-.75,-.1,p.y));}
      t+=dt;if(T<.02)break;}}
  // illuminating stars
  vec3 sc=vec3(0);for(int i=0;i<4;i++){if(uB.z<=0.)break;if(i>0&&int(uA.x)!=0&&int(uA.x)!=4)break;vec3 r=hash3(vec3(uSeed,float(i),3.));vec3 sp=i==0?vec3(0):(r-.5)*.62;
    vec3 v=transpose(uRot)*sp;vec2 s=v.xy*3.6/(3.6-v.z)/1.5;float d2=dot(vP-s,vP-s);float b=i==0?1.:.55*r.x+.2;
    sc+=b*uB.z*mix(vec3(.75,.86,1.),vec3(1.),.3)*(exp(-d2*5200.)*7.+.0011/(d2+.0006)*.6);}
  float lm=max(col.r,max(col.g,col.b));col*=1./(1.+lm*.62);col+=sc*mix(T,1.,.5)*.55+bg*T*(dark?.8:.55);
  float a=edge();o=vec4(floorv(col)*a,(1.-T)*a*(dark?.9:.35));}
`
const GALAXY = HEAD + `
// uA: arms, pitch, bulge, bar | uB: arm contrast, dust, star-forming knots, thickness | uC: kind(0 disc,1 elliptical,2 irregular), flattening, jet, outflow
float armf(vec2 p,float r,out float ph){float a=atan(p.y,p.x);float lr=log(max(r,.02)/.3)/tan(uA.y);
  if(uA.w>0.)lr*=smoothstep(uA.w*.55,uA.w*1.15,r);ph=uA.x*(a-lr);return .5+.5*cos(ph);}
void main(){vec3 ro,rd;ray(ro,rd);vec3 col=vec3(0);float T=1.;int kind=int(uC.x);vec3 sd=vec3(uSeed*.137,uSeed*.291,uSeed*.073);
  vec3 bg=dust(ro,rd,.075)*.5;
  if(kind==1){vec3 f=vec3(1.,uC.y,1.);vec3 a=ro/f,b=rd/f;float tt=-dot(a,b)/dot(b,b);float r=length(a+b*tt);
    float s=1./(1.+pow(r*7.,2.2))*2.2+.12*exp(-r*3.2);col=mix(uCol1,uCol0,exp(-r*4.))*s*smoothstep(1.25,.4,r);
    vec3 q=(ro+rd*dot(-ro,rd))*22.,id=floor(q);vec3 h=hash3(id+uSeed);vec3 g=fract(q)-.5-(h-.5)*.5;col+=step(.93-.12*exp(-r*2.),h.x)*exp(-dot(g,g)*90.)*uCol0*.5*smoothstep(1.2,.2,r);
    if(uB.y>0.){float py=-ro.y/rd.y;vec3 p=ro+rd*py;float rr=length(p.xz);float l=exp(-pow((rr-.5)/.1,2.))*(.5+n4(p*.8+sd).b);if(py<-dot(ro,rd))col*=exp(-l*uB.y*1.6);}
  }else{
    float H=uB.w;vec2 sp=sphereHit(ro,rd,1.18);float t0=(-H*4.5-ro.y)/rd.y,t1=(H*4.5-ro.y)/rd.y;float a=max(sp.x,min(t0,t1)),b=min(sp.y,max(t0,t1));
    if(b>a){float n=uSteps*mix(.8,2.2,smoothstep(.45,.08,abs(rd.y))),dt=(b-a)/n,t=a+dt*ign(gl_FragCoord.xy);
      for(float i=0.;i<n;i++){vec3 p=ro+rd*t;float r=length(p.xz);
        float turb=fb(vec3(p.x,p.z,p.y*.5)*.9+sd),ph,arm,dsk;vec2 wp=p.xz*(1.+turb*.10);
        float fine=n4(vec3(p.xz*1.9,p.y)+sd).b,cell=n4(vec3(p.xz*1.3,p.y)-sd).g;
        if(kind==2){arm=clamp(.5+turb*1.5,0.,1.);ph=turb*6.;dsk=smoothstep(1.,.15,length(p.xz*vec2(1.,1.5)+turb*.45));}
        else{arm=armf(wp,r,ph);arm=pow(clamp(arm+turb*.5,0.,1.),1.+uB.x*2.6);dsk=exp(-r*3.1)*1.7*smoothstep(1.08,.72,r+turb*.12);}
        float hz=exp(-abs(p.y)/H*(1.+r));
        float bar=uA.w>0.?exp(-pow(p.x/uA.w,4.)-pow(p.z/(uA.w*.24),2.)):0.;
        float d=(dsk*mix(1.-uB.x*.78,1.8,arm)*(.55+cell*.8)+bar*.65)*hz;
        vec3 c=mix(uCol1,uCol2,smoothstep(.15,.85,arm)*smoothstep(.12,.45,r));c=mix(c,uCol0,exp(-r*7.)+bar*.7);
        float kn=smoothstep(.56,.86,cell)*arm*smoothstep(.1,.3,r)*dsk*hz;
        col+=T*(c*d*3.4+vec3(1.,.22,.38)*kn*uB.z*7.)*dt/H*.10;
        float lane=kind==2?smoothstep(.5,.9,fine)*.4:pow(.5+.5*cos(ph-1.15+turb*1.8),3.)*(.4+fine)*smoothstep(.05,.2,r)*mix(1.9,1.,smoothstep(.1,.6,r))+step(2.,uB.y)*exp(-pow((r-.84)/.09,2.))*9.*(.5+fine);
        T*=exp(-(lane*uB.y*dsk*exp(-abs(p.y)/H*2.6)*dt/H*.62+d*dt/H*.012));t+=dt;}
      // resolved suns sprinkled through the disc
      float py=-ro.y/rd.y;vec3 p=ro+rd*py;float r=length(p.xz);if(r<1.05){for(int k=0;k<2;k++){vec3 q=vec3(p.xz*(k==0?34.:70.),uSeed+float(k)),h=hash3(floor(q));vec2 f=fract(q.xy)-.5-(h.xy-.5)*.6;float ph;float ar=kind==2?.6:armf(p.xz,r,ph);
        col+=step(.72,h.z)*exp(-dot(f,f)*70.)*mix(uCol2,vec3(1),.4)*exp(-r*2.)*(.25+ar)*1.1*T*smoothstep(1.02,.8,r);}}}
    vec3 f=vec3(1.,.72,1.);vec3 aa=ro/f,bb=rd/f;float tt=-dot(aa,bb)/dot(bb,bb),r=length(aa+bb*tt)/max(uA.z,.01);
    col+=mix(uCol1,uCol0,exp(-r*1.5))*(2.1*exp(-r*3.9)+.30*exp(-r*1.75))*mix(T,1.,.45)*(uA.z>0.?1.:0.);}
  if(uC.z>0.||uC.w>0.){float t=2.4,dt=2.4/28.;for(int i=0;i<28;i++){vec3 p=ro+rd*(t+dt*ign(gl_FragCoord.xy));float a=abs(p.y),r=length(p.xz);
      if(uC.z>0.){float w=.012+.035*a;float k=n4(vec3(p.xz*.8,p.y*1.2-uTime*.04*sign(p.y))+sd).r;col+=uCol2*uC.z*exp(-r*r/(w*w))*(.4+1.6*smoothstep(.45,.75,k))*exp(-a*1.4)*dt*5.;}
      if(uC.w>0.){float w=.10+.55*a;float k=n4(p*.9+sd-vec3(0,uTime*.01*sign(p.y),0)).b;col+=vec3(1.,.2,.16)*uC.w*exp(-r*r/(w*w))*k*k*smoothstep(1.,.1,a)*smoothstep(.02,.12,a)*dt*2.2;}t+=dt;}}
  float lm=max(col.r,max(col.g,col.b));col=mix(vec3(lm),col,1.12);col*=1.5/(1.+lm*.42);
  float a=edge();o=vec4(floorv(col+bg*T)*a,(1.-T)*a*.5);}
`
const BLACKHOLE = HEAD + `
// uA: disc brightness, inner, outer, jet | uB: disc heat, exposure, -, companion | background: the real Milky Way panorama
uniform sampler2D uMilky;
vec3 env(vec3 d){vec2 uv=vec2(atan(d.y,d.x)/(2.*PI)+.5,asin(clamp(d.z,-1.,1.))/PI+.5);vec3 c=textureLod(uMilky,uv,1.).rgb;c=c*c*.55;
  for(int i=0;i<2;i++){vec3 q=d*(38.+float(i)*50.),h=hash3(floor(q)+3.);vec3 f=fract(q)-.5-(h-.5)*.6;c+=step(.80,h.x)*exp(-dot(f,f)*170.)*mix(vec3(1.,.8,.6),vec3(.7,.85,1.),h.z)*(.4+3.*h.y*h.y*h.y);}return c;}
vec3 heat(float t){return vec3(1.,.42+.5*t,.12+.95*t*t)*1.;}
void main(){vec3 p=uRot*vec3(0,0,24.),v=uRot*normalize(vec3(vP*10.5,-24.));vec3 col=vec3(0);float T=1.;vec3 cr=cross(p,v);float h2=dot(cr,cr);bool hole=false;
  float n=uSteps*3.2;
  for(float i=0.;i<n;i++){float r2=dot(p,p),r=sqrt(r2);if(r<1.){hole=true;break;}if(r>30.&&dot(p,v)>0.)break;
    float dt=clamp(r*.115,.045,1.3);if(abs(p.y)<.5&&r<uA.z+1.)dt=min(dt,max(.05,abs(p.y)*.55+.045*r*.5));
    if(i==0.)dt*=.3+ign(gl_FragCoord.xy);
    vec3 a=-1.5*h2*p/(r2*r2*r);v+=a*dt;vec3 q=p+v*dt;
    if(q.y*p.y<0.&&uA.x>0.){vec3 c=mix(p,q,p.y/(p.y-q.y));float rr=length(c.xz);
      if(rr>uA.y&&rr<uA.z){float x=(rr-uA.y)/(uA.z-uA.y);float om=2.2/pow(rr,1.5),an=atan(c.z,c.x)+uTime*om*.55;
        float s1=n4(vec3(cos(an)*rr*.045,sin(an)*rr*.045,rr*.23+uSeed)).r,s2=n4(vec3(cos(an)*rr*.11,sin(an)*rr*.11,rr*.6)).b;
        float d=smoothstep(0.,.07,x)*pow(1.-x,1.5)*(.25+1.3*smoothstep(.3,.75,s1)+.75*s2);
        vec3 tv=normalize(vec3(-c.z,0,c.x))*-1.;float be=.62/sqrt(max(rr-1.,.5)),mu=dot(tv,-normalize(v));float g=sqrt(1.-be*be)/(1.-be*mu)*sqrt(max(0.,1.-1.1/rr));
        float tt=clamp(uB.x*g*pow(uA.y/rr,.6),0.,1.35);col+=T*heat(tt)*d*pow(g,3.4)*uA.x*2.6;T*=exp(-d*1.5);}}
    if(uA.w>0.){float ay=abs(p.y),rx=length(p.xz),w=.22+.05*ay;float k=n4(vec3(p.xz*.05,p.y*.05-uTime*.10*sign(p.y))).r;
      col+=T*uCol2*uA.w*exp(-rx*rx/(w*w))*(.35+1.3*smoothstep(.4,.7,k))*exp(-ay*.10)*dt*.75*smoothstep(.7,1.8,ay);}
    p=q;}
  float al=edge();
  if(!hole){vec3 d=normalize(v);vec3 e=env(d.xzy);if(uB.w>0.){vec3 cd=normalize(vec3(.42,.12,-1.));float s=max(0.,1.-dot(d,cd));e+=uCol1*(smoothstep(.0022,.0016,s)*5.+.0016/(s+.0008)*.5);}col+=T*e;}
  o=vec4(col*uB.y*al,al);}
`
const STAR = HEAD + `
// uA: radius, granule scale, activity, corona | uB: limb darkening, spots, wind, pulse | uC: companion radius, separation, phase speed, stream
vec3 surf(vec3 n,float mu,vec3 tint,float act){vec3 q=n*uA.y;float t=uTime*.02;
  vec4 w=n4(q*.35+vec3(t*.3,uSeed,0.));vec3 d=q+(w.rgb-.5)*.55;float g=n4(d*.5+vec3(0,0,t)).g,f=n4(d*1.3-vec3(t,0,0)).g,b=fb(n*.45+uSeed+t*.15);
  float c=.55+.62*g+.28*f+.35*b*act;float lat=abs(n.y);float sp=smoothstep(.62,.78,n4(n*.62+uSeed*1.7+t*.02).g+.1*w.a)*uB.y*smoothstep(.75,.4,lat);
  float fac=pow(n4(n*1.1+uSeed+t*.1).b,4.)*act;c+=fac*.8*(1.2-mu);
  float limb=1.-uB.x*(1.-pow(max(mu,0.),.55));vec3 col=pow(max(tint,0.001),vec3(1.25+.9*(1.-c)+1.1*(1.-mu)*uB.x))*c*limb*1.15;return mix(col,col*vec3(.16,.09,.06),sp);}
void one(vec3 cen,float R,vec3 tint,float cor,float act,inout vec3 col,inout float T){
  vec2 s=vP*1.5-cen.xy;float d=length(s),aa=fwidth(d)*1.2;
  if(d<R){float z=sqrt(R*R-d*d);vec3 n=vec3(s,z)/R;col=mix(col,surf(uRot*n,n.z,tint,act)*1.15,smoothstep(R,R-aa,d));T*=1.-smoothstep(R,R-aa,d);}
  float x=max(d-R,0.);vec2 u=s/max(d,1e-4);vec3 q=vec3(u*.75,uSeed*.3);
  float ray=n4(vec3(u*.42,uTime*.006+uSeed)).r*.75+n4(vec3(u*1.1,uTime*.009+x*.25)).b*.5;
  float o1=1.-smoothstep(R,R-aa,d);vec3 ct=pow(max(tint,.001),vec3(1.5));
  col+=o1*mix(ct,tint,exp(-x/R*9.))*cor*(exp(-x/R*13.)*1.4+exp(-x/R*3.1)*(.25+.9*ray*ray)+.045/(.05+x*x/R/R*2.2)*.28);
  // prominences: loops standing off the limb
  if(act>0.){float a=atan(u.y,u.x);float pr=smoothstep(.60,.80,n4(vec3(u*.85,uTime*.004+uSeed*.7)).r);float hh=pr*R*.20;float lp=n4(vec3(u*2.2,x*5.-uTime*.02)).b;
    col+=o1*vec3(1.,.28,.12)*mix(vec3(1),tint,.6)*act*smoothstep(hh,hh*.25,x)*pr*lp*lp*2.8;}}
void main(){vec3 col=vec3(0);float T=1.;float R=uA.x*(1.+uB.w*.10*sin(uTime*1.1)+uB.w*.03*sin(uTime*2.2));
  vec3 bg=vec3(0);
  if(uB.z>0.){vec3 ro,rd;ray(ro,rd);float t=2.3,dt=2.6/26.;t+=dt*ign(gl_FragCoord.xy);for(int i=0;i<26;i++){vec3 p=ro+rd*t;float r=length(p);float k=n4(p*.5+uSeed-normalize(p)*uTime*.006).b,c=n4(p*1.1-normalize(p)*uTime*.01).g;
      col+=uCol1*uB.z*pow(k,2.5)*c*smoothstep(1.35,.3,r)/(.12+r*r)*dt*1.1;t+=dt;}}
  vec3 A=vec3(0);
  if(uC.x>0.){float a=uTime*uC.z+uSeed;vec3 off=transpose(uRot)*vec3(cos(a),0.,sin(a))*uC.y;float m=uC.x*uC.x/(R*R+uC.x*uC.x);vec3 pb=off*(1.-m*.5);A=-off*m*.5;
    if(uC.w>0.){vec3 dq=pb-A;for(int i=0;i<18;i++){float f=float(i)/17.;vec2 c=(A+dq*f).xy+vec2(-dq.y,dq.x)*.10*sin(f*PI);float d=length(vP*1.5-c);col+=uCol0*uC.w*.0016/(d*d+.0012)*mix(1.,.35,f)*.35;}}
    if(pb.z<A.z){one(pb,uC.x,uCol2,uA.w*.8,0.,col,T);one(A,R,uCol0,uA.w,uA.z,col,T);}else{one(A,R,uCol0,uA.w,uA.z,col,T);one(pb,uC.x,uCol2,uA.w*.8,0.,col,T);}
  }else one(A,R,uCol0,uA.w,uA.z,col,T);
  float a=edge();o=vec4(floorv(col)*a,(1.-T)*a);}
`
const PULSAR = HEAD + `
// uA: spin speed, beam width, field strength, wind nebula
void main(){vec3 ro,rd;ray(ro,rd);vec3 col=vec3(0);float T=1.;float an=uTime*uA.x;vec3 m=normalize(vec3(sin(.62)*cos(an),cos(.62),sin(.62)*sin(an)));
  vec3 e1=normalize(cross(m,vec3(.1,.2,1.))),e2=cross(m,e1);
  vec2 s=sphereHit(ro,rd,.13);float n=uSteps*1.3,t0=2.2,dt=2.8/n,t=t0+dt*ign(gl_FragCoord.xy);
  for(float i=0.;i<n;i++){if(t>s.x)break;vec3 p=ro+rd*t;float r=length(p),c=dot(p,m)/r,ss=sqrt(max(1e-4,1.-c*c));
    float w=uA.y*(1.+.4*r);float b=exp(-ss*ss/(w*w))*smoothstep(1.5,.2,r)/(.10+r);col+=uCol0*b*dt*2.6;
    float L=r/(ss*ss);if(uA.z>0.&&L<1.25){float ph=atan(dot(p,e2),dot(p,e1));float la=abs(fract(ph/(2.*PI)*10.)-.5)*2.*ss*r;float sh=exp(-pow((L-.42)*18.,2.))+exp(-pow((L-.72)*14.,2.))+exp(-pow((L-1.1)*11.,2.))*.8;
      col+=uCol1*uA.z*sh*exp(-la*la*900.)*dt*7.;col+=uCol1*uA.z*.02*sh*dt;}
    if(uA.w>0.){float k=n4(p*.6+uSeed-vec3(0,uTime*.01,0)).b;float rr=length(p.xz);float tor=exp(-pow((rr-.62-.05*sin(uTime*.5))*7.,2.)-pow(p.y*9.,2.))+exp(-pow((rr-.95)*9.,2.)-pow(p.y*8.,2.))*.5;col+=uCol2*uA.w*tor*(.3+k)*dt*1.6;}
    t+=dt;}
  if(s.x<1e4){vec3 nrm=(ro+rd*s.x)/.13;float mu=-dot(nrm,rd);float cap=smoothstep(.75,.98,abs(dot(nrm,m)));col+=(uCol0*(.9+.5*n4(nrm*.6).g)*(.45+.7*mu)+cap*vec3(2.5))*1.7;T=0.;}
  float d=length(vP)*1.5;col+=uCol0*(.010/(d*d+.012))*.55;vec2 q=vec2(dot(normalize(-rd),m));col+=uCol0*exp(-(1.-abs(q.x))*90.)*exp(-d*3.)*2.5;
  float a=edge();o=vec4((col+dust(ro,rd,.08)*T*.5)*a,(1.-T)*a);}
`
const ROCK = HEAD + `
// uA: axes xyz, roughness | uB: contact binary offset, crater depth, albedo, coma | uC: tail, dust tail, ridge | uLight view space
uniform vec3 uLight;
float shape(vec3 p){float d;if(uB.x>0.){vec3 a=(p-vec3(uB.x,0,0)),b=(p+vec3(uB.x*1.15,0,0));float d1=(length(a/(uA.xyz*.74))-1.)*min(uA.x,min(uA.y,uA.z))*.74,d2=(length(b/uA.xyz)-1.)*min(uA.x,min(uA.y,uA.z));
    float k=.09,h=clamp(.5+.5*(d2-d1)/k,0.,1.);d=mix(d2,d1,h)-k*h*(1.-h);}
  else{float k=length(p/uA.xyz);d=(k-1.)*min(uA.x,min(uA.y,uA.z));d-=uC.z*.14*exp(-pow(p.y*7.,2.));}return d;}
float map(vec3 p){float d=shape(p);if(d>.22)return d-.1;vec3 q=p+uSeed*.31;d+=fb(q*.34)*.20*uA.w+fb(q*1.1)*.05*uA.w;
  float c1=n4(q*.42).g,c2=n4(q*1.3).g;d+=uB.y*(smoothstep(.62,.86,c1)*.075+smoothstep(.62,.8,c2)*.022);return d;}
void main(){vec3 ro,rd;ray(ro,rd);vec3 L=uRot*normalize(uLight);vec3 col=vec3(0);float T=1.;
  float t=2.3;bool hit=false;vec2 bs=sphereHit(ro,rd,1.3);float scale=uB.w>0.?9.:1.;
  if(bs.y>0.){t=max(2.,bs.x);for(int i=0;i<72;i++){vec3 p=(ro+rd*t)*scale;float d=map(p)/scale;if(d<.0012){hit=true;break;}t+=d*.72;if(t>bs.y)break;}}
  if(hit){vec3 p=(ro+rd*t)*scale;vec2 e=vec2(.007,0);vec3 n=normalize(vec3(map(p+e.xyy)-map(p-e.xyy),map(p+e.yxy)-map(p-e.yxy),map(p+e.yyx)-map(p-e.yyx)));
    n=normalize(n+(n4(p*2.7).rgb-.5)*.35*uA.w);float sh=1.,s=.04;for(int i=0;i<18;i++){float d=map(p+n*.015+L*s);sh=min(sh,9.*d/s);s+=clamp(d,.025,.14);if(sh<.02||s>1.5)break;}
    float dif=max(dot(n,L),0.)*clamp(sh,0.,1.);float ao=clamp(.45+.9*map(p+n*.16)/.16,0.,1.);float al=.72+.5*n4(p*.5).r+.25*n4(p*2.1).a-.22;
    vec3 base=mix(uCol0,uCol1,smoothstep(.35,.7,n4(p*.38+2.).r));col=base*al*uB.z*(dif*2.5*vec3(1.,.97,.92)+ao*vec3(.022,.028,.045)+pow(1.-max(0.,-dot(n,rd)),3.)*vec3(.02,.03,.05));T=0.;}
  if(uB.w>0.){float n=uSteps,dt=2.9/n,s=2.1+dt*ign(gl_FragCoord.xy);vec3 td=-L;vec3 side=normalize(cross(td,vec3(.2,1.,.1)));
    for(float i=0.;i<n;i++){vec3 p=ro+rd*s;if(hit&&s>t)break;float r=length(p);col+=uCol2*uB.w*(.0035/(r*r+.003)+.014*exp(-r*8.))*dt*1.5;
      float u=dot(p,td);if(u>0.){vec3 q=p-td*u;float w=.03+.10*u;float st=n4(vec3(q*2.2+uSeed)+td*(u*.35-uTime*.03)).b;col+=vec3(.25,.55,1.)*uC.x*exp(-dot(q,q)/(w*w))*st*st*exp(-u*.7)*dt*4.6;
        vec3 q2=q-side*u*u*.42;float w2=.05+.24*u;float s2=n4(p*.55+uSeed-td*uTime*.012).r;col+=vec3(1.,.80,.52)*uC.y*exp(-dot(q2,q2)/(w2*w2))*(.35+s2)*exp(-u*.9)*dt*2.2;}s+=dt;}}
  float a=edge();vec3 bg=dust(ro,rd,.05)*.4*T;o=vec4((col+bg)*a,(1.-T)*a);}
`
// Orthographic, so the same program draws planets out in the sky and in close-up.
const BODY = HEAD + `
uniform sampler2D uMap; uniform vec3 uLight,uAtmo; uniform vec4 uRing; // inner, outer, opacity, kind
// uA: radius, bump, atmosphere, ambient | uB: gas flow, specular, earthshine, gain
vec4 ring(float r){float x=(r-uRing.x)/(uRing.y-uRing.x);if(x<0.||x>1.)return vec4(0);
  if(uRing.w>.5){float a=exp(-pow((x-.92)*36.,2.))+.35*exp(-pow((x-.35)*50.,2.))+.3*exp(-pow((x-.6)*50.,2.));return vec4(vec3(.55,.6,.65),a*uRing.z);}
  float c=x*uRing.z;float n=n4(vec3(x*3.1,.3,.7)).r*.5+n4(vec3(x*11.,.1,.2)).r*.3+n4(vec3(x*31.,.5,.4)).a*.25;
  float cr=smoothstep(0.,.05,x)*(1.-smoothstep(.2,.24,x))*.28,br=smoothstep(.22,.27,x)*(1.-smoothstep(.655,.665,x)),cas=smoothstep(.735,.75,x)*(1.-smoothstep(.985,.995,x))*(1.-.85*exp(-pow((x-.94)*160.,2.)));
  float a=cr*(.5+n)+br*(.72+.42*n)+cas*(.42+.32*n)+.05*smoothstep(.66,.7,x)*(1.-smoothstep(.72,.75,x));return vec4(mix(vec3(.80,.68,.52),vec3(1.,.90,.74),clamp(n+.2,0.,1.)),clamp(a,0.,1.)*uRing.z);}
vec3 samp(vec3 n,out float h){vec2 uv=vec2(atan(n.y,n.x)/(2.*PI)+.5,asin(clamp(n.z,-1.,1.))/PI+.5);if(uB.x>0.){float l=n.z;uv.x+=uTime*.0004*sin(l*24.)*uB.x;}
  vec2 dx=dFdx(uv),dy=dFdy(uv);dx.x-=floor(dx.x+.5);dy.x-=floor(dy.x+.5);vec4 t=textureGrad(uMap,uv,dx,dy);h=t.a;return pow(t.rgb,vec3(4.1));}
float hh(vec3 n,float l){vec2 uv=vec2(atan(n.y,n.x)/(2.*PI)+.5,asin(clamp(n.z,-1.,1.))/PI+.5);return textureLod(uMap,uv,l).a;}
void main(){vec2 s=vP;float R=uA.x,d=length(s),aa=fwidth(d)*1.2;vec3 L=normalize(uLight);vec3 col=vec3(0);float A=0.;vec3 pole=vec3(uRot[0].z,uRot[1].z,uRot[2].z);
  vec3 Lo=uRot*L;float ringT=1e5;vec4 rg=vec4(0);
  if(uRing.y>0.&&abs(pole.z)>.002){float z=-(pole.x*s.x+pole.y*s.y)/pole.z;vec3 p=vec3(s,z);rg=ring(length(p)/R);ringT=z;
    vec3 po=uRot*p;float b=dot(po,Lo);vec3 c=po-Lo*b;float sh=b<0.?smoothstep(R*.985,R*1.015,length(c)):1.;float lit=sign(pole.z)*sign(dot(pole,L))>0.?1.:.35;rg.rgb*=(.03+.62*sh*lit)*uB.w;}
  if(d<R+aa){float z=sqrt(max(R*R-d*d,0.));vec3 n=vec3(s,z)/R;vec3 no=uRot*n;float h;vec3 al=samp(no,h);
    if(uA.y>0.){float px=fwidth(s.x)/R,tx=2.*PI/float(textureSize(uMap,0).x),e=max(tx*1.5,px),l=log2(max(1.,e/tx*.6));vec3 E=normalize(vec3(-no.y,no.x,0.)+1e-5),N=cross(no,E);vec2 g=vec2(hh(normalize(no+E*e),l)-hh(normalize(no-E*e),l),hh(normalize(no+N*e),l)-hh(normalize(no-N*e),l))/(2.*e);n=normalize(n-transpose(uRot)*(E*g.x+N*g.y)*uA.y*.05*smoothstep(0.,.45,z/R));}
    float nl=dot(n,L),nv=max(s==s?z/R:0.,0.);float dif=uA.z>0.?smoothstep(-.10,1.,nl)*1.05:max(nl,0.)/(max(nl,0.)+max(nv,.02))*1.55*smoothstep(0.,.08,nl);
    float sh=1.;if(uRing.y>0.&&uRing.w<.5){float pl=Lo.z;vec3 po=no*R;float k=-po.z/pl;if(k>0.){vec4 q=ring(length(po+Lo*k)/R);sh=1.-q.a*.8;}}
    col=al*(dif*sh+uA.w+uB.z*vec3(.5,.7,1.))*uB.w;
    if(uB.y>0.){vec3 H=normalize(L+vec3(0,0,1));col+=uB.y*pow(max(dot(n,H),0.),50.)*sh;}
    float fr=pow(1.-nv,2.6);col=mix(col,uAtmo*uB.w*smoothstep(-.25,.7,nl)*1.1,fr*uA.z*.75);
    float m=smoothstep(R+aa*.5,R-aa*.5,d);col*=m;A=m;
    if(ringT>z||ringT<-1e4){col=col*(1.-rg.a)+rg.rgb*rg.a;A=max(A,rg.a);}else{col+=rg.rgb*rg.a*(1.-A);A=A+rg.a*(1.-A);}
  }else{col=rg.rgb*rg.a;A=rg.a;}
  if(uA.z>0.&&d>R){float x=(d-R)/R;float nl=dot(vec3(s/d,0.),L);col+=(1.-A)*uAtmo*uA.z*exp(-x*26.)*smoothstep(-.5,.7,nl)*.8*uB.w;}
  o=vec4(col,A);}
`
export const MODELS = { nebula: NEBULA, galaxy: GALAXY, blackhole: BLACKHOLE, star: STAR, pulsar: PULSAR, rock: ROCK, body: BODY }

// Clusters are real points: positions come from the vertex index alone.
export const CLUSTER_VS = NOISE_GLSL + `
uniform vec2 uCenter,uHalf; uniform mat3 uRot; uniform vec4 uA; uniform float uSeed,uTime,uPx; uniform vec3 uCol0,uCol1,uCol2; out vec4 vC; out float vS;
// uA: kind (0 globular, 1 open), core, count, brightness
void main(){vec3 h=hash3(vec3(float(gl_VertexID)*.7+1.,uSeed,3.7)),k=hash3(vec3(uSeed+9.,float(gl_VertexID)*1.3,1.1));
  float r=uA.x<.5?uA.y/sqrt(max(pow(h.x*.985+.004,-.6667)-1.,.0001)):.95*pow(h.x,.62);r=min(r,1.35);
  float c=h.y*2.-1.,a=h.z*2.*PI,s=sqrt(1.-c*c);vec3 p=vec3(s*cos(a),c,s*sin(a))*r;if(uA.x>.5)p*=vec3(1.,.72,.9);
  p=transpose(uRot)*p;float w=3.6/(3.6-p.z);vec2 q=p.xy*w/1.5;gl_Position=vec4(uCenter+q*uHalf,0.,1.);
  float m=pow(k.x,uA.x<.5?9.:3.2);vec3 col=mix(uCol1,uCol0,smoothstep(.2,.75,k.y));if(k.z>.94)col=uCol2;
  float tw=.85+.15*sin(uTime*(1.+k.z*3.)+k.y*40.);
  float sz=(uA.x<.5?2.2+m*8.:4.+m*26.)*uPx*w;gl_PointSize=max(sz,1.4);vS=m;vC=vec4(col*(uA.x<.5?.16+m*2.2:.35+m*2.6)*uA.w*tw*smoothstep(1.,.8,length(q))*min(1.,sz/1.4),1.);}`
export const CLUSTER_FS = `precision highp float; in vec4 vC; in float vS; out vec4 o; void main(){vec2 p=gl_PointCoord*2.-1.;float d=dot(p,p);if(d>1.)discard;float c=exp(-d*(5.+16.*vS))+.16*vS*pow(1.-d,3.);o=vec4(vC.rgb*c*1.6,0.);}`
