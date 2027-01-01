import test from 'node:test';
import assert from 'node:assert/strict';
import {Game,mixedStepBonus} from '../../client/game.mjs';
import {input} from '../../client/generated/balance.mjs';
import {entry,simulate} from '../../client/plan.mjs';
import {coachRecord,recordGame,stream} from '../../client/replay.mjs';
import {chord,tap} from '../support/input.mjs';
import {createTrial} from '../../client/badge-engine.mjs';

const stepRow=(...keys)=>({...entry('steps'),steps:keys.map(k=>({k}))});
const credits=g=>g.log.filter(r=>r.stepBonus);
const roundTrip=record=>stream(JSON.parse(JSON.stringify(record)));
import {cents,checkLedger} from '../support/judging.mjs';

test('a plain three changes blade and direction while remaining score-neutral, even on repeat',()=>{
 for(const mode of ['practice','plan','match']){
  const g=new Game(mode);
  for(let i=0;i<6;i++){
   tap(g,'ShiftLeft');g.advance(24);
   assert.deepEqual([g.back,g.edge],[i%2===0,i%2===0?'Inside':'Outside']);
   const r=g.lastAction;
   assert.equal(r.stepKey,'three');
   assert.equal(r.quality,'good');
   assert.deepEqual([r.raw,r.score,r.repeat,g.score],[0,0,1,0]);
   assert.ok(!Object.hasOwn(g.counts,r.label));
  }
  assert.equal(g.log.length,6);
 }
 const p=simulate([entry('three'),stepRow('three','three','three')]);
 assert.equal(p.score,0);
 assert.equal(p.issues,0);
 assert.ok(p.rows.every(r=>!r.repeatLoss));
});

test('a three still passes its badge, and auto-turning into a jump never collects step points',()=>{
 const trial=createTrial('step1');
 tap(trial.game,'ShiftLeft');trial.game.advance(28);
 assert.equal(trial.state.successes,1);
 assert.equal(trial.game.score,0);
 for(const input of [[entry('Lz',1)],[entry('rocker'),entry('counter'),entry('F',1)]]){
  const p=simulate(input),g=p.play(p.end),r=p.rows.at(-1);
  assert.ok(g.log.some(r=>r.stepKey==='three'));
  assert.equal(credits(g).length,0);
  assert.equal(r.score,r.jumpScore);
 }
});

test('three and two other step families give one credit to the completing step, irrespective of grouping',()=>{
 const keys=['three','counter','rocker','three','counter','rocker','twizzle'];
 const combined=simulate([stepRow(...keys)]);
 const separate=simulate(keys.map(k=>entry(k)));
 for(const p of [combined,separate]){
  const g=p.play(p.end),calls=credits(g);
  assert.equal(calls.length,1);
  assert.equal(calls[0].stepKey,'rocker');
  assert.equal(calls[0].stepBonus,mixedStepBonus);
  checkLedger(p,g);
  assert.equal(p.bonus,0);
  const replay=roundTrip(coachRecord(p,'Steps'));
  assert.deepEqual(replay.play(replay.end).log,g.log);
 }
 assert.equal(combined.score,separate.score);
 for(const keys of [['rocker','counter','bracket'],['three','three','bracket','bracket']]){
  const p=simulate([stepRow(...keys)]);
  assert.equal(credits(p.play(p.end)).length,0);
 }
});

test('links expire from the physical exit and deliberate pauses cannot multiply a competition credit',()=>{
 for(const extra of [0,1]){
  const g=new Game('match');
  g.act('Turn');g.advance(g.motion.duration+input.stepLinkTicks+extra);
  g.act('Turn',4);g.advance(22);g.act('Turn',2);
  assert.equal(credits(g).length,extra?0:1);
 }
 const group=stepRow('three','counter','twizzle');
 const p=simulate([group,entry('gap',3),group]);
 const g=p.play(p.end);
 assert.equal(credits(g).length,1);
 assert.equal(credits(g)[0].stepBonus,mixedStepBonus);
 const basic=stepRow('counter','twizzle');
 const uncredited=simulate([basic,entry('gap',3),basic]);
 assert.equal(cents(p.score-uncredited.score),cents(mixedStepBonus));
 for(const mode of ['practice','match','plan']){
  const skater=new Game(mode);
  for(let n=0;n<3;n++){
   for(const d of [5,4,2]){skater.act('Turn',d);skater.advance(22)}
   skater.advance(input.stepLinkTicks+1);
  }
  assert.equal(credits(skater).length,mode==='practice'?3:1);
 }
 const late=simulate([basic,entry('gap',3),group]);
 const bonus=credits(late.play(late.end))[0];
 assert.equal(bonus.repeat,.65);
 assert.equal(cents(late.score-uncredited.score),cents(mixedStepBonus));
});

test('opposite curves, a pose turn and a flat reversal cannot supply a missing family',()=>{
 for(const seq of [
  [stepRow('three','curve','reverseCurve')],
  [stepRow('three','bracket'),entry('rest',1),entry('rocker')]
 ]){
  const p=simulate(seq);
  assert.equal(credits(p.play(p.end)).length,0);
 }
 for(const key of ['pose','flat']){
  const g=new Game('match');
  g.act('Turn');g.advance(22);
  g.act('Turn',4);g.advance(22);
  if(key==='pose'){
   g.act('Pose',6,'236');g.advance(30);
   assert.equal(g.lastAction.label,'Turning Rise');
  }else{
   g.act('AK');g.advance(12);g.act('Turn');g.advance(18);g.act('LK');g.advance(10);
  }
  g.act('Turn',2);g.advance(22);
  assert.equal(credits(g).length,0);
 }
});

test('live chords, replay seeking and checkpoint recovery never duplicate a pending credit',()=>{
 const live=recordGame('SP'),g=live.game;
 g.advance(564);
 for(const keys of [[],['ArrowLeft'],['ArrowDown'],[],['ArrowLeft'],['ArrowDown']]){
  chord(g,[...keys,'ShiftLeft']);g.advance(24);
 }
 assert.equal(credits(g).length,1);
 const replay=roundTrip(live.snapshot());
 for(const t of [g.now,600,0,590,608]){
  const p=replay.play(t);
  p.advance(g.now-p.now);
  assert.equal(p.score,g.score);
  assert.deepEqual(p.log,g.log);
 }
});
