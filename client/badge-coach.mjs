import {enoughSpeed,resourceUnits} from './rules.mjs';
// Guide only from resolved game state. Queued inputs and the example
// tape's clock never earn checks, and a different valid foot is allowed.
import {badgeJumpSpeed,entryJump,jumpFor,jumpCommand,bladeCommand as blade,onEdge as at,keyOf} from './badge-goals.mjs';
import {stepExit} from './steps.mjs';
import {canonicalKeys} from './keymap.mjs';
import {badgeRoute} from './badge-demo.mjs';
import {targets} from './physics.mjs';
import {spin,recovery} from './generated/balance.mjs';
import {badgeTiming} from './generated/badges.mjs';
import {TICKS} from './time.mjs';
import {backflip} from './backflip.mjs';

const opposite=foot=>foot==='L'?'R':'L';
const current=g=>({foot:g.foot,edge:g.edge,back:g.back});
const one=g=>g.foot?current(g):{foot:'L',back:g.back,edge:'Outside'};
const two=g=>({foot:null,back:g.back,edge:'Flat'});
const rolls=g=>Math.abs(g.twizzle?.turns??g.spin?.turns??0);
const series=(n,foot)=>Array.from({length:n},(_,i)=>(i%2?opposite(foot):foot)+'K');

// A forward/backward change on two feet works from either edge and
// doesn't accidentally turn a correction into a rocker or a three-turn.
function setUp(g,goal){
 const fix=[];
 if(g.back!==goal.back){
  if(g.foot)fix.push('LK+RK');
  fix.push('Turn');
  if(goal.foot)fix.push(blade(goal));
 }else if(!at(g,goal))fix.push(goal.foot?blade(goal):'LK+RK');
 return fix;
}

function spinCue(g,r,p,words){
 const start=words.findIndex(word=>word.includes('LK+RK'));
 const change=words.findIndex(word=>word==='RK'||word==='LK');
 if(change>=0)words[change]=(g.spin?.changes?g.foot:opposite(g.foot||'L'))+'K';
 if(!g.spin)return start>0&&g.pose===(r.pose??r.sequence?.[0])?start:0;
 if(g.spinMark?.invalid)return words.length-1;
 switch(r.kind){
  case 'spinSpeed':return 1+p;
  case 'flyingSpin':
  case 'combination':
  case 'changeFoot':return start+p;
  case 'spinJump':return Number(rolls(g)>=r.turns);
  default:return start+Number(p>0);
 }
}

// Derive the next command, including re-entry after a miss. stage is
// the count of accepted parts of the *current* repetition.
export function coach(run){
 const {game:g,state:s,id}=run,r=g.rule,p=s.progress;
 const k=r.kind,goal=g.goal;
 // A full glide demonstration can include several repetitions. The live
 // cue describes only the current transfer or turn.
 let words=r.field==='glide'?null:badgeRoute(id,goal);
 let stage=p,entry=null,fix=[],minimum=0,energy=0,code='',hold=false,wait=false;
 const spinEnergy=g.unlimitedStamina?0:spin.minimumStamina;
 const readySpin=()=>{
  entry=one(g);
  // The demonstration starts with pushes. Guide those only when needed:
  // they are not a change of foot inside the spin or a required approach.
  const flying=k==='flyingSpin';
  if(flying)words=words.slice(words.findIndex(w=>w.includes('Pose')||w.includes('LK+RK')));
  if(!g.spin){minimum=flying?spin.minimumFlyingSpeed:spin.minimumSpeed;energy=spinEnergy}
  stage=spinCue(g,r,p,words);
  if(!g.spin||g.spinMark?.invalid)return;
  if(k==='flyingSpin'){
   hold=r.sequence[p]===keyOf(g.pose);
   wait=g.spin.hop!=null;
  }
  else if(k==='combination'){
   // Let the learner see the new support on the ice. This is a cue
   // delay only: changing position sooner is still a valid combination.
   const inPose=r.sequence[p]===keyOf(g.pose);
   wait=!inPose&&r.sequence[p-1]==='changeFoot'&&s.value<badgeTiming.changeFootCueTurns;
   hold=wait||inPose;
  }
  else if(k==='changeFoot')hold=p===g.spin.changes;
  else if(k==='spinSpeed')hold=wait=p===2&&rolls(g)<r.turns;
  else hold=stage!==words.length-1;
 };
 switch(k){
  case 'alternate':{
   minimum=r.minSpeed;
   const initial=g.foot?(p%2?opposite(g.foot):g.foot):'L';
   words=series(r.pushes+1,initial);
   stage=p+Number(!!g.foot);
   if(p===r.pushes)words.push(opposite(g.foot)+'K');
   break;
  }
  case 'flat':{
   const foot=r.supports[Math.min(s.successes,r.supports.length-1)];
   words=[foot+'K','LK+RK'];
   stage=Number(p>0);
   entry=stage?two(g):{foot,back:g.back,edge:'Outside'};
   if(!p&&g.foot)fix.push('LK+RK');
   hold=p===2;
   break;
  }
  case 'turn':
   words=Array(r.changes).fill('Turn');
   entry={...two(g),back:p%2===0};
   hold=!!g.turnReady&&at(g,entry)&&g.pose==='neutral';
   // A hasty second Turn can leave the skater already facing the goal.
   // Re-establish the opposite starting direction before trying again.
   if(!hold){
    if(g.foot||g.pose!=='neutral')fix.push('LK+RK');
    if(g.back===entry.back)fix.push('Turn');
   }
   break;
  case 'edges':
   entry={foot:r.foot,back:g.back,edge:r.edges[p]};
   words=r.edges.map(edge=>blade({foot:r.foot,edge}));
   hold=at(g,entry);
   break;
  case 'entries':{
   entry=entryJump(r,p);code=entry.code;
   words=entry.back?['Turn',blade(entry)]:[blade(entry)];
   stage=Number(entry.back&&g.back);
   hold=at(g,entry)&&g.pose==='neutral';
   break;
  }
  case 'jump':{
   entry=jumpFor(r.jump);code=goal+r.jump;
   minimum=badgeJumpSpeed(r.jump,goal);
   // The second and third takeoffs start on a landing edge. Never
   // suggest a bare Turn on one foot for a two-foot direction change.
   if(!entry.back&&g.back)words.unshift(...(g.foot?['LK+RK','Turn']:['Turn']));
   else if(entry.back&&g.foot&&!g.back)words.unshift('LK+RK');
   const lift=words.length-(goal>1?3:1);
   stage=g.back!==entry.back?0:at(g,entry)?lift:lift-1;
   if(g.air?.trick?.code===entry.code)stage=lift+1+Number(g.air.close!=null)+Number(g.air.open!=null);
   else if(resourceUnits(g.speed)>=minimum&&!g.air&&g.preview.code===r.jump&&
    !targets(g.preview).some(t=>t.turns===goal)){
    if(g.link)fix=[opposite(g.foot)+'K'];
    else if(g.stamina<100)fix=['LK+RK','Pose Hold'];
   }
   break;
  }
  case 'step':case 'stepChain':{
   const step=r.steps?.[p]??r.step;
   entry=one(g);
   if(step==='crossRoll')entry.edge='Outside';
   // A mirrored entry mirrors transfer keys. Read the previous exits
   // from the same step definitions as the judge, even for one-foot runs.
   let authored=r.start;
   if(r.steps)for(let i=0;i<p;i++)authored=stepExit(r.steps[i],authored);
   if(authored.foot!==entry.foot)words=words.map(w=>w.replace(/[LR]K$/,key=>opposite(key[0])+'K'));
   if(step==='twizzle'&&g.twizzle){
    stage+=g.twizzle.released?2:Number(rolls(g)>=r.turns);
    hold=g.twizzle.released||rolls(g)<r.turns;
   }
   break;
  }
  case 'axelSequence':{
   // Both follow-ups can be queued during the first jump. Guide the
   // next key immediately; only a real landing advances the seals.
   const airborne=g.air?.trick.code===r.jumps[0]&&g.now>=g.air.lift;
   const transfer=g.queue.some(q=>q.args[0]==='Turn');
   const queued=g.queue.some(q=>q.args[0]==='Jump');
   stage=queued?3:transfer?2:airborne?1:p;
   wait=!!g.air&&!airborne&&!p;
   hold=wait||queued;
   entry=jumpFor(r.jumps[Number(stage>0)]);
   code=entry.code;
   break;
  }
  case 'jumpChain':
   entry=jumpFor(r.jumps[p]);code=entry.code;
   break;
  case 'spinJump':
   // Cue just the current element. Neither the demonstration's starting
   // edge nor its route out of the spin is part of the objective.
   if(!p){
    words=words.slice(0,words.indexOf('Turn')+1);
    readySpin();
    if(g.foot)entry=null;
   }else{
    entry=jumpFor(r.jump);code=r.jumpTurns+r.jump;
    words=[jumpCommand(entry)];
    if(r.jumpTurns>1)words.push('Arm Hold','Arm Release');
    stage=g.air?.trick.code===r.jump?1+Number(g.air.close!=null)+Number(g.air.open!=null):0;
    const speed=badgeJumpSpeed(r.jump,r.jumpTurns);
    if(!g.air&&resourceUnits(g.speed)<speed)minimum=speed;
   }
   break;
  case 'recovery':{
   // Learn the actual recovery and landing gates. Only the next helpful
   // stroke is suggested, since the player may enter at any speed.
   energy=backflip.minimumStamina;
   minimum=backflip.minimumSpeed;
   const moving=g.speed>0,ready=g.stamina>=energy;
   const pressing=g.held.has(canonicalKeys.Pose);
   const push=opposite(g.foot)+'K';
   words=['Pose Hold','Pose Release'];
   if(!g.back)words.push(...(g.foot?['LK+RK']:[]),'Turn');
   if(g.speed<minimum)words.push(push);
   words.push(backflip.motion+'+Jump');
   stage=!ready?0:pressing?1:2;
   hold=!ready&&moving&&pressing&&!!(g.lineAt||g.choreo?.manual);
   if(!ready&&pressing&&!hold)fix=['Pose Release'];
   else if(!ready&&!moving)fix=g.foot?[push]:['LK','RK'];
   else if(!ready&&g.pose!=='neutral')fix=['LK+RK'];
   if(g.air){stage=words.length;hold=true}
   return {words,stage,entry,fix:s.resetting?[]:fix,minimum,energy,code,hold:hold||s.resetting,wait,low:g.speed<minimum};
  }
  case 'pose':{
   // A player can push from either side. Show the next real push
   // until there's room to glide through the full pose, then teach
   // only the posture. The demonstration's approach is not mandatory.
   const first=words.findIndex(w=>w.includes('Pose')||w.includes('LK+RK'));
   words=words.slice(first);
   entry=r.feet===1?one(g):two(g);
   hold=!!g.hold&&!g.hold.checked;
   const margin=recovery.pose.drag*(r.seconds*TICKS+(r.preparation?TICKS:16));
   if(!hold&&!enoughSpeed(g.speed-margin,r.aboveSpeed)){
    fix=series(g.foot?1:2,opposite(g.foot));
   }
   break;
  }
  default:readySpin();
 }
 if((k==='jumpChain'||k==='axelSequence')&&!g.air)minimum=badgeJumpSpeed(entry.code,1);
 if(!g.spin&&!g.air&&entry&&!hold&&!fix.length&&!at(g,entry)&&k!=='edges'&&k!=='flat'&&!(k==='axelSequence'&&stage)){
  const correction=setUp(g,entry);
  if(correction[0]!==words[stage]&&!(r.feet===2&&words[stage]?.endsWith('+LK+RK')))fix=correction;
 }
 const low=resourceUnits(g.speed)<minimum||r.aboveSpeed!=null&&!enoughSpeed(g.speed,r.aboveSpeed);
 if(!g.spin&&!g.air&&low&&!fix.length&&k!=='alternate'&&!(k==='spinJump'&&p))
  fix=k==='flyingSpin'?[opposite(g.foot)+'K']:[opposite(g.foot)+'K',(g.foot||'L')+'K'];
 if(energy>g.stamina)fix=['LK+RK','Pose Hold'];
 if(g.air||g.spin||g.twizzle)fix=[];
 if(s.resetting){fix=[];hold=true}
 if(g.air&&g.air.trick?.code===entry?.code&&(k==='jumpChain'||k==='axelSequence'&&p===2))stage++;
 return {words,stage,entry,fix,minimum,energy,code,hold,wait,low};
}
