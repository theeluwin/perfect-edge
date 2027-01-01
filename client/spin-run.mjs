import {durationTicks} from './time.mjs';
import {arrows} from './command.mjs';
import {SPIN_HOP_TICKS} from './game.mjs';
import {spin as rules} from './generated/balance.mjs';
import {sections} from './generated/elements.mjs';
import {spinPoses,spinTiming,poseDirections,timedSpinParts} from './spins.mjs';

const spins=sections['Spins'];
const path=seq=>[...seq].map(n=>arrows[n]).join('');

// Both timed presets and authored revolutions use the same input recorder.
// Only the timing of the next instruction differs. Never assign Game's
// pose, turn count, foot, or angular velocity on behalf of the skater.
export function runSpin(row,{g,one,wait,recordEntry,act,hold,editing}){
 const {k,n,spin}=row.item,spec=spins[k];
 const first=spin?spinPoses[spin.stages[0].pose].entry:spec.entry;
 const flying=spin?spin.flying:spec.flying,seq=spin?.reverse?'214':'236';
 const cues=editing&&!spin?[]:null;
 let part;
 function cue(key){
  row.cmd.push(key);
  if(cues)cues.push({at:g.now,key});
  if(part)part.cmd.push(key);
 }
 function pose(dir,motion=''){
  cue((motion?path(motion):arrows[dir])+'+Pose');
  act('Pose',dir,motion);
 }
 const vary=change=>pose(Number(change.seq.at(-1)),change.seq);
 function arm(dir){
  cue(dir==null?'Arm Release':(dir===5?'':arrows[dir]+'+')+'Arm');
  hold(dir!=null,dir);
 }
 function changeFoot(){
  const key=g.foot==='L'?'RK':'LK';
  cue(key);act(key);
 }
 function nextPart(){
  part={start:g.now,poseStart:g.now,end:g.now,foot:g.foot,turns:0,cmd:[]};
  row.spinParts.push(part);
 }
 if(spin){
  row.spinParts=[];nextPart();
  if(!g.foot||g.edge==='Flat')cue('←+'+(g.foot||'L')+'K');
 }
 one();pose(first);wait(12);recordEntry(row);
 cue(path(seq)+'+AK'+(flying?'+Jump':''));
 act(flying?'Fly':'AK',Number(seq.at(-1)),seq);
 if(!g.spin){
  row.issue=g.ended?'Time Up':g.noteResource&&g.now<g.noteEnd?g.note:'Insufficient Speed or Stamina';
  if(part)Object.assign(part,{foot:g.foot,poseStart:g.now,end:g.now,issue:row.issue});
  act('Pose');return;
 }
 const run=g.spin;
 if(flying&&!run.flying){
  row.spinFallback=true;
  row.issue='Low Speed';
 }
 row.spinStart=run.start;
 if(spin){
  for(const [i,stage] of spin.stages.entries()){
   if(i)nextPart();
   perform(stage);
   if(!g.spin)break;
  }
 }else{
  // Preserve the exact original timing of built-in programs.
  const span=durationTicks(n);
  for(const action of spec.actions){
   const target=Math.min(span,action.tick??Math.round(span*action.part));
   if(g.spin)wait(Math.max(0,run.start+target-g.now));
   if(!g.spin&&action.action!=='release')break;
   switch(action.action){
    case 'pose':pose(action.direction);break;
    case 'changeFoot':changeFoot();break;
    case 'hold':arm(action.direction);break;
    case 'release':arm();break;
    case 'variation':vary(spins[action.target??k].change);break;
   }
  }
  if(g.spin)wait(Math.max(0,run.start+span-g.now));
 }
 if(!g.ended&&g.held.has('KeyS'))arm();
 if(g.spin){
  cue('Turn');act('Turn');
  if(g.spin?.exitOnLanding){
   const before=run.turns;
   prepareFor(run.hop+SPIN_HOP_TICKS-g.now);
   if(part){part.turns+=Math.abs(run.turns-before);part.end=g.now}
  }
 }else{
  row.issue=g.ended?'Time Up':g.now-run.start>=rules.maximumTicks?'Spin Time Limit Exceeded':'Early Spin Exit';
  if(part)part.issue=row.issue;
 }
 row.spinEnd=g.spinExit.at;
 row.spinSegments=g.spinExit.segments;
 if(cues)row.spinParts=timedSpinParts(row,cues);
 row.rotations=Math.abs(g.spinExit.turns);
 row.spinLabel=g.lastAction.label;
 if(spin||row.spinFallback)row.label=row.spinLabel;
 if(!row.issue&&g.lastAction.quality==='warn')row.issue=g.lastAction.tip;
 wait(14);

 // Stop a preparation exactly at an involuntary exit. The next move must
 // never inherit the rest of a catch or the landing of a cancelled hop.
 function prepareFor(ticks){
  const until=g.now+ticks;
  while(g.spin&&g.now<until)wait(1);
 }
 function prepare(stage,target){
  // A second hop cannot leave the ice before the first lands. Keep a
  // continuous pose across adjoining stages when only the arm speed changes.
  if(stage.hop&&run.hop!=null)prepareFor(run.hop+SPIN_HOP_TICKS-g.now);
  if(!g.spin)return;
  const finishGrip=!stage.change&&target.finish&&target.grip===g.handDir&&g.grip===poseDirections[target.entry];
  const retain=g.grip?finishGrip||g.pose===stage.pose&&!stage.change:stage.tight;
  if(!retain&&g.held.has('KeyS'))arm();
  if(stage.hop){
   cue('Jump');act('Jump');
   if(run.hop==null)row.issue=part.issue='Low Stamina';
  }
  if(stage.change)changeFoot();
  if(g.pose!==stage.pose&&finishGrip){
   // Catch to donut can keep the same hand on the skate.
   pose(target.finish);
  }else if(g.pose!==stage.pose){
   if(g.pose!==poseDirections[target.entry])pose(target.entry);
   // A held camel already satisfies the preparation for a camel variation.
   // Count the roll or catch setup only when the skater needs it.
   const prep=target.variation?spinTiming.variation:target.grip?spinTiming.grip:0;
   const remaining=Math.max(run.start,g.poseAt)+prep-g.now;
   if(remaining>0)prepareFor(remaining);
   if(!g.spin)return;
   if(target.variation)vary(target.variation);
   if(target.grip){
    arm(target.grip);
    if(target.finish){
     prepareFor(spinTiming.finish);
     if(g.spin)pose(target.finish);
    }
   }
  }
  if(g.spin&&stage.tight&&!target.grip&&!g.held.has('KeyS'))arm(2);
 }
 function perform(stage){
  prepare(stage,spinPoses[stage.pose]);
  part.foot=g.foot;part.poseStart=g.now;
  // Stop on the first actual input frame at the target. Angular speed is
  // affected by entry speed, remaining stamina, and the previous hold.
  const from=run.turns;
  while(g.spin&&g.pose===stage.pose&&Math.abs(run.turns-from)+1e-6<stage.turns)wait(1);
  part.end=g.now;part.turns=Math.abs(run.turns-from);
  if(g.spin&&part.turns+1e-6<stage.turns)row.issue=part.issue='Rotation Error';
 }
}
