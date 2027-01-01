// The input queue is part of Game's cloneable state. These handlers convert
// physical key edges to logical actions; neither predicts the landing edge
// nor awards a technique. Program playback can call Game.act directly.
import {keys,dirs,arrows,recognize,spinGrace} from './command.mjs';
import {input} from './generated/balance.mjs';
import {sections} from './generated/elements.mjs';

const eps=1e-6, CHORD=input.chordTicks;
const steps=sections['Steps'];
const motion=(g,action)=>recognize(g.moves,g.now,action,g.replayVersion,!!g.spin);
export const queuedJump=entry=>entry.args[0]==='Jump';
const skate=k=>k==='LK'||k==='RK';
const stepChord=(acts,key)=>acts.size===1&&(acts.has('Turn')&&skate(key)||key==='Turn'&&(acts.has('LK')||acts.has('RK')));
// Reserve both buffered slots even in a run of long weight transfers.
// The plan leaves three ticks on the checked edge after each exchange.
export const transferTicks=s=>s.ticks-3;
const BUFFER=2, MAX_WAIT=Math.max(40,...Object.values(steps).filter(s=>s.transfer).map(s=>BUFFER*transferTicks(s)));

// Give Turn extra time only while its direction or destination blade
// is unresolved. A completed transfer never waits longer than a normal
// chord, even if the player keeps every button held down.
export function chordDeadline(g,p){
 const aimed=p.dir!==5||p.lateDir;
 const waiting=p.step&&(p.acts.size===1?aimed||p.acts.has('Turn'):!aimed);
 p.until=p.at+(waiting?input.turnChordTicks:CHORD);
 if(g.now+eps>=p.until)g.flush();
}
// Arm latches the direction at press time. Later direction changes are
// available to Pose or the next jump without changing the current grip.
export function readInput(g,code,down){
 if(g.ended||g.outro||g.held.has(code)===down)return;
 if(!Object.hasOwn(keys,code)&&!Object.hasOwn(dirs,code))return;
 const before=g.dir;
 if(down)g.held.add(code);else g.held.delete(code);
 if(dirs[code]){
  const d=g.dir;
  if(d===before)return;
  if(before!==5&&g.moves.length)g.moves.at(-1).up=g.now;
  if(d===5)return;
  g.record(arrows[d]);
  g.moves.push({key:String(d),at:g.now,down});
  if(g.moves.length>18)g.moves.shift();
  const p=g.pending;
  if(!p)return;
  if(p.acts.has('Jump')){
   const match=motion(g,'Jump');
   if(match){p.seq=match.seq;p.assisted=match.assisted}
  }else if(down&&!p.seq){
   // Shift may beat an arrow, or fall between the two halves of ↙.
   // Releases never erase a latched direction. A skate alone keeps
   // the direction from its original press.
   if(p.dir===5){
    p.lateDir=d;
    if(p.step)g.chordDeadline(p);
   }else if(p.step&&d===1&&(p.dir===2||p.dir===4))p.lateDiagonal=d;
  }
  return;
 }
 const key=keys[code];if(!key)return;
 if(key==='Arm'){
  g.record(down?'Arm':'Arm Release');
  g.hand(down,g.dir);
  if(down&&!g.air&&!g.pending?.acts.has('Jump'))g.moves=[];
  return;
 }
 if(!down){
  if(key==='Pose')g.releaseLine();
  if(g.pending?.acts.has(key))g.flush();
  if(key==='Turn'){
   if(g.twizzle)g.twizzle.released=g.twizzle.finish=true;
   // A new Shift press may already be down when a queued twizzle
   // begins. Retain the release on its own command.
   const wait=g.queue.findLast(q=>q.args[0]==='Turn');
   if(wait)wait.released=true;
  }
  return;
 }
 const p=g.pending;
 // A single skate can change the axis together with a pose or hop.
 // Resolve that skate first instead of losing it to chord priority.
 const transfer=g.spin&&p?.acts.size===1&&(p.acts.has('LK')||p.acts.has('RK'))&&
  (key==='Pose'||key==='Jump');
 const stepPair=p?.step&&stepChord(p.acts,key);
 if(p&&!transfer&&!p.acts.has(key)&&(g.now-p.at<CHORD||stepPair)){
  p.acts.add(key);
  // A skate-first chord may still be missing its arrow. Unrelated
  // chords (notably LK+RK) never borrow the extra transfer time.
  p.step=stepPair;
  g.chordDeadline(p);
  return;
 }
 if(p)g.flush();
 const m=motion(g,key);
 // Allow slight skew on a held Turn and an incoming blade. Do not
 // delay neutral strokes, twizzles with a finished roll, or spin exits.
 const step=!g.spin&&!g.air&&!g.link&&g.foot&&!m&&
  (key==='Turn'||skate(key)&&key[0]!==g.foot);
 g.pending={acts:new Set([key]),at:g.now,step,dir:g.dir,seq:m?.seq||'',assisted:m?.assisted};
 g.chordDeadline(g.pending);
 // A single-foot flying entry can arrive Jump-first. Keep only a
 // prepared camel/sit entry open for the chord. A combination always
 // takes off on its original tick, including an airborne reservation.
 const flying=!g.spin&&!g.air&&!g.link&&(g.pose==='camel'||g.pose==='low')&&
  (m?.seq==='236'||m?.seq==='214');
 if(key==='Pose'||key==='Jump'&&(g.spin||m&&!flying))g.flush();
}
// Follow the exact pending command into the queue or takeoff. Replacing
// or cancelling that jump cannot pass its Arm hold to a different jump.
export function dispatch(g,source,...args){
 if(g.armBuffer!==source)return g.act(...args);
 const prior=g.air,tail=g.queue.at(-1);
 g.armBuffer=null;
 g.act(...args);
 const next=g.queue.at(-1);
 if(g.air&&g.air!==prior&&g.air.trick.code!=='Eu')g.hand(true,g.handDir);
 else if(next&&next!==tail&&queuedJump(next))g.armBuffer=next;
}
export function buffer(g,key,d,seq,foot,assisted){
 // Store intent only. The landing or transfer decides which jump this is.
 const linkInput=g.air||g.link;
 const jumpIndex=g.queue.findIndex(queuedJump);
 if(linkInput&&jumpIndex>=0){
  if(key!=='Jump'||!seq)return;
  g.queue.splice(jumpIndex);
 }
 if(g.queue.length>=BUFFER)return;
 const start=g.air?g.air.lift+g.air.jump.frames+14:g.now;
 g.queue.push({args:[key,d,seq,foot,assisted],until:start+MAX_WAIT});
}
export function flush(g){
 const p=g.pending;if(!p)return;g.pending=null;
 const a=p.acts,ak=a.has('AK')||(a.has('LK')&&a.has('RK'));
 const foot=a.has('LK')?'L':a.has('RK')?'R':null;
 const k=ak?(a.has('Jump')?'Fly':'AK'):a.has('Turn')?'Turn':a.has('Jump')?'Jump':a.has('Pose')?'Pose':foot+'K';
 g.record(k==='Turn'&&foot?k+'+'+foot+'K':k==='Fly'?'AK+Jump':k);
 // A roll may finish just after AK, including by releasing ↓ from ↘.
 // Read both spellings at the first button or the last arrow, whichever
 // came later. Never spend the chord delay out of the player's window.
 if(ak&&!g.spin&&spinGrace(g.replayVersion)&&p.seq!=='236'&&p.seq!=='214'){
  const at=Math.max(p.at,g.moves.at(-1)?.at??p.at);
  const roll=recognize(g.moves,at,'AK',g.replayVersion);
  if(roll){p.seq=roll.seq;p.assisted=roll.assisted}
 }
 if(k==='Turn'){
  // An explicit destination skate selects a transfer even if the
  // previous arrows also happen to form a complete twizzle roll.
  if(foot)p.seq='';
  else if(p.step&&g.turnHeld){
   // A held Turn can arrive just before the final arrow. On a tap
   // keep the original chord: releasing ↓ from ↙ also produces ←.
   const roll=motion(g,'Turn');
   if(roll?.seq==='236'||roll?.seq==='214')p.seq=roll.seq;
  }
  if(p.lateDir)p.dir=p.lateDir;
  if(!foot&&p.lateDiagonal)p.dir=p.lateDiagonal;
 }
 // A transfer and the Axel motion may share ↓. Keep the roll if it
 // already reached ↘ during the chord. A separate fresh ↓ still works.
 const transfer=k==='Turn'&&p.dir===2&&foot==='L'&&!p.seq&&
  (g.air?.trick.exitFoot==='R'||g.link&&g.back&&g.foot==='R'&&g.edge==='Outside');
 // During a spin, LK/RK take no direction. A roll made while switching
 // feet still belongs to the next variation command.
 if(!g.spin||k!=='LK'&&k!=='RK')
  g.moves=transfer?[{key:'2',at:p.at,down:true},...g.moves.filter(m=>m.at>=p.at&&m.key!=='2')]:[];
 if(transfer&&g.moves.length===1&&g.dir!==2)g.moves=[];
 g.dispatch(p,k,p.dir,p.seq,foot,p.assisted);
}
