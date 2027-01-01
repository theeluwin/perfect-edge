// Articulate the takeoff, airborne axis and landing from simulation marks.
import {jump} from '../generated/balance.mjs';
import {PRE} from '../game.mjs';
import {createBackflip} from './backflip.mjs';
import {heightAt,angleAt} from '../physics.mjs';
import {groundPose} from './move-bindings.mjs';
import {updateLegs} from './ice-contact.mjs';
import {METRES} from './model.mjs';
import {quats,setQuats} from './poses.mjs';
import {jumpFrame,impulse,groundSide,plant,floorContact,pickPoint} from './rig-poses.mjs';
import {TAU,mix,sat,ease,shortest,sideKey} from './motion.mjs';
const {PI,sin,min,max}=Math;
const {compactSpeed,fullSpeed,kneeOut}=jump.pickReach;
const airKeys={rippon:'rippon',tanoL:'tano',tanoR:'tanoR',normal:'jump'};

export function createFlight({b,unit,bank,profile,arms,target,blendTo,pair,rollThrough,gather}){
 const windJoints=['Spine','Chest','UpperChest','Neck','Head'];
 const legJoints=Object.fromEntries(['L','R'].map(side=>[side,['Thigh.','Shin.','Foot.'].map(k=>k+side)]));
 function jumpPose(a,source,dest,event,u,seconds,support,params={}){
  const state={a:source==='launch'||dest==='launch'||dest==='load'?event.take:
    source==='touch'||source==='absorb'?event.exit:event.air,
   b:dest==='launch'||dest==='load'?event.take:
    dest==='touch'||dest==='absorb'||source==='absorb'?event.exit:event.air,
   mix:ease(u),support,jump:{source,dest,event,u,seconds,...params}};
  jumpFrame(b,bank,state);
  if(dest==='launch'||dest==='absorb'||dest==='load'&&a.trick.pick){
   updateLegs(b);
   impulse(b,bank,state,unit);
  }
 }

 const somersault=createBackflip({b,unit,bank,profile,target,blendTo});
 // The judge integrates a tight axis over the original input window. A
 // physical arm cannot stop at key-up or jump straight to the landing pose.
 // Convolve the hold with a finite, smooth velocity profile: the difference
 // of two identical step responses is causal, even on a one-tick tap.
 function airborneArms(a,frame,launch,touch,air){
  const n=a.jump.frames,start=ease(frame/min(14,.52*n));
  const check=n-9,contact=ease((frame-check)/14);
  const close=a.close==null?Infinity:max(2,a.close);
  const open=min(a.open??Infinity,check);
  const span=air==='jump'?11:14;
  const axis=close<open?ease((frame-close)/span)-ease((frame-open)/span):0;
  for(const k of arms){
   const q=b[k].quaternion;
   // Once the blade touches, finish the check against the absorbing
   // shoulder rather than returning to the old contact target.
   if(frame<n)q.slerpQuaternions(launch[k],bank.uprightGlide[k],start).slerp(touch[k],contact);
   else q.slerp(bank.uprightGlide[k],1-contact);
   if(axis)q.slerp(bank[air][k],axis);
  }
 }
 function jumping(g,a,from){
  if(a.trick.code==='BF'){
   if(!a.fall)return somersault(g,a,from);
   // The flip meets the same landing pose without any axial momentum.
   return landing(g,a,{angle:PI,pin:0,spin:0},g.now-a.at);
  }
  const {jump:j,trick,close,open}=a;
  const euler=trick.code==='Eu';
  const take=euler?'euler':trick.rig,exit=euler?'inside':'land';
  const air=euler?'euler':airKeys[a.variant]||'jump';
  const frame=g.now-a.lift,n=j.frames,total=n/60;
  const start=trick.back?PI:0;
  const event={take,air,exit,from:groundSide(take),to:trick.exitFoot,
   start:0,end:total,pickTime:-6/60,compression:-7.5/60};
  const launch=profile['launch'+take],touch=profile['touch'+exit];
  const state={key:take,angle:start,kind:'takeoff',support:trick.foot,pin:0,spin:0};
  if(frame<=0){
   const loaded=trick.pick?-6:-7,elapsed=frame+PRE;
   const before=from?.q||bank[groundPose(g)];
   const extended=from&&/^(fan|ispin|yspin|ycross|yboth|arabesque|charlotte|catch|hydro|biellmann|sideways)/.test(from.key);
   // Keep the plant point fixed. On a slow approach the free knee
   // absorbs the reach that would otherwise pull the pelvis backwards.
   const approach=trick.pick?launch.pick.clone().sub(profile['load'+take].pick):null;
   const carry=approach?ease((j.speed-compactSpeed)/(fullSpeed-compactSpeed)):0;
   const flare=kneeOut*(1-carry);
   if(approach)approach.z+=loaded*j.speed*.001/METRES;
   if(frame<loaded){
    const wind=profile['wind'+take]?.q;
    const prepare=loaded+PRE;
    if(extended&&trick.pick){
     // A leg already above the hip cannot hit the wind-up, then the
     // pick, in eight ticks. Use the whole approach to lower the boot.
     const t=elapsed/prepare;
     pair(before,profile['load'+take].q,mix(t,ease(t),.27));
     gather(event.from,.72*sin(PI*t)**2);
    }else if(take==='loop'){
     pair(before,profile.loadloop.q,ease(elapsed/prepare));
    }else if(wind&&elapsed<prepare*.45){
     const u=ease(elapsed/(prepare*.45));
     pair(before,wind,u,from?.key||groundPose(g),take);
    }else if(wind){
     jumpPose(a,'wind','load',event,sat((elapsed/prepare-.45)/.55),prepare*.55/60,trick.foot);
    }else{
     // Carry the Charlotte's descending leg through the Axel setup
     // instead of stopping it and dropping it in the middle of the load.
     const t=elapsed/prepare,split=take==='axel'?from?.splitReach??0:0;
     pair(before,profile['load'+take].q,mix(ease(t),t,.9*split),from?.key||groundPose(g),take);
    }
    const u=ease(elapsed/prepare);
    if(trick.pick){
     if(!extended){
      const load=profile['load'+take].q;
      rollThrough(before,wind,u,windJoints,load);
      const free=legJoints[event.from];
      // A rocker or backward push leaves the skate ahead of the hips.
      // Fold the knee early, so the toe can clear the supporting boot.
      const forward=ease((from?.stride?.[event.from]?.[1]??0)/140);
      const reach=max(take==='lutz'?from?.rockerReach??0:0,forward);
      const t=elapsed/prepare,bend=sin(PI*t)**2;
      rollThrough(before,wind,mix(u,t*t,reach),free,load);
      blendTo(wind,.42*(1-reach)*bend,free);
      if(reach)gather(event.from,1.2*reach*bend+.46*forward*sin(PI*t)*(1-t));
     }
     if(carry<1){
      updateLegs(b);
      const side=event.from;
      const toe=pickPoint(b,side,unit).addScaledVector(approach,unit*u*(1-carry));
      plant(b,side,unit,-floorContact(b,unit,side)/unit,toe,u*flare);
     }
     state.approach=approach.multiplyScalar(unit*u*carry);
    }
    if(from){
     state.angle+=shortest(from.angle-start)*(1-u);
     state.pivotStart=from.position;state.pivotFade=1-u;
    }
   }else{
    const u=1-frame/loaded;
    const params={};
    if(trick.pick){
     state.kind='pick';
     // The toe stays fixed in travelled space until launch. Correct the
     // ankle through the rig's knee solver, then use the actual tooth for
     // the residual horizontal offset instead of moving the root in a hop.
     const drift=frame*j.speed*.001/METRES;
     const local=launch.pick.clone();
     local.z+=drift;
     const remaining=1-ease(u);
     params.pickTarget=local.clone().addScaledVector(approach,-carry*remaining).multiplyScalar(unit);
     params.flare=flare*remaining;
     state.pick=local.multiplyScalar(unit);
     state.support=event.from;
    }
    jumpPose(a,'load','launch',event,u,-loaded/60,event.from,params);
   }
   // The shoulders can start their forward swing while the supporting
   // leg is still loading. A short entry need not strike every key pose.
   const load=profile['load'+take].q,wind=ease(elapsed/9),drive=ease((elapsed-3)/(PRE-3));
   const wide=extended||['UpperArm.L','UpperArm.R'].some(k=>Math.abs(before[k].dot(load[k]))<.7);
   if(wide)rollThrough(before,load,ease(elapsed/PRE),arms,launch.q);
   else for(const k of arms)b[k].quaternion.slerpQuaternions(before[k],load[k],wind).slerp(launch.q[k],drive);
   // Gather the free leg as the skating knee compresses. A descending
   // split already spends the full approach reaching the takeoff edge.
   if(extended&&!trick.pick&&!(take==='axel'&&from.splitReach)&&frame<0){
    const free=trick.foot==='L'?'R':'L',u=elapsed/PRE;
    rollThrough(before,load,mix(u,ease(u),.6),legJoints[free],launch.q);
    gather(free,.71*sin(PI*u)**2,.13*sin(PI*u)**2);
   }else if(take==='loop'&&frame<0){
    // Only the skating leg bottoms out at mid-push.
    rollThrough(before,load,ease(elapsed/PRE),legJoints.L,launch.q);
   }else if((take==='axel'||take==='salchow')&&!from?.splitReach&&frame<0){
    for(const k of legJoints.R)b[k].quaternion.slerpQuaternions(before[k],load[k],wind).slerp(launch.q[k],drive);
    const sweep=4*drive*(1-drive);
    gather('R',(take==='axel'?.68:.56)*sweep,.15*sweep);
   }
   const freeUntil=trick.pick?loaded:0;
   if(extended&&frame<freeUntil){
    // The leg sweeps under the pelvis on a low or sideways entry.
    // Cushion only the unloaded skate and preserve the planted edge.
    updateLegs(b);
    const free=trick.foot==='L'?'R':'L';
    const support=floorContact(b,unit,trick.foot),other=floorContact(b,unit,free);
    const clear=24*sin(PI*elapsed/(PRE+freeUntil))**2;
    if(other-support<unit*clear)plant(b,free,unit,-support/unit-clear);
   }
   return state;
  }
  const t=sat(frame/n),rotation=angleAt(j,close,open,min(n,frame));
  state.angle+=TAU*rotation;
  if(frame<n-1e-6){
   const inTicks=min(11,.37*n),outTicks=min(9,.36*n);
   if(frame<inTicks)jumpPose(a,'launch',null,event,frame/inTicks,inTicks/60,'air');
   else if(frame>n-outTicks)jumpPose(a,null,'touch',event,1-(n-frame)/outTicks,outTicks/60,'air');
   else setQuats(b,bank[air]);
   if(!euler){
    const start=ease(frame/inTicks),end=ease((n-frame)/outTicks);
    // In a loop the leading skate is already over the tracing. Let the
    // right boot trail its blade through the cross, then reach for the ice.
    if(take==='loop')b['Thigh.R'].rotateX(.09*start*end);
    airborneArms(a,frame,launch.q,touch.q,air);
   }else{
    // In a short Euler a full extension would interrupt the check.
    const spread=ease(t*2),returning=ease(2*t-1);
    for(const k of arms)b[k].quaternion.slerpQuaternions(launch.q[k],bank.euler[k],spread).slerp(touch.q[k],returning);
   }
   state.key=air;state.kind='jump';state.support=null;state.airborne=true;
   state.altitude=mix(launch.y,touch.y,t)+heightAt(j,frame)/100/METRES;
   state.spin=60*(angleAt(j,close,open,frame+.5)-angleAt(j,close,open,frame-.5));
   return state;
  }
  const age=max(0,frame-n);
  // Retain a brief outward arc at touchdown. The edge absorbs the
  // residual rotation under load, while the arms counter-check it.
  // The exact airborne rotation and the combo input window are unchanged.
  const checkTime=14;
  const u=sat(age/checkTime);
  const lastRate=min(.24,TAU*(rotation-angleAt(j,close,open,n-1)));
  const follow=lastRate*age*(1-u)**4;
  state.angle=PI+shortest(state.angle-PI)*(1-ease(u))+follow;
  landing(g,a,state,age,event,follow);
  if(!euler&&age<5)airborneArms(a,frame,launch.q,touch.q,air);
  return state;
 }

 function landing(g,a,state,age,event,follow=0){
  const {trick}=a,exit=event?.exit||'land';
  state.key=exit;state.support=trick.exitFoot;state.kind=a.fall?'fall':'land';
  if(age<=10){
   if(event){
    // At low exit speed let the blade roll down before the skating leg
    // extends back. Hip height and the landing clock are independent.
    const legResponse=mix(1.2,1.9,ease(g.speed/jump.minimumSpeed-1));
    jumpPose(a,'touch','absorb',event,age/10,10/60,event.to,{legResponse});
   }else pair(profile.touchland.q,profile.absorbland.q,ease(age/10));
  }else if(a.fall){
   const side=sideKey('lunge',trick.exitFoot),u=ease((age-10)/9);
   pair(profile['absorb'+exit].q,bank[side],u);
   const slump=u*(1-ease((age-27)/17));
   b.Hips.rotateZ(.31*slump);b.Chest.rotateX(.43*slump);b.Head.rotateX(.35*slump);
   b['UpperArm.R'].rotateZ(.55*slump);
   state.angle+=1.1*slump;
  }else{
   const u=ease((age-10)/16);
   pair(profile['absorb'+exit].q,bank[exit],u);
   if(a.quality==='warn')b.Chest.rotateZ(.28*sin((age-10)*.5)*(1-u));
  }
  const k=ease((age-(a.fall?31:16))/(a.fall?29:16));
  if(k>0){
   const q=quats(b);state.key=groundPose(g);
   target(g,state.key);blendTo(q,1-k);
   state.pin=.26*k;
  }
  b.Chest.rotateY(-.41*follow);
  b.Head.rotateY(-.21*follow);
  return state;
 }
 return {somersault,jumping};
}
