import { Quaternion,Vector3 } from 'three';
import { backflip } from '../backflip.mjs';
import { heightAt } from '../physics.mjs';
import { METRES } from './model.mjs';
import { floorContact } from './rig-poses.mjs';
import { groundPose } from './move-bindings.mjs';
import { setQuats } from './poses.mjs';

const tau=2*Math.PI;
const lateral=new Vector3(1,0,0);
const ease=t=>t<=0?0:t>=1?1:t*t*(3-2*t);
const mix=(a,b,t)=>a+(b-a)*t;

// Use the combined mass of the articulated links for the ballistic arc.
// Otherwise the long legs would orbit a fixed waist, and simply bringing
// the knees up would appear to accelerate the whole body in mid-flight.
const mass=[
 ['Hips',.27],['Chest',.23],['Head',.12],
 ...['.L','.R'].flatMap(s=>[
  ['Shin'+s,.085],['Foot'+s,.055],['Forearm'+s,.03],['Hand'+s,.02]
 ])
];

export function createBackflip({b,unit,bank,profile,target,blendTo}){
 const somersault=new Quaternion();
 let launch,touch;
 function centre(contact=false){
  b.Root.updateWorldMatrix(true,true);
  const p=new Vector3();
  for(const [name,weight] of mass){
   const m=b[name].matrixWorld.elements;
   p.x+=weight*m[12];p.y+=weight*m[13];p.z+=weight*m[14];
  }
  if(contact)p.y-=floorContact(b,unit);
  return p;
 }

 // Angles are in the skater's local sagittal plane. Positive knee
 // flexion closes each shin towards its own thigh, clear of the head.
 function shape(load,drive,tuck,swing=drive){
  setQuats(b,bank.rest);
  const bend=.45*load-.12*drive+.58*tuck;
  b.Spine.rotation.x=.53*bend;
  b.Chest.rotation.x=.47*bend;
  b.Neck.rotation.x=-.26*load+.16*tuck;
  b.Head.rotation.x=-.12*load+.09*tuck;
  for(const side of ['.L','.R']){
   const sign=side==='.L'?1:-1;
   const knee=.16+1.30*load+2.12*tuck;
   b['Thigh'+side].rotation.set(-.5*knee-1.08*tuck,0,.068*sign*tuck);
   b['Shin'+side].rotation.x=knee;
   b['Foot'+side].rotation.set(-.5*knee+.23*drive+1.32*tuck,-.13*sign,0);
   b['UpperArm'+side].rotation.set(.62*load-2.67*swing-1.91*tuck,0,sign*(.15+.19*swing+.17*tuck));
   b['Forearm'+side].rotation.set(-.21+1.42*tuck,0,-sign*(.12+.31*tuck));
  }
 }

 // A checked takeoff stays on the same moving backward glide. Flex the
 // knees under the body and keep the shoulder glance throughout, including
 // the last tick when the simulation releases both blades.
 function check(g,a,state,from,coast){
  const u=(g.now-a.start)/a.duration;
  const dip=Math.sin(Math.PI*u)**2;
  target(g,state.key);
  if(from){
   const hold=1-ease(u);
   blendTo(from.q,hold);
   const delta=from.angle-(from.check??0)-Math.PI;
   state.angle+=Math.atan2(Math.sin(delta),Math.cos(delta))*hold;
   state.pivotStart=from.position;state.pivotFade=hold;
   state.support=from.support;
  }
  const bend=.435*dip;
  for(const side of ['.L','.R']){
   b['Thigh'+side].rotateX(-bend);
   b['Shin'+side].rotateX(2*bend);
   b['Foot'+side].rotateX(-bend);
   // Let the fingertips pass outside the closing free knee.
   b['UpperArm'+side].rotation.x+=.78*dip;
   b['UpperArm'+side].rotateZ((side==='.L'?1:-1)*.22*dip);
   b['Forearm'+side].rotateX(-.1*dip);
  }
  b.Spine.rotateX(.2*dip);
  b.Chest.rotateX(.14*dip);
  b.Neck.rotateX(-.19*dip);
  b.Head.rotateX(-.11*dip);
  if(coast){
   state.angle+=coast.offset;
   state.check=coast.offset;
   state.spin=coast.velocity;
  }
  state.kind=a.kind;
  return state;
 }

 return function sample(g,a,from,coast){
  const state={key:'doubleglide',angle:Math.PI,kind:'takeoff',support:null,pin:0,spin:0};
  if(a.kind==='abortFlip')return check(g,a,state,from,coast);
  if(g.now<=a.lift){
   const phase=(g.now-a.start)/(a.lift-a.start);
   const drive=ease((phase-.52)/.48);
   // Begin the arm swing during the dip without advancing the leg drive.
   shape(1-drive,drive,0,ease((phase-.27)/.73));
   const hand=1-ease(phase/.60);
   if(hand&&from){
    blendTo(from.q,hand);
    state.angle+=Math.atan2(Math.sin(from.angle-Math.PI),Math.cos(from.angle-Math.PI))*hand;
    state.pivotStart=from.position;state.pivotFade=hand;
    state.support=from.support;
   }
   return state;
  }

  const t=g.now-a.lift,n=a.jump.frames;
  const exit=profile.touchland;
  if(t<n){
   // An arbitrary seek into the flight must agree with continuous playback.
   if(!launch){
    shape(0,1,0);launch=centre(true);
    setQuats(b,exit.q);touch=centre(true);
   }
   const f=t/n;
   const tuck=ease((f-.055)/.34)*(1-ease((f-.605)/.34));
   const spread=ease((f-.62)/.38);
   shape(0,(1-tuck)*(1-spread),tuck);
   blendTo(exit.q,spread);
   // A tighter silhouette has a smaller moment of inertia. The smooth
   // speed profile integrates to exactly one reverse somersault.
   const pitch=.48*Math.sin(tau*f)-tau*f;
   b.Hips.quaternion.premultiply(somersault.setFromAxisAngle(lateral,pitch));
   const offset=centre().negate();
   offset.x+=mix(launch.x,touch.x,f);
   offset.z+=mix(launch.z,touch.z,f);
   state.altitude=(mix(launch.y,touch.y,f)+offset.y)/unit+heightAt(a.jump,t)/(100*METRES);
   state.approach=offset.setY(0);
   state.kind='backflip';state.airborne=true;
   return state;
  }

  // Extend over the landing blade first. The chest and arms open as the
  // knee absorbs the impact, resolving into the same moving edge as skating.
  const v=(t-n)/backflip.recovery,drop=.39;
  state.key=groundPose(g);state.kind='land';state.support=a.trick.exitFoot;
  if(v<drop){
   setQuats(b,exit.q);
   blendTo(profile.absorbland.q,ease(v/drop));
  }else{
   const u=ease((v-drop)/(1-drop));
   target(g,state.key);blendTo(profile.absorbland.q,1-u);
   state.pin=.26*u;
  }
  return state;
 };
}
