import test from 'node:test';
import assert from 'node:assert/strict';
import {Game,CHORD} from '../../client/game.mjs';
import {input,steps as timing} from '../../client/generated/balance.mjs';
import {edgeCode,edgeView,edgeCodes} from '../../client/steps.mjs';
import {edgeCue,edgeSignal} from '../../client/stroking.mjs';
import {pressure} from '../../client/contact.mjs';
import {entry,simulate} from '../../client/plan.mjs';
import {coachRecord,stream,recordGame} from '../../client/replay.mjs';
import {chord,down,up,tap,roll} from '../support/input.mjs';

const skating=code=>Object.assign(new Game(),edgeView(code),{fixed:true});
const other=f=>f==='L'?'R':'L';
const leftLobe=new Set(['LFO','LBI','RFI','RBO']);
const side=code=>leftLobe.has(code)?1:-1;

test('all entry edges distinguish turn rotation, lobe and cusp direction',()=>{
 // ISU Special Regulations (2024), turns on one foot and two feet.
 for(const code of edgeCodes){
  for(const [key,d,swap,reverse,change] of [
   ['three',5,false,false,false],['bracket',4,false,true,false],
   ['rocker',2,false,false,true],['counter',1,false,true,true],
   ['mohawk',2,true,false,false],['choctaw',5,true,false,true]
  ]){
   const g=skating(code),label=key+' '+code;
   g.act('Turn',d,'',swap?other(g.foot):null);
   const m=g.motion;
   assert.equal(m.stepKey,key,label);
   const yaw=swap?(code[0]==='L'?-1:1):side(code)*(reverse?-1:1);
   assert.equal(m.turnSign,yaw,label);
   const exit=side(code)*(change?-1:1);
   assert.equal(side(edgeCode(g)),exit,label);
   let before,after,arc=0;
   for(let i=0;i<60;i++){
    const {x=0,z=0,heading=0}=g.track??{};
    g.advance(1);
    const p=g.track;
    arc+=Math.hypot(p.x-x,p.z-z);
    assert.equal(Math.sign(p.heading-heading),i<9?side(code):exit,label+' lobe at '+i);
    if(i===7)before=p.tangent-heading;
    if(i===10)after=p.tangent-heading;
   }
   // A cusp belongs only to a single-blade turn. A C or S step instead
   // carries weight onto a different blade without a skid at the pivot.
   assert.ok(swap?Math.abs(before-after)<.05:(before-after)*yaw>1,label);
   assert.ok(Math.abs(arc-g.distance*.1)<1e-10,label);
  }
 }
});

test('non-turning transfers support both directions, both feet and any chord order',()=>{
 for(const code of edgeCodes)for(const [name,key] of [
  ['chasse','ArrowUp'],['toeStep','ArrowLeft'],['crossRoll','ArrowRight']
 ]){
  const turn='ShiftLeft',f=code[0]==='L'?'KeyF':'KeyD';
  for(const keys of [[turn,key,f],[f,key,turn],[key,turn,f],[key,f,turn],[f,turn,key],[turn,f,key]]){
   const g=skating(code);
   chord(g,keys);
   assert.equal(g.motion.stepKey,name);
   assert.equal(g.motion.turnSign,0);
   const exit=name==='crossRoll'?'O':name==='chasse'?(code[2]==='I'?'O':'I'):code[2];
   assert.equal(edgeCode(g),other(code[0])+code[1]+exit);
   assert.equal(edgeCode(edgeCue(g)),code);
   g.advance(7);
   if(name==='crossRoll')assert.equal(edgeSignal(edgeCue(g)),'OUT');
   g.advance(15);
   assert.equal(g.motion,null);
   assert.equal(g.log.length,1);
   assert.equal(g.score,timing.transfer.score);
  }
 }
});

test('staggered Turn chords let either hand lead, on either blade and heading',()=>{
 function stagger(g,keys,spread=input.turnChordTicks-1){
  const start=g.now;
  for(const [i,key] of keys.entries()){
   g.advance(start+Math.floor(spread*i/(keys.length-1))-g.now);
   down(g,key);
  }
  keys.forEach(key=>up(g,key));
 }
 for(const [dir,step] of [['ArrowDown','mohawk'],['ArrowUp','chasse'],['ArrowLeft','toeStep'],['ArrowRight','crossRoll']]){
  for(const code of edgeCodes){
   const turn='ShiftRight',k=code[0]==='L'?'KeyF':'KeyD';
   for(const keys of [[dir,k,turn],[k,dir,turn],[k,turn,dir],[turn,k,dir],[turn,dir,k],[dir,turn,k]]){
    for(let spread=0;spread<input.turnChordTicks;spread++){
     const g=skating(code);
     stagger(g,keys,spread);
     assert.equal(g.motion.stepKey,step,code+' '+keys.join(' ')+' at '+spread);
     assert.equal(g.foot,other(code[0]));
     assert.equal(g.log.length,1);
    }
   }
  }
 }
 for(const [keys,name] of [
  [['ShiftLeft','ArrowDown'],'rocker'],[['ShiftLeft','ArrowLeft'],'bracket'],
  [['ArrowLeft','ShiftLeft','ArrowDown'],'counter'],[['ArrowDown','ShiftLeft','ArrowLeft'],'counter']
 ]){
  const g=skating('LFO');
  stagger(g,keys);
  assert.equal(g.motion.stepKey,name);
 }
});

test('a late key cannot borrow transfer time for a two-skate chord or a fresh stroke',()=>{
 const ready=skating('LFO');
 for(const key of ['ArrowUp','KeyF','ShiftLeft'])down(ready,key);
 ready.advance(CHORD);
 assert.equal(ready.motion.stepKey,'chasse');
 const g=skating('LFO');
 down(g,'ArrowUp');down(g,'KeyF');g.advance(CHORD);tap(g,'KeyD');
 g.advance(40);
 assert.equal(g.foot,'L');
 assert.equal(g.back,false);
 assert.equal(g.log.length,0);
 const h=skating('LFO');
 down(h,'ArrowDown');down(h,'ShiftLeft');h.advance(input.turnChordTicks);tap(h,'KeyF');
 h.advance(40);
 assert.equal(h.log[0].label,'Rocker');
 assert.equal(h.motion,null);
 assert.equal(h.foot,'R');
});

test('transfer mistakes give a retry on the same edge, not an unrelated turn',()=>{
 for(const edge of edgeCodes){
  const g=skating(edge),key=g.foot==='L'?'KeyD':'KeyF';
  chord(g,['ArrowUp','ShiftLeft',key]);
  assert.match(g.note,new RegExp('Turn[+]'+other(edge[0])+'K'));
  assert.equal(g.motion,null);
  assert.equal(edgeCode(g),edge);
  assert.equal(g.log.length,0);
 }
 const g=skating('LFO');
 tap(g,'KeyG');g.advance(18);
 chord(g,['ArrowDown','ShiftLeft','KeyF']);
 assert.ok(!g.foot&&!g.back&&!g.motion);
});

test('a transfer beats an incidental roll, while a held Turn accepts the last arrow of a twizzle',()=>{
 for(const [side,step] of [['ArrowRight','crossRoll'],['ArrowLeft','toeStep']]){
  const g=skating('LFO');
  down(g,'ArrowDown');down(g,side);up(g,'ArrowDown');
  chord(g,['ShiftLeft','KeyF']);
  assert.equal(g.twizzle,null);
  assert.equal(g.motion.stepKey,step);
  const h=skating('LFO');
  down(h,'ArrowDown');down(h,side);down(h,'ShiftLeft');h.advance(2);
  up(h,'ArrowDown');h.advance(input.turnChordTicks);
  assert.equal(h.twizzle.sign,side==='ArrowLeft'?-1:1);
 }
});

test('a released twizzle carries the next transfer to its true exit in live play and replay',()=>{
 const take=recordGame('SP'),g=take.game;
 g.advance(593);tap(g,'KeyF');
 roll(g,{code:'ShiftLeft'});
 // Press the next chord before the first Turn resolves, then release it
 // after the buffered twizzle has begun.
 g.advance(15);
 const keys=['ArrowUp','KeyD','ShiftLeft'];
 keys.forEach(key=>down(g,key));
 g.advance(5);
 assert.ok(g.twizzle.released);
 keys.forEach(key=>up(g,key));
 const exit=g.twizzle.start+timing.twizzle.ticksPerTurn;
 g.advance(exit-g.now-1);
 assert.ok(g.twizzle);
 g.advance(1);
 assert.equal(g.motion.stepKey,'chasse');
 assert.equal(g.motion.start,exit);
 assert.equal(g.foot,'L');
 const replay=stream(take.snapshot()).play(exit);
 assert.deepEqual(replay.motion,g.motion);
 assert.equal(replay.score,g.score);
});

test('toe steps transfer through two picks with less travel and no airborne tick',()=>{
 const g=skating('RBI'),events=[];
 chord(g,['ArrowLeft','KeyD','ShiftLeft']);
 let distance;
 for(let f=1;f<=22;f++){
  g.advance(1);
  const p=pressure(g);
  assert.ok(!p.air);events.push(...p.events);
  if(f>=8&&f<=14)assert.equal(edgeSignal(edgeCue(g)),'');
  if(f===8)distance=g.distance;
  if(f===13)assert.ok((g.distance-distance)/(5*g.speed/100)<.2);
 }
 assert.deepEqual(events.map(e=>[e.type,e.side,e.at]),[['pick','R',8],['pick','L',11]]);
 assert.equal(edgeSignal(edgeCue(g)),'IN');
});

test('both buffered transfers resolve on the actual preceding exit and replay at the same point',()=>{
 const g=new Game();
 chord(g,['ArrowUp','ShiftLeft','KeyF']);
 chord(g,['ArrowUp','ShiftLeft','KeyD']);
 chord(g,['ArrowRight','ShiftLeft','KeyF']);
 g.advance(44);
 assert.deepEqual(g.log.map(e=>e.label),['Cross Roll','Chassé','Chassé']);
 assert.equal(edgeCode(g),'RFO');
 const steps=['chasse','crossRoll','toeStep','bracket','counter','mohawk','twizzle','choctaw']
  .map(k=>({k,glide:7}));
 const p=simulate([{...entry('steps'),steps}]);
 const saved=stream(coachRecord(p,'Edges'));
 for(const part of p.rows[0].parts.slice().reverse()){
  const at=part.start+12;
  const replay=saved.play(at),live=p.play(at);
  assert.equal(live.stepRun.stepKey,part.k);
  assert.deepEqual(replay.track,live.track);
  assert.deepEqual(replay.stepRun,live.stepRun);
 }
});

test('a long traveling twizzle does not break a connected series, change lobe or drift onto two feet',()=>{
 const g=skating('LFO');
 g.act('Turn');g.advance(26);
 g.startTwizzle(-1);
 const exit=g.now+27*8;
 while(g.now<exit+10){
  const h=g.track.heading;
  g.advance(1);
  assert.equal(edgeCode(g),'LBI');
  assert.ok(g.track.heading>h);
 }
 assert.equal(g.stepRun.exit,exit);
 g.act('Turn',4);
 assert.equal(g.stepRun.count,3);
});
