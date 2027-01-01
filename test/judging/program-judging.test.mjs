import test from 'node:test';
import assert from 'node:assert/strict';
import {position} from '../../client/game.mjs';
import {entry,simulate} from '../../client/plan.mjs';
import {coachRecord,stream} from '../../client/replay.mjs';

const replayOf=p=>stream(JSON.parse(JSON.stringify(coachRecord(p,'Program'))));
import {cents,jumpCodes,variants} from '../support/judging.mjs';
import {edgeCode,edgeCodes,edgeView,stepExit,stepKeys} from '../../client/steps.mjs';

test('a standalone Mohawk after landing is scored like an opening StSq Mohawk',()=>{
 const jump=entry('A',1),step=entry('mohawk');
 const p=simulate([jump,step]);
 const sequence=simulate([jump,{...entry('steps'),steps:[step]}]);
 const g=p.play(p.end);
 assert.equal(g.lastAction.label,'Mohawk');
 assert.equal(g.link,false);
 assert.equal(g.sequence,false);
 assert.ok(p.rows[1].score>0);
 assert.equal(p.score,g.score);
 assert.deepEqual(g.log,sequence.play(sequence.end).log);
 const axel=simulate([jump,entry('A',1,true)]);
 assert.equal(axel.play(axel.end).last.chain,'1A + 1A + SEQ');
});

test('raised-arm singles use real Arm inputs, preserve a single rotation and survive replay',()=>{
 for(const k of jumpCodes){
  const plain=simulate([entry(k,1)]);
  const natural=plain.play(plain.end).last;
  assert.equal(natural.close,null);
  for(const variant of variants.slice(1)){
   const p=simulate([{...entry(k,1),variant}]);
   const r=p.rows[0];
   assert.equal(r.issue,'');
   assert.ok(r.window&&r.open===r.window.maxOpen&&r.open>r.close);
   assert.equal(p.play(r.lift+r.close).air.variant,variant);
   const replay=replayOf(p);
   const g=replay.play(replay.end);
   assert.equal(g.last.turns,1);
   assert.equal(g.last.verdict,'Clean');
   assert.equal(g.last.variant,variant);
   assert.equal(g.last.open,r.open);
   assert.ok(g.last.cost>natural.cost);
   assert.equal(g.score,p.score);
   assert.equal(g.stamina,p.stamina);
   assert.equal(g.held.has('KeyS'),false);
  }
 }
});

test('an exhausted single keeps the arm choice and pays the actual landing cost',()=>{
 const p=simulate([{...entry('A',1),variant:'rippon'}],{stamina:9});
 const g=p.play(p.end);
 assert.equal(g.last.variant,'rippon');
 assert.equal(g.last.verdict,'Low Landing Stamina');
 assert.equal(p.rows[0].issue,g.last.verdict);
 assert.equal(g.stamina,0);
});

test('an early twizzle exit reports completed rotations without moving later cues',()=>{
 for(const reverse of [false,true]){
  const steps=[{k:'twizzle',revs:8,reverse},{k:'three'}];
  const item={...entry('steps'),steps};
  const rested=simulate([item]);
  const tired=simulate([item],{stamina:1});
  const [part,next]=tired.rows[0].parts;
  assert.equal(rested.rows[0].parts[0].turns,8);
  assert.equal(rested.issues,0);
  assert.equal(part.turns,1);
  assert.equal(part.spec.revs,8);
  assert.equal(part.issue,'Max 1 rev');
  assert.equal(tired.rows[0].issue,part.issue);
  assert.equal(next.start,rested.rows[0].parts[1].start);
  assert.equal(tired.play(tired.end).score,tired.score);
 }
 for(const stamina of [1,100]){
  const p=simulate([entry('twizzle')],{stamina});
  const g=p.play(),run=g.twizzle;
  g.advance(p.end);
  assert.equal(p.rows[0].rotations,run.complete);
  assert.equal(p.rows[0].issue,stamina===1?'Max 1 rev':'');
 }
});

test('jump telemetry matches contact frames and the final ledger after bonus displacement',()=>{
 const p=simulate([entry('gap',6),entry('Lz',1),entry('A',1,true),
  entry('Lz',1),entry('T',1,true)],{limit:780});
 assert.equal(p.issues,0);
 const replay=replayOf(p),log=replay.play(replay.end).log;
 const jumps=log.filter(c=>c.kind==='jump').reverse();
 const rows=p.rows.slice(1);
 assert.equal(jumps.length,rows.length);
 // The second pass moves the SP bonus off both members of the first.
 assert.ok(replay.play(jumps[1].at).last.bonus>0);
 assert.equal(rows[1].bonus,0);
 assert.ok(rows[2].bonus>0&&rows[2].repeatLoss>0);
 for(const [i,call] of jumps.entries()){
  const r=rows[i];
  assert.equal(r.at,position(replay.play(call.lift)));
  assert.equal(r.exit,position(replay.play(call.at)));
  assert.equal(r.lift,call.lift);
  assert.equal(r.landing,call.at);
  assert.equal(r.rotations,call.rotations);
  assert.equal(r.jumpScore,call.score);
  assert.equal(r.bonus,call.bonus);
  assert.equal(cents(r.repeatLoss??0),cents(call.raw)-cents(call.score)+cents(call.bonus));
 }
 // The automatic three-turn entry into the first Lutz is visible but worth zero.
 const turn=log.find(c=>c.kind==='step');
 assert.equal(turn.stepKey,"three");assert.equal(turn.score,0);
 assert.equal(cents(rows[0].score),cents(rows[0].jumpScore)+cents(turn.score));
});

test('spin entry and exit edges and unrounded revolutions match the replay, including forced exits',()=>{
 const p=simulate([entry('rest',1),entry('comb',2),entry('flyComb',3),
  entry('changeCamel',2),entry('comb',2)]);
 const replay=replayOf(p);
 const spins=replay.play(replay.end).log.filter(c=>c.kind==='spin').reverse();
 assert.equal(spins.length,p.rows.length-1);
 for(const [i,call] of spins.entries()){
  const r=p.rows[i+1],start=replay.play(r.spinStart),end=replay.play(call.at);
  assert.equal(start.spin.start,r.spinStart);
  assert.equal(r.spinEnd,call.at);
  assert.equal(r.at,position(start));
  assert.equal(r.exit,position(end));
  assert.equal(r.rotations,Math.abs(end.spinExit.turns));
  assert.equal(cents(r.repeatLoss??0),cents(call.raw)-cents(call.score));
 }
 assert.ok(p.rows.at(-1).repeatLoss>0);
 const tired=simulate([entry('comb',6)],{stamina:7});
 const row=tired.rows[0],g=tired.play(tired.end);
 assert.equal(row.issue,'Early Spin Exit');
 assert.equal(row.spinEnd,g.lastAction.at);
 assert.equal(row.rotations,Math.abs(g.spinExit.turns));
});

test('a mixed step sequence records the sum of individual repeat deductions',()=>{
 const steps=['three','counter','three','bracket','counter','three'].map(k=>({k}));
 const p=simulate([{...entry('steps'),steps}]);
 const log=replayOf(p).play(p.end).log;
 assert.equal(log.length,steps.length);
 assert.ok(new Set(log.map(c=>c.repeat)).size>1);
 const raw=log.reduce((sum,c)=>sum+cents(c.raw),0);
 assert.equal(cents(p.rows[0].repeatLoss),raw-cents(p.score));
});

test('a backflip records actual flight boundaries only when it leaves the ice',()=>{
 const p=simulate([entry('push',6),entry('backflip')]);
 const replay=replayOf(p),r=p.rows.at(-1),call=replay.play(p.end).lastAction;
 assert.equal(r.at,position(replay.play(call.lift)));
 assert.equal(r.exit,position(replay.play(call.at)));
 assert.equal(r.lift,call.lift);
 assert.equal(r.landing,call.at);
 const aborted=simulate([entry('backflip')]);
 assert.ok(replayOf(aborted).play(aborted.end).lastAction.aborted);
 assert.equal(aborted.rows[0].lift,undefined);
 assert.equal(aborted.rows[0].landing,undefined);
});

test('step and glide entries describe the actual support after setup, and StSq accounts for every part',()=>{
 const prep=entry('rest',1);
 for(const k of ['mohawk','twizzle','spiral']){
  const run=simulate([prep,entry(k)]);
  assert.equal(run.rows[1].at,'Forward Left Foot Outside');
 }
 const seq=simulate([prep,{...entry('steps'),steps:['mohawk','three','bracket','twizzle'].map(k=>({k}))}]);
 const row=seq.rows[1];
 assert.equal(row.at,row.parts[0].from);
 assert.equal(row.parts.reduce((s,p)=>s+cents(p.score),0),cents(row.score));
});

test('drill edge predictions match authored steps and keyboard playback on all eight entries',()=>{
 for(const entryCode of edgeCodes){
  for(const k of stepKeys){
   const spec={k,entry:entryCode};
   const run=simulate([{...entry('steps'),steps:[spec]}]);
   const part=run.rows[0].parts[0];
   const expected=edgeCode(stepExit(k,edgeView(entryCode)));
   const label=k+' from '+entryCode;
   assert.equal(part.inCode,entryCode,label);
   assert.equal(part.outCode,expected,label);
   assert.equal(edgeCode(run.play(part.exit)),expected,label);
  }
 }
});
