import {choreography,sections} from './generated/elements.mjs';
import {phrases,startPassage,currentPhrase,rememberPassage} from './phrases.mjs';
import {editor} from './generated/interface.mjs';
import {poseDirections,gripPoses as grabs,spinFamily,hasSpinCombo} from './spins.mjs';
import {backflip,backflipIssue,backflipLandingIssue,canTakeOff,launchBackflip} from './backflip.mjs';
import {advanceTrack} from './track.mjs';
import {turnSign,travelFraction,linkedStep} from './stroking.mjs';
import {stepExit,stepFor,opposite,edgeFor} from './steps.mjs';
import {postScore,creditStep} from './technical-score.mjs';
export {mixedStepBonus,practiceLogLimit} from './technical-score.mjs';
import {rememberForm} from './form-mark.mjs';
import {quantize,TICKS} from './time.mjs';
import {tricks,jumpsByMotion,launch,evaluate,targets,windowFor} from './physics.mjs';
import {arrows,heldDirection,maxInputSlots} from './command.mjs';
import {readInput,chordDeadline,queuedJump,dispatch,buffer,flush,transferTicks} from './game-input.mjs';
export {keys,dirs,arrows,GRACE} from './command.mjs';
import {advanceFlyingEntry,SPIN_HOP_TICKS} from './spin-flight.mjs';
export {SPIN_HOP_TICKS};
import {canJump,resourceUnits,poseFloor,enoughSpeed,cleanLanding,spinExitSpeed,spinPoints,SecondHalf,glideRecovery,poseRecovery,pushGain} from './rules.mjs';
import {initial,input,glide,recovery,jump as jumpRules,spin,steps as footwork,scoring} from './generated/balance.mjs';
const {twizzle}=footwork;
const {rotation}=spin;
export const PRE=14, LINK=input.linkTicks, CHORD=input.chordTicks;
// The EX ceiling bounds imported audio. A gala runs on the selected track's clock.
export const LIMITS=Object.freeze({SP:160*TICKS,FS:240*TICKS,EX:600*TICKS});
export const LIMIT=LIMITS.SP;
export const SHORTAGE_TICKS=30;
const footName=f=>f==='L'?'Left Foot':f==='R'?'Right Foot':'Two Feet';
export const position=t=>(t.back?'Backward ':'Forward ')+footName(t.foot)+(t.foot?' '+(t.edge||'Flat'):'');
export const {poseNames}=choreography;
export const glides={...poseNames,...choreography.glideNames};
const eps=1e-6;
const clamp=x=>Math.min(100,Math.max(0,x));
const round=x=>Math.round(x*100)/100;

const changes=group=>new Map(Object.values(sections[group]).flatMap(({change:c})=>
 c?[[c.from+':'+c.seq,c.pose]]:[]));
const steps=sections['Steps'];
const spinChanges=changes('Spins'),glideChanges=changes('Choreo');
const raisedArms={7:'tanoL',8:'rippon',9:'tanoR'};
export const MAX_JUMP_CHAIN=scoring.maxJumpChain;
const armLabels={...editor.arms,normal:''};

// Most steps use a full simulation tick. Reuse its exact exponential while
// keeping the analytic integral for fractional contacts and seeks.
const fullResponse=1-Math.exp(-1/rotation.responseTicks);
function strokeProgress(elapsed,duration){
 const x=Math.min(1,Math.max(0,(elapsed-2)/(duration-4)));
 return x*x*(3-2*x);
}

// A change takes effect immediately, but only a pose that has actually
// rotated gets a segment. A same-frame release and regrip leave no residue.
export function currentSpinSegment(g){
 const part=g.spin?.segments.at(-1);
 return part&&part.pose===g.pose&&part.foot===g.foot?part:null;
}

export class Game{
 constructor(mode='practice',format='SP',{analysisOnly=false}={}){
  // The editor computes a score on every edit. Its playback factory creates
  // a separate, fully animated instance only when the user requests a view.
  this.analysisOnly=analysisOnly;
  this.format=mode==='plan'&&format==='EX'?'EX':format==='FS'?'FS':'SP';
  this.mode=mode;this.now=this.distance=0;this.speed=mode==='practice'?initial.practiceSpeed:initial.matchSpeed;
  this.stamina=initial.stamina;this.fixed=false;this.unlimitedStamina=this.format==='EX';
  this.back=false;this.foot='L';this.edge='Outside';this.pose=this.poseFrom='neutral';this.poseAt=-100;
  this.arms={L:'free',R:'free'};this.grip=this.armBuffer=null;
  this.motion=this.air=this.last=this.spin=this.twizzle=this.pending=this.lastAction=null;
  this.strokeEnd=-Infinity;this.queue=[];this.events=[];this.held=new Set();this.moves=[];this.log=[];
  this.pinned=tricks[0];this.goal=2;this.note='';this.noteAt=this.noteEnd=this.recovery=0;
  this.noteResource=this.shortage=null;
  this.score=0;this.counts={};this.chain=[];this.linkEnd=-1;this.ended=false;this.falls=0;this.choreoAt=0;this.idle=0;
  this.secondHalf=new SecondHalf(this.format,LIMITS[this.format]);
  this.limit=mode==='match'||mode==='plan'?LIMITS[this.format]:Infinity;
 }
 setMusicLimit(ticks){
  if(!['match','plan'].includes(this.mode)||this.now||!Number.isFinite(ticks))return;
  this.limit=Math.min(LIMITS[this.format],Math.max(1,Math.ceil(ticks)));
  this.secondHalf=new SecondHalf(this.format,this.limit);
 }
 get dir(){return heldDirection(this.held)}
 get turnHeld(){return this.held.has('ShiftLeft')||this.held.has('ShiftRight')}
 get busy(){return !!this.motion||this.recovery>this.now+eps}
 get moving(){return this.motion?.kind==='stroke'}
 get focus(){return this.air?.trick||this.pinned}
 get preview(){return this.air?.jump||launch(this.focus.code,this.speed,this.stamina,this.link?this.chain.length:0)}
 get link(){return this.chain.length>0&&this.now<=this.linkEnd+eps}
 get jumpSlots(){return this.format==='EX'?Infinity:MAX_JUMP_CHAIN-this.chain.length}
 get remaining(){return Math.max(0,this.limit-this.now)}
 get stateName(){return this.choreo?.manual?phrases[currentPhrase(this)]:this.air?this.air.trick.name+(this.now<this.air.lift?' Setup':this.air.open!=null?' Opening':this.air.close!=null?' Pull In':' Airtime'):this.spin?poseNames[this.pose==='neutral'?'up':this.pose]+' Spin':this.twizzle?'Twizzle':glides[this.pose]}
 record(key){if(this.analysisOnly)return;this.events.push({key,at:Math.floor(this.now+eps)});if(this.events.length>maxInputSlots+1)this.events.shift()}
 notify(text,duration=100,resource=null){
  // Repeated taps during the same check must not restart the first flash.
  if(!resource||resource!==this.noteResource||this.now-this.noteAt>=SHORTAGE_TICKS)
   this.noteAt=this.now;
  this.note=text;this.noteEnd=this.now+duration;this.noteResource=resource;
 }
 // A refusal is a visual reaction. Do not restart it on repeated taps
 // or reserve input time that would block a corrected command.
 beginCheck(check){
  if(!this.shortage||this.now-this.shortage.at>=SHORTAGE_TICKS)
   this.shortage={...check,at:this.now};
 }
 reportShortage({speed,stamina,meterOnly=false}){
  const reason=stamina?'stamina':'speed';
  this.beginCheck({reason});
  const text=[speed&&'Low Speed',stamina&&'Low Stamina'].filter(Boolean).join(' · ');
  this.notify(meterOnly?'':text,TICKS,speed&&stamina?'both':reason);
 }
 clearKeys(){if(this.outro)return;this.releaseLine();this.held.clear();this.moves=[];this.queue=[];this.pending=null;this.hand(false);if(this.twizzle)this.twizzle.finish=true}
 setPose(p){
  // Moving glides share poses with other actions. Only gate skating, never
  // a stationary spin. A slow attempt settles on the intended blade(s).
  if(!this.spin&&glide.aboveSpeed[p]!=null&&!enoughSpeed(this.speed,poseFloor(p))){
   this.reportShortage({speed:true});
   p='neutral';
  }
  if(p===this.pose)return;
  if(!this.air)rememberForm(this);
  this.poseFrom=this.pose;this.pose=p;this.poseAt=this.now;this.choreoAt=this.now;
  this.glideCall=null;
  if(this.freePractice&&!this.spin)this.poseEffort={};
  if(this.spin)this.spin.poses.add(p);
 }
 // Drills and badges use their own setup.
 startPractice(){this.freePractice=true;this.unlimitedStamina=true;this.stamina=100;this.poseEffort={}}
 spend(cost,owner){
  // Practice retains the signed, unclamped change on the current element.
  // Coasting between elements has no owner and cannot alter a past result.
  if(this.freePractice){
   const action=owner??this.spin??this.twizzle??this.air??this.motion;
   if(action)action.staminaDelta=(action.staminaDelta??0)-cost;
  }
  if(!this.fixed&&!this.unlimitedStamina)this.stamina=clamp(this.stamina-cost);
 }
 lose(n){if(!this.fixed)this.speed=clamp(this.speed-n)}
 add(r){
  if(this.freePractice&&!r.aborted){
   const action=r.kind==='glide'?this.poseEffort:this.spin??this.twizzle??this.motion;
   if(action)r.staminaDelta=action.staminaDelta;
  }
  postScore(this,r);
 }
 award(name,score,tip,kind='step'){
  const r={label:name,kind,score,quality:'good',verdict:'Valid',tip};
  if(kind==='step')creditStep(this,r);
  if(kind==='glide'){r.pose=this.pose;this.glideCall=r}
  this.add(r);
 }
 chordDeadline(p){chordDeadline(this,p)}
 input(code,down){readInput(this,code,down)}
 hand(down,d=5){
  if(!down)this.armBuffer=null;
  if(this.air?.trick.family==='acro'||this.motion?.kind==='abortFlip')return;
  // A focus change with free hands isn't a command. Recording a phantom
  // release would interrupt the finish even though the replay has no input.
  if(!down&&!this.air&&!this.grip&&this.handDir==null&&this.arms.L==='free'&&this.arms.R==='free')return;
  if(!this.air)rememberForm(this);
  const a=this.air;
  if(!down){
   this.arms.L=this.arms.R='free';
   if(this.grip){const base=this.grip;this.grip=null;this.setPose(base)}
   if(a&&a.close!=null&&a.open==null)this.axis(false);
   this.handDir=null;
   return;
  }
  this.handDir=d;
  // A fresh hold after a queued Jump belongs to that command. An active
  // flight still has priority until its own Arm release, except for Euler.
  if(!a||a.open!=null||a.trick.code==='Eu'){
   const next=this.pending?.acts.has('Jump')?this.pending:this.queue.findLast(queuedJump);
   if(next){this.armBuffer=next;return}
  }
  const variant=raisedArms[d]||'normal';
  const catchFoot=!a&&this.foot&&grabs[this.pose]&&[4,5,6].includes(d);
  if(catchFoot){
   this.arms.L=d===6?'free':'grab';this.arms.R=d===4?'free':'grab';
   this.lastGripDir=d;this.grip=this.pose;this.setPose(grabs[this.pose]);return;
  }
  this.arms.L=variant==='rippon'||variant==='tanoL'?'raise':'tuck';
  this.arms.R=variant==='rippon'||variant==='tanoR'?'raise':'tuck';
  if(!a||a.trick.code==='Eu')return;
  if(this.now>=a.lift-eps)this.axis(true,variant);
  else if(a.lift-this.now<=input.armBufferTicks+eps)this.armBuffer=a;
  else this.notify('Pull in after takeoff.',30);
 }
 dispatch(source,...args){dispatch(this,source,...args)}
 buffer(key,d,seq,foot,assisted){buffer(this,key,d,seq,foot,assisted)}
 flush(){flush(this)}
 axis(down,v='normal'){
  const a=this.air;if(!a||a.trick.code==='Eu'||a.trick.family==='acro')return;
  const f=quantize(this.now-a.lift);
  if(f<0)return;
  if(down&&a.close==null){
   a.close=f;this.noteEnd=0;
  }else if(!down&&a.close!=null&&a.open==null){a.open=f;return}else return;
  a.variant=v;
  a.jump=launch(a.trick.code,a.jump.speed,a.jump.stamina,a.combo,v);
  if(!this.analysisOnly)a.target=targets(a.jump).find(t=>t.turns===a.goal);
 }
 act(key,d=5,seq='',foot=null,assisted=false){
  if(this.ended||this.outro)return;
  if(this.noteResource&&!this.busy)this.noteEnd=0;
  const wasSkating=this.started;
  this.started=true;
  if(this.air){
   const early=this.now>=this.air.lift-eps;
   const transfer=key==='Turn'&&d===2&&foot==='L'&&!seq;
   const late=this.air.lift+this.air.jump.frames-this.now<=6;
   if((early&&(key==='Jump'&&seq||transfer))||(late&&['Jump','LK','RK','Turn','AK'].includes(key)))
    this.buffer(key,d,seq,foot,assisted);
   return;
  }
  if(this.twizzle){
   // After releasing the twizzle, let the next step wait for the
   // skater to finish the current revolution on the same blade.
   if(this.twizzle.finish&&key==='Turn')this.buffer(key,d,seq,foot,assisted);
   this.twizzle.finish=true;return;
  }
  if(this.spin){
   if(key==='Turn'){
    // Honor the press without cancelling the airborne part of a hop.
    if(this.spin.hop!=null){this.spin.exitOnLanding=true;return}
    return this.endSpin();
   }
   if(key==='Jump'){
    if(this.spin.hop!=null)return;
    if(this.stamina<spin.cost.hop)return this.reportShortage({stamina:true});
    rememberForm(this);this.spend(spin.cost.hop);this.spin.hop=this.now;this.spin.hops++;
   }else if(key==='Pose'){
    // Use a full motion to preserve all existing one-direction poses.
    const variation=spinChanges.get(this.pose+':'+seq);
    if(variation&&!this.grip)this.setPose(variation);
    else this.body(d);
   }
   else if(['LK','RK'].includes(key)&&this.foot!==key[0]){
    if(!this.air)rememberForm(this);
    this.foot=key[0];this.spin.changeAt=this.now;this.spin.changes++;this.spend(spin.cost.changeFoot);this.notify('Change of Foot · '+footName(this.foot),35)
   }
   return;
  }
  if(this.busy){
   if(this.recovery-this.now>20&&(this.last?.kind!=='acro'||this.last.fall)){
    if(key!=='Jump'||this.mode!=='practice')this.notify('Recovering balance.',30);
    return;
   }
   this.buffer(key,d,seq,foot,assisted);return;
  }
  if(key==='Jump'&&seq===backflip.seq)return this.beginBackflip();
  // An explicit skate in a Turn chord always requests a transfer. An
  // occupied target must not perform a different one-foot turn and
  // leave the skater facing the wrong way for the next attempt.
  if(key==='Turn'){
   if(!this.foot&&(foot||seq==='236'||seq==='214'))return this.notify('Enter on one foot.');
   if(foot&&foot===this.foot){
    const target=foot==='L'?'R':'L',name=steps[stepFor(d,true)].name;
    return this.notify(name+' · '+footName(target)+' · '+(d===5?'':arrows[d]+'+')+'Turn+'+target+'K');
   }
  }
  this.releaseLine();
  this.idle=0;
  if(key==='Jump'){
   const t=jumpsByMotion(seq).find(t=>t.back===this.back&&t.foot===this.foot&&t.edge===this.edge);
   if(t)this.beginJump(t,assisted);
   return;
  }
  // A direct transfer off the landing edge keeps an Axel sequence
  // alive. No other intervening turn, glide command or push may do so.
  if(key==='Turn'&&d===2&&foot==='L'&&!seq&&this.link&&this.foot==='R'&&this.back&&this.edge==='Outside'){
   this.sequence=true;this.setPose('neutral');this.move('turn','L',false,'Outside',18,0,'mohawk');
   this.lose(footwork.sequence.drag);this.spend(footwork.sequence.cost);this.notify('Jump Sequence',32);return;
  }
  this.chain=[];this.linkEnd=-1;this.sequence=false;
  if(key==='Pose'){
   const variation=glideChanges.get(this.pose+':'+seq);
   if(variation&&this.foot&&!this.grip)this.setPose(variation);
   else if(seq==='236'&&this.foot){this.setPose('up');this.startTwizzle(1,true)}
   else if(!seq&&d===5&&this.pose==='neutral'&&!this.grip&&this.held.has('KeyA')&&this.mode!=='plan'){
    // A tap stays a neutral pose. Holding requests a moving passage
    // from the same animation bank as a coach-authored program.
    this.lineAt=this.now+input.choreographyHoldTicks;
   }else this.body(d);
   return;
  }
  if(key==='Turn'){
   if((seq==='236'||seq==='214')&&this.foot){this.startTwizzle(seq==='236'?1:-1);return}
   const swap=foot&&this.foot&&foot!==this.foot;
   const k=!this.foot||this.edge==='Flat'?'turn':stepFor(d,swap);
   const spec=steps[k],name=spec?.name??'Skating Turn';
   const exit=stepExit(k,this);
   const rule=spec?.transfer?footwork.transfer:k==='turn'?footwork.turn:swap?footwork.twoFeet:footwork.oneFoot;
   this.setPose('neutral');this.grip=null;
   this.move(spec?.transfer?'step':'turn',exit.foot,exit.back,exit.edge,spec?.transfer?transferTicks(spec):18,0,k);
   this.lose(rule.drag);this.spend(rule.cost);
   if(rule.score!=null)this.award(name,rule.score,position(this));
   else this.stepCredit=null;
   this.notify(name+' · '+position(this),45);return;
  }
  if(key==='AK'||key==='Fly'){
   if(seq==='236'||seq==='214'){
    const sign=seq==='214'?-1:1;
    if(!this.foot){
     if(!this.freePractice)return this.notify('Enter on one foot.');
     this.beginCheck({reason:'support',sign});
     this.practiceCueSince=this.now;
     return this.notify('',0);
    }
    this.startSpin(sign,key==='Fly');return;
   }
   const kind=({8:'eagleOut',2:'eagleIn',4:'bauerL',6:'bauerR',1:'lungeL',3:'lungeR'})[d]||'neutral';
   this.grip=null;this.move('set',null,this.back,'Flat',12,0);this.setPose(kind);
   return;
  }
  const f=key[0],curve=seq==='236'||seq==='214';
  // Resolve after the chord and any prior weight transfer, never on keydown.
  // The first tap from the idle start selects a skate. A neutral repeat
  // rolls that blade. A direction always specifies its edge independently.
  const toggle=wasSkating&&this.foot===f&&d===5&&!seq&&this.pose==='neutral';
  const edge=toggle?opposite(this.edge):edgeFor(f,curve?seq==='236'?6:4:d);
  const stroke=!!this.foot&&this.foot!==f&&!curve;
  this.grip=null;this.setPose('neutral');
  const path=curve?(seq==='236'?'curve':'reverseCurve'):null;
  this.move(stroke?'stroke':'set',f,this.back,edge,stroke?18:10,stroke?pushGain(this.speed,this.stamina):0,path);
  if(curve){this.lose(footwork.curve.drag);this.spend(footwork.curve.cost);this.award('Curved Step',footwork.curve.score,position(this))}
 }
 body(d){
  let p=poseDirections[d]||'neutral';
  if(this.grip){
   if(d===8&&this.arms.L==='grab'&&this.arms.R==='grab')p=this.grip==='side'?'I':'biellmann';
   else if(d===4&&this.grip==='camel')p='donut';
   else {this.notify('Release the skate before changing position.',48);return}
  }else if(this.pose==='lowback'&&d===7&&!this.spin)p='hydro';
  else if(this.pose.startsWith('bauer')&&(d===4||d===5))p=(d===4?'bauerLay':'bauer')+this.pose.slice(-1);
  else if(!this.foot&&!this.spin&&p!=='neutral'&&p!=='up'){this.notify('Select the skating foot first.');return}
  this.setPose(p);
  // Resolve a catch requested while its preparatory pose was buffered.
  if(grabs[p]&&!this.grip&&this.handDir!=null&&this.held.has('KeyS'))this.hand(true,this.handDir);
 }
 releaseLine(){
  this.lineAt=null;
  if(!this.choreo?.manual)return;
  if(!this.air)rememberForm(this);
  // Manual choreography has no score entry. Mark its exit for the live
  // practice strip even if the renderer skipped the last beat.
  if(this.mode==='practice')this.practiceCueSince=this.now;
  rememberPassage(this);this.choreo=null;
 }
 markStep(kind,info){
  const prior=this.stepRun;
  const chain=linkedStep(prior,this.now)&&!this.air&&(!this.last||this.last.at<prior.start);
  this.stepRun={...info,kind,start:this.now,index:chain?(prior.index+1)%12:0,
   count:chain?prior.count+1:1,foot:this.foot};
 }
 move(kind,foot,back,edge,duration,gain,stepKey=null){
  // Remember the exact end of this transition, even after motion clears.
  if(!this.analysisOnly){
   const mark=rememberForm(this);
   mark.transferTicks=duration;
   if(kind==='abortFlip')mark.checkedTakeoff=true;
  }
  const reverse=!!steps[stepKey]?.reverse;
  const m=this.motion={kind,fromEdge:this.edge,toEdge:edge,start:this.now,duration,gain,fromFoot:this.foot,fromBack:this.back,toFoot:foot,toBack:back,reverse,stepKey};
  m.turnSign=turnSign(m);
  this.foot=foot;this.back=back;this.edge=edge;
  if(stepKey&&foot)this.markStep(kind==='set'?'curve':reverse?'reverse':kind,m);
 }
 beginBackflip(){
  const issue=backflipIssue(this);
  if(issue){this.notify(issue);return}
  rememberForm(this);
  this.releaseLine();this.setPose('neutral');this.grip=this.handDir=null;
  this.arms.L=this.arms.R='free';
  this.chain=[];this.sequence=false;this.linkEnd=-1;this.moves=[];this.noteEnd=this.idle=0;
  if(!canTakeOff(this)){
   // Compress over both blades but keep contact and release the check.
   this.notify('Low Speed',TICKS,'speed');
   this.move('abortFlip',null,true,'Flat',backflip.prep,0);
   return;
  }
  // Keep the approach in the form mark, then gather both blades for takeoff.
  this.foot=null;this.edge='Flat';
  this.air=launchBackflip(this);
  this.spend(backflip.cost);
 }
 finishBackflip(a){
  const issue=backflipLandingIssue(a.jump),fall=!!issue;
  this.air=null;this.foot=a.trick.exitFoot;this.edge='Outside';this.back=true;
  this.lose(backflip.speedLoss+(fall?jumpRules.skid.bad:0));
  this.recovery=this.now+(fall?60:backflip.recovery);this.idle=0;
  if(fall){this.queue=[];this.falls++;this.spend(jumpRules.cost.fall,a)}
  // Keep the common flight/landing record for animation, foley and analysis,
  // but do not consume a scored jump pass or leave a combination window.
  const result=this.last={...a,at:this.now,distance:this.distance,kind:'acro',label:a.trick.name,
   score:fall?0:backflip.score,quality:fall?'bad':'good',verdict:fall?'Fall':'Valid',
   tip:issue||position(this),rotations:1,turns:1,fall};
  this.add(result);this.noteEnd=0;
  if(issue)this.notify(issue,TICKS,'stamina');
 }
 abortTakeoff(kind,label,start=this.now){
  this.add({kind,label,start,aborted:true,fall:false,
   score:0,quality:'warn',verdict:'Takeoff Aborted',tip:'Low Speed'});
 }
 beginJump(t,assisted){
  // A buffered jump must qualify on the actual landing edge, after
  // the preceding skid and any intervening transfer have been applied.
  this.pinned=t;
  if(!canJump(this.speed)){
   this.reportShortage({speed:true,meterOnly:this.mode==='practice'});
   const last=this.lastAction;
   if(!last?.aborted||last.label!==t.name||this.now-last.at>=SHORTAGE_TICKS)
    this.abortTakeoff('jump',t.name);
   return;
  }
  rememberForm(this);
  const combo=this.link&&this.jumpSlots>0?this.chain.length:0;
  if(!combo){this.chain=[];this.sequence=false}
  this.linkEnd=-1;this.noteEnd=0;this.moves=[];this.grip=null;
  this.setPose('neutral');
  const jump=launch(t.code,this.speed,this.stamina,combo),goal=t.code==='Eu'?1:this.goal;
  this.air={jump,trick:t,combo,lift:this.now+PRE,distance:this.distance+PRE*this.speed/100,goal,close:null,open:null,variant:'normal',assisted,target:this.analysisOnly?null:targets(jump).find(z=>z.turns===goal)};
 }
 finish(){
  if(this.air.trick.family==='acro')return this.finishBackflip(this.air);
  const a=this.air,r=evaluate(a.jump,a.close,a.open);
  const s=this.last={...a,...r,at:this.now,distance:this.distance,kind:'jump',arm:armLabels[a.variant]};
  this.air=null;this.back=true;this.foot=a.trick.exitFoot;this.edge=this.foot==='L'?'Inside':'Outside';
  // Debit the rotation actually completed, including a missed landing.
  this.spend(r.cost,s);
  if(!this.fixed)this.speed=r.exitSpeed;
  this.recovery=this.now+(r.fall?60:14);this.idle=0;
  if(r.fall){
   this.chain=[];this.linkEnd=-1;this.queue=[];
   this.falls++;this.spend(jumpRules.cost.fall,s);
  }else{
   // Balance affects the next entry through both the judged exit speed
   // and the deadline. Only this landing's quality determines its bonus.
   const clean=cleanLanding(r),normal=this.mode==='plan'?input.programLinkTicks:LINK;
   this.chain.push(s.label);s.chain=this.chain.join(' + ')+(this.sequence?' + SEQ':'');
   if(this.jumpSlots>0)this.linkEnd=this.now+(clean?normal:input.unsteadyLinkTicks);
   if(clean)s.score=round(s.score*(1+scoring.combinationBonus*a.combo));
  }
  this.add(s);this.noteEnd=0;
  if(s.exhausted&&!s.fall)this.notify('Low Stamina',TICKS,'stamina');
 }

 startSpin(sign=1,flying=false){
  const slow=this.speed+1e-9<spin.minimumSpeed,tired=this.stamina<spin.minimumStamina;
  if(slow||tired)return this.reportShortage({speed:slow,stamina:tired});
  if(flying&&resourceUnits(this.speed)<spin.minimumFlyingSpeed){
   flying=false;
   this.notify('Low Speed');
  }
  if(!this.air)rememberForm(this);
  this.spin={start:this.now,sign,turns:0,segments:[],changes:0,hops:0,hop:flying?this.now:null,flying,poses:new Set([this.pose]),rpm:rotation.base+this.speed*rotation.perSpeed};
  this.spend(flying?spin.cost.flying:spin.cost.entry);
  this.spin.entrySpeed=this.speed;this.spin.entryRate=this.spin.rpm;
  if(!flying)this.speed=0;
  this.spin.exitSpeed=this.fixed?this.spin.entrySpeed:spinExitSpeed(this.spin,this.stamina);
 }
 endSpin(){
  if(!this.air)rememberForm(this);
  const s=this.spin,n=Math.floor(Math.abs(s.turns)+eps),v=s.poses.size;
  this.speed=this.fixed?s.entrySpeed:spinExitSpeed(s,this.stamina);
  this.spinExit={at:this.now,turns:s.turns,back:this.back,segments:s.segments};
  this.back=true;this.edge=(this.foot==='R')===(s.sign>0)?'Outside':'Inside';
  const pts=spinPoints(s,n),valid=this.format==='EX'||pts>0;
  // The neutral transition into a sit or camel spin isn't a held
  // upright position. Keep the variation count used by the game score.
  const held=s.segments.map(part=>part.pose).filter(p=>p!=='neutral');
  const combination=hasSpinCombo(held);
  const p=held.at(-1)??'up';
  const core=combination?(s.changes?'Spin Combination with Change of Foot':'Spin Combination'):poseNames[p]+' Spin';
  const changed=s.changes&&!combination;
  const name=(s.flying?'Flying ':'')+(changed&&spinFamily(p)==='camel'?'Camel Spin with Change of Foot':
    core+(changed?' · Change of Foot':''));
  // The last label alone cannot identify which positions were actually held.
  this.add({label:name,kind:'spin',segments:s.segments,flying:s.flying,score:pts,
   verdict:n+' rev',quality:valid?'good':'warn',tip:valid?'Positions: '+v+' · Changes of Foot: '+s.changes+' · '+position(this):'Hold for at least two revolutions.'});
  this.spin=null;this.grip=null;this.setPose('neutral');this.idle=0;
 }
 startTwizzle(sign,single=false){
  rememberForm(this);
  this.markStep('twizzle',{stepKey:'twizzle',turnSign:sign,
   fromFoot:this.foot,fromEdge:this.edge,fromBack:this.back,toFoot:this.foot,toEdge:this.edge,toBack:this.back});
  this.twizzle={sign,turns:0,start:this.now,finish:single,single};
  this.spend(twizzle.entryCost);
 }
 integrate(dt){
  const speed=this.speed;
  if(this.finishing||this.air){this.distance+=speed*dt/100;return}
  if(this.spin){
   const s=this.spin;
   if(s.hop!=null){
    if(s.flying&&s.hop===s.start)advanceFlyingEntry(this,dt);
    if(this.now+dt-s.hop>=SPIN_HOP_TICKS-eps){s.hop=null;this.speed=0}
   }
   const tight=this.pose==='scratch'||this.arms.L==='tuck'&&this.arms.R==='tuck';
   const min=rotation.exhaustedFraction;
   const rpm=(tight?rotation.tight:rotation.open)*(min+(1-min)*this.stamina/100);
   const w=(s.rpm-rpm)*(dt===1?fullResponse:1-Math.exp(-dt/rotation.responseTicks));
   const turns=(rpm*dt+rotation.responseTicks*w)/TICKS;
   s.rpm-=w;s.turns+=s.sign*turns;
   let part=currentSpinSegment(this);
   if(!part){
    part={pose:this.pose,foot:this.foot,start:this.now,turns:0};
    s.segments.push(part);
   }
   part.end=this.now+dt;part.turns+=turns;
   this.spend(dt*(tight?spin.cost.tight:spin.cost.open));
   s.exitSpeed=this.fixed?s.entrySpeed:spinExitSpeed(s,this.stamina);
   return;
  }
  if(this.twizzle){
   const t=this.twizzle;const prev=Math.floor(Math.abs(t.turns)+eps);
   t.turns=t.sign*(this.now+dt-t.start)/twizzle.ticksPerTurn;
   const n=Math.floor(Math.abs(t.turns)+eps);
   this.lose(dt*twizzle.dragPerTick);this.spend(dt*twizzle.costPerTick);
   if(n>prev&&(t.finish||n>=8||this.stamina<=0||this.mode==='match'&&this.now+dt>=this.limit-eps)){
    rememberForm(this,this.now+dt);
    t.complete=n;
   }
  }else if(this.motion){
   if(this.moving&&!this.fixed){
    const m=this.motion,t=this.now-m.start;
    this.speed=clamp(speed+m.gain*(strokeProgress(t+dt,m.duration)-strokeProgress(t,m.duration)));
    // Pushes build speed. Only the glide between them can restore stamina.
   }
  }else if(!this.outro&&!this.busy&&!this.link){
   this.idle+=dt;
   const free=['neutral','up'].includes(this.pose);
   if(free){
    // Rest is active coasting. The initial practice stance is stable until
    // the player moves. An exhausted skater can always push off again.
    if(this.started||this.mode!=='practice'){
     if(this.idle>glide.delayTicks){
      this.lose((this.foot?glide.one:glide.two).drag*dt);
      this.spend(-dt*glideRecovery(this));
     }
    }
   }else{
    // The first second precedes the verdict. Longer holds keep updating
    // that same verdict until a new pose or movement begins.
    this.spend(-dt*poseRecovery(this),this.glideCall??this.poseEffort);this.lose(dt*recovery.pose.drag);
    const fast=enoughSpeed(this.speed,poseFloor(this.pose));
    if(this.choreoAt!==Infinity&&this.now+dt-this.choreoAt>=TICKS&&fast){
     this.award(glides[this.pose],scoring.pose,position(this)+' · Position Held for 1 s','glide');this.choreoAt=Infinity;
    }
    // TES still scores once at one second. Record the longest uninterrupted
    // glide on this call. A twizzle can exit back into the very same pose.
    if(this.glideCall){
     const from=Math.max(this.poseAt,this.stepRun?.exit??0);
     this.glideCall.heldTicks=Math.max(this.glideCall.heldTicks??0,this.now+dt-from);
    }
    const slow=this.speed<=recovery.pose.releaseSpeed||(!fast&&glide.aboveSpeed[this.pose]!=null);
    if(this.stamina<=0||slow){
     if(this.choreoAt!==Infinity)this.reportShortage({speed:slow,stamina:this.stamina<=0});
     this.grip=null;this.setPose('neutral');
    }
   }
  }
  this.distance+=(speed+this.speed)*dt/200*travelFraction(this.motion,this.now+dt*.5);
 }
 // The competition clock and score stop accepting input at the music cut.
 // Finish the action that actually began. Never promote the next queued one.
 stopEarly(){
  if(this.mode!=='match'||this.ended||this.outro)return false;
  this.stoppedAt=this.now; // keep the original bonus and segment clocks
  this.beginOutro();this.settle();
  return true;
 }
 beginOutro(){
  this.releaseLine();this.outro=true;this.pending=this.armBuffer=null;this.moves=[];this.queue=[];this.held.clear();
  if(this.twizzle)this.twizzle.finish=true;
  if(this.spin)this.exitTurn=Math.max(1,Math.ceil(Math.abs(this.spin.turns)-eps));
  const a=this.air;
  if(a&&a.close!=null&&a.open==null){
   const now=quantize(this.now-a.lift);
   // Choose the first reachable check from the present angular position.
   // Never insert a missing lock or rewind an already missed release.
   let check=null;
   for(let n=2;n<=4;n++){
    const w=windowFor(a.jump,n,a.close);
    if(!w||w.maxOpen<now)continue;
    check=Math.max(now,Math.round((w.minOpen+w.maxOpen)/2));break;
   }
   this.autoRelease=check==null?this.now:a.lift+check;
  }
 }
 settle(){
  if(this.finishing){
   if(this.now>=this.finishing.end-eps){this.ended=true;this.speed=0}
   return;
  }
  if(this.air){
   if(this.now>=this.autoRelease-eps&&this.air.open==null)this.hand(false);
   return;
  }
  if(this.spin){
   if(this.spin.hop!=null||Math.abs(this.spin.turns)+eps<this.exitTurn)return;
   this.endSpin();
  }
  if(this.motion||this.twizzle||this.busy)return;
  const last=this.last;
  if(last&&this.now<last.at+(last.fall?64:33))return;
  if(this.releasing==null){
   this.hand(false);this.setPose('neutral');
   this.releasing=Math.ceil(Math.max(this.now,this.poseAt+16,(this.spinExit?.at??-20)+18));
  }
  if(this.now>=this.releasing-eps)this.finishing={start:this.now,end:this.now+68};
 }
 advance(delta){
  const match=this.mode==='match';
  const end=Math.min(match?Infinity:this.limit,this.now+Math.max(0,delta));
  while(!this.ended&&this.now<end-eps){
   // Exact event boundaries, independent of screen refresh rate.
   const next=Math.min(end,Math.floor(this.now+eps)+1,
    this.outro?this.finishing?.end??Infinity:this.limit,
    this.autoRelease>this.now+eps?this.autoRelease:Infinity,
    this.air&&this.armBuffer===this.air?this.air.lift:Infinity,
    this.air?this.air.lift+this.air.jump.frames:Infinity,
    this.motion?this.motion.start+this.motion.duration:Infinity,
    this.lineAt??Infinity,this.pending?.until??Infinity,this.recovery>this.now+eps?this.recovery:Infinity);
   const priorDistance=this.distance;
   this.integrate(next-this.now);
   if(!this.analysisOnly)advanceTrack(this,priorDistance,next-this.now);
   this.now=next;
   if(this.air&&this.armBuffer===this.air&&this.now>=this.air.lift-eps){
    this.armBuffer=null;
    this.axis(true,raisedArms[this.handDir]||'normal');
   }
   if(this.lineAt!=null&&this.now>=this.lineAt){
    this.lineAt=null;
    if(this.held.has('KeyA')&&!this.air&&!this.spin&&!this.twizzle&&this.pose==='neutral'){
     // Capture a checked push before the hands start their new arc.
     if(this.shortage&&this.now-this.shortage.at<SHORTAGE_TICKS)rememberForm(this);
     this.shortage=null;
     this.choreo=startPassage(this,recovery.choreography.durationTicks,this.now-input.choreographyHoldTicks);
    }
   }
   if(this.choreo?.manual&&this.now>=this.choreo.start+this.choreo.duration)this.releaseLine();
   if(this.twizzle?.complete){
    const {single,complete:n}=this.twizzle;
    if(this.stepRun)this.stepRun={...this.stepRun,exit:this.now};
    this.award(single?'Turning Rise':'Twizzle',twizzle.scorePerTurn*Math.min(n,twizzle.scoredTurns),n+' rev · '+position(this));this.twizzle=null;
   }
   // Capture the final rotation at the exit tick, including forced exits.
   if(this.spin&&(this.stamina<=eps||this.format!=='EX'&&this.now-this.spin.start>=spin.maximumTicks||
     this.spin.exitOnLanding&&this.spin.hop==null))this.endSpin();
   if(this.air&&this.now+eps>=this.air.lift+this.air.jump.frames)this.finish();
   if(this.motion&&this.now+eps>=this.motion.start+this.motion.duration){
    if(this.motion.kind==='stroke')this.strokeEnd=this.now;
    if(this.motion.kind==='abortFlip')this.abortTakeoff('acro','Backflip',this.motion.start);
    this.motion=null;
   }
   // A passed badge also closes on the normal skating pose, without a match clock.
   if(this.outro||(match&&this.now>=this.limit-eps)){
    if(!this.outro)this.beginOutro();
    this.settle();continue;
   }
   if(this.pending&&this.now+eps>=this.pending.until)this.flush();
   while(!this.busy&&!this.air&&!this.twizzle&&this.queue.length){
    const next=this.queue.shift();
    if(this.now>next.until+eps)continue;
    this.dispatch(next,...next.args);
    // The Turn release may have occurred before this buffered command ran.
    if(this.twizzle&&next.args[0]==='Turn'&&(next.released||!this.turnHeld)){
     this.twizzle.released=!!next.released;
     this.twizzle.finish=true;
    }
   }
   if(this.now+eps>=this.limit){
    if(this.spin)this.endSpin();
    // A program cut can precede the authored Arm release.
    if(this.mode==='plan'&&this.spinExit?.at===this.now)this.clearKeys();
    this.ended=true;this.pending=null;
   }
  }
 }
}
