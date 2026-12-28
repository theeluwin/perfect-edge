import test from 'node:test';
import assert from 'node:assert/strict';
import {recordGame,stream} from '../client/replay.mjs';
import {down,up,roll,tap} from './support/input.mjs';
import {Game,PRE} from '../client/game.mjs';

// Only physical transitions go into the game. The same ↓↘→ + Jump input
// must resolve against the edge at execution, even if entered at takeoff.
const queueJump=(g,side)=>roll(g,{side,interval:1});
function transfer(g){
 down(g,'ArrowDown');down(g,'ShiftLeft');g.advance(1);
 down(g,'KeyD');g.advance(1);
 up(g,'KeyD');up(g,'ShiftLeft');up(g,'ArrowDown');
}
const contact=air=>air.lift+air.jump.frames;
function advanceTo(g,time){
 assert.ok(time>=g.now);
 g.advance(time-g.now);
 assert.ok(Math.abs(g.now-time)<1e-6);
}

function enterAxel(){
 const g=new Game();
 queueJump(g);
 assert.equal(g.air.trick.code,'A');
 advanceTo(g,g.air.lift+g.air.target.close);
 down(g,'KeyS');
 assert.equal(g.air.close,g.air.target.close);
 return g;
}
function finishDouble(g){
 const a=g.air;
 advanceTo(g,a.lift+a.target.open);
 up(g,'KeyS');
 advanceTo(g,contact(a));
 assert.equal(g.last.label,'2A');
 assert.equal(g.last.chain,'2A');
 assert.deepEqual([g.foot,g.back,g.edge],['R',true,'아웃']);
}
// Recovery starts at fractional contact time. Check just before and at
// the first legal boundary to catch a one-frame delay or early launch.
function firstEligible(g,elapsed,code,index){
 const when=g.now+elapsed;
 advanceTo(g,when-.01);
 assert.equal(g.air,null);
 advanceTo(g,when);
 assert.equal(g.air?.trick.code,code);
 assert.equal(g.air.combo,index);
 assert.ok(Math.abs(g.air.lift-(when+PRE))<1e-6);
 assert.equal(g.queue.length,0);
}

test('Axel → Euler → Flip resolves the shared command on the left back inside edge',()=>{
 const g=enterAxel();
 queueJump(g,'ArrowLeft');
 assert.ok(contact(g.air)-g.now>30);
 assert.equal(g.queue.length,1);
 finishDouble(g);
 firstEligible(g,14,'Eu',1);
 const euler=g.air;
 advanceTo(g,euler.lift);
 queueJump(g);
 assert.equal(g.queue.length,1);
 assert.ok(contact(euler)-g.now>6);
 advanceTo(g,contact(euler));
 assert.deepEqual([g.foot,g.back,g.edge],['L',true,'인']);
 firstEligible(g,14,'F',2);
 advanceTo(g,contact(g.air));
 assert.equal(g.last.chain,'2A + Eu + 1F');
});

test('Axel → Toe loop keeps the early input through arm release and recovery',()=>{
 const g=enterAxel();
 queueJump(g);
 assert.ok(contact(g.air)-g.now>30);
 assert.equal(g.queue.length,1);
 finishDouble(g);
 firstEligible(g,14,'T',1);
 advanceTo(g,contact(g.air));
 assert.equal(g.last.chain,'2A + 1T');
});

test('↓ + Turn + LK then Axel can both be queued during the first flight',()=>{
 const g=enterAxel();
 transfer(g);
 queueJump(g);
 assert.equal(g.queue.length,2);
 assert.ok(contact(g.air)-g.now>30);
 finishDouble(g);
 const ready=g.now+14;
 advanceTo(g,ready-.01);
 assert.equal(g.motion,null);
 assert.equal(g.air,null);
 advanceTo(g,ready);
 assert.equal(g.motion?.kind,'turn');
 assert.equal(g.motion.start,ready);
 assert.deepEqual([g.foot,g.back,g.edge],['L',false,'아웃']);
 assert.equal(g.queue.length,1);
 firstEligible(g,18,'A',1);
 advanceTo(g,contact(g.air));
 assert.equal(g.last.chain,'2A + 1A + SEQ');
});

test('fall cancels both the transfer and the jump before recovery',()=>{
 const g=enterAxel();
 transfer(g);
 queueJump(g);
 assert.equal(g.queue.length,2);
 advanceTo(g,contact(g.air)); // Deliberately hold Arm through landing.
 assert.equal(g.falls,1);
 assert.equal(g.queue.length,0);
 assert.deepEqual(g.chain,[]);
 up(g,'KeyS');
 g.advance(160);
 assert.equal(g.log.length,1);
 assert.equal(g.air,null);
 assert.equal(g.motion,null);
 assert.deepEqual([g.foot,g.back,g.edge],['R',true,'아웃']);
});

test('the edge transfer and jump can share the same ↓, even if ↘ overlaps the chord',()=>{
 for(const overlap of [false,true]){
  const g=enterAxel();
  down(g,'ArrowDown');down(g,'ShiftLeft');g.advance(1);down(g,'KeyD');
  if(overlap)down(g,'ArrowRight');
  g.advance(1);up(g,'KeyD');up(g,'ShiftLeft');
  if(!overlap)down(g,'ArrowRight');
  g.advance(1);up(g,'ArrowDown');down(g,'Space');up(g,'Space');up(g,'ArrowRight');
  assert.deepEqual(g.queue.map(e=>[e.args[0],e.args[2]]),[['Turn',''],['Jump','236']]);
  finishDouble(g);
  firstEligible(g,32,'A',1);
 }
});


test('manual combinations accept the last frame of the extended window, programs retain their clock',()=>{
 for(const mode of ['match','practice','plan']){
  const limit=mode==='plan'?42:45;
  for(const delay of [limit,limit+1]){
   const g=new Game(mode);
   roll(g);
   advanceTo(g,contact(g.air)+delay);
   roll(g);
   assert.equal(g.air.combo,delay===limit?1:0,mode);
  }
 }
});

test('an unsteady landing preserves the judged speed and a shorter, inclusive link window',()=>{
 for(const mode of ['practice','match','plan']){
  for(const delay of [36,37]){
   const g=new Game(mode);
   roll(g);down(g,'KeyS');
   advanceTo(g,g.air.lift+9);up(g,'KeyS');
   advanceTo(g,contact(g.air)+delay);
   const first=g.last;
   assert.equal(first.verdict,'착지 불안정');
   assert.ok(first.exitSpeed<first.jump.speed-12);
   roll(g);
   assert.equal(g.air.combo,delay===36?1:0);
   assert.equal(g.air.jump.speed,first.exitSpeed);
  }
 }
});

test('an under-rotated Axel still accepts a buffered transfer into another Axel',()=>{
 const g=enterAxel();
 transfer(g);queueJump(g);
 advanceTo(g,g.air.lift+14);up(g,'KeyS');
 advanceTo(g,contact(g.air));
 assert.equal(g.last.verdict,'회전 부족');
 firstEligible(g,32,'A',1);
 advanceTo(g,contact(g.air));
 assert.equal(g.last.chain,'2A + 1A + SEQ');
});

test('a missed middle landing preserves all three jump slots and only clean jumps earn the multiplier',()=>{
 const take=recordGame('FS'),g=take.game;
 roll(g);g.advance(18);roll(g);
 advanceTo(g,Math.ceil(contact(g.air)+14));down(g,'KeyS');
 advanceTo(g,Math.round(g.air.lift+16));up(g,'KeyS');
 roll(g);g.advance(90);
 const replay=stream(take.snapshot());
 for(const end of [g,replay.play(replay.end)]){
  const [third,second,first]=end.log;
  assert.equal(third.chain,'1A + 2T + 1T');
  assert.deepEqual([first.combo,second.combo,third.combo],[0,1,2]);
  assert.equal(second.verdict,'회전 부족');
  assert.equal(second.raw,.85);
  assert.equal(third.jump.speed,second.exitSpeed);
  assert.equal(third.raw,.64); // 0.52 × 1.24
  assert.equal(end.score,replay.score);
  assert.ok(!end.link);
 }
});

test('an early Arm hold belongs to one queued jump, even across a fractional takeoff',()=>{
 for(const action of ['hold','release','replace']){
  const g=enterAxel();
  advanceTo(g,g.air.lift+g.air.target.open);
  up(g,'KeyS');
  roll(g);down(g,'KeyS');
  if(action==='replace')roll(g);
  advanceTo(g,contact(g.air)+14);
  const next=g.air;
  assert.equal(next.trick.code,'T');
  if(action==='release')up(g,'KeyS');
  advanceTo(g,next.lift-.01);assert.equal(next.close,null);
  g.advance(2);assert.equal(next.close,action==='hold'?0:null);
 }
});

test('a late FS 4A + 3Lo at 32 stamina is possible on real keys and survives replay',()=>{
 const take=recordGame('FS'),g=take.game;
 const push=()=>{for(const key of ['KeyF','KeyD']){tap(g,key);g.advance(18)}};
 // Spend exactly 68 through two tight spins, three turns and five curves.
 // Build the approach without editing resources, the entry edge or the clock.
 g.advance(g.limit/2);push();
 for(let i=0;i<2;i++){
  roll(g,{code:'KeyG'});down(g,'KeyS');g.advance(740);up(g,'KeyS');tap(g,'ShiftLeft');
 }
 for(let i=0;i<3;i++){tap(g,'ShiftLeft');g.advance(18)}
 for(let i=0;i<5;i++){roll(g,{code:'KeyD',side:'ArrowLeft'});g.advance(10)}
 for(let i=0;i<4;i++)push();
 assert.ok(Math.abs(g.stamina-32)<1e-6&&Math.abs(g.speed-100)<1e-6);
 roll(g,{interval:1});down(g,'KeyS');g.advance(PRE+41);up(g,'KeyS');
 // Enter →↓↘+Jump and Arm during the first landing.
 down(g,'ArrowRight');g.advance(1);down(g,'ArrowDown');g.advance(1);
 up(g,'ArrowRight');g.advance(1);down(g,'ArrowRight');tap(g,'Space');
 up(g,'ArrowRight');up(g,'ArrowDown');down(g,'KeyS');
 g.advance(40);assert.equal(g.air.trick.code,'Lo');
 advanceTo(g,Math.round(g.air.lift+30));up(g,'KeyS');g.advance(45);
 const replay=stream(take.snapshot());
 for(const state of [g,replay.play(replay.end)]){
  assert.equal(state.last.chain,'4A + 3Lo');
  assert.deepEqual(state.log.slice(0,2).map(j=>[j.close,j.open,j.cost,j.quality]),
   [[0,30,11.76,'perfect'],[0,41,20.11,'perfect']]);
  assert.ok(Math.abs(state.stamina-.13)<1e-6);
  assert.equal(state.score,replay.score);
 }
});
