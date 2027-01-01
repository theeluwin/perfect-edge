import {enoughSpeed} from './rules.mjs';
import {Game,SPIN_HOP_TICKS,currentSpinSegment,position} from './game.mjs';
import {stepExit} from './steps.mjs';
import {linkedStep} from './stroking.mjs';
import {jumpFor,bladeDirection,entryJump,onEdge,keyOf,stageCount} from './badge-goals.mjs';
import {wizard} from './catalog.mjs';
import {backflip} from './backflip.mjs';
import {TICKS} from './time.mjs';
import {recordInputs,matchPlayer} from './match-input.mjs';
import {evaluatePCS} from './pcs.mjs';
import {badgeRules,badgeTiming} from './generated/badges.mjs';

const good=r=>r.quality==='good'||r.quality==='perfect';
const epsilon=1e-6;
const flat=g=>!g.foot&&g.edge==='Flat'&&g.pose==='neutral';
const stance=(m,side)=>({foot:m[side+'Foot'],back:m[side+'Back'],edge:m[side+'Edge']});
const matchesPose=(g,r)=>r.feet===(g.foot?1:2)&&r.poses.includes(g.pose)&&
 (g.pose!=='catch'||(g.arms.L==='grab')!==(g.arms.R==='grab'));

// The engine records the step it actually performed. Verify the corresponding
// transfer at exit, rather than counting a buffered command as a step.
function validStep(key,from,to,twizzle,r){
 if(!from.foot||!to.foot||!onEdge(to,stepExit(key,from)))return false;
 if(key==='crossRoll')return from.edge==='Outside';
 if(key==='twizzle')return !!twizzle&&!twizzle.single&&
  twizzle.complete+epsilon>=(r.turns??1)&&(r.step!=='twizzle'||twizzle.released);
 return true;
}

// The 48 s cut closes input. The same match engine finishes any landing
// already in flight before we judge the final score, including in the demo.
class FreeSkate extends Game{
 #inputs;
 constructor(id){
  super('match');
  this.rule=badgeRules[id];this.exercise=id;this.family=this.rule.field;
  Object.assign(this,this.rule.start);
  this.setMusicLimit(wizard.durationFrames);
  this.#inputs=recordInputs(this);
  this.result=null;
  this.trial={successes:0,done:false,failed:false};
 }
 advance(delta){
  if(this.ended)return;
  super.advance(delta);
  if(!this.ended)return;
  // Use the SP judge on the whole 48-second cut. Keep the input tape
  // transient and the technical ledger separate from the combined score.
  const {format,limit,now:end,score}=this;
  const play=matchPlayer({format,limit,end,events:this.#inputs},{start:this.rule.start});
  this.result=evaluatePCS({format,limit,end,score,play,musicEnd:this.stoppedAt??limit});
  this.#inputs=null;
  const done=this.stoppedAt==null&&this.result.total>=this.rule.threshold;
  Object.assign(this.trial,{done,failed:!done,successes:Number(done)});
 }
}

// A trial observes the same resolved actions as practice. Discarding an
// unfinished sequence never changes the skater, the clock or past successes.
class TrialGame extends Game{
 constructor(id,{finishOnPass=false,demo=false}){
  super('practice');
  this.finishOnPass=finishOnPass;this.demo=demo;
  const r=this.rule=badgeRules[id];
  this.exercise=id;this.family=r.field;
  Object.assign(this,r.start);
  this.progressTotal=stageCount(r);
  this.trial={successes:0,done:false,failed:false,progress:0,value:0,
   entry:'',exit:'',step:'',startSpeed:this.speed,endSpeed:null,resetting:false};
  // These two lessons open already balanced on the outside edge. A first
  // tap on that blade should roll the edge as it does during a glide.
  if(r.kind==='edges')this.started=true;
  this.pinJump();
 }
 // After unrelated jumps, bring back the chosen target. Link exercises
 // show the next takeoff in the command, including the single-jump cue.
 pinJump(){
  const r=this.rule;
  const code=r.kind==='axelSequence'?r.jumps[Number(this.link&&this.trial.progress>0)]:
   r.kind==='jumpChain'?r.jumps[this.link?this.trial.progress:0]:r.jump;
  if(!code)return;
  this.pinned=jumpFor(code);
  this.goal=r.jumps?r.turns:r.jumpTurns??r.rotations?.[Math.min(this.trial.successes,r.required-1)]??1;
 }
 advance(dt){
  super.advance(dt);
  if(this.air)return;
  // Drop the cue as soon as its follow-up can no longer connect. A step
  // already started in time is judged at its exit, including a long twizzle.
  if(this.trial.progress&&(
   (this.rule.kind==='jumpChain'||this.rule.kind==='axelSequence')&&!this.link||
   this.rule.kind==='stepChain'&&!this.motion&&!this.twizzle&&!linkedStep(this.stepRun,this.now)
  ))this.resetSequence();
  this.pinJump();
 }
 resetSequence(completed=false){
  // Each jump setup is a separate checkpoint. A mistake while setting
  // up the next one should not erase the entries already demonstrated.
  if(completed||this.rule.kind!=='entries')this.trial.progress=0;
  this.priorStep=null;
 }
 pass(){
  if(this.outro)return;
  const r=this.rule,t=this.trial;
  t.successes++;
  t.done=!r.rotations||t.successes>=r.required;
  this.resetSequence(true);
  // Lock on the exact successful tick, before Game.advance can promote a
  // buffered stroke, turn or linked jump. Demo tapes keep their own cut.
  if(this.finishOnPass&&t.successes===r.required)this.beginOutro();
  else if(!this.demo&&r.reset&&t.successes<r.required){
   // Rehearsals show a single phrase. In the live drill, require a
   // separate physical entry for every repetition, even if Pose or Arm
   // remains held at the end of the previous one.
   this.beginReset();
  }
 }
 input(code,down){
  if(this.trial.resetting)return;
  super.input(code,down);
  // A second key can flush a passing spin exit and begin another chord
  // in the same input call. Drop its deadline before settling the pose.
  if(this.outro||this.trial.resetting)this.pending=null;
 }
 act(key,...args){
  if(this.outro||this.trial.resetting)return;
  const deferred=this.busy||this.air||this.twizzle,spin=this.spin,foot=this.foot;
  this.turnExit=!!spin&&key==='Turn';
  super.act(key,...args);
  this.turnExit=false;
  if(deferred)return;
  const r=this.rule,t=this.trial;
  if(spin){
   if(this.spin&&this.foot!==foot)this.changeFoot(spin);
   return;
  }
  if(this.air||this.spin||this.twizzle||this.motion){
   this.hold=null;
   if(this.family==='glide')t.value=0;
  }
  if(this.spin){
   this.resetSequence();
   this.spinMark={tucked:false,rpm:this.spin.entryRate};
   if(r.kind==='flyingSpin')this.spinMark.invalid=!this.spin.flying||keyOf(this.pose)!==r.sequence[0];
   return;
  }
  if(!t.progress)return;
  const m=this.motion;
  // A rejected chord does not change blades. Preserve completed steps
  // so the player can correct the key before the ordinary link expires.
  if((key==='Turn'||key==='Jump')&&!m&&!this.air&&!this.twizzle)return;
  switch(r.kind){
   case 'stepChain':
    if(!m?.stepKey&&!this.twizzle)this.resetSequence();
    break;
   case 'jumpChain':
    if(!this.air)this.resetSequence();
    break;
   case 'axelSequence':
    if(t.progress===1&&m?.stepKey==='mohawk'&&this.sequence&&this.link)t.progress=2;
    else if(!this.air)this.resetSequence();
    break;
   case 'flat':case 'turn':case 'alternate':case 'edges':case 'entries':
    if(!m||m.kind==='abortFlip')this.resetSequence();
    break;
  }
 }
 finish(){
  super.finish();
  const r=this.rule,result=this.last,t=this.trial;
  if(r.kind==='recovery'&&result.kind==='acro'){
   t.value=0;this.hold=null;
   if(good(result)&&!result.fall)this.pass();
   else this.resetSequence();
   return;
  }
  if(!good(result)||result.kind!=='jump')return this.resetSequence();
  const code=result.trick.code;
  switch(r.kind){
   case 'jump':
    // The landing itself selects the stage. Neither a higher revolution
    // count nor an earlier clean target can stand in for the requested jump.
    if(code===r.jump&&result.turns===r.rotations[t.successes]){
     this.pass();
     this.pinJump();
    }
    return;
   case 'jumpChain':
    // Each accepted landing must be the next member of this same chain.
    if(!result.combo)t.progress=0;
    if(result.combo!==t.progress||code!==r.jumps[t.progress]||result.turns!==r.turns)break;
    if(++t.progress===r.jumps.length)this.pass();
    return;
   case 'axelSequence':
    if(!result.combo){
     t.progress=Number(code===r.jumps[0]&&result.turns===r.turns);
     return;
    }
    if(result.combo===1&&this.sequence&&t.progress===2&&code===r.jumps[1]&&result.turns===r.turns)return this.pass();
    break;
   case 'spinJump':
    // The approach is free. Only the first actual jump after a credited
    // spin counts, with the same rotation and landing call as practice.
    if(t.progress&&code===r.jump&&result.turns===r.jumpTurns)return this.pass();
    break;
  }
  this.resetSequence();
 }
 // Return through a two-foot glide, with no teleport, buffered presses,
 // fake input events or credit for automated transfers. Speed and fatigue
 // carry over except in exercises with a paced start.
 beginReset(){
  this.clearKeys();
  this.hold=null;this.trial.value=0;
  this.chain=[];this.linkEnd=-1;this.sequence=false;
  this.noteEnd=this.idle=0;
  this.trial.resetting=true;
 }
 resetTick(dt){
  const r=this.rule,t=this.trial,start=r.start;
  if(!this.motion){
   // Let the landing check finish before the first transfer.
   if(this.busy||this.last&&this.now-this.last.at<badgeTiming.checkTicks)return super.integrate(dt);
   if(!flat(this)){
    if(r.coastTicks){
     // Keep the actual speed until the landing check is over. Glide to
     // the start speed while lowering the free leg onto the ice.
     t.endSpeed=this.speed;t.endStamina=this.stamina;
     this.grip=null;this.setPose('neutral');
     this.move('set',null,this.back,'Flat',r.coastTicks,0);
    }else super.act('AK');
   }else if(this.back!==start.back)super.act('Turn');
   else if(start.foot)super.act(start.foot+'K',bladeDirection(start));
   else{t.resetting=false;return super.integrate(dt)}
   this.noteEnd=0;
  }
  const m=this.motion,elapsed=this.now+dt-m.start;
  super.integrate(dt);
  if(r.coastTicks&&m.kind==='set'){
   const u=Math.min(1,elapsed/m.duration);
   const fade=u*u*(3-2*u);
   this.speed=t.endSpeed+(start.speed-t.endSpeed)*fade;
   this.stamina=t.endStamina+(start.stamina-t.endStamina)*fade;
  }
  if(elapsed+epsilon>=m.duration&&onEdge(this,start)){
   t.resetting=false;t.startSpeed=this.speed;
   // Game awards a finishing twizzle on the exit tick. Keep the step
   // record through that tick, then start the next sequence independently.
   this.stepRun=this.stepCredit=null;
   // Begin every speed trial at the same pace, regardless of how
   // long the player waits before choosing a support foot.
   if(r.coastTicks){
    this.speed=t.startSpeed=start.speed;this.started=false;
    this.stamina=start.stamina;this.idle=0;
   }
  }
 }
 integrate(dt){
  if(this.trial.resetting)return this.resetTick(dt);
  const motion=this.motion,twizzle=this.twizzle,spin=this.spin;
  super.integrate(dt);
  if(this.air||this.outro)return;
  if(this.rule.kind==='recovery')this.trial.progress=Number(this.stamina+epsilon>=backflip.minimumStamina);
  if(spin)return this.spinTick(spin,dt);
  if(twizzle){
   if(this.family==='step'||this.rule.kind==='stepChain')this.trial.value=Math.abs(twizzle.turns);
   if(twizzle.complete)this.stepEnd(this.stepRun,twizzle);
   return;
  }
  if(motion){
   if(this.now+dt+epsilon>=motion.start+motion.duration)this.motionEnd(motion);
   return;
  }
  if(this.busy||!this.started)return;
  if(this.family==='glide'&&this.rule.seconds)this.glideTick(dt);
  else if(this.rule.aboveSpeed!=null)this.poseTick(dt);
 }
 motionEnd(m){
  const t=this.trial,r=this.rule;
  if(r.kind==='alternate'){
   // The first blade choice and an edge roll are not pushes. Count
   // actual acceleration strokes only, after the weight transfer ends.
   if(m.kind!=='stroke'||m.fromFoot===m.toFoot||!m.toFoot)return this.resetSequence();
   t.progress=Math.min(r.pushes,t.progress+1);
   if(t.progress>=r.pushes&&this.speed>=r.minSpeed){
    t.endSpeed=this.speed;
    this.pass();
   }
  }else if(r.kind==='flat'){
   // A full transfer begins on two blades. Merely crossing the requested
   // foot in a series of strokes cannot arm the final two-foot hold.
   const support=r.supports[t.successes];
   if(this.foot===support&&(!m.fromFoot||t.progress===1))t.progress=1;
   else if(t.progress===1&&m.fromFoot===support&&flat(this)){
    t.progress=2;t.startSpeed=this.speed;
   }else this.resetSequence();
  }else if(r.kind==='turn'){
   this.turnReady=m.stepKey==='turn'&&!m.fromFoot&&flat(this)&&m.fromBack!==m.toBack&&m.toBack===(t.progress%2===0);
  }else if(m.stepKey)this.stepEnd(m);
 }
 glideTick(dt){
  const t=this.trial,r=this.rule;
  let ok;
  if(r.kind==='flat')ok=t.progress===2&&flat(this);
  else if(r.kind==='turn')ok=this.turnReady&&flat(this)&&this.back===(t.progress%2===0);
  else if(r.kind==='entries')ok=onEdge(this,entryJump(r,t.progress))&&this.pose==='neutral';
  else{
   if(this.foot!==r.foot)this.resetSequence();
   ok=this.foot===r.foot&&this.edge===r.edges[t.progress];
  }
  if(!ok){this.hold=null;t.value=0;return}
  this.hold=(this.hold??0)+dt;t.value=this.hold/TICKS;
  if(t.value+epsilon<r.seconds)return;
  this.hold=null;t.value=0;
  if(r.kind==='turn')this.turnReady=false;
  if(r.kind==='flat'||++t.progress===this.progressTotal)this.pass();
  else if(r.kind==='entries')this.beginReset();
 }
 stepEnd(m,twizzle){
  const t=this.trial,r=this.rule,k=m.stepKey;
  if(!r.step&&!r.steps)return;
  const from=stance(m,'from'),to=stance(m,'to');
  if(!validStep(k,from,to,twizzle,r))return this.resetSequence();
  t.entry=position(from);t.exit=position(to);t.step=k;
  if(r.kind==='step'&&k===r.step)this.pass();
  if(r.kind!=='stepChain')return;
  const count=this.stepRun.count;
  if(k!==r.steps[t.progress]||t.progress&&count!==this.priorStep+1)this.resetSequence();
  if(k!==r.steps[t.progress])return;
  this.priorStep=count;
  if(++t.progress===r.steps.length)this.pass();
 }
 spinTick(s,dt){
  if(this.family!=='spin'&&this.rule.kind!=='flyingSpin')return;
  const t=this.trial,r=this.rule,a=this.spinMark;
  if(a.invalid)return;
  const pose=keyOf(this.pose);
  t.value=currentSpinSegment(this).turns;
  if(r.kind==='flyingSpin'){
   // Flying revolutions do not count. Each position must be sustained
   // on the landing foot without an intermediate hop or a third pose.
   if(s.changes||s.hops||!r.sequence.includes(pose)||(pose===r.sequence[1]&&!t.progress)||
      (pose===r.sequence[0]&&a.changed)){a.invalid=true;return}
   if(this.now+dt<=s.start+SPIN_HOP_TICKS+epsilon){a.airTurns=t.value;t.value=0;return}
   if(pose===r.sequence[0])t.value-=a.airTurns??0;
   else a.changed=true;
   if(pose===r.sequence[t.progress]&&t.value+epsilon>=r.turns)t.progress++;
  }else if(r.kind==='spin'){
   if(pose===r.pose&&t.value+epsilon>=r.turns)t.progress=1;
  }else if(r.kind==='spinSpeed'){
   const tucked=this.arms.L==='tuck'&&this.arms.R==='tuck';
   if(tucked!==a.tucked){a.rpm=a.priorRate??s.entryRate;a.tucked=tucked}
   if(!t.progress&&tucked&&s.rpm>a.rpm+r.rateDelta)t.progress=1;
   if(t.progress===1&&!tucked&&s.rpm<a.rpm-r.rateDelta)t.progress=2;
   a.priorRate=s.rpm;
  }else if(r.kind==='changeFoot'){
   if(pose!==r.pose){a.invalid=true;return}
   if(t.value+epsilon>=r.turns)t.progress=s.changes?2:1;
  }else if(pose===r.sequence[t.progress]&&t.value+epsilon>=r.turns)t.progress++;
 }
 changeFoot(s){
  const t=this.trial,r=this.rule,a=this.spinMark;
  t.value=0;
  if(r.kind==='flyingSpin')a.invalid=true;
  if(r.kind==='changeFoot'){
   if(t.progress!==1||s.changes!==1||keyOf(this.pose)!==r.pose)a.invalid=true;
  }
  if(r.kind==='combination'){
   if(r.sequence[t.progress]!=='changeFoot'||keyOf(this.pose)!==r.sequence[t.progress-1])a.invalid=true;
   else t.progress++;
  }
 }
 endSpin(){
  const s=this.spin;
  super.endSpin();
  const t=this.trial,r=this.rule;
  if(r.kind==='spinJump'){
   t.progress=Number(good(this.lastAction)&&Math.abs(s.turns)+epsilon>=r.turns);
   return;
  }
  if(this.family!=='spin'&&r.kind!=='flyingSpin')return;
  if(!(this.turnExit||s.exitOnLanding)||this.spinMark.invalid||Math.abs(s.turns)+epsilon<r.turns)
   return this.resetSequence();
  if(t.progress===(this.progressTotal||1))this.pass();
  else this.resetSequence();
 }
 poseTick(dt){
  const t=this.trial,r=this.rule;
  if(r.preparation){
   // Count reaching the low backbend/spiral immediately. The second
   // half of the ring follows only the final, uninterrupted hold.
   const preparing=this.pose===r.preparation;
   if(preparing||!matchesPose(this,r))t.progress=Number(preparing&&enoughSpeed(this.speed,r.aboveSpeed));
   if(!t.progress){this.hold=null;t.value=0;return}
  }
  const valid=matchesPose(this,r);
  if(!valid||!enoughSpeed(this.speed,r.aboveSpeed)){this.hold=null;t.value=0;return}
  // A held posture earns one hit. Only another physical entry can earn
  // the next one, even if a player stays in the same pose for minutes.
  const key=this.poseAt;
  if(this.hold?.key!==key){
   this.hold={key,ticks:0,checked:false};
  }
  if(this.hold.checked)return;
  dt=Math.min(dt,r.seconds*TICKS-this.hold.ticks);
  this.hold.ticks+=dt;t.value=this.hold.ticks/TICKS;
  if(t.value+epsilon<r.seconds)return;
  this.hold.checked=true;
  this.pass();
 }
}

export function createTrial(id,options={}){
 if(!Object.hasOwn(badgeRules,id))throw new RangeError('Unknown badge exercise');
 const game=badgeRules[id].kind==='free'?new FreeSkate(id):new TrialGame(id,options);
 return {game,state:game.trial};
}
