import test from 'node:test';
import assert from 'node:assert/strict';
import {entry,simulate} from '../../client/plan.mjs';
import {balanceEdit,fitClosingGap} from '../../client/retime.mjs';
import {coachRecord,stream} from '../../client/replay.mjs';
import {showcases} from '../../client/showcase.mjs';
import {TICKS} from '../../client/time.mjs';

test('the next entrance stays within half a tenth after an edited position or sequence',()=>{
 for(const [initial,change] of [
  [entry('camel',5),{spin:{stages:[{pose:'camel',turns:5},{pose:'yuna',turns:2}]}}],
  [entry('steps',6),{steps:[{k:'counter'},{k:'three'},{k:'twizzle',revs:2}]}],
  [entry('choreo',9),{moves:[{k:'spiral',hold:120},{k:'bauer',hold:120}]}]
 ]){
  const original=[entry('push',5),initial,entry('gap',5),entry('push',4),entry('T',1)];
  const before=simulate(original),items=structuredClone(original);
  Object.assign(items[1],change);
  const run=simulate(items),fit=balanceEdit(items,1,before,run);
  assert.ok(fit,initial.k);
  assert.notEqual(fit.items[2].n,items[2].n);
  assert.equal(items[2].n,5);
  assert.deepEqual(fit.items[1],items[1]);
  assert.ok(Math.abs(fit.run.rows[3].start-before.rows[3].start)<=TICKS/20);
  assert.equal(fit.run.issues,0);
  const replay=stream(JSON.parse(JSON.stringify(coachRecord(fit.run,'Edit'))));
  assert.equal(replay.play(replay.end).score,fit.run.score);
 }
});

test('a technical edit protects an authored closing freeze and a linked landing',()=>{
 const base=[entry('push',5),entry('camel',4),{...entry('gap',3),ending:'beat',freeze:1.1}];
 const limit=simulate(base).end;
 const before=simulate(base,{limit});
 for(const seconds of [5,6]){
  const items=base.with(1,entry('camel',seconds));
  const fit=balanceEdit(items,1,before,simulate(items,{limit}));
  if(seconds===6)assert.equal(fit,undefined);
  else{
   assert.equal(fit.run.end,limit);
   assert.equal(fit.items[2].n,2);
   assert.equal(fit.items[2].freeze,1.1);
  }
 }
 const items=[entry('push',5),entry('A',1),entry('T',1,true),entry('gap',3),entry('push',3)];
 const old=simulate(items);
 const next=items.with(1,entry('Lo',1));
 const result=balanceEdit(next,1,old,simulate(next));
 assert.ok(result.run.rows[2].link);
 assert.ok(Math.abs(result.run.rows[4].start-old.rows[4].start)<=3);
});

test('no implicit edits to a technique, a short recovery or an unfinished ending',()=>{
 for(const tail of [[entry('push',2),entry('gap',4)],[entry('gap',.1),entry('push',2)],[entry('gap',4)]]){
  const items=[entry('camel',4),...tail];
  const before=simulate(items),next=items.with(0,entry('camel',5));
  assert.equal(balanceEdit(next,0,before,simulate(next)),undefined);
  assert.deepEqual(items.slice(1),tail);
 }
});

test('automatic timing never spends the acceleration needed for the next jump',()=>{
 const items=[entry('camel',4),entry('connect',2),entry('T',4)];
 const before=simulate(items),edited=items.with(0,entry('camel',5));
 const run=simulate(edited);
 assert.equal(before.issues,0);
 assert.equal(run.issues,0);
 assert.ok(simulate(edited.with(1,entry('connect',1))).issues);
 assert.equal(balanceEdit(edited,0,before,run),undefined);
 assert.equal(edited[1].n,2);
});

test('shortening a spin in a full sample keeps the next passage and final chord aligned',()=>{
 const items=structuredClone(showcases.SP01),before=simulate(items);
 const index=items.findIndex((e,i)=>e.spin&&items[i+1]?.k==='gap');
 items[index].spin.stages[0].turns--;
 const run=simulate(items),fit=balanceEdit(items,index,before,run);
 assert.ok(run.end<run.limit);
 assert.equal(fit.run.end,before.limit);
 assert.equal(fit.run.issues,0);
 assert.ok(Math.abs(fit.run.rows[index+2].start-before.rows[index+2].start)<=3);
 assert.equal(fit.items.at(-1).freeze,items.at(-1).freeze);
 assert.ok(fit.items.at(-1).n-items.at(-1).n<=.1+1e-6);
});

test('a final timed gap fills the true music limit, rounding up to cover fractional tenths',()=>{
 const items=[entry('connect',4),entry('A',2),entry('gap',1)];
 const run=simulate(items,{limit:500});
 const n=fitClosingGap(run);
 assert.ok(n>1&&n<=12);
 items.at(-1).n=n;
 const adjusted=simulate(items,{limit:500});
 assert.equal(adjusted.end,500);
 assert.equal(adjusted.issues,0);
 assert.equal(fitClosingGap(adjusted),null);
 assert.equal(fitClosingGap(simulate(items)),null);
 assert.equal(fitClosingGap(simulate(items.slice(0,2))),null);
});
