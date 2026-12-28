import {poseFloor,enoughSpeed} from './rules.mjs';
import {practice} from './generated/session.mjs';
import {currentSpinSegment} from './game.mjs';
import {jumpsByCode as jumpByCode} from './physics.mjs';
import {edgeCode} from './steps.mjs';
import {TICKS} from './time.mjs';

// Practice goals observe resolved actions, never raw patterns. The same input
// can execute three jumps, and an identical pose can be a spin or a glide.
const successful=r=>r&&(r.quality==='good'||r.quality==='perfect');
const jumpResult=r=>r?.kind==='jump'&&successful(r);
const tucked=g=>g.arms.L==='tuck'&&g.arms.R==='tuck';
function inPosition(d,g){
 const matches=d.pose==='bauerLay'?g.pose.startsWith('bauerLay'):g.pose===d.pose;
 if(!matches)return false;
 if(d.raised)return g.arms.R==='raise'&&g.arms.L==='raise';
 if(d.hands){
  const hands=Number(g.arms.R==='grab')+Number(g.arms.L==='grab');
  return hands===d.hands;
 }
 return true;
}
function landed(d,g,goal,tracker){
 const r=g.lastAction;
 if(!jumpResult(r))return false;
 if(d.code)return d.code===r.trick.code&&(d.code==='Eu'||goal===r.turns);
 if(d.variant)return r.close!=null&&r.open!=null&&r.turns>=2&&r.variant.startsWith(d.variant);
 const names=d.jumps;
 if(names.some((code,i)=>{
  const hit=g.log[names.length-1-i];
  return !jumpResult(hit)||hit.at<tracker.start||hit.combo!==i||code!=='*'&&hit.trick.code!==code;
 }))return false;
 if(d.entryTurn)return tracker.turn===g.log[1]&&tracker.turnKind===d.entryTurn;
 if(d.entryPose)return tracker.entryPose;
 if(d.sequence)return r.chain?.endsWith(' + SEQ');
 return true;
}
// Identify a turn by the actual transfer, edge change and turning direction.
function turnKind(m){
 if(m?.kind==='step'&&m.fromFoot&&m.toFoot&&m.fromFoot!==m.toFoot)return m.stepKey;
 if(m?.kind!=='turn'||!m.fromFoot||!m.toFoot)return null;
 const flip=m.fromEdge!==m.toEdge;
 if(m.fromFoot!==m.toFoot)return flip?'choctaw':'mohawk';
 if(m.reverse)return flip?'bracket':'counter';
 return flip?'three':'rocker';
}
const matchesEdge=(d,g)=>g.foot===d.foot&&(!d.edge||edgeCode(g)[2]===d.edge);
function stepHit(d,g,prev){
 const r=g.lastAction;
 if(!r||r===prev.action||r.kind!=='step')return false;
 if(d.goal==='curve')return g.stepRun?.kind==='curve'&&matchesEdge(d,g);
 if(d.goal==='twizzle')return !!prev.twizzle&&(d.single?prev.twizzle.single:
  !prev.twizzle.single&&prev.twizzle.sign===d.sign);
 return turnKind(g.motion)===d.turn;
}
function basics(d,g,prev,tr){
 const {goal}=d,m=g.motion;
 if(goal==='backflip')return g.lastAction!==prev.action&&g.lastAction?.trick?.code==='BF'&&successful(g.lastAction);
 if(goal==='choreography'){
  if(!g.choreo?.manual||tr.hold===g.choreo.start||g.now-g.choreo.start<TICKS)return false;
  tr.hold=g.choreo.start;return true;
 }
 if(goal==='tuck')return !g.spin&&!g.air&&tucked(g)&&!prev.tight;
 if(goal==='raise')return !g.spin&&!g.air&&g.handDir>=7&&prev.hand!==g.handDir;
 if(goal==='grab')return !!g.grip&&!prev.grip;
 if(goal==='release')return prev.hand!=null&&g.handDir==null&&!g.air;
 if(goal==='resetPose')return g.pose==='neutral'&&prev.pose!=='neutral'&&
    !!g.spin===d.spin&&prev.spin===g.spin&&!g.air&&g.events.at(-1)?.key==='Pose';
 if(!m||m===prev.motion)return false;
 if(goal==='reverse')return m.kind==='turn'&&!m.fromFoot&&m.fromBack!==m.toBack;
 if(m.kind!=='set'&&m.kind!=='stroke')return false;
 if(goal==='releaseBoth')return !m.fromFoot&&!m.toFoot&&prev.pose!=='neutral'&&g.pose==='neutral';
 if(goal==='bothFeet')return !m.toFoot&&g.pose==='neutral';
 if(goal==='alternate'){
  if(!m.toFoot||g.now-tr.pushed>practice.alternateTicks)tr.feet='';
  tr.pushed=g.now;
  if(!m.toFoot)return false;
  tr.feet=(tr.feet.at(-1)===m.toFoot?'':tr.feet)+m.toFoot;
  if(tr.feet.length===d.strokes){tr.feet='';return true}
  return false;
 }
 return goal==='glide'&&matchesEdge(d,g);
}
function state(g){
 return {spin:g.spin,twizzle:g.twizzle,pose:g.pose,motion:g.motion,action:g.lastAction,
  tight:tucked(g),hand:g.handDir,grip:g.grip,foot:g.foot,hops:g.spin?.hops,rpm:g.spin?.rpm};
}
// A pose tap is not a held position. Judge the recorded segments once on
// exit, including changes that occurred between two monitor updates. A
// variation's setup is part of the command, not another two-turn target.
function completedCombo(d,spin,start){
 if(spin.start<start||d.flying&&!spin.flying)return false;
 let i=0,foot=d.foot??spin.segments[0]?.foot;
 for(const part of spin.segments){
  if(part.foot!==foot){
   if(d.pattern[i]!=='changeFoot')return false;
   foot=part.foot;i++;
  }
  if(part.pose===d.pattern[i]&&part.turns+1e-6>=2)i++;
 }
 return i===d.pattern.length;
}
function spinHit(d,g,p,tr){
 const s=g.spin,{goal}=d;
 const finished=!s&&p.spin&&p.action!==g.lastAction&&g.lastAction?.kind==='spin'&&successful(g.lastAction);
 if(goal==='exit')return finished&&g.events.at(-1)?.key==='Turn';
 if(goal==='spinCombo')return finished&&completedCombo(d,p.spin,tr.start);
 if(!s){
  // A buffered exit can complete the second revolution in the same
  // simulation slice as Turn. The tracked segment carries its final angle.
  const complete=!!p.spin&&!!tr.hold&&!tr.credited&&Math.abs(tr.hold.turns)-tr.fromTurns>=2;
  tr.hold=null;tr.progress=0;
  return complete;
 }
 const change=s===p.spin&&g.foot!==p.foot;
 if(goal==='changeFoot')return change;
 if(goal==='hopFoot')return change&&s.hops>0&&s.hop!=null;
 if(goal==='hop')return s.hops>(p.hops||0);
 if(goal==='hopPose')
  return s.hops>0&&s.hop!=null&&g.pose!==p.pose&&inPosition(d,g);
 if(goal==='accelerate'||goal==='slow'){
  const up=goal==='accelerate';
  if(s!==p.spin||tucked(g)!==up)tr.velocity=null;
  else if(p.tight!==up)tr.velocity=p.rpm;
  if(tr.velocity!=null&&(s.rpm-tr.velocity)*(up?1:-1)>.1){tr.velocity=null;return true}
  return false;
 }
 if(goal==='resetPose')return basics(d,g,p,tr);
 const match=d.pose?inPosition(d,g)&&(!d.flying||s.flying&&s.poses.values().next().value===d.pose):
   s.sign===d.sign;
 // A pose drill requires consecutive revolutions on the same foot.
 // The two direction-only drills count the whole spin, even across changes.
 const hold=d.pose?currentSpinSegment(g):s;
 if(!match||!hold){tr.hold=null;tr.progress=0;return false}
 if(tr.hold!==hold){
  tr.hold=hold;tr.fromTurns=hold.start<tr.start?Math.abs(hold.turns):0;tr.credited=false;
 }
 tr.progress=Math.abs(hold.turns)-tr.fromTurns;
 if(tr.progress>=2&&!tr.credited){tr.credited=true;return true}
 return false;
}
export function monitor(drill,g,goal=practice.defaultTurns){
 let prev=state(g);
 const track={count:0,progress:0,start:g.now,win:-Infinity,feet:'',pushed:-Infinity,hold:null};
 function update(g){
  let hit=false;
  if(drill.jumps){
   if(g.motion&&g.motion!==prev.motion){
    track.turnKind=turnKind(g.motion);
    track.turn=track.turnKind?g.lastAction:null;
    if(g.motion.kind!=='set'||g.foot!==jumpByCode[drill.jumps[0]]?.foot)track.entryPose=false;
   }
   if(drill.entryPose&&g.pose.startsWith(drill.entryPose))track.entryPose=true;
   if(prev.action!==g.lastAction&&g.lastAction?.kind==='jump'){
    hit=landed(drill,g,goal,track);track.entryPose=false;track.turn=null;
   }
  }else if(drill.spin)hit=spinHit(drill,g,prev,track);
  else if(['turn','curve','twizzle'].includes(drill.goal))hit=stepHit(drill,g,prev);
  else if(drill.pose){
   const valid=!g.air&&!g.spin&&!g.twizzle&&(drill.twoFeet?!g.foot:!!g.foot)&&enoughSpeed(g.speed,poseFloor(drill.pose))&&inPosition(drill,g);
   if(!valid){track.hold=null;track.progress=0}
   else{
    if(track.hold==null){track.hold=g.now;track.credited=false}
    track.progress=(g.now-track.hold)/TICKS;
    if(track.progress>=1&&!track.credited){track.credited=true;hit=true}
   }
  }else hit=basics(drill,g,prev,track);
  if(hit){track.count++;track.win=g.now}
  prev=state(g);
  return hit;
 }
 return {track,update};
}
