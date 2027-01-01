import {steps as stepBalance} from './generated/balance.mjs';
// Renderer-side controller for the articulated skater. Input, transitions and
// replays use simulation ticks throughout. No animation owns the game clock.
import {liftTick,touchTick} from './spin-flight.mjs';
import {spinFamily} from './spins.mjs';
import {backflip} from './backflip.mjs';
import {spinMotion,spinCheck,residual,sitChangeTicks} from './rig/continuity.mjs';
import {Quaternion} from 'three';
import {Y,Z} from './rig/axes.mjs';
import {heldPose} from './phrases.mjs';
import {SHORTAGE_TICKS} from './game.mjs';
import {glideArms,checkAttempt} from './gestures.mjs';
import {HairPhysics} from './rig/physics.mjs';
import {updateSkirt} from './rig/skirt.mjs';
import {METRES} from './rig/model.mjs';
import {groundPose,armMask} from './rig/move-bindings.mjs';
import {applyClearance,quats,setQuats} from './rig/poses.mjs';
import {createFootwork,stepRecovery} from './rig/footwork.mjs';
import {skatingStrides} from './rig/strides.mjs';
import {updateLegs} from './rig/ice-contact.mjs';
import {twizzleRocker} from './rig/steps.mjs';
import {applyIllusion} from './rig/illusion.mjs';
import {cacheKeys,launchProfiles,base} from './rig/rig-poses.mjs';
import {createPassage} from './rig/passage.mjs';
import {createFlight} from './rig/flight.mjs';
import {createFinale} from './rig/finale.mjs';
import {placeSkater} from './rig/support.mjs';
import {TAU,mix,sat,ease,shortest,vec,sideKey,sideSign,upperArmChain} from './rig/motion.mjs';

const {PI,cos,sin,min,max,abs}=Math;
const faced=g=>g.back?PI:0;

// Enter a twizzle from the travelling edge with continuous yaw velocity.
// The 8-tick ramp leaves exactly four ticks of visual follow-through,
// recovered as the skater checks the exit. Counting stays on the input clock.
const rollIn=8;
const twizzlePhase=g=>sat((g.now-g.twizzle.start)/rollIn);
const spinsPerSecond=g=>g.spin?spinMotion(g.spin,g.now).speed:g.twizzle?60/stepBalance.twizzle.ticksPerTurn*ease(twizzlePhase(g)):0;
const yawOf=g=>{
 if(g.spin)return faced(g)+spinMotion(g.spin,g.now).angle;
 const yaw=faced(g)+TAU*(g.twizzle?.turns??0);
 if(!g.twizzle)return yaw;
 const u=twizzlePhase(g);
 return yaw-g.twizzle.sign*(TAU/stepBalance.twizzle.ticksPerTurn)*rollIn*(u-u*u*u*(1-u*.5));
};

const keys=new WeakMap();
const exits=new WeakMap();

function shift(g){
 if(g.spin||g.twizzle)return 0;
 if(g.pose?.startsWith('eagle'))return PI/2;
 if(g.pose?.startsWith('bauer'))return g.pose.endsWith('L')?-1.25:1.25;
 return 0;
}

// Closing a bracket, settling on a spin edge and pulling into a jump use
// different time scales. Reach distant holds via the matching preparation.
const spiralRise=25;
// Input and blade contact share the 7/21-tick takeoff and landing.
// The standing and camel entries take six more ticks to bend the knee.
const absorbTicks=6,riseTicks=15;
const apexTick=(liftTick+touchTick)/2;
const hopScale=4.905*((touchTick-liftTick)/60)**2/METRES;
const sitTransfer=(prev,g)=>g.spin&&prev.spin&&spinFamily(prev.pose)==='sit'&&spinFamily(g.pose)==='sit';
// Additional flexion of the unloaded knee, in radians. A forward
// extension must fold earlier than a tuck to keep the toe off the ice.
const kneeFold={low:.47,lowback:.47,broken:.63,sitbehind:.15,pancake:.09};
const longestTransition=45;
const variationTicks={scratch:22,sitbehind:26,attitude:26,sidecamel:23,layover:37,charlotte:33};
function transitionTime(prev,g){
 if(!prev)return 0;
 if(prev.checkedTakeoff)return prev.transferTicks;
 // A spread eagle or Bauer opens the feet almost 180° apart. Let
 // those legs finish closing on the next edge after the input unlocks.
 // An earlier command still interrupts at the exact pose on that tick.
 if((prev.transferTicks===10||prev.transferTicks===12)&&
   /^(bauer|eagle|lunge)/.test(prev.pose))return 19;
 if(prev.pose==='charlotte'&&prev.transferTicks)return 42;
 if(g.motion)return g.motion.duration;
 // A completed ten- or twelve-tick transfer must never resume as a
 // generic fifteen-tick pose blend the instant Game clears the motion.
 if(prev.transferTicks)return prev.transferTicks;
 if(g.spin&&g.spin.start!==prev.spin?.start)return g.spin.flying?19:g.pose==='lowback'?28:g.pose==='low'?21:14;
 if(g.twizzle)return 15;
 if(prev.twizzle)return 17;
 if(g.foot!==prev.foot&&sitTransfer(prev,g))return sitChangeTicks;
 if(g.spin&&prev.foot!==g.foot){
  // A high free leg and a rolled-over chest must unwind before the
  // two-blade pivot, including a change out of a side or layover spin.
  const long=['camel','catch','Y','I','biellmann','side','sidecamel','layover','attitude','yuna','donut'];
  return long.includes(prev.pose)||long.includes(g.pose)?29:20;
 }
 // Swing a long extension through the free knee, instead of striking
 // the ice halfway through a camel-to-sit transfer.
 if(g.spin&&((prev.pose==='camel'&&g.pose==='low')||(prev.pose==='low'&&g.pose==='camel')))return 25;
 if(prev.spin&&!g.spin)return 29;
 if(prev.choreo?.manual&&g.pose==='neutral'&&prev.foot===g.foot)return heldPose.releaseTicks;
 if(prev.pose===g.pose&&prev.foot===g.foot)return 10;
 if(g.pose==='pancake'&&!g.spin&&prev.pose!=='pancake')return 25;
 if(g.pose==='yuna')return longestTransition;
 if(prev.pose==='charlotte')return g.pose==='camel'?33:42;
 if(variationTicks[g.pose])return variationTicks[g.pose];
 if(g.spin&&variationTicks[prev.pose])return variationTicks[prev.pose];
 if(g.spin&&prev.pose==='yuna')return 28;
 if(!g.spin&&!prev.spin){
  if(['side','camel'].includes(g.pose))return spiralRise;
  if(['side','Y','camel','catch','hydro'].includes(prev.pose)&&g.pose==='neutral')return 24;
 }
 if(!g.spin&&g.pose==='lowback'&&g.foot)return 28;
 if(g.pose==='hydro')return 22;
 if(g.pose==='I'||g.pose==='biellmann')return 22;
 if(g.pose==='catch'&&prev.pose==='camel')return g.spin?18:20;
 if(g.pose==='catch'||g.pose==='Y'||g.pose==='hair')return 12;
 return 15;
}

function movingHandOnly(a,g){
 // A refused hold can enter and leave a pose on the same tick. Even
 // when its name is unchanged the new posture must carry the old check.
 if(!a||a.transferTicks||a.finishWeight>0||a.poseAt!==g.poseAt)return false;
 const sameMotion=a.motion===g.motion||
  (!g.motion&&a.motion&&g.now>=a.motion.start+a.motion.duration);
 // Authored phrases fade in as a layer. They must not reclassify the
 // last wrist release as a change of support when a gap begins.
 const sameLine=a.choreo===g.choreo||(!a.choreo?.manual&&!g.choreo?.manual);
 return sameMotion&&sameLine&&a.pose===g.pose&&a.foot===g.foot&&groundPose(a)===groundPose(g)&&a.back===g.back&&
  a.edge===g.edge&&a.spin?.start===g.spin?.start&&a.spin?.hop===g.spin?.hop&&a.twizzle?.start===g.twizzle?.start;
}

// A released arm may still be overhead when the next input arrives.
// The same clock must continue across the end of a landing recovery.
function handTime(mark,g){
 return [mark.arms,g.arms].some(a=>a.L==='raise'||a.R==='raise')?15:12;
}

// Bank quaternions are immutable. One read-only bank is enough for all
// players with this bind pose, including the offscreen video renderer.
let commonBank;
export function createPerformance(model,{hair=true}={}){
 const {bones:b}=model;
 const unit=b.Head.position.length()/45;
 const bank=commonBank??=cacheKeys(b),profile=launchProfiles(bank);
 const solver=hair&&(b['Tail0.L']||b['Tail0.C'])?new HairPhysics(b,unit):null;
 const expression=(model.parts||[]).filter(p=>p.morphTargetInfluences?.length);
 const joints=Object.keys(bank.glide);
 const arms=joints.filter(k=>upperArmChain.test(k));
 const right=arms.filter(k=>k.endsWith('.R')),left=arms.filter(k=>k.endsWith('.L'));
 const carryJoints=arms.filter(k=>/^(Shoulder|UpperArm|Forearm|Hand)/.test(k)).concat('Spine','Chest','UpperChest');
 const rotationStep=new Quaternion();
 // Scratch poses belong to this renderer only. Nested mark solves finish
 // before interpolation. Only snapshots retained across ticks are cloned.
 const work=Object.fromEntries(joints.map(k=>[k,new Quaternion()]));
 function current(){
  for(const k of joints)work[k].copy(b[k].quaternion);
  return work;
 }
 const stance=joints.filter(k=>k==='Hips'||/^(Foot|Shin|Thigh)/.test(k));
 const legBones=Object.fromEntries(['L','R'].map(f=>[f,stance.filter(k=>k.endsWith('.'+f))]));
 let previous=null,lastTick=-Infinity;

 function blendTo(q,t,selection=joints){
  if(t<=0)return;
  for(const k of selection)b[k].quaternion.slerp(q[k],t);
 }
 function pair(A,B,u,a,c){
  for(const k of joints)b[k].quaternion.slerpQuaternions(A[k],B[k],u);
  if(a&&c&&a!==c)applyClearance(b,{a,b:c,mix:u});
 }
 function applyArms(g){
  const mask=armMask(g);
  if(mask.L)blendTo(bank[mask.L],1,left);
  if(mask.R)blendTo(bank[mask.R],1,right);
 }
 function sampleMark(history,i){
  const state=history[i];
  if(!state)return null;
  let sample=keys.get(state);
  if(!sample){
   sample=solve(state,history,i-1);
   sample.q=quats(b);
   keys.set(state,sample);
   // Reconstruct the preceding wrist velocity from the input mark,
   // never from the previous rendered frame. Recover the final tick of
   // the stroke even when the input buffer has already replaced it.
   const run=state.stepRun,age=state.now-run?.start;
   const step=run?.duration&&age>=run.duration&&age<run.duration+stepRecovery&&
    state.poseAt<=run.start&&state.strokeEnd<=run.start;
   const movingLine=state.choreo?.manual&&state.now>=state.choreo.start+1;
   const movingStroke=state.transferTicks&&i&&(step||state.transferTicks===18&&state.now-state.strokeEnd<48);
   if((movingLine||movingStroke)&&!state.spin&&!state.twizzle&&state.pose==='neutral'){
    const before={...state,now:state.now-1};
    // A new input can sit on the precise tick that cleared the turn.
    // Reconstruct that last interval, including its true transfer kind.
    if(step&&age-1<run.duration)before.motion=transferOf(run);
    solve(before,history,i-1);
    sample.motion=carryJoints.map(k=>b[k].quaternion.clone().invert().multiply(sample.q[k]));
   }
  }
  return sample;
 }

 const {recoverLine,choreograph}=createPassage({b,bank,arms,current,blendTo,pair});
 const footwork=createFootwork({b,unit,bank,arms,stance,blendTo});
 const stride=skatingStrides(b,unit);

 function target(g,key,prev,state){
  if(g.pose==='illusion'&&g.spin){
   const phase=(g.now-g.poseAt)/96;
   applyIllusion(b,bank,key,phase);
  }else setQuats(b,bank[key]);
  if(g.title){
   const u=g.now/67;
   b.Chest.rotateY(.055*sin(u));
   b.Head.rotateY(.11*sin(u*.77));b.Head.rotateX(.036*cos(u));
   b['UpperArm.L'].rotateZ(.045*cos(u));b['UpperArm.R'].rotateZ(.056*sin(u));
   b['Thigh.'+(g.foot==='L'?'R':'L')].rotateX(.046*cos(.9*u));
   return;
  }
  if(!g.spin&&!g.twizzle&&g.pose==='neutral'){
   const f=g.now/45;
   const edged=g.foot&&g.edge!=='Flat',inside=g.edge==='Inside';
   if(edged)blendTo(bank[sideKey('glide',g.foot)],.46+.064*sin(f));
   // Release the trailing blade diagonally on a push. A new stroke can
   // reuse that extension, while a pause lets it lengthen into an edge.
   const carry=g.motion?.kind==='stroke'?1:1-ease((g.now-(g.strokeEnd??-Infinity))/43);
   const drive=g.foot?carry*(.78+.20*sat(g.speed/90)):0;
   if(drive){
    blendTo(bank[sideKey(g.back?'reverseStride':'stride',g.foot)],drive*(inside?.60:.82));
    b.Chest.rotateY(carry*.127*sin(f*.96));
    b.Spine.rotateZ(-drive*sideSign(g.foot)*.037);
   }
   if(edged){
    // Let the hip settle into the edge as the push runs out. A full
    // lean during the push would swing the shoulders at each exchange.
    const load=ease(g.speed/90)*(1-.6*drive);
    b.Hips.quaternion.premultiply(Z((inside?5:-4)*sideSign(g.foot)*load));
    // The inside lean lowers the free skate, especially on a backward push.
    if(inside){
     const free=g.foot==='L'?'R':'L';
     b['Thigh.'+free].rotateZ(sideSign(free)*.13*load);
    }
   }
   b.Spine.rotateX(.015*sin(f));b.Head.rotateY(.04*sin(.69*f));
   if(g.back){
    // Check over the same shoulder on both edges. Split the glance
    // through the torso and neck so a stroke doesn't whip the head.
    const gaze=b.Head.getWorldDirection(vec());
    const offset=.445+.033*sin(.69*f)-Math.atan2(gaze.x,gaze.z);
    b.Chest.rotateY(.28*offset);
    b.Neck.rotateY(.39*offset);
    b.Head.rotateY(.33*offset);
   }
   glideArms(b,g,drive);
  }
  // At zero phrase weight the moving exit of the previous step must
  // still be visible. Do not reset to ordinary glide at a gap marker.
  footwork.line(g,prev,state);
  if(g.choreo&&!g.spin&&!g.twizzle&&g.pose==='neutral')choreograph(g);
  applyArms(g);
  if(g.shortage&&!(prev?.transferTicks&&prev.now>g.shortage.at))checkAttempt(b,g,SHORTAGE_TICKS,state);
 }

 function bridge(path,from,key,t){
  const seq=[from.key,...path,key];
  const i=min(seq.length-2,Math.floor(t*(seq.length-1)));
  const a=seq[i],c=seq[i+1];
  const u=ease(t*(seq.length-1)-i);
  const A=i===0?from.q:bank[a];
  const B=i===seq.length-2?current():bank[c];
  pair(A,B,u,a,c);
 }

 // A spherical quadratic curve carries velocity through a waypoint,
 // e.g. a side camel or the reaching arm during a toe-assisted jump.
 function rollThrough(from,control,t,selection=joints,destination=null){
  for(const k of selection){
   const q=b[k].quaternion;
   if(destination)q.copy(destination[k]);
   rotationStep.slerpQuaternions(from[k],control[k],t);
   q.slerp(control[k],1-t).slerp(rotationStep,1-t);
  }
 }

 // A folded pancake can be more than half a turn from a trailing
 // blade. Carry the free leg underneath the skater on entry and exit
 // so a moving edge never flips the thigh's interpolation direction.
 function blendStance(g,from,phase){
  const fold=g.foot&&!g.spin&&(base(from.key)==='pancake'||g.pose==='pancake');
  // A forced release folds into the refusal gesture. Unwind the
  // shoulder through a spiral before it reaches that check. An
  // intentional blade transfer already has its own shorter arm path.
  const release=!g.motion&&g.foot&&!g.spin&&!g.twizzle&&g.pose==='neutral'&&
   g.shortage?.at===g.poseAt&&from.key.startsWith('catch');
  const fan=g.foot&&!g.spin&&g.pose==='side'&&base(from.key)==='hydro';
  const dest=(fold||release||fan)&&current();
  blendTo(from.q,1-phase);
  if(fold)rollThrough(from.q,bank[sideKey('spin',g.foot)],phase,legBones[g.foot==='L'?'R':'L'],dest);
  if(release)rollThrough(from.q,bank[sideKey('arabesque',g.foot)],phase,arms,dest);
  if(fan){
   // Carry the trailing skate up behind the hip. The direct arc cuts
   // through the ice and snaps the knee straight near the support leg.
   const free=g.foot==='L'?'R':'L';
   rollThrough(from.q,bank[sideKey('biellmann',g.foot)],phase,legBones[free],dest);
   b['Thigh.'+free].rotateZ(sideSign(free)*.32*4*phase*(1-phase));
  }
 }

 function swapSitLegs(g,state,from,prev,t,phase){
  // Fold the incoming skate, transfer weight, then extend the old
  // support leg. The upper body and any arm hold span both halves.
  const dest=current(),near=t<.5?from.q:dest;
  blendTo(from.q,1-phase);
  const close=ease(2*min(t,1-t));
  for(const k of stance)b[k].quaternion.slerpQuaternions(near[k],bank.sitChange[k],close);
  const free=t<.5?g.foot:from.support;
  const pose=t<.5?prev.pose:g.pose;
  const sweep=4*close*(1-close),fold=(kneeFold[pose]??0)*sweep;
  b['Thigh.'+free].rotateX(-.68*fold);
  b['Shin.'+free].rotateX(fold);
  b['Foot.'+free].rotateX(-.32*fold);
  if(prev.pose==='low'&&g.pose==='low'){
   // Sweep only the unloaded knee out around the skating leg. Keep
   // the blades parallel at contact and leave directed arms untouched.
   b['Thigh.'+free].rotateZ(.23*sideSign(free)*sweep);
   if(g.arms.L==='free'&&g.arms.R==='free')blendTo(bank.sitChange,sin(PI*t)**2,arms);
  }
  // A turned-out knee sweeps under the elbow. Give a simultaneous
  // change of variation a little more room to pass a folded arm.
  const lift=(pose==='broken'?.5:0)+(prev.pose===g.pose?0:.22);
  if(lift)b['UpperArm.'+free].rotateZ(sideSign(free)*lift*sweep);
  state.support=t<.5?from.support:g.foot;
  state.pin=mix(from.pin,state.pin,phase);
  // Centre the pivot between the two blades at the exchange, without
  // pulling the skater back to the hips at the halfway point.
  state.otherBladeWeight=ease((min(t,1-t)-.38)/.24);
 }

 function transferOf(run){
  const kind=run.toBack!==run.fromBack?'turn':run.kind==='curve'?'set':run.kind;
  return {...run,kind};
 }
 function travel(g,state,from,t,prev){
  // Recover the recorded transfer when the free leg is still returning
  // from a vertical split after Game has released the original command.
  const run=g.stepRun?.start===prev.now?g.stepRun:null;
  const m=g.motion??(run?.fromFoot?transferOf(run):prev.pose==='charlotte'?{
   kind:prev.back!==g.back?'turn':'set',
   fromFoot:prev.foot,toFoot:g.foot,fromBack:prev.back,fromEdge:prev.edge,toEdge:g.edge,
   reverse:g.stepRun?.kind==='reverse'
  }:{kind:'set',fromFoot:from.support,toFoot:g.foot});
  const turn=m.kind==='turn';
  const swap=m.fromFoot&&m.toFoot&&m.fromFoot!==m.toFoot;
  // Curve steps and regular pushes both lower the raised leg before
  // transferring weight. Use that same path past the input unlock.
  const stroke=m.kind==='stroke'||(m.kind==='set'&&swap&&
   (prev.pose==='charlotte'||m.stepKey==='curve'||m.stepKey==='reverseCurve'));
  const step=m.kind==='step';
  const curved=turn||step||stroke;
  const long=/^(hydro|arabesque|charlotte|catch|fan|ispin|yspin|ycross|yboth)/.test(base(from.key));
  let exchange=.5;
  if(g.motion)state.kind=m.kind;
  if(turn||step){
   const dest=current(),phase=ease(t),accent=sin(PI*t)**2;
   pair(from.q,dest,phase,from.key,state.key);
   if(!footwork.pivot(m,t,from,dest,long)){
    blendTo(bank.rest,.51*accent,stance);
   }
   const start=m.fromBack?PI:0;
   const arc=turn?(m.turnSign||1)*PI:0;
   // Lower the peak angular speed of the head by letting the shoulders
   // lead the first arc and trail the blade on the returning arc.
   const ramp=.26,d=min(t,1-t);
   const half=(d<ramp?d*d/(2*ramp):d-ramp/2)/(1-ramp);
   state.angle=start+arc*(t<.5?half:1-half)+shortest(from.angle-start)*(1-phase);
  }else if(stroke){
   // A real weight change closes the old free leg before the pushing
   // blade releases. A direct mirror cross-fade would lift both skates.
   const dip=sin(PI*t),dest=current();
   exchange=long?.62:.5;
   const sign=sideSign(m.toFoot),drive=sat(g.speed/92);
   pair(from.q,dest,ease(t),from.key,state.key);
   // The fingertips follow the shoulder through the centre. A slight
   // trailing elbow lets alternating pushes share a continuous arm line.
   const sweep=ease(t-.043*dip),lag=ease(t-.087*dip);
   for(const k of arms)b[k].quaternion.slerpQuaternions(from.q[k],dest[k],k.startsWith('UpperArm')?sweep:lag);
   b.Chest.rotateY(-sign*.044*dip*dip);
   b.Head.rotateY(sign*.026*dip*dip);
   const q=t<exchange?from.q:dest;
   const weight=ease(t<exchange?t/exchange:(1-t)/(1-exchange));
   for(const k of stance)b[k].quaternion.slerpQuaternions(q[k],bank.doubleglide[k],weight);
   const flex=dip*dip*(.36+.12*drive);
   b.Spine.rotateX(.104*dip*dip);
   b.Neck.rotateX(-.068*dip*dip);
   for(const leg of ['.L','.R']){
    b['Thigh'+leg].rotateX(-flex*.5);b['Shin'+leg].rotateX(flex);b['Foot'+leg].rotateX(-flex*.5);
   }
   const free=t<exchange?m.toFoot:m.fromFoot;
   const lift=4*weight*(1-weight);
   const bend=(t<exchange?.194:.12)*lift;
   b['Thigh.'+free].rotateX(-.52*bend);
   b['Shin.'+free].rotateX(bend);
   b['Foot.'+free].rotateX(-.6*bend);
   b['Thigh.'+free].rotateZ((m.fromBack?.021:.04)*sideSign(free)*lift);
   state.angle+=.039*sign*dip*dip+shortest(from.angle-state.angle)*(1-ease(t));
  }else{
   blendStance(g,from,ease(t));
   // The banked boot is wider than its runner. Fold the unloaded
   // knee early enough to clear the rim of the sole as the ankle rolls.
   if(prev.pose==='hydro')state.cushion=100*sin(PI*t)**2;
   state.angle+=shortest(from.angle-state.angle)*(1-ease(t));
  }
  const transfer=curved?ease((t-exchange+.21)/.42):ease(t);
  if(m.kind==='set'&&(!m.fromFoot||!m.toFoot)){
   // Keep the loaded skate on the ice through the whole recovery. The
   // free leg folds until it touches, with no midpoint pivot exchange.
   state.support=t>0?from.support||state.support:from.support;
   // A recovering two-foot pose can still rest on the other skate.
   // Transfer the load progressively instead of snapping that knee up.
   if(!from.support&&m.toFoot&&from.cushion>0)state.edgeLoad=transfer;
   // Anticipate contact on a long extension. Feeding the two-link IK
   // solver only after penetration would hinge the straight knee at once.
   state.cushion=sin(PI*t)**2*(state.key==='doubleglide'||from.key==='doubleglide'?16:48);
   // A forward rocker can leave the skate ahead of the hips. Fold
   // the free knee early and clear the ice until the lunge opens.
   if(from.rockerReach&&g.pose==='lunge'+from.support){
    const swing=sin(PI*t);
    footwork.gather(from.support==='L'?'R':'L',from.rockerReach*swing*swing);
    state.cushion+=150*from.rockerReach*swing;
   }
  }else if(transfer<.5)state.support=from.support;
  if(swap){
   // Release the anchor rather than changing it discontinuously as
   // the two skates pass one another.
   state.pivotStart=from.position;
   state.pivotFade=1-ease(t/.41);
   state.pin*=ease((t-exchange)/(1-exchange));
  }else{
   state.pin=mix(from.pin,state.pin,transfer);
   if(turn&&m.fromFoot&&!long)state.pin+=(1-state.pin)*sin(PI*t)**2;
  }
 }


 // A hop within an established spin preserves the current figure.
 function hop(g,state){
  const t=g.now-g.spin.hop;
  state.hopStart=g.spin.hop;
  const u=sat((t-liftTick)/(touchTick-liftTick));
  const dip=t<liftTick?.38*sin(PI*t/liftTick)**2:t>touchTick?.11*sin(PI*(t-touchTick)/3)**2:0;
  const leg='.'+state.support;
  if(dip&&state.support){
   b['Thigh'+leg].rotateX(-.52*dip);
   b['Shin'+leg].rotateX(dip);
   b['Foot'+leg].rotateX(-.48*dip);
  }
  if(u>0&&u<1)state.hopRise=hopScale*u*(1-u);
 }

 // Preserve the entry blade and silhouette through first contact, even
 // if another pose or foot is requested in the air. The target will be
 // reached from the loaded landing pose using the usual spin transfers.
 function flying(g,state,entry,history,index){
  const {foot,take,sit,t}=entry;
  const launch=profile['launch'+take],touch=profile['touch'+take];
  const source=t<liftTick||sit&&t<apexTick?sampleMark(history,index):null;
  state.support=foot;
  if(t<liftTick){
   // The sitting approach is already compressed. Otherwise load the
   // skating leg while the shoulders and free leg continue to wind up.
   const u=t/liftTick;
   pair(source.q,launch.q,ease(u));
   if(!sit){
    const load=profile['load'+take];
    const press=sin(PI*u)**2;
    blendTo(load.q,.18*press);
    blendTo(load.q,.78*press,legBones[foot]);
   }
   state.angle+=shortest(source.angle-faced(g))*(1-ease(u));
   state.pin=mix(source.pin,1,ease(u));
   if(source.weightShift)state.weightShift=source.weightShift*(1-ease(u));
  }else if(t<touchTick){
   const u=(t-liftTick)/(touchTick-liftTick);
   pair(launch.q,touch.q,ease(u));
   blendTo(profile['vault'+take],sin(PI*u)**2);
   state.altitude=mix(launch.y,touch.y,u)+hopScale*u*(1-u);
   state.airborne=t>liftTick;state.kind='hop';
   // The axis follows the two contact points, never an airborne boot.
   state.approach=launch.axis.clone().lerp(touch.axis,ease(u)).multiplyScalar(-unit);
   state.pin=0;
  }else{
   const u=(t-touchTick)/absorbTicks;
   pair(touch.q,profile['absorb'+take].q,1-(1-u)**2);
  }
  if(sit&&t<apexTick){
   // Sweep the free knee continuously through release rather than
   // chopping its extension into two short movements at takeoff.
   const free=foot==='L'?'R':'L',leg='.'+free;
   const air=profile['vault'+take],u=ease(t/apexTick),lift=4*u*(1-u);
   for(const k of legBones[free])b[k].quaternion.slerpQuaternions(source.q[k],air[k],u);
   b['Shin'+leg].rotateX(.83*lift);
   b['Thigh'+leg].rotateX(-.44*lift).rotateZ(.19*sideSign(free)*lift);
   b['Foot'+leg].rotateX(-.39*lift);
  }
  return state;
 }

 // A new step or stroke can start before the check has come to rest.
 // Keep its yaw separate from the next move, so a seek or a new input
 // cannot stop the rotation half way through its outward arc.
 function checking(g,history,index){
  const exit=g.spinExit;
  if(g.spin||!exit||g.now-exit.at>100)return null;
  let curve=exits.get(exit);
  if(curve===undefined){
   let i=index;
   while(i>=0&&history[i].now>exit.at)i--;
   const mark=history[i];
   if(mark?.now!==exit.at||!mark.spin)return null;
   curve=spinCheck(sampleMark(history,i),mark.spin.sign);
   exits.set(exit,curve);
  }
  return curve?residual(curve,g.now-exit.at):null;
 }

 function skating(g,history,index){
  const key=groundPose(g);
  // Spins anchor one axis. During a travelling turn the stepping hip
  // and blade trace a rocker beneath steadier shoulders.
  const state={key,support:g.foot,angle:yawOf(g)+shift(g),kind:g.spin?'spin':g.twizzle?'twizzle':g.choreo?'choreo':'glide',
   spin:spinsPerSecond(g),pin:g.spin?1:g.twizzle?.43:g.foot?.26:0};
  // Opening an arm must not restart an already-running stroke or foot swap.
  const hand=history[index];
  const separate=movingHandOnly(hand,g);
  let prior=g,bodyIndex=index;
  while(bodyIndex>=0&&movingHandOnly(history[bodyIndex],prior)){
   prior=history[bodyIndex--];
  }
  let prev=history[bodyIndex],landing=null;
  const s=g.spin;
  if(s?.flying&&(s.hop==null||s.hop===s.start)&&prev?.now<=s.start+touchTick+absorbTicks&&
     g.now-s.start<touchTick+absorbTicks+longestTransition){
   const index=prev.now===s.start?bodyIndex:history.findLastIndex(m=>m.now===s.start);
   const start=history[index];
   if(start?.foot){
    const {foot,pose}=start,family=spinFamily(pose),sit=family==='sit';
    const take=sideKey(family==='upright'?'spin':family,foot);
    const ready=s.start+touchTick+(sit?0:absorbTicks);
    if(g.now<ready)return flying(g,state,{foot,take,sit,t:g.now-s.start},history,index);
    if(prev.now<=ready){
     // A sit continues directly into its deep flexion. Other entries
     // extend from a bent knee. No new Game marks or inputs are needed.
     prev={foot,pose,spin:s,back:g.back,now:ready};
     landing={key:take,support:foot,pin:1,angle:yawOf(prev),q:profile[(sit?'touch':'absorb')+take].q};
    }
   }
  }
  const duration=max(landing?riseTicks:0,transitionTime(prev,g)),age=g.now-prev?.now;
  const t=duration?sat(age/duration):1;
  if(g.pose==='charlotte')state.splitReach=ease(t);
  const check=checking(g,history,bodyIndex);
  // A push, check or edge change has separate clocks for its blade
  // and upper body. Keep the shoulders moving into the next command,
  // even if the game already cleared the transfer on the previous tick.
  let tail=0;
  if(prev&&!g.spin&&!g.twizzle&&g.pose==='neutral'&&g.foot){
   // Ordinary 18-tick pushes already share one arm trajectory. Carrying
   // the last shoulder tilt for another full step would fight that line.
   if(prev.transferTicks)tail=g.stepRun?.start===prev.now?5:prev.transferTicks===18?2:12;
   else if(prev.spin)tail=8;
  }
  // Preserve the wrist tangent across a key-up, including on two feet.
  if(prev?.choreo?.manual&&!prev.checkedTakeoff&&!g.spin&&!g.twizzle&&g.pose==='neutral')tail=5;
  const source=prev&&age<duration+tail?(landing??sampleMark(history,bodyIndex)):null;
  let from=t<1?source:null;
  // A catch requested during the rise of a spiral must meet the moving
  // ankle. Sample its original extension up to the current tick while
  // introducing the grasp, instead of freezing the leg on the keypress.
  if(from&&!g.spin&&!prev.spin&&!g.motion&&prev.now-prev.poseAt<spiralRise&&
     (g.pose==='Y'&&prev.pose==='side'||g.pose==='catch'&&prev.pose==='camel')){
   from=solve({...prev,now:g.now},history,bodyIndex-1);
   from.q=quats(b);
   // Anchor the reach at the grip input. The moving shoulder can pass
   // through a half-turn from its grip and reverse the interpolation arc.
   for(const k of arms)from.q[k]=source.q[k];
  }
  // A resampled spiral already includes the spin check for this tick.
  // Strip it here so the shared exit curve contributes exactly once.
  if(from&&!g.spin&&g.spinExit){
   const offset=prev.spin&&check&&prev.now===g.spinExit.at?from.angle-PI:from.check;
   if(offset)from={...from,angle:from.angle-offset};
  }
  const handAge=separate?(g.now-hand.now)/handTime(hand,g):1;
  const h=handAge<1&&(!landing||hand.now>prev.now)?sampleMark(history,index):null;
  target(g,key,prev,state);
  if(from){
   if(g.motion||(prev.transferTicks&&duration>prev.transferTicks))travel(g,state,from,t,prev);
   else{
    if(from.kind==='finish'&&!g.foot)state.support=from.support;
    const spinSwap=from.support&&g.foot&&from.support!==g.foot;
    // The sit entry can lift off just after the first twelve ticks.
    // Lower the vertical split early while keeping the full recovery.
    const splitSit=prev.pose==='charlotte'&&g.pose==='low'&&!g.spin&&g.foot===prev.foot;
    const phase=ease(splitSit?1-(1-t)**3:t);
    if(spinSwap&&sitTransfer(prev,g)){
     swapSitLegs(g,state,from,prev,t,phase);
    }else if(spinSwap){
     // Drop the free leg, transfer at the knees, then extend the other
     // leg. Blending two opposite camel silhouettes directly floats both.
     // A Y grip can arrive half a tick before the blades meet. Don't
     // restart the full closing phase and rush the subsequent extension.
     const pending=g.spin&&g.spin.start===prev.spin?.start&&prev.foot===g.foot&&from.exchangeAt>prev.now;
     // A spiral can start while the last push is almost at the pivot.
     // Do not spend another half-spiral waiting on two feet, then throw
     // the unloaded leg overhead in the short time left for a catch.
     const gathering=!g.spin&&prev.foot===g.foot&&(g.pose==='camel'||g.pose==='side');
     const pivot=pending?min(.5,(from.exchangeAt-prev.now)/duration):gathering?.28:.5;
     const u=t<pivot ? .5*t/pivot : .5+.5*(t-pivot)/(1-pivot);
     if(g.spin)state.exchangeAt=prev.now+pivot*duration;
     bridge(['doubleglide'],from,key,u);
     state.support=t<pivot?from.support:g.foot;
     state.pin=mix(from.pin,state.pin,phase)*(1-sin(PI*u)**2);
    }else{
     if(g.pose==='yuna')bridge([sideKey('sidecamel',g.foot),sideKey('layover',g.foot)],from,key,t);
     else if((g.pose==='layover'&&prev.pose==='camel')||(prev.pose==='layover'&&g.pose==='camel')){
      rollThrough(from.q,bank[sideKey('sidecamel',g.foot)],phase);
     }else if(prev.pose==='charlotte'&&g.pose==='neutral'){
      // Recover the free leg and chest together through a long arabesque.
      state.splitReach=(from.splitReach??0)*(1-phase);
      rollThrough(from.q,bank[sideKey('arabesque',g.foot)],phase);
     }else{
      blendStance(g,from,phase);
      applyClearance(b,{a:from.key,b:key,mix:phase});
      if(prev.choreo?.manual&&g.foot&&g.pose==='neutral'&&!g.spin&&!g.twizzle)recoverLine(prev,phase);
      // Clear the skating boot before extending into the exit edge. The
      // scratch foot must pass around the toe; the folded sit leg is
      // already behind the heel and can simply lift through the knee.
      if(prev.spin&&!g.spin&&(prev.pose==='scratch'||prev.pose==='sitbehind')){
       const free=g.foot==='L'?'.R':'.L',scratch=prev.pose==='scratch';
       const weight=sin(PI*t)**2*(scratch?1.9*(1-t):1);
       const lift=(scratch?.46:.16)*weight,fold=(scratch?.61:.34)*weight;
       b['Thigh'+free].rotateX(-lift);
       b['Shin'+free].rotateX(fold);
       b['Foot'+free].rotateX(lift-fold);
      }
     }
     state.pin=mix(from.pin,state.pin,phase);
    }
    // An exit or new pose can interrupt the brief two-blade pivot.
    if(from.otherBladeWeight&&age<5)state.otherBladeWeight=mix(from.otherBladeWeight,state.otherBladeWeight??0,ease(age/5));
    const retained=(g.spin&&g.spin.start===prev.spin?.start)||(g.twizzle&&g.twizzle.start===prev.twizzle?.start);
    const entering=(g.spin||g.twizzle)&&!retained;
    const ref=retained?yawOf(prev):entering?faced(g):state.angle;
    let delta=shortest(from.angle-ref);
    if(!check&&prev.spin&&!g.spin&&!g.twizzle){
     // Unwind a checked spin in its current direction. Keep a very small
     // correction close to the exit edge instead of adding a full turn.
     if(delta*prev.spin.sign>.48)delta-=TAU*prev.spin.sign;
     state.angle+=delta*(1-t)**1.42;
    }else state.angle+=delta*(1-phase);
   }
   // A new turn, push or pose can arrive partway through a twizzle
   // check. Carry the remaining yaw into that transition as well.
   const exit=prev.twizzle?prev.now:prev.stepRun?.exit;
   const remaining=exit==null?0:rollIn*1.5-(prev.now-exit);
   if(remaining>0&&!prev.motion&&!prev.spin&&!g.spin&&
      (prev.twizzle?prev.twizzle.start!==g.twizzle?.start:prev.pose==='neutral')){
    const check=shortest(from.angle-faced(prev));
    const window=min(duration,remaining),tail=1-sat(age/window);
    state.angle+=check*(tail**3-(1-ease(t)));
    // Match the same signed derivative when warming hair after a seek.
    state.spin-=3*check*tail*tail*60/(window*TAU*(g.twizzle?.sign??1));
   }
  }
  if(source&&tail&&age>0){
   const curve=ease(t);
   const delay=lag=>1-ease(age/(duration+lag))/curve;
   blendTo(source.q,delay(tail),arms);
   blendTo(source.q,delay(tail*.47),['Chest','UpperChest']);
   // The arm holding the skate trails the knee. Open it farther when
   // the incoming knee turns out across the tracing during a Choctaw.
   if(prev.pose==='catch'&&prev.foot&&prev.transferTicks){
    const free=prev.foot==='L'?'R':'L';
    const sweep=g.stepRun?.start===prev.now&&g.stepRun.stepKey==='choctaw'?15:3;
    const lift=sweep*sin(PI*age/(duration+tail))**2;
    if(prev.arms[free]==='grab')b['UpperArm.'+free].quaternion.premultiply(Z(sideSign(free)*lift));
   }
   // A forced spin exit can start with both arms still tucked. Unfold
   // the elbows around the rising knees before checking the exit edge.
   if(prev.pose==='pancake'&&prev.spin&&age<23){
    const open=15*sin(PI*age/23)**2;
    for(const id of ['L','R'])if(prev.arms[id]==='tuck')
     b['UpperArm.'+id].quaternion.premultiply(Y(sideSign(id)*open));
   }
   if(source.motion&&age<13){
    // Cubic Hermite tangent basis. Preserve velocity at the interrupt,
    // then lose the outgoing swing over the first part of the next push.
    const weight=age*(1-age/13)**2;
    for(let i=0;i<carryJoints.length;i++){
     const delta=source.motion[i];
     b[carryJoints[i]].quaternion.multiply(rotationStep.identity().slerp(delta,weight));
    }
   }
  }
  if(check){
   state.angle+=check.offset;
   state.check=check.offset;
   state.spin+=check.velocity*(g.twizzle?.sign??1);
  }
  if(s?.hop!=null&&!(s.flying&&s.start===s.hop))hop(g,state);
  const priorHop=from?.hopStart;
  if(from&&priorHop!=null&&prev.now-priorHop<31){
   // Keep the outgoing shape as a new gesture starts during a hop.
   // The current hopRise still supplies the full vertical trajectory.
   const u=ease(age/10);
   blendTo(from.q,1-u);
   if(u<.5)state.support=from.support;
   if(!g.motion)state.pin=mix(from.pin,state.pin,u);
  }
  if(h)blendTo(h.q,1-ease(handAge),arms);
  if(g.twizzle&&!g.twizzle.single){
   updateLegs(b);
   // A new catch while travelling already contains the previous rocker's
   // displacement. Fade in its replacement only as the new pose takes over.
   const old=from&&prev.twizzle?current():null;
   twizzleRocker(b,g,state.angle,unit);
   if(old)blendTo(old,1-ease(t));
  }
  stride(g,state,prev,from,t);
  return state;
 }

 const {somersault,jumping}=createFlight({b,unit,bank,profile,arms,target,blendTo,pair,rollThrough,gather:footwork.gather});
 const finish=createFinale({b,bank,joints});

 function solve(g,history,index){
  b.Root.position.set(0,0,0);b.Root.quaternion.identity();
  // Keep the hands clear of the skirt while inspecting the full outfit.
  if(g.fitting){
   setQuats(b,bank.rest);
   const breath=sin(g.now/41);
   b.Spine.rotateX(.008*breath);b.Head.rotateY(.048*sin(g.now/63));
   for(const side of ['L','R']){
    const s=sideSign(side);
    b['UpperArm.'+side].rotateZ(s*(.18+.01*breath));
    b['Forearm.'+side].rotateX(-.07);
   }
   return placeSkater(b,unit,{key:'rest',angle:0,kind:'still',spin:0});
  }
  let state;
  const last=g.last;
  const recovery=last?.fall?60:last?.trick?.code==='BF'?backflip.recovery:32;
  let landing=last?.jump&&g.now>=last.at&&g.now-last.at<recovery&&!g.motion&&!g.spin&&!g.twizzle;
  for(let i=index;landing&&history[i]?.now>=last.at;i--){
   if(!movingHandOnly(history[i],g))landing=false;
  }
  if(g.air){
   const from=g.now<g.air.lift?sampleMark(history,index):null;
   state=jumping(g,g.air,from);
  }else if(g.motion?.kind==='abortFlip'){
   const from=sampleMark(history,index);
   state=somersault(g,g.motion,from,checking(g,history,index));
  }
  else if(landing){
   const hand=history[index];
   const age=hand?.now>=last.at?(g.now-hand.now)/handTime(hand,g):1;
   const source=age<1?sampleMark(history,index):null;
   state=jumping(g,last,null);
   if(source)blendTo(source.q,1-ease(age),arms);
  }
  else state=skating(g,history,index);
  finish(g,state);
  return placeSkater(b,unit,state);
 }

 return function sample(g){
  const history=g.formMarks??[];
  const frame=g.choreo?.still?Object.assign(Object.create(g),g.choreo.still):g;
  const state=solve(frame,history,history.length-1);
  b.Root.rotation.set(0,state.angle,0);
  b.Root.position.copy(state.position);
  b.Root.updateWorldMatrix(true,true);
  updateSkirt(model,state.spin);
  const now=g.now+(g.ceremony||0);
  const elapsed=now-lastTick;
  if(solver){
   // A direct seek is a discontinuity for secondary motion. Discard any
   // acceleration from the previous scene rather than whipping the hair.
   if(previous!==g||elapsed<0||elapsed>8){
    // Establish the current angular velocity without sampling an earlier
    // input. This keeps the twin tails lifted when seeking into a spin.
    const sign=g.spin?.sign??g.twizzle?.sign??1;
    const delta=state.spin*sign*TAU/60;
    // On the title spiral the resting tail starts against the back. Let
    // contacts settle offscreen at this pose, without advancing game time.
    const steps=delta?14:g.title?40:4;
    for(let i=steps;i>=0;i--){
     if(delta){
      b.Root.rotation.set(0,state.angle-i*delta,0);
      b.Root.updateWorldMatrix(true,true);
     }
     if(i===steps)solver.reset();
     else solver.update(1/60);
    }
   }else if(elapsed>0)solver.update(elapsed/60);
  }
  const blink=state.kind==='bow'?ease((g.ceremony-110)/16)*ease((165-g.ceremony)/15)
   :max(0,1-abs(g.now/60%4.87-3.45)*10)*(1-(state.finish||0));
  for(const p of expression)p.morphTargetInfluences.fill(blink);
  previous=g;lastTick=now;
  return state;
 };
}

