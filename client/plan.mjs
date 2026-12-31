import {initial,steps as footwork} from './generated/balance.mjs';
import {playback} from './playback.mjs';
import {sections,choreography} from './generated/elements.mjs';
import {presets as exercises} from './generated/catalog.mjs';
import {automaticMovements,customMovements,maxHold,twoFeet} from './choreography.mjs';
import {directions,passage,phrases,freezeSeconds} from './phrases.mjs';
import {TICKS,durationTicks} from './time.mjs';
import {backflip,backflipIssue} from './backflip.mjs';
import {Game,position,MAX_JUMP_CHAIN} from './game.mjs';
import {jumpsByCode as byCode,targets,windowFor} from './physics.mjs';
import {arrows} from './command.mjs';
import {customSpin,isSpin} from './spins.mjs';
import {canJump,cleanLanding} from './rules.mjs';
import {recordRow,settleRows} from './technical-score.mjs';
import {connect} from './connector.mjs';
import {runSpin} from './spin-run.mjs';
import {customSteps,stepSpec,edgeView,edgeCode} from './steps.mjs';
const twizzleTicks=footwork.twizzle.ticksPerTurn;
const twizzleSpan=turns=>twizzleTicks*turns+3;
export const clock=f=>Math.floor(f/3600)+':'+String(Math.floor(f/60)%60).padStart(2,'0');
export const {paths}=choreography;
export {phrases};
export function gapItem(source){
 const {n,smooth,phrase}=source;
 const item={...entry('gap',n),smooth:!!smooth};
 if(item.smooth){
  if(Object.hasOwn(phrases,phrase))item.phrase=phrase;
  Object.assign(item,directions(source));
 }
 return item;
}
export function clockTenths(ticks){
 const n=Math.floor((ticks+1e-7)/(TICKS/10));
 return clock(ticks)+'.'+n%10;
}
export {byCode};
const specs=Object.assign({},...Object.values(sections));
export const motions=Object.fromEntries(Object.entries(specs).map(([key,x])=>[key,x.name]));
export const groups={};
for(const [name,items] of Object.entries(sections)){
 groups[name]=Object.keys(items).filter(k=>k!=='gap');
 if(name==='활주')groups['점프']=Object.keys(byCode);
}
export const minDuration=k=>specs[k]?.min??1;
export const maxDuration=k=>maxHold[k]??specs[k]?.max??0;
function normalizeValue(k,value,limit){
 const n=Number(value)||0;
 if(byCode[k])return k==='Eu'?1:Math.max(1,Math.min(4,Math.round(n)));
 if(!limit||k==='steps'&&!n)return 0;
 const scale=k==='push'?1:10;
 return Math.max(minDuration(k),Math.min(limit,Math.round(n*scale)/scale));
}
export const durationValue=(k,value)=>normalizeValue(k,value,maxDuration(k));
function title(e){
 if(e.spin)return motions[e.k];
 const t=byCode[e.k];
 return t?(e.link?'+ ':'')+(e.k==='Eu'?'오일러':e.n+t.name):motions[e.k]+(e.k==='push'?' ×'+e.n:e.n?' '+e.n+'초':'');
}
export function entry(k,n,link=false){
 if(byCode[k])return {k,n:durationValue(k,n||2),link,variant:'normal'};
 const value=n??specs[k]?.default??0;
 // Internal simulations can hold a whole free skate. Files and the
 // editor use the shorter, configured upper bound via durationValue.
 if(k==='gap')return {k,n:normalizeValue(k,value,240),smooth:true};
 return {k,n:durationValue(k,value)};
}
// Resolve artist-authored shorthand through the same defaults as the editor.
export function authored(raw){
 const base=entry(raw.k,raw.n,raw.link);
 const item={...base,...raw,n:base.n};
 if(item.steps)item.steps=customSteps(item.steps);
 if(item.moves)item.moves=customMovements(item.moves);
 if(item.spin)item.spin=customSpin(item.k,item.spin);
 return item;
}
export const presets=exercises.map(({name,items,format})=>[name,items.map(authored),format]);
export const prepDir=t=>t.foot==='L'?(t.edge==='인'?6:4):(t.edge==='인'?4:6);
// Inspect the actual landing before any standalone footwork changes it.
// A sequence can shorten the glide into an Axel, never the transfer itself.
function jumpLink(g,t){
 if(!g.link||!canJump(g.speed))return;
 const left=g.linkEnd-g.now+1e-6;
 if(t.code==='A'&&canJump(g.speed-footwork.sequence.drag)&&left>=18&&g.back&&g.foot==='R'&&g.edge==='아웃'){
  return {transfer:18,prep:Math.min(5,Math.floor(left-18))};
 }
 if(left>=8&&g.foot===t.foot&&g.back===t.back&&g.edge===t.edge)return {transfer:0,prep:8};
}
function jumpTarget(jump,turns){
 // If only fatigue rules out the requested jump, keep the attempt. The
 // real takeoff reserve is always used to judge it and debit stamina.
 const intended=targets(jump).find(q=>q.turns===turns);
 const rested={...jump,stamina:100};
 const available=intended?null:targets(rested);
 const goal=intended||available.find(q=>q.turns===turns)||available.at(-1);
 if(goal.turns!==1||jump.variant==='normal'||jump.code==='Eu')return goal;
 // Singles normally need no Arm input. For a raised-arm single, hold the
 // chosen line as long as the judge permits without adding another turn.
 const close=2;
 const w=windowFor(jump,1,close)||windowFor(rested,1,close);
 return w?{...goal,...w,close,open:w.maxOpen}:goal;
}
export function simulate(source,{speed=initial.matchSpeed,stamina=initial.stamina,format='SP',previewSteps=false,limit:musicTicks,collectCues=false}={}){
 const items=source.map(e=>{
  if(e.k==='gap')return gapItem(e);
  if(e.k==='choreo'){
   const item=entry(e.k,e.n),moves=customMovements(e.moves);
   if(moves)item.moves=moves;
   return item;
  }
  const spin=e.spin&&customSpin(e.k,e.spin);
  if(spin)return {...entry(e.k,e.n),spin};
  const steps=e.k==='steps'&&customSteps(e.steps);
  if(steps)return {...entry('steps',e.n),steps};
  if(byCode[e.k]||e.k==='connect')return {...e,n:entry(e.k,e.n).n};
  if(maxDuration(e.k))return entry(e.k,e.n);
  return {...e};
 });
 const g=new Game('plan',format,{analysisOnly:true}),events=[],rows=[];
 g.setMusicLimit(musicTicks);
 const limit=g.limit;
 Object.assign(g,{speed,stamina});
 const doAt=fn=>{if(!g.ended){events.push([g.now,fn]);fn(g)}};
 // Capture actual command times once. Seeking the playback must never
 // append inputs, even when several commands share a single tick.
 const cue=(h,key,d=5,seq='',foot=null)=>{
  if(collectCues&&h===g)(rows.at(-1).inputs??=[]).push({at:h.now,key,d,seq,foot});
 };
 let clipped=false;
 const wait=dt=>{
  if(g.now+dt>limit+1e-6)clipped=true;
  g.advance(dt);
 };
 const act=(key,d=5,seq='',f=null)=>doAt(h=>{
  if(h.analysisOnly)cue(h,key,d,seq,f);
  else{
   const path=[...seq].map(c=>arrows[c]).join('')||(d!==5?arrows[d]:'');
   for(const direction of path)h.record(direction);
   h.record(key==='Fly'?'AK+Jump':key+(f?'+'+f+'K':''));
  }
  h.act(key,d,seq,f);
 });
 const foot=(f,d)=>{act(f+'K',d);wait(19)};
 const one=()=>{if(!g.foot||g.edge==='플랫')foot(g.foot||'L',4)};
 // Inspect the actual entry / exit edges without inventing a sequence level.
 const recordEntry=row=>{
  row.at=position(g);row.before=g.speed;row.energy=g.stamina;
 };
 const stepDetail=(spec,execute)=>{
  const row=rows.at(-1);
  if(row.item.k!=='steps')return execute();
  if(!row.parts)recordEntry(row);
  const start=g.now,from=position(g),inCode=edgeCode(g),before=g.score;
  const result=execute();
  if(g.now>start){
   const part={k:spec.k,spec,start,from,inCode,to:position(g),outCode:edgeCode(g),exit:g.now,
    score:Math.round((g.score-before)*100)/100,...result};
   (row.parts??=[]).push(part);
  }
  wait(spec.glide);
 };
 const turn=(k,spec=stepSpec({k}))=>stepDetail(spec,()=>{
  act('Turn',specs[k].entry,'',specs[k].switchFoot?(g.foot==='R'?'L':'R'):null);
  wait(specs[k].ticks??22);
 });
 const twizzle=(spec=stepSpec({k:'twizzle'}))=>stepDetail(spec,()=>{
  act('Turn',spec.reverse?4:6,spec.reverse?'214':'236');
  const run=g.twizzle;
  // Release inside the final revolution so the engine completes it.
  const release=twizzleTicks*(spec.revs-1)+Math.floor(twizzleTicks/2);
  wait(release);
  doAt(h=>{cue(h,'Turn 해제');if(h.twizzle)h.twizzle.finish=true});
  wait(twizzleSpan(spec.revs)-release);
  // Exhaustion can stop travel early. Keep the authored duration for
  // musical timing, but report the rotations actually completed.
  const turns=run?.complete??0;
  const issue=turns<spec.revs?'최대 '+turns+'회전':'';
  if(rows.at(-1).item.k==='twizzle')rows.at(-1).rotations=turns;
  if(issue&&!g.ended)rows.at(-1).issue=issue;
  return {turns,issue};
 });
 function executeStep(spec){
  if(spec.k==='twizzle')twizzle(spec);
  else if(spec.k==='curve'||spec.k==='reverseCurve'){
   stepDetail(spec,()=>{
    const reverse=spec.k==='reverseCurve';
    act(g.foot+'K',reverse?4:6,reverse?'214':'236');wait(19);
   });
  }else turn(spec.k,spec);
 }
 function customSequence(steps){
  one();
  for(const spec of steps){
   if(g.ended)break;
   if(spec.entry&&edgeCode(g)!==spec.entry){
    const target=edgeView(spec.entry);
    // Reverse travel with a genuine two-foot turn. This does not create
    // an extra scored one-foot turn or teleport the supporting skate.
    if(g.back!==target.back){act('AK');wait(12);act('Turn');wait(18)}
    foot(target.foot,prepDir(target));
   }
   executeStep(spec);
  }
 }
 const body=d=>act('Pose',d);
 const variation=({seq})=>act('Pose',Number(seq.at(-1)),seq);
 // Use the same Arm press/release as live input. Directions are latched
 // on key-down, freeing the directional control for the following pose.
 const hold=(on,d=2)=>doAt(h=>{
  cue(h,on?'Arm':'Arm 해제',on?d:5);
  const buttons=d===2?['ArrowDown']:d===7?['ArrowUp','ArrowLeft']:d===9?['ArrowUp','ArrowRight']:d===8?['ArrowUp']:d===4?['ArrowLeft']:d===6?['ArrowRight']:[];
  if(on&&d!==5)h.record(arrows[d]);
  if(on)for(const arrow of buttons)h.held.add(arrow);
  h.input('KeyS',on);
  if(on)for(const arrow of buttons)h.held.delete(arrow);
 });
 function stepSequence(seconds){
  const end=g.now+durationTicks(seconds);
  one();
  // Group clean turns on a single foot, then change the edge and travel
  // across the ice. Vary the cadence and alternate the twizzle direction.
  // The resulting editable recipe stores each actual entry and glide.
  const pattern=choreography.stepPattern;
  for(let i=0;!g.ended;i++){
   const {k,push,glide,reverse,revs}=pattern[i%pattern.length];
   const span=k==='twizzle'?twizzleSpan(revs):['curve','reverseCurve'].includes(k)?19:(specs[k].ticks??22);
   if(end-g.now<(push?19:0)+span+glide+twizzleSpan(2))break;
   if(push)foot(g.foot==='R'?'L':'R',push);
   const spec=stepSpec({k,entry:push?edgeCode(g):'',glide,revs,reverse});
   executeStep(spec);
  }
  if(end-g.now>=twizzleSpan(2))twizzle();
  const tail=Math.max(0,end-g.now),last=rows.at(-1).parts?.at(-1);
  if(last&&!g.ended)last.spec.glide+=tail;
  wait(tail);
 }
 // ChSq uses the same inputs and scoring as standalone positions. A
 // transition belongs to the following move, so seeking to it shows
 // the whole entrance. Timings remain exact when an auto recipe is opened.
 function choreographicSequence(e,row){
  const sequence=e.moves||automaticMovements(e.n,!g.foot);
  const edge=()=>edgeCode(g)||(g.back?'2B':'2F');
  row.parts=[];
  for(const [i,spec] of sequence.entries()){
   if(g.ended)break;
   const {k,side,join,hold:duration}=spec;
   const start=g.now,from=position(g),inCode=edge(),score=g.score;
   let transition;
   if(join==='stroke')foot(g.foot==='R'?'L':'R',6);
   else if(join==='push'){foot('L',4);foot('R',6)}
   else if(join!=='flow'){
    one();
    if(join==='twizzle'||join==='reverse')transition=twizzle(stepSpec({k:'twizzle',reverse:join==='reverse'}));
    else turn(join);
   }
   const both=twoFeet(k),stance=specs[k];
   if(both){
    act('AK',side==='R'?stance.rightEntry:stance.entry);
    wait(14);
   }else{
    if(side&&side!==g.foot)foot(side,side==='L'?4:6);
    else one();
    body(stance.entry);
    if(stance.pose||stance.hold||stance.change)wait(12);
   }
   if(stance.change)variation(stance.change);
   if(stance.pose)body(stance.pose);
   if(stance.hold)hold(true,stance.hold);
   if(!i)recordEntry(row);
   const poseStart=g.now,at=position(g);
   wait(duration);
   // A transition can earn points on its own. It cannot stand in for
   // the following pose if the skater loses speed during the hold.
   const held=g.pose!=='neutral'&&g.lastAction?.kind==='glide'&&g.lastAction.at>=poseStart;
   const issue=held?transition?.issue||'':'속도 또는 유지 시간 부족';
   if(issue&&!g.ended)row.issue=issue;
   if(stance.hold)hold(false);
   if(both&&i===sequence.length-1){act('AK');wait(13)}
   else body(5);
   if(g.now>start){
    row.parts.push({k,spec,start,poseStart,from,at,inCode,to:position(g),outCode:edge(),exit:g.now,issue,
     score:Math.round((g.score-score)*100)/100});
   }
  }
 }
 for(const [index,e] of items.entries()){
  const k=e.k,t=byCode[k],start=g.now,before=g.score;
  const firstCall=g.log.length;
  const r={index,start,item:{...e},label:title(e),cmd:[],issue:'',before:g.speed,energy:g.stamina,at:position(g)};
  rows.push(r);
  if(g.ended){Object.assign(r,{issue:'시간 초과',end:g.now,speed:g.speed,stamina:g.stamina,score:0});continue}
  // In the editor preserve the full recipe even when the segment clock
  // clips its final turns. The saved program still uses the normal clock.
  const editing=previewSteps&&index===items.length-1;
  if(editing&&(k==='steps'||k==='choreo'||isSpin(k)))g.limit=Infinity;
  doAt(h=>{
   h.current=index;
   // Outside a jump row an RBO Mohawk is a scored step, never the
   // transfer into an Axel sequence, even just after landing.
   if(!t){h.chain=[];h.linkEnd=-1;h.sequence=false}
  });
  if(k==='connect'){
   connect(durationTicks(e.n),e.path,{g,act,body,turn,wait});
  }else if(k==='choreo'){
   choreographicSequence(e,r);
   if(g.score===before)r.issue='속도 또는 유지 시간 부족';
  }else if(k==='steps'&&Array.isArray(e.steps)&&e.steps.length){
   customSequence(e.steps);
  }else if(k==='steps'&&e.n){
   stepSequence(e.n);
  }else if(k==='gap'){
   // Preserve the landing foot and speed. Linked phrases form one
   // recovery passage, even when the author splits it across rows.
   const authoredDuration=durationTicks(e.n);
   // Keep the authored duration editable. Time the final pose to the
   // playable part so even a long hold reaches its mark before the cut.
   const duration=index===items.length-1?Math.min(authoredDuration,limit-start):authoredDuration;
   if(duration<authoredDuration-1e-6)clipped=true;
   doAt(h=>{
    h.setPose('neutral');
    h.choreo=passage(items,index,start);
    if(h.choreo)h.choreo.duration=duration;
    if(h.choreo&&!items[index-1]?.smooth)h.idle=0;
   });
   if(e.ending==='hold'&&index===items.length-1&&duration>=48){
    // Keep the final authored line through the last twelve ticks while
    // stopping travel on the same clock as an automatic ending.
    wait(duration-12);
    doAt(h=>{h.choreo.still={now:h.now,speed:h.speed}});
    wait(12);
   }else{
    wait(duration);
    if(e.ending!=='hold'||index!==items.length-1)doAt(h=>{h.choreo=null});
   }
  }else if(k==='backflip'){
   // Always show the actual attempt, including the backward entry.
   if(!g.back){
    act('AK');wait(12);act('Turn');wait(40);r.cmd.push('AK','Turn');
   }
   recordEntry(r);
   r.cmd.push(backflip.motion+'+Jump');r.issue=backflipIssue(g);
   act('Jump',Number(backflip.seq.at(-1)),backflip.seq);
   if(g.air?.trick.code==='BF'){
    const a=g.air;
    r.lift=a.lift;r.air=a.jump.frames;r.height=a.jump.apex;
    wait(a.lift+a.jump.frames-g.now);
   }else wait(backflip.prep);
   const result=g.lastAction;
   if(result?.kind==='acro'&&result.at>start){
    if(!result.aborted)r.landing=result.at;
    r.actual=result.label;r.quality=result.quality;r.verdict=result.verdict;
    if(result.fall||result.aborted)r.issue=result.tip;
    if(!result.aborted)wait(g.recovery-g.now);
   }
  }else if(t){
   const approach=jumpLink(g,t);
   if(approach&&g.remaining>approach.transfer+approach.prep){
    r.linkSlots=MAX_JUMP_CHAIN-g.chain.length;
   }
   const linked=e.link&&approach;
   if(linked?.transfer){act('Turn',2,'','L');wait(linked.transfer);r.cmd.push('↓+Turn+LK')}
   const prep=linked?linked.prep:8;
   if(e.link&&!linked)r.issue='연결 불가 · 단독 진입';
   if(!linked){
    if(g.link)wait(Math.floor(g.linkEnd-g.now)+1);
    if(g.back!==t.back){act('Turn');wait(20);r.cmd.push('Turn')}
    if(g.foot!==t.foot||g.edge!==t.edge||g.pose!=='neutral'){
     foot(t.foot,prepDir(t));r.cmd.push(arrows[prepDir(t)]+'+'+t.foot+'K');
    }
   }
   wait(prep);recordEntry(r);
   r.cmd.push([...t.seq].map(n=>arrows[n]).join('')+'+Jump');
   doAt(h=>{h.goal=e.n;h.pinned=t});
   act('Jump',5,t.seq);
   const a=g.air;
   if(a){
    const variant=e.variant||'normal';
    const goal=jumpTarget({...a.jump,variant},e.n);
    if(goal.turns<e.n)r.issue=(r.issue?r.issue+' · ':'')+'최대 '+goal.turns+'회전';
    r.goal=goal;r.air=a.jump.frames;r.height=a.jump.apex;r.link=!!a.combo;
    if(goal.close!=null){
     const {close,open}=goal;
     wait(a.lift+close-g.now);
     const dir=({normal:5,tanoL:7,tanoR:9,rippon:8})[variant];
     r.cmd.push((dir===5?'':arrows[dir]+'+')+'Arm');
     hold(true,dir);
     r.window=windowFor(a.jump,e.n,close);r.close=close;r.open=open;
     wait(open-close);hold(false);r.cmd.push('Arm 해제');
    }
    wait(Math.max(0,Math.ceil(a.lift+a.jump.frames-g.now)));
    if(g.last?.lift===a.lift){
     r.lift=g.last.lift;r.landing=g.last.at;r.rotations=g.last.rotations;
     r.actual=g.last.label;r.quality=g.last.quality;r.verdict=g.last.verdict;
     if(!cleanLanding(r))r.issue=r.issue||r.verdict;
     else if(g.last.turns!==e.n)r.issue=r.issue||'회전 오차';
     wait(g.last.fall?61:15);
    }
   }else if(g.lastAction?.aborted&&g.lastAction.label===t.name&&g.noteResource==='speed'){
    const {label,quality,verdict,tip}=g.lastAction;
    Object.assign(r,{actual:label,quality,verdict,issue:tip});
   }else r.issue='도약 불가';
  }else if(k==='push'){
   for(let i=0;i<e.n;++i)foot(g.foot==='R'?'L':'R',5);
  }else if(k==='rest'||k==='glide'){
   if(k==='rest')act('AK');else foot(g.foot||'L',4);wait(durationTicks(e.n));
  }else if(Object.hasOwn(sections['스텝'],k)){
   one();recordEntry(r);
   if(k==='steps'||k==='twizzle'){
    if(k==='steps')for(const kk of choreography.defaultSteps)turn(kk);
    twizzle();
   }else turn(k);
  }else if(isSpin(k)){
   runSpin(r,{g,one,wait,recordEntry,act,hold,editing});
  }else{
   const spec=specs[k];
   if(spec.feet===2){act('AK',spec.entry);wait(14)}
   else{one();body(spec.entry);wait(12)}
   if(spec.change){
    const path=[...spec.change.seq].map(i=>arrows[i]).join('');
    r.cmd.push(arrows[spec.entry]+'+Pose',path+'+Pose');
    variation(spec.change);
   }
   if(spec.pose)body(spec.pose);
   if(spec.hold)hold(true,spec.hold);
   recordEntry(r);
   wait(durationTicks(e.n));
   // A valid first second can score even if the rest of the authored
   // hold runs out of speed. Report that shortened line to the editor.
   if(g.score===before||g.pose==='neutral')r.issue='속도 또는 유지 시간 부족';
   if(spec.hold)hold(false);
   if(!g.foot){act('AK');wait(13)}else body(5);
  }
  r.exit=position(g);
  recordRow(g,r,firstCall);
  // A closing free passage can fill the remaining music. Keep the warning
  // for an unreachable accent, a scored element or any skipped rows.
  const fillsEnd=k==='gap'&&index===items.length-1&&g.now>start&&
   (e.ending!=='beat'||g.now-start>=Math.round(freezeSeconds(e)*TICKS)+52)&&
   (e.ending!=='hold'||g.now-start>=48);
  // A shorter soundtrack must not hide an invalid hold in the editor.
  if(clipped&&!fillsEnd&&!(previewSteps&&r.issue==='스핀 시간 초과'))r.issue='시간 종료';
 }
 settleRows(rows);
 const end=g.now;
 // Only reserve a closing gesture when the last segment leaves room.
 // An unfinished draft ending mid-element keeps its exact ending instead.
 const tail=rows.at(-1);
 // Allow the final hit to precede the file's decay without shortening the score or audio.
 const lead=tail?.item.ending==='beat'?Math.round(freezeSeconds(tail.item)*TICKS):0;
 const freezeAt=lead&&end-tail.start>=lead+52?end-lead:null;
 const finishAt=freezeAt==null?end:freezeAt+16;
 const finishFrom=!previewSteps&&tail&&['gap','glide','rest'].includes(tail.item.k)&&end-tail.start>=48
  ?Math.max(finishAt-68,tail.start):null;
 const play=playback({
  events,end,
  create(){
   const h=new Game('plan',format);
   h.setMusicLimit(musicTicks);
   Object.assign(h,{speed,stamina,limit:g.limit});
   if(finishFrom!=null)Object.assign(h,{finishAt,finishFrom,freezeAt})
   return h;
  },
  apply:(h,[,act])=>act(h)
 });
 return {items,format,limit,rows,play,end,bonus:g.secondHalf.total,score:g.score,stamina:g.stamina,speed:g.speed,falls:g.falls,issues:rows.filter(r=>r.issue).length};
}
