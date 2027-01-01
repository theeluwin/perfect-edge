import {workspace} from './generated/session.mjs';
import {TICKS} from './time.mjs';
import {glide,recovery,stroke,jump,scoring,spin} from './generated/balance.mjs';
// Match input tapes and authored programs share one rules version.
export const {replayVersion}=workspace;
export const cleanLanding=call=>call.quality==='perfect'||call.quality==='good';
export const secondHalfMultiplier=Number((1+scoring.secondHalfBonus).toFixed(6));

// A push integrated in fractional frames may finish at 89.99999999999994.
export const resourceUnits=value=>Math.floor(value+1e-9);

export const canJump=speed=>resourceUnits(speed)>=jump.minimumSpeed;

// The HUD uses whole units. A displayed 40 must never satisfy “> 40”.
export const poseFloor=pose=>glide.aboveSpeed[pose]??recovery.pose.minSpeed;
export const enoughSpeed=(speed,limit)=>resourceUnits(speed)>limit;

// Each energy rate is per simulation tick. Both manual play and editor
// previews integrate the same functions, including fractional launch times.
const easyPace=speed=>Math.min(1,Math.max(0,(recovery.fast-speed)/(recovery.fast-recovery.slow)));
const delayed=(rate,idle,params)=>rate*(idle>params.fadeTicks?params.lateFraction:1);
function activeRecovery(params,foot,idle,speed){
 const rate=foot?params.one:params.two;
 return delayed(rate.floor+rate.gain*easyPace(speed),idle,params);
}
export function glideRecovery({foot,idle,choreo,speed,mode,rule}){
 if(choreo&&speed>0){
  if(choreo.manual&&rule?.recoveryPerSecond)return rule.recoveryPerSecond/TICKS;
  const params=recovery.choreography;
  const factor=mode==='match'&&choreo.manual?params.matchMultiplier:1;
  return factor*activeRecovery(params,foot,idle,speed);
 }
 return delayed((foot?glide.one:glide.two).recovery,idle,glide);
}
export function poseRecovery({foot,idle,speed}){
 const p=recovery.pose;
 if(idle<=p.delayTicks||speed<=p.minSpeed)return -p.preparationCost;
 return activeRecovery(p,foot,idle,speed);
}
export function pushGain(speed,stamina){
 const min=stroke.exhaustedFraction;
 return Math.min(100-speed,stroke.speedGain*(min+(1-min)*Math.min(1,stamina/stroke.fullStamina)));
}
export function repeatFactor(previous){
 return scoring.repetitions[Math.min(previous,scoring.repetitions.length-1)];
}

const round=x=>Math.round(x*100)/100;

// The available speed sets the physical release interval. Fatigue affects
// the skater's ability to establish an axis and to check the landing.
// Grade the actual rotation, never the selected practice target.
export function lockDeadline(turns,stamina){
 if(turns<=2)return jump.lock.double;
 const rows=turns===4?jump.lock.quad:jump.lock.triple;
 for(let i=0;i<rows.length;i++)if(stamina>=rows[i][0])return rows[i][1];
 return rows.at(-1)[1];
}
export function checkLoss(turns,stamina,quality){
 const p=jump.fatigue;
 const load=Math.max(0,turns-2),fatigue=Math.max(0,1-stamina/p.fullStamina);
 return round(load*fatigue*(quality==='perfect'?p.perfect:p.other));
}

export function spinPoints(s,turns){
 if(turns<2)return 0;
 const p=scoring.spin;
 return p.turn*Math.min(turns,p.turnCap)+p.variation*Math.min(s.poses.size-1,p.variationCap)+
  (s.changes?p.changeFoot:0)+(s.hops?p.hop:0)+(s.flying?p.flying:0);
}

// Once centred, travel stops. The exit comes from the
// new push, not the full momentum stored on entry. rpm was historically
// named in the simulation but its numerical unit is revolutions per second.
export function spinExitSpeed(s,stamina){
 const p=spin.exit;
 const control=Math.min(1,Math.abs(s.turns)/p.fullTurns);
 const push=(p.base+p.perRate*s.rpm+p.perStamina*stamina)*(p.initialFraction+(1-p.initialFraction)*control);
 return round(Math.min(s.entrySpeed,push));
}

// One jump element can contain several jumps. An Euler, a direct step into
// Axel or crossing halfway mid-combination must never create a new slot.
// Keep only the last eligible elements; taking another slot displaces the
// oldest bonus. Scores stored on the rows remain inspectable after the skate.
export class SecondHalf {
 constructor(format,duration){
  this.start=duration/2;this.slots=format==='EX'?0:scoring.secondHalfSlots[format]??scoring.secondHalfSlots.SP;
  this.passes=[];this.total=0;
 }
 // A later link can restore the opening jump's full base in the same slot.
 updateBonus(r){
  const previous=r.bonus??0;
  r.bonus=cleanLanding(r)?round(scoring.secondHalfBonus*r.base*r.repeat):0;
  r.score=round(r.score+r.bonus-previous);
  this.total=round(this.total+r.bonus-previous);
 }
 include(r){
  if(!this.slots)return 0;
  let removed=0;
  if(!r.combo){
   if(r.lift<this.start)return 0;
   if(this.passes.length===this.slots){
    for(const earlier of this.passes.shift()){
     removed+=earlier.bonus;
     earlier.score=round(earlier.score-earlier.bonus);
     earlier.bonus=0;
    }
   }
   this.passes.push([]);
  }
  if(!this.passes.length)return 0;
  this.passes.at(-1).push(r);
  this.total=round(this.total-removed);
  this.updateBonus(r);
  return round(removed);
 }
}
