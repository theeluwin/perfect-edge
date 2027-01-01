// Read-only rule lookups shared by the judge, live coach and lesson cards.
// The simulator owns the actual trick objects (including their identity).
import {tricks,launch,targets} from './physics.mjs';
import {jump} from './generated/balance.mjs';
import {backflip} from './backflip.mjs';
import {arrows} from './command.mjs';

const byCode=new Map(tricks.map(trick=>[trick.code,trick]));
export const jumpFor=code=>byCode.get(code);
export const bladeDirection=({foot,edge})=>(foot==='R')===(edge==='Outside')?6:4;
export const bladeCommand=stance=>arrows[bladeDirection(stance)]+'+'+stance.foot+'K';
export const jumpCommand=trick=>[...trick.seq].map(n=>arrows[n]).join('')+'+Jump';

// A checkpoint counts one uninterrupted hold, but each jump keeps one
// target in the lesson and one progress ring in the HUD.
export const entryJump=(r,p)=>byCode.get(r.jumps[Math.floor(p/r.repetitions)]);
// Minimum whole speed for an unassisted jump at full stamina. Derive
// the hint from the judge's actual discrete timing windows, once per goal.
// The HUD can separately show the live window if stamina or a combo changes.
const jumpSpeeds=new Map();
export function badgeJumpSpeed(code,turns){
 const key=turns+code;
 if(!jumpSpeeds.has(key)){
  let lo=jump.minimumSpeed,hi=101;
  while(lo<hi){
   const at=(lo+hi)>>1;
   if(targets(launch(code,at,100)).some(t=>t.turns===turns))hi=at;
   else lo=at+1;
  }
  jumpSpeeds.set(key,lo>100?null:lo);
 }
 return jumpSpeeds.get(key);
}

export const onEdge=(g,goal)=>g.foot===goal.foot&&g.back===goal.back&&g.edge===goal.edge;
export const keyOf=p=>p==='neutral'?'up':p;

export function stageCount(r){
 switch(r.kind){
  case 'alternate':return r.pushes;
  case 'turn':return r.changes;
  case 'edges':return r.edges.length;
  case 'entries':return r.jumps.length*r.repetitions;
  case 'jumpChain':return r.jumps.length;
  case 'flyingSpin':case 'combination':return r.sequence.length;
  case 'stepChain':return r.steps.length;
  case 'pose':return r.preparation?2:0;
  case 'axelSequence':return 3;
  case 'spinJump':case 'spinSpeed':case 'changeFoot':return 2;
  default:return 0;
 }
}

// Seals stay filled for this attempt. Only the next rim follows an
// in-progress hold or sequence. One sustained input cannot fill two seals.
export function attemptFraction({game:g,state:s}){
 const r=g.rule;
 if(s.resetting)return 0;
 if(r.kind==='recovery'){
  if(g.air?.trick.code==='BF')return .94;
  const recovered=Math.min(1,Math.max(0,(g.stamina-r.start.stamina)/Math.max(1,backflip.minimumStamina-r.start.stamina)));
  return .5*recovered+.3*Math.min(1,g.speed/backflip.minimumSpeed)+.1*Number(g.back);
 }
 if(r.kind==='flat')return s.progress?(1+s.value/r.seconds)/2:0;
 if(g.spin&&r.turns){
  if(g.spinMark?.invalid)return 0;
  const pose=keyOf(g.pose);
  const turns=Math.min(1,s.value/r.turns);
  if(r.kind==='spin')return s.progress||(pose===r.pose?turns:0);
  if(r.kind==='spinSpeed')return (s.progress+Math.min(1,Math.abs(g.spin.turns)/r.turns))/3;
  if(r.kind==='changeFoot')return (s.progress+(s.progress===g.spin.changes?turns:0))/g.progressTotal;
  if(r.kind==='flyingSpin'||r.kind==='combination')return (s.progress+(pose===r.sequence[s.progress]?turns:0))/g.progressTotal;
  if(r.kind==='spinJump')return Math.min(1,Math.abs(g.spin.turns)/r.turns)/g.progressTotal;
 }
 if(g.twizzle&&r.step==='twizzle')return Math.min(1,Math.abs(g.twizzle.turns)/r.turns);
 const hold=r.seconds&&g.hold&&!g.hold.checked?Math.min(1,s.value/r.seconds):0;
 if(r.kind==='entries')return (s.progress%r.repetitions+hold)/r.repetitions;
 if(r.preparation||r.kind==='edges'||r.kind==='turn')return (s.progress+hold)/g.progressTotal;
 if(r.kind==='spinJump'&&s.progress&&g.air?.trick.code===r.jump)return .93;
 return g.progressTotal?s.progress/g.progressTotal:hold;
}
