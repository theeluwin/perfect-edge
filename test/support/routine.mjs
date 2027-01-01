import assert from 'node:assert/strict';
import {lines,samplePassage} from '../../client/phrases.mjs';
import {isSpin,isSpinCombo,hasSpinCombo} from '../../client/spins.mjs';
import {position} from '../../client/game.mjs';
import {phraseDefinitions,sections,jumps} from '../../client/generated/elements.mjs';
import {coachRecord,stream} from '../../client/replay.mjs';
import {readReplay,writeReplay} from '../../client/exchange.mjs';
import {TICKS} from '../../client/time.mjs';

// Scores alone miss clipped closing holds and accents hidden by the
// preceding landing. Sample the same blended poses the skater renders.
function checkRoutine(run){
 const tail=run.rows.at(-1);
 assert.equal(tail.item.ending,'beat');
 assert.equal(tail.end-tail.start,Math.round(tail.item.n*TICKS),'truncated closing passage');
 const g=run.play();
 for(const {item,start,end,parts,lift,landing,spinStart,cmd,spinParts=[]} of run.rows){
  // Only teach the cardinal finish, including the individual spin stages.
  for(const key of [...cmd,...spinParts.flatMap(p=>p.cmd)])
   assert.doesNotMatch(key,/[↑↗→↘↓↙←↖][↗↘↙↖](?![↑↗→↘↓↙←↖])/u,item.k);
  // A valid score alone does not prove that the requested entry was
  // executed. Inspect the actual replay cursor at takeoff and contact.
  const jump=jumps[item.k];
  if(jump){
   g.advance(lift-g.now);
   assert.equal(g.air?.trick.code,item.k);
   assert.equal(position(g),position(jump),item.k+' takeoff');
   g.advance(landing-g.now);
   assert.equal(g.last?.turns,item.n,item.k+' rotations');
   assert.equal(g.foot,jump.exitFoot,item.k+' landing');
   assert.equal(g.edge,jump.exitFoot==='L'?'Inside':'Outside',item.k+' landing edge');
   assert.equal(g.back,true);
  }
  if(item.spin){
   g.advance(spinStart-g.now);
   assert.equal(g.spin?.flying,item.spin.flying,item.k+' entry');
  }
  const sequence=item.steps||item.moves;
  if(sequence){
   assert.equal(parts.length,sequence.length,item.k+' at '+start);
   assert.ok(parts.every(p=>!p.issue&&p.exit>p.start),item.k+' at '+start);
  }
  if(!item.phrase)continue;
  const rig=phraseDefinitions[item.phrase].rig;
  const strength=pose=>pose&&lines[pose.i]===rig?pose.upper:0;
  let peak=0;
  for(let tick=start+1;tick<end&&peak<.5;tick+=TICKS/10){
   g.advance(tick-g.now);
   const [a,b,mix=0]=samplePassage(g)??[];
   peak=Math.max(peak,strength(a)*(1-mix),strength(b)*mix);
  }
  assert.ok(peak>=.5,item.phrase+' at '+start+' masked by adjacent motion');
 }
}

// The editor lists target turns. Inspect the actual held positions too:
// a grip setup can add a segment, and a speed change can share one.
function checkSampleSpins(run){
 for(const {item,spinParts:parts,spinSegments:segments} of run.rows){
  const {k,spin}=item;
  if(!isSpin(k))continue;
  assert.ok(spin?.stages.length>=2,k+' editable positions');
  assert.equal(spin.flying,!!sections.Spins[k].flying,k);
  assert.equal(parts.length,spin.stages.length,k);
  assert.equal(hasSpinCombo(segments.map(s=>s.pose)),isSpinCombo(k),k);
  if(run.format==='SP'&&run.limit-run.end<6){
   // Check the turns actually held on each blade. A long second foot
   // must not hide a short first foot in the aggregate rotation count.
   const feet=Object.values(Object.groupBy(parts,p=>p.foot));
   if(isSpinCombo(k))assert.equal(feet.length,2,k+' change of foot');
   if(feet.length===2)assert.equal(spin.stages.filter(x=>x.change).length,1,k);
   for(const held of feet)assert.ok(held.reduce((n,p)=>n+p.turns,0)>=(feet.length===2?6:8),k+' turns per foot');
  }
  for(const [i,{pose,turns,change}] of spin.stages.entries()){
   const p=parts[i],name=k+' '+pose;
   const held=segments.find(s=>s.start<=p.poseStart&&p.poseStart<s.end);
   assert.equal(held?.pose,pose,name);
   assert.equal(held.foot,p.foot,name);
   if(i)assert.equal(parts[i-1].foot!==p.foot,change,name);
   assert.ok(turns>=2&&p.turns>=turns,name+' incomplete hold');
  }
 }
}

// One contract for every music sample and practice exercise.
// Use the actual file path through the YML codec, including its validation.
export function checkSample(run,name,{music}={}){
 assert.equal(run.issues,0,run.rows.filter(r=>r.issue).map(r=>r.issue).join(', '));
 assert.equal(run.falls,0,name);
 checkSampleSpins(run);
 checkRoutine(run);
 const saved=coachRecord(run,name);
 if(music)saved.music=music;
 const record=readReplay(writeReplay(saved));
 assert.deepEqual(record.items,run.items,name+' editable elements');
 assert.equal(record.music,music);
 const replay=stream(record),finish=replay.play(replay.end);
 assert.equal(replay.end,run.end,name);
 assert.equal(finish.now,run.end,name);
 assert.equal(finish.score,run.score,name);
 assert.equal(finish.falls,0,name);
 return finish;
}
