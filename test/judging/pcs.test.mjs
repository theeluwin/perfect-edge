import test from 'node:test';
import assert from 'node:assert/strict';
import {showcases} from '../../client/showcase.mjs';
import {musicLimit} from '../../client/catalog.mjs';
import {simulate,entry} from '../../client/plan.mjs';
import {evaluatePCS,scoreFeatures} from '../../client/pcs.mjs';
import {recordGame,coachRecord,stream,recordComponents,recordTotal,archive,replayVersion} from '../../client/replay.mjs';
import {readReplay,writeReplay} from '../../client/exchange.mjs';
import {tap} from '../support/input.mjs';
import {createTrial} from '../../client/badge-engine.mjs';
import {demoTape} from '../../client/badge-demo.mjs';
import {drive} from '../support/badge.mjs';
import {scoreSheet} from '../../client/result.mjs';

import {cents,checkLedger} from '../support/judging.mjs';
import {pcs} from '../../client/generated/balance.mjs';

const songs=Object.entries(showcases).filter(([id])=>!id.startsWith('EX')).map(([id,items])=>[id,items,id.slice(0,2)]);
test('free skate and a same-length match agree on TES, components, total and report',()=>{
 const {events}=demoTape('link6');
 for(const until of [0,909,1800,2880]){
  const {game,state}=createTrial('link6');
  const match=recordGame('SP');
  match.game.setMusicLimit(game.limit);
  const excerpt={events:events.filter(([at])=>at<until),end:game.limit};
  drive(game,game,excerpt,{chunk:4});
  drive(match.game,match.game,excerpt);
  const expected=recordComponents(match.snapshot());
  assert.deepEqual(game.result,expected);
  assert.equal(state.done,expected.total>=game.rule.threshold);
  assert.equal(game.score,expected.tes);
  const sheet=scoreSheet(game,false,game.result);
  for(const key of ['tes','pcs','CO','PR','SS'])
   assert.ok(sheet.includes('<dt>'+key.toUpperCase()+'</dt><dd>'+expected[key].toFixed(2)+'</dd>'),key);
  assert.ok(sheet.includes(expected.total.toFixed(2)));
  if(until===1800)assert.ok(expected.tes<game.rule.threshold&&state.done);
  if(until===0)assert.equal(expected.total,0);
 }
});

test('every competition sample round-trips with the same components, score pins and totals',()=>{
 for(const [name,items,format='SP'] of songs){
  const p=simulate(items,{format,limit:musicLimit(name)}),g=p.play(p.end);
  const s=evaluatePCS(p);
  assert.equal(s,evaluatePCS(p));
  assert.equal(p.issues,0,name);
  assert.equal(p.falls,0,name);
  assert.equal(s.tes,p.score,name);
  checkLedger(p,g,name);
  assert.equal(cents(s.pcs),cents((s.CO+s.PR+s.SS)*pcs.factor[format]),name);
  assert.equal(cents(s.total),cents(s.tes)+cents(s.pcs),name);
  assert.ok([s.CO,s.PR,s.SS].every(v=>v>=0&&v<=10),name);
  if(s.features.completion>.99)assert.ok(s.mean>7.5&&s.mean<9.8,name);
  for(const r of g.log.filter(r=>r.stepKey==='three'))assert.deepEqual([r.score,r.repeat],[0,1]);
  assert.equal(g.log.filter(r=>r.stepBonus).length,1,name);
  const copy=readReplay(writeReplay(coachRecord(p,name)));
  assert.deepEqual(recordComponents(copy),s,name);
  assert.equal(recordTotal(copy),s.total,name);
 }
});

test('idle skating and repeated direction changes cannot earn either category',()=>{
 for(const turn of [false,true]){
  const live=recordGame('SP'),g=live.game;
  while(g.now<g.limit){
   if(turn)tap(g,'ShiftLeft');
   g.advance(30);
  }
  if(turn)assert.ok(g.log.length>20);
  const s=recordComponents(live.snapshot());
  assert.deepEqual([s.tes,s.pcs,s.features.mixed,s.features.turns,s.features.breaks],[0,0,0,0,0]);
 }
});

test('variation matters with identical TES, while titles, music and reported scores do not',()=>{
 const a=simulate(showcases.SP12);
 const b=simulate(showcases.SP12.map(x=>x.k==='gap'?
  {k:'gap',smooth:true,n:x.n,phrase:'reflect',ending:x.ending,freeze:x.freeze}:x));
 const s=evaluatePCS(a),plain=evaluatePCS(b);
 assert.equal(s.tes,plain.tes);
 assert.ok(s.PR>plain.PR+1);
 assert.equal(s.SS,plain.SS);
 const copy={...coachRecord(a,'different'),music:'local:recording',score:9999};
 assert.deepEqual(recordComponents(copy),s);
 const half=scoreFeatures({...s.features,completion:.5},a.format);
 for(const field of ['CO','PR','SS'])assert.ok(Math.abs(half[field]-s[field]/2)<.011);
 const mixed=scoreFeatures({...s.features,mixed:1},a.format);
 const solo=scoreFeatures({...s.features,mixed:0},a.format);
 assert.ok(mixed.SS>solo.SS);
 assert.deepEqual([mixed.CO,mixed.PR],[solo.CO,solo.PR]);
});

test('plan and live threes retain zero credit and reject modified scores or pins',()=>{
 const live=recordGame('SP');
 tap(live.game,'ShiftLeft');live.game.advance(30);
 const plan=coachRecord(simulate([entry('three')]),'Turn');
 for(const current of [live.snapshot(),plan]){
  const changed=structuredClone(current);
  changed.score=.55;
  if(changed.rows)changed.rows[0].score=.55;
  assert.throws(()=>readReplay(writeReplay(changed)));
  const saved=JSON.stringify(changed);
  const disk={length:1,key:()=> 'if.replay.'+current.id,getItem:()=>saved};
  for(const copy of [readReplay(writeReplay(current)),archive(disk).list()[0]]){
   assert.equal(copy.v,replayVersion);
   assert.equal(copy.end,current.end);
   assert.equal(copy.score,0);
   assert.equal(stream(copy).score,0);
   assert.equal(recordTotal(copy),0);
   if(current.rows)assert.deepEqual(copy.rows,current.rows);
  }
  if(current.rows){
   current.rows[0].at++;
   assert.throws(()=>readReplay(writeReplay(current)));
  }
 }
});
