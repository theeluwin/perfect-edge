// Yaw and elevation in degrees, zoom as a factor and pedestal lift
// as a fraction of viewport height. Raise low postures within the frame. Keep the
// camera's position independent of the skater's rapid axial rotation.
import {TICKS} from './time.mjs';
import {linkedStep} from './stroking.mjs';
import {defaultAngle} from './orbit.mjs';
const {abs,min,max,cos,sin,PI}=Math;
const clamp=(x,l,h)=>max(l,min(x,h));
const mix=(a,b,u)=>a+(b-a)*u;
const ease=x=>{x=clamp(x,0,1);return x*x*(3-2*x)};
const interval=10;
const fps=TICKS/interval;
const speed=[20,11,.096,.058];
const settle=[-45,18,1.07,.035];

function intent(g){
 const t=g.now/TICKS;
 const sign=g.back?-1:1;
 const heading=g.track?.heading||0;
 const side=sign*(40+16*sin(t*.54))+heading*24;
 const height=19+7*cos(t*.44);
 if(g.air)return [sign*28,14,1,0];
 // Step patterns and spin tracings read best from higher up. Never try
 // to chase individual turns; the camera is on a much slower clock.
 const rotation=g.spin||g.twizzle;
 if(rotation){
  const age=(g.now-rotation.start)/TICKS;
  const lift=g.spin?ease(age/2.9)*ease((7-age)/3):.7;
  return [sign*26+28*cos(t*.65),height+34*lift,1.16,.067];
 }
 const pose=g.pose||'neutral';
 const a=max(0,(g.now-(g.poseAt??g.now))/TICKS);
 const u=ease(a/3.5);
 const arc=sign*(5+71*u)+heading*28;
 // Move from an open silhouette to a three-quarter portrait. A layback
 // Bauer faces the sky, so lift the lens farther during the held arch.
 if(pose.startsWith('bauer'))return [arc,16+ease(a/2.3)*(pose.startsWith('bauerLay')?40:19),1.24,.09];
 if(['camel','catch','hydro','I','Y'].includes(pose)){
  return [arc,pose==='catch'?13:13+20*u,1.23,pose==='hydro'?.16:.06];
 }
 if(pose.startsWith('eagle'))return [-sign*(11+43*u),24+16*u,1.14,.055];
 if(pose.startsWith('lunge'))return [arc,17,1.15,.10];
 if(g.choreo)return [side+12*sin(t*.71),23+11*sin(t*.60),1.14+.045*cos(t*.68),.074];
 if(g.motion?.kind==='turn')return [side,36,1.02,.046];
 return [side,height,1.06+.045*sin(t*.75),pose==='low'?.08:.041];
}

// Keep the same three-quarter view through a whole step sequence, including
// the glides and turns between accents. A live match has no program rows,
// so acquire it on the second linked step and hold through a short check.
// Filter the path of travel, never the skater's rapidly alternating facing.
function director(){
 let start,side,heading,last;
 return (g,bearing,row)=>{
  const r=g.stepRun;
  const planned=row?.item?.k==='steps';
  const linked=r?.count>=2&&linkedStep(r,g.now)&&
    g.pose==='neutral'&&!(g.last?.at>=r.start);
  if(g.air||g.spin||g.choreo||g.outro||(!planned&&!linked)){
   start=null;
   return intent(g);
  }
  const travel=g.track?.heading??0;
  if(start==null||g.now<last){
   start=last=g.now;
   side=abs(bearing)>12?Math.sign(bearing):(r?.fromBack??g.back)?-1:1;
   heading=travel;
  }
  heading+=(travel-heading)*-Math.expm1(-(g.now-last)/(1.1*TICKS));
  last=g.now;
  const t=(g.now-start)/TICKS;
  const rise=.5-.5*cos(.54*t);
  return [side*(44+10*sin(.36*t))+heading*24,32+9*rise,1.16-.06*rise,.065+.01*rise];
 };
}

// Limit slew in both time directions. Upper and lower cones form the
// steepest admissible trajectories around each control point. Averaging
// lets the shot anticipate a turn instead of arriving after the pose.
// A cosine window before and after keeps short sequences from causing
// repeated reversals while preserving the resulting speed bound.
function smooth(a,r){
 const weights=Array.from({length:r*2+1},(_,i)=>.5+.5*cos(PI*(i-r)/r));
 return a.map((_,i)=>{
  let sum=0;
  for(let j=-r;j<=r;j++)sum+=weights[j+r]*a[clamp(i+j,0,a.length-1)];
  return sum/r;
 });
}
function path(values,k,finish){
 const bound=speed[k]/fps;
 const last=values.length-1;
 const a=smooth(values,k===0?9:5);
 if(finish){
  for(let i=0;i<=last;i++){
   const reach=bound*max(0,last-i-4);
   a[i]=clamp(a[i],finish[k]-reach,finish[k]+reach);
  }
 }
 const low=a.slice(),high=a.slice();
 const step=(i,j)=>{
  low[i]=min(low[i],low[j]+bound);
  high[i]=max(high[i],high[j]-bound);
 };
 for(let i=1;i<=last;i++)step(i,i-1);
 for(let i=last-1;i>=0;i--)step(i,i+1);
 const rail=smooth(low.map((v,i)=>(v+high[i])*.5),5);
 // Enter from the same three-quarter view as the live camera, even if the
 // first planned element is a turn. The envelope preserves the slew bound
 // after the opening and on arbitrary seeks, including very short clips.
 if(k<defaultAngle.length){
  const start=defaultAngle[k];
  for(let i=0;i<=last;i++){
   const reach=bound*max(0,i-2);
   rail[i]=clamp(rail[i],start-reach,start+reach);
  }
  // Smooth the join to the original shot with a short symmetric window.
  // Its two nonzero neighbours stay inside the opening hold at frame zero.
  return smooth(rail,3);
 }
 return rail;
}

// Generate once from the independent playback simulation. Sampling this
// rail at any tick is constant time, including rewind and frame advance.
const shots=new WeakMap();
export function replayShot(plan){
 // A preview and its exported movie share the same immutable timeline.
 if(shots.has(plan))return shots.get(plan);
 const g=plan.play(),values=speed.map(()=>[]),take=director();
 for(let i=0;i<=Math.ceil(plan.end/interval);i++){
  g.advance(max(0,min(plan.end,i*interval)-g.now));
  const target=take(g,values[0].at(-1),plan.rows?.[g.current]);
  for(let j=0;j<values.length;j++)values[j].push(target[j]);
 }
 // A custom ending retains the skating direction instead of turning
 // toward the normal finish. Approach its open side before the final beat.
 let finish=g.finishAt!=null||g.finishing!=null?settle:null;
 if(g.choreo?.endHold){
  const {lead,gaze}=g.choreo;
  const sign=(lead|| (g.foot==='L'?'R':'L'))==='R'?-1:1;
  const head=({L:30,R:-30,lead:sign*30,away:-sign*36,sweep:-sign*28})[gaze]||0;
  finish=[(g.back?-76:76)+(g.track?.heading||0)*180/PI+head,15,1.10,.05];
 }
 const rails=values.map((v,i)=>path(v,i,finish));
 const sample=now=>{
  const f=clamp(now,0,plan.end)/interval;
  const i=Math.floor(f),t=f-i;
  // Uniform cubic B-spline. The old straight joins changed velocity on
  // every tenth tick, most visibly against a stationary spin axis. Each
  // derivative is a convex combination of the bounded rail differences.
  const l=(1-t)**3/6,r=t**3/6;
  return rails.map(v=>{
   if(i===v.length-1)return v[i];
   const a=v[i],b=v[i+1];
   const before=v[i-1]??2*a-b,after=v[i+2]??2*b-a;
   return mix(a,b,t)+l*(before-2*a+b)+r*(a-2*b+after);
  });
 };
 shots.set(plan,sample);
 return sample;
}

// Live competition cannot look ahead. Damped velocities follow broad
// changes of direction at a lower rate, preserving focus during inputs.
export function liveShot(){
 const initial=[...defaultAngle,1,0],take=director();
 let last=-1,camera=initial.slice(),velocity=initial.map(()=>0),closing=false;
 return g=>{
  const now=g.now+(g.ceremony||0);
  if(now<last){last=-1;camera=initial.slice();velocity=initial.map(()=>0);closing=false}
  const dt=last<0?0:clamp((now-last)/TICKS,0,.1);
  last=now;
  if((g.limit-now)/TICKS<abs(camera[0]-settle[0])/12+1.3||g.outro||g.finishing)closing=true;
  const target=closing?settle:take(g,camera[0]);
  // Avoid a sudden change in tracking speed at takeoff, landing, or the
  // first revolution. The slow camera continues moving through the cue.
  const takeoff=g.air?ease((g.now-(g.air.lift??g.now)+14)/14):0;
  const landing=g.last?ease(1-(g.now-g.last.at)/28):0;
  const pivot=g.spin?ease((g.now-g.spin.start)/12)*ease(1-(g.now-g.spin.start-12)/35):0;
  const hold=max(takeoff||0,landing||0,pivot||0);
  for(let i=0;i<camera.length;i++){
   const top=speed[i]*(closing?.85:mix(.68,.16,hold));
   const dest=i===0||closing?target[i]:mix(initial[i],target[i],.78);
   const aim=clamp((dest-camera[i])*(closing?2.15:1.22),-top,top);
   velocity[i]=mix(velocity[i],aim,-Math.expm1(-dt*(closing?7:3.4)));
   camera[i]+=velocity[i]*dt;
  }
  return camera.slice();
 };
}
