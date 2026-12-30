// Articulate the takeoff, airborne axis and landing from simulation marks.
import {jump} from '../generated/balance.mjs';
import {PRE} from '../game.mjs';
import {createBackflip} from './backflip.mjs';
import {heightAt,angleAt,tuckAt} from '../physics.mjs';
import {groundPose} from './move-bindings.mjs';
import {updateLegs} from './ice-contact.mjs';
import {METRES} from './model.mjs';
import {quats,setQuats} from './poses.mjs';
import {jumpFrame,impulse,groundSide,plant,floorContact,pickPoint} from './rig-poses.mjs';
import {TAU,mix,sat,ease,shortest,sideKey} from './motion.mjs';
const {PI,sin,min,max}=Math;
const {compactSpeed,fullSpeed,kneeOut}=jump.pickReach;
const airKeys={rippon:'rippon',tanoL:'tano',tanoR:'tanoR',normal:'jump'};

export function createFlight({b,unit,bank,profile,arms,target,blendTo,pair,rollThrough}){
 const windJoints=['Spine','Chest','UpperChest','Neck','Head',...arms];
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
   // Keep the plant point fixed. On a slow approach the free knee
   // absorbs the reach that would otherwise pull the pelvis backwards.
   const approach=trick.pick?launch.pick.clone().sub(profile['load'+take].pick):null;
   const carry=approach?ease((j.speed-compactSpeed)/(fullSpeed-compactSpeed)):0;
   const flare=kneeOut*(1-carry);
   if(approach)approach.z+=loaded*j.speed*.001/METRES;
   if(frame<loaded){
    const wind=profile['wind'+take]?.q;
    const prepare=loaded+PRE;
    if(take==='loop'){
     pair(before,profile.loadloop.q,ease(elapsed/prepare));
    }else if(wind&&elapsed<prepare*.45){
     const u=ease(elapsed/(prepare*.45));
     pair(before,wind,u,from?.key||groundPose(g),take);
    }else if(wind){
     jumpPose(a,'wind','load',event,sat((elapsed/prepare-.45)/.55),prepare*.55/60,trick.foot);
    }else{
     pair(before,profile['load'+take].q,ease(elapsed/prepare),from?.key||groundPose(g),take);
    }
    const u=ease(elapsed/prepare);
    if(trick.pick){
     // Sweep the free leg and arms across the full entry. Only the toe
     // needs to approach the high point of the wind-up closely. The
     // support knee still follows the compression curve from jumpPose.
     const load=profile['load'+take].q;
     rollThrough(before,wind,u,windJoints,load);
     const free=legJoints[event.from];
     rollThrough(before,wind,u,free,load);
     blendTo(wind,.42*sin(PI*elapsed/prepare)**2,free);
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
   if(take==='loop'&&frame<0){
    // Carry the free skate through compression in one sweep from the
    // actual entry pose. Only the skating leg bottoms out at mid-push.
    rollThrough(before,profile.loadloop.q,ease(elapsed/PRE),legJoints.L,launch.q);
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
   // Reach and release are tied to the player's actual close/open ticks.
   // The arms remain spread for singles; a held axis continues to touchdown.
   if(!euler){
    const axis=open==null||frame<=open?tuckAt(j,close,null,frame):
     tuckAt(j,close,null,open)*(1-ease((frame-open)/7));
    // Sample the open arm line independently of the leg crossover.
    const start=ease(frame/inTicks),end=ease((n-frame)/outTicks);
    // In a loop the leading skate is already over the tracing. Let the
    // right boot trail its blade through the cross, then reach for the ice.
    if(take==='loop')b['Thigh.R'].rotateX(.09*start*end);
    for(const k of arms){
     const r=b[k].quaternion;
     r.slerpQuaternions(launch.q[k],bank.uprightGlide[k],start);
     r.slerp(bank[air][k],axis);
     r.slerp(touch.q[k],1-end);
    }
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
  return landing(g,a,state,age,event,follow);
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
