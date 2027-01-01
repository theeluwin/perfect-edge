import {Vector3} from 'three';
import {TICKS} from './time.mjs';
import {ease,mix,TAU} from './rig/motion.mjs';

const {sin,cos,min,max,round,hypot}=Math;
// The truss spans a diagonal of the rink. Its axes never follow the
// lens or the skater's body (including turns during jumps and spins).
const ca=cos(TAU/6),sa=sin(TAU/6);
function project(C,x,y,z){
 return C.point(x*ca+z*sa,y,z*ca-x*sa);
}
// Camera Y is up in the shader, down on the canvas.
function direction(out,C,x,y,z){
 const [u,v,d]=project(C,x,y,z);
 return out.set(u,-v,d).normalize();
}
const gels=[
 [[54,215,255],[201,99,255],[255,90,159],[93,152,255]],
 [[255,107,180],[116,144,255],[46,239,200],[248,142,86]],
 [[255,184,95],[255,97,170],[113,155,255],[190,101,255]],
 [[136,113,255],[48,239,210],[255,176,93],[255,102,184]]
];
const finalGels=[[255,227,148],[255,165,93],[255,148,176],[255,210,111]];
const glints=Array.from({length:32},(_,i)=>{
 const angle=TAU*i*.618,radius=142+240*((i*.3571)%1);
 return {x:radius*cos(angle),z:radius*sin(angle),y:14+205*((i*.32473)%1),
   phase:i*5.7,speed:.78+.09*(i%5),strength:i%3?2.8:7};
});
// Each stage owns its uniforms. A movie can be rendered while the preview
// is paused on a different frame or using ordinary arena lights.
export function makeGalaLights(){
 return {
  enabled:{value:0},key:{value:new Vector3(-.36,.69,.62).normalize()},
  colors:{value:gels[0].map(()=>new Vector3())},
  directions:{value:[[-1,.2,-.6],[1,.2,-.6],[-1,-.6,.6],[1,-.6,.6]]
    .map(v=>new Vector3(...v).normalize())}
 };
}
function pigment(from,to,t){
 if(t===0)return from;
 if(t===1)return to;
 return from.map((v,j)=>round(mix(v,to[j],t)));
}
function palette(t,finish){
 const cue=t/12%gels.length,i=Math.floor(cue);
 const next=gels[(i+1)%gels.length],fade=ease((cue-i)*2);
 if(fade===1&&!finish)return next;
 return gels[i].map((rgb,side)=>pigment(pigment(rgb,next[side],fade),finalGels[side],finish));
}
function pool(c,x,y,r,depth,tint,alpha,focus=false){
 c.save();
 c.translate(x,y);c.scale(r,r*depth);
 const light=c.createRadialGradient(0,0,0,0,0,1);
 light.addColorStop(0,focus?'#f1ffff':'rgba('+tint+',.95)');
 light.addColorStop(.44,'rgba('+tint+',.86)');
 light.addColorStop(.55,'rgba('+tint+',.77)');
 light.addColorStop(.65,'rgba('+tint+',.58)');
 light.addColorStop(.76,'rgba('+tint+',.29)');
 light.addColorStop(.88,'rgba('+tint+',.065)');
 light.addColorStop(1,'rgba('+tint+',0)');
 c.globalAlpha=alpha;c.fillStyle=light;c.fillRect(-1,-1,2,2);
 c.restore();
}

// Match the shaft's cross section to the diameter of its soft landing.
// A radial falloff below that diameter replaces the hard curved cut-off.
const profile=[[0,1],[.16,.89],[.36,.57],[.54,.26],[.73,.055],[.9,.006],[1,0]];
function beam(c,w,h,x,y,r,dx,dy,depth,tint,alpha){
 // Project a stack of horizontal discs along the shaft. The tangent
 // across the base is perpendicular to the ray in uncompressed ice
 // coordinates. This also works for a horizontal or inverted ray.
 const length=hypot(dx,dy),q=hypot(dx*depth,dy);
 alpha*=ease(length/.48);
 if(alpha<.001||q<1e-6)return;
 const reach=(hypot(max(x,w-x),max(y,h-y))+r)/length;
 c.save();c.transform(-dy/q,dx*depth*depth/q,-dx,-dy,x,y);
 const wash=c.createLinearGradient(-r,0,r,0);
 const foot=c.createRadialGradient(0,0,0,0,0,r);
 for(let i=profile.length-1;i>0;i--){
  const [t,a]=profile[i];
  wash.addColorStop((1-t)*.5,'rgba('+tint+','+a+')');
 }
 for(const [t,a] of profile){
  const color='rgba('+tint+','+a+')';
  foot.addColorStop(t,color);
  wash.addColorStop((1+t)*.5,color);
 }
 c.globalAlpha=alpha;c.fillStyle=wash;
 c.fillRect(-r,-reach,2*r,reach);
 c.scale(1,depth/q);
 c.fillStyle=foot;c.fillRect(-r,0,2*r,r);
 c.restore();
}

// A slowly turning pattern on the ice, with the inner disc left clear.
function rosette(c,x,y,r,depth,angle,tint,alpha){
 c.save();c.translate(x,y);c.scale(r,r*depth);c.rotate(angle);
 const rays=c.createRadialGradient(0,0,.62,0,0,1.33);
 rays.addColorStop(0,'#fff');
 rays.addColorStop(.4,'rgba('+tint+',.92)');
 rays.addColorStop(1,'rgba('+tint+',0)');
 c.fillStyle=rays;c.globalAlpha=alpha;
 c.beginPath();
 for(let i=0;i<16;i++){
  const u=cos(i*TAU/16),v=sin(i*TAU/16),length=i%2?1.05:1.3;
  c.moveTo(.66*u,.66*v);
  c.lineTo(.89*u+.048*v,.89*v-.048*u);c.lineTo(length*u,length*v);
  c.lineTo(.89*u-.048*v,.89*v+.048*u);c.closePath();
 }
 c.fill();c.restore();
}

// All cues run off the simulation clock, including on jumps and hard seeks.
// Coordinates are CSS pixels from the same orthographic view as the ice.
export function galaLighting(c,w,h,{x,y,scale,C},g,state,accents,lights){
 const t=g.now/TICKS,finish=state.finish||0,air=ease((state.height||0)/.45);
 // A gentle swell on authored musical accents. Use the strongest envelope
 // only, so close cues cannot stack into a flash. Uploads use motion alone.
 let swell=0;
 if(accents)for(const cue of accents){
  const dt=t-cue;
  if(dt<-.55||dt>1.1)continue;
  swell=max(swell,ease(1-Math.abs(dt)/(dt<0?.55:1.1)));
 }
 // A single turn may finish before the pattern reaches full brightness.
 // Fade from that level, even if another spin has already begun.
 const exit=g.spinExit;
 const tail=exit?ease((exit.at-(exit.segments[0]?.start??exit.at))/32)*ease(1-(g.now-exit.at)/36):0;
 const spin=max(tail,g.spin?ease((g.now-g.spin.start)/32):0);
 const colors=palette(t,finish);
 const depth=C.depth,focus=146+18*air+9*spin-16*finish,r=scale*focus;
 c.save();
 const center=y-scale*75*C.up;
 const night=c.createRadialGradient(x,center,0,x,center,max(w,h)*.64);
 night.addColorStop(0,'#576d9e');
 night.addColorStop(.64,'#2d3b6b');
 night.addColorStop(1,'#172044');
 c.fillStyle=night;c.fillRect(0,0,w,h);
 // The sheet is unbounded. Follow the performer with a bank of lights,
 // letting the angle of incidence drift as they pass under the rigging.
 // All targets and lamp offsets are in cm, independent of viewport size.
 const along=g.track?.z??(g.distance??0)*.1,across=g.track?.x??0;
 const driftX=74*sin(.14*along+.08*across),driftZ=58*sin(.17*across-.09*along);
 const radius=r*(.89+.1*swell);
 const shaft=new Vector3();
 function fill(i,u,v,headX,headZ){
  const [a,b]=project(C,u,0,v),px=x+a*scale,py=y+b*scale;
  const near=i>=2,tint=colors[i].join(',');
  direction(shaft,C,headX+driftX-u,540,headZ+driftZ-v);
  beam(c,w,h,px,py,radius,shaft.x,-shaft.y,depth,tint,
    (near?.22+.1*swell:.53+.17*swell)*C.up);
  pool(c,px,py,radius,depth,tint,(near?.74:.8)+.13*swell);
  // Backlights catch the shoulders. The two downstage pools bounce
  // their own colours onto the lower edges of the costume and chin.
  const strength=(near?.5:.58)+.22*ease(1-hypot(u,v)/(2.5*focus))+.11*swell;
  lights.colors.value[i].fromArray(colors[i]).multiplyScalar(strength/255);
  direction(lights.directions.value[i],C,u,near?-106:44,v);
 }
 for(const side of [-1,1]){
  const index=side===1?1:0,phase=t*.58+side*.7;
  fill(index,side*(178+67*sin(phase)-36*finish),-172-68*cos(phase),-side*143,-24);
  const angle=.49*t+side*1.14;
  fill(index+2,side*(159+77*sin(angle)-24*finish),141+36*cos(angle),side*256,56);
 }
 const key=pigment([202,229,255],[255,238,201],finish).join(',');
 const source=direction(lights.key.value,C,-190+driftX,540,265+driftZ);
 beam(c,w,h,x,y,r*.94,source.x,-source.y,depth,key,(.24+.14*air+.11*finish)*C.up);
 rosette(c,x,y,r,depth,t*.29+C.angle,colors[0],.13+.34*spin+.22*finish+.13*swell);
 pool(c,x,y,r,depth,key,.91,true);

 // Highlights from the scattered light in the rigging. Offset their phases
 // so that no two banks of glints flash together.
 c.fillStyle='#ecffff';
 for(const glint of glints){
  const phase=glint.phase+t*glint.speed;
  const [a,b]=project(C,glint.x+26*cos(phase*.41),glint.y+18*sin(phase*.47),glint.z);
  const u=x+a*scale,v=y+b*scale;
  const power=(.5+.5*sin(phase))**3;
  const size=(1.7+power*glint.strength)*scale*.5;
  if(u< -size||u>w+size||v< -size*1.35||v>h+size*1.35)continue;
  c.globalAlpha=(.16+.66*power)*min(1,Math.abs(u-x)/r);
  c.beginPath();c.moveTo(u,v-size*1.35);
  c.lineTo(u+size*.23,v-size*.24);c.lineTo(u+size,v);
  c.lineTo(u+size*.23,v+size*.24);c.lineTo(u,v+size*1.35);
  c.lineTo(u-size*.23,v+size*.24);c.lineTo(u-size,v);
  c.lineTo(u-size*.23,v-size*.24);c.closePath();c.fill();
 }
 c.restore();
}
