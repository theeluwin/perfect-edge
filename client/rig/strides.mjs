// Millimetres in the tangent frame. Travel comes from the simulation's
// odometer, including truncated acceleration, coasting and fixed speed.
import {legs,freeRunner} from './footwork.mjs';
import {METRES} from './model.mjs';
import {Y,radians} from './axes.mjs';
import {ease,mix,sideSign} from './motion.mjs';
import {curveSign,stepEnd} from '../stroking.mjs';

const {sin,PI,min,max,atan2}=Math;
const freeBend=v=>mix(28,11,ease(v/14));
const other=f=>f==='L'?'R':'L';
const interpolate=(a,b,t)=>a.map((x,i)=>mix(x,b[i],t));
// The neutral two-foot pose has parallel runners, 147 mm apart.
const lane=73.45,rocker=11.7;
const neutral={height:881,shift:0,L:[lane,rocker,0,0,0,0],R:[-lane,rocker,0,0,0,0]};

function glide(g,b,unit,hips){
 if(!g.foot)return neutral;
 const foot=g.foot,s=sideSign(foot),v=g.speed;
 const reach=g.motion?.kind==='stroke'?1:1-ease((g.now-(g.strokeEnd??-Infinity))/40);
 const edge=g.edge==='Inside'?1:g.edge==='Outside'?-1:0;
 const speed=ease(v/90),moving=ease(v/14);
 // On a sustained edge bring the hip over the banked blade. During
 // alternating pushes the pelvis travels between the two contact lanes.
 const bank=s*edge*(4+10*ease(v/79));
 const settle=(1-reach)*ease(v/64)*ease(g.now/40);
 const height=888-39*speed+reach*(7*moving-6*speed)-(edge<0?35:0)*settle;
 const centre=s*(55-8*speed);
 const shift=mix(centre,s*lane-height*Math.tan(bank*radians),settle);
 // A first push covers only 126 mm. Open to the side, then let
 // the diagonally trailing leg lengthen with subsequent strokes.
 const length=4.93*v-.012*v*v+39*mix(1,ease((v-14)/14),reach);
 const backReach=g.back?reach:0;
 const swing=12+3.2*min(43,v)+.25*max(0,v-43);
 const z=mix(-length-158*ease(v/60)*(1-reach),swing,backReach);
 const x=(shift-centre)-s*(114+moving*99+speed*(20+reach*(g.back?124:88)));
 const yaw=-s*mix(12+11*reach,-9,backReach);
 const pitch=mix(5+8*moving+speed*(31-11*reach),3+6*speed,backReach);
 // Allow the returning knee to soften as the skate passes the hip.
 // Otherwise an extended leg can only clear the ice by swinging wide.
 const pass=4*backReach*(1-backReach);
 const bend=freeBend(v)+pass*(7*moving+6*speed);
 const free=freeRunner(b,unit,hips,height,shift,other(foot),x,z,yaw,pitch,bend,12+10*speed);
 return {height,shift,[foot]:[s*lane,rocker+(g.back?55*ease(v/20):0),0,0,0,bank],[other(foot)]:free};
}

// On the ice the old blade rolls onto its inside edge, travelling along
// its own tangent. Integrate a smooth opening in distance, not time.
// A' = smoothstep(sqrt(d / ramp)); the derivative gives the actual skate yaw.
// Curvature turns the tangent frame itself while the skater is gliding.
function press(g,prev,start,t){
 const m=g.motion,f=m.fromBack?-1:1,s=sideSign(m.fromFoot);
 const d=max(0,(g.distance-prev.distance)*100),ramp=21+prev.speed*m.duration*.53;
 const u=min(1,d/ramp),slope=ease(Math.sqrt(u)),a=d>ramp?d-.3*ramp:d*u*(1.5-.8*Math.sqrt(u));
 const fast=ease(prev.speed/85);
 const out=mix(.44,g.back?.258:.216,fast),drag=g.back?mix(.32,.098,fast):mix(.58,.344,fast);
 const x=start[0]+s*a*out,z=start[1]-f*a*drag;
 const curve=mix(curveSign(m.fromFoot,m.fromEdge,m.fromBack),curveSign(m.toFoot,m.toEdge,m.toBack),ease(t));
 const room=1-min(1,max(0,Math.sign(curve)*(g.track?.heading??0)/.62));
 const turn=ease(t/.2)*.00016*curve*room;
 const yaw=atan2(f*(s*out*slope+turn*z),1-drag*slope-f*turn*x)/radians;
 return [x,z,0,yaw,0,mix(start[5],s*13,ease(t/.47))];
}

function transfer(g,prev,start,end,t){
 const m=g.motion,old=m.fromFoot,next=m.toFoot;
 const p=ease(t);
 if(m.kind==='set'){
  const pose={height:mix(start.height,end.height,p),shift:mix(start.shift,end.shift,p)};
  for(const side of ['L','R']){
   const a=start[side],b=end[side];
   // Take the weight off the steel before moving the free ankle.
   const u=!old?ease((t-.2)/.8):!next?ease(t/.86):p;
   pose[side]=interpolate(a,b,u);
   pose[side][2]=mix(a[2],b[2],!old?ease(t/.7):!next?ease((t-.2)/.8):p);
  }
  return pose;
 }
 // Compress as the free leg gathers. Both skates touch at the
 // exchange. Rise through the push, then open the unloaded ankle.
 const dip=sin(.5*PI*min(t/.33,max(0,(.8-t)/.47)))**2;
 const crest=sin(PI*max(0,(t-.42)/.58))**2;
 const speed=ease(g.speed/77);
 const pose={height:mix(start.height,end.height,p)-dip*(53-9*speed)+crest*(12-14*speed),
  shift:mix(start.shift,end.shift,p)};
 pose[next]=interpolate(start[next],end[next],ease(t/.44));
 pose[next][2]=start[next][2]*(1-ease(t/.5))+14*sin(PI*min(1,t/.5))**2;
 const follow=ease((t-.615)/.385);
 pose[old]=interpolate(press(g,prev,start[old],t),end[old],follow);
 pose[old][2]=end[old][2]*ease((t-.57)/.43)+8*sin(PI*max(0,(t-.57)/.43))**2;
 if(t>.57)pose[old][6]=mix(28,freeBend(g.speed),ease((t-.54)/.46));
 return pose;
}
export function skatingStrides(b,unit){
 const chain=['Thigh.L','Shin.L','Foot.L','Thigh.R','Shin.R','Foot.R'];
 return function sample(g,state,prev,from,t){
  // Non-stroking transitions inherit the shift captured at entry. A
  // swap that already carries the entire root needs no extra displacement.
  let offset=from?.weightShift&&!state.pivotStart?from.weightShift*(1-ease(t)):0;
  const m=g.motion,step=g.stepRun;
  let w=1;
  if(g.title||g.spin||g.twizzle||g.pose!=='neutral'||!g.foot&&!m||
   m&&(m.stepKey||m.kind!=='stroke'&&m.kind!=='set'))w=0;
  if(w){
   // Let the artistic exit of a technical element finish before bringing
   // the legs back under the body. These clocks come from recorded marks.
   const clear=Math.max((g.poseAt??-Infinity)+46,(g.spinExit?.at??-Infinity)+66,
    prev?.choreo?prev.now+45:-Infinity,
    g.last?.jump?g.last.at+(g.last.fall?60:32):-Infinity);
   w*=ease((g.now-clear)/25);
   if(step&&g.strokeEnd<=step.start){
    // A fresh push finishes on its own leg line even if it interrupts
    // the previous turn's recovery.
    const settle=ease((g.now-stepEnd(step)-15)/30);
    w*=m?.kind==='stroke'?max(settle,ease(t)):settle;
   }
  }
  // When settling on two feet, hand the knees back to the live pose
  // before the transfer expires. This lets a low-speed check bend both
  // knees progressively even though its requested glide was rejected.
  const check=w&&!g.foot&&g.shortage?.at===m.start?(g.now-m.start)/m.duration:0;
  if(check)w*=1-ease(check);
  if(w&&g.choreo){
   // Match a travelling phrase at both ends. Joined phrases never
   // return to the resting glide at an internal beat.
   const c=g.choreo;
   const rise=c.before?1:ease((g.now-c.start)/20);
   const fall=c.after||c.endHold?1:ease((c.start+c.duration-g.now)/20);
   w*=1-rise*fall;
  }
  // Blend out of a recovering lunge, then keep the actual knee depth
  // as the starting height of an immediate one-foot retry.
  if(state.spinDip)w=ease((g.now-g.shortage.at)/5);
  if(w){
   const start=from?.stride??neutral;
   // Retain the exit of a step or a spin on the first sample. The starting
   // skeleton is already blended at a partial weight, so leave it intact.
   if(from&&from.strideWeight!==1){
    w*=from.key==='doubleglide'?ease(g.now-prev.now):ease(t/.56);
   }
   const facing=g.back?-1:1;
   const hips=Y((state.angle-(g.back?PI:0))/radians).multiply(b.Hips.quaternion);
   const end=state.spinDip?{...neutral,height:neutral.height-72*state.spinDip}:glide(g,b,unit,hips);
   const pose=m&&from?transfer(g,prev,start,end,t):end;
   const local=([x,...rest])=>[x-pose.shift,...rest];
   const q=legs(b,unit,pose.height,local(pose.L),local(pose.R),hips);
   for(const k of chain)b[k].quaternion.slerp(q[k],w);
   state.pin*=1-w;
   if(state.pivotStart)state.pivotFade*=1-w;
   if(state.cushion)state.cushion*=1-w;
   offset=mix(offset,facing*pose.shift*unit/(1000*METRES),w);
   state.stride=pose;
   state.strideWeight=w;
  }
  // Keep the returning skate clear until it is under the hip.
  if(check)state.cushion=max(state.cushion??0,36*sin(PI*check));
  // In a slow blend the free runner can graze the ice, especially on
  // an inside edge. Only cushion the middle of the blend. An early Pose
  // release follows its own clock before the travelling stride resumes.
  if(g.foot&&!m&&!g.spin&&!g.twizzle&&g.pose==='neutral'&&(g.choreo||prev?.choreo?.manual)){
   const blend=prev?.choreo?.manual&&from?t:w;
   const slow=ease(((g.edge==='Inside'?26:14)-g.speed)/8);
   if(slow&&blend>0&&blend<1)state.cushion=max(state.cushion??0,32*4*blend*(1-blend)*slow);
  }
  if(offset)state.weightShift=offset;
 };
}
