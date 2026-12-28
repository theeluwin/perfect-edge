import test from 'node:test';
import assert from 'node:assert/strict';
import {tap} from './support/input.mjs';
import {Game} from '../client/game.mjs';
import {inputSlots} from '../client/command.mjs';
import {CountIn} from '../client/time.mjs';
import {trackGain,trackOf,tracks} from '../client/catalog.mjs';
import {recordGame,stream} from '../client/replay.mjs';
import {toys} from '../client/ceremony.mjs';

test('the ready interval has a fixed minimum and a dropped frame cannot skip a count',()=>{
 const c=new CountIn();
 assert.equal(c.advance(949),'Ready');
 assert.equal(c.advance(1),3);
 assert.equal(c.advance(5000),2);
 assert.equal(c.advance(679),2);
 assert.equal(c.advance(1),1);
 assert.equal(c.advance(680),0);
});

test('Ready overlaps decoding, holds while waiting and never charges load time to the count',()=>{
 for(const count of [true,false]){
  const quick=new CountIn({count,waiting:true});
  assert.equal(quick.advance(340),'Ready');
  quick.waiting=false;
  assert.equal(quick.advance(609),'Ready');
  assert.equal(quick.advance(1),count?3:0);
  const slow=new CountIn({count,waiting:true});
  assert.equal(slow.advance(5500),'Ready');
  assert.equal(slow.advance(17),'Ready');
  slow.waiting=false;
  assert.equal(slow.advance(1),count?3:0);
  if(count)assert.equal(slow.advance(679),3);
 }
});

test('a deliberate seek skips the count but cannot outrun a pending decoder',()=>{
 const start=new CountIn({waiting:true});
 assert.equal(start.seek(),'Ready');
 start.waiting=false;
 assert.equal(start.advance(0),0);
 const fast=new CountIn();
 assert.equal(fast.advance(950),3);
 assert.equal(fast.seek(),0);
});

test('input strip separates Lutz directions, duplicate taps, chords and a matching Arm release',()=>{
 const events=['→↘↓↙←','Jump','Arm','Arm 해제','LK','LK','Turn+RK'].map((key,i)=>({key,at:10+i}));
 const slots=inputSlots(events,12);
 assert.deepEqual(slots.map(s=>s.key),['→','↘','↓','↙','←','Jump','Arm','Arm','LK','LK','Turn','RK']);
 assert.ok(slots[7].released&&!slots[6].released);
 assert.deepEqual(inputSlots(events,4),slots.slice(-4));
 assert.equal(slots[0].at,slots[4].at);
 const g=new Game();
 for(let i=0;i<2;i++)tap(g,'ArrowDown');
 assert.deepEqual(inputSlots(g.events,6).map(s=>s.key),['↓','↓']);
});

test('manual Pose boosts recovery in competition on either foot or both',()=>{
 for(const foot of [null,'L','R']){
  const start=(mode,dance)=>{
   const g=new Game(mode);
   Object.assign(g,{stamina:30,speed:55,started:true,foot});
   if(dance)g.input('KeyA',true);
   g.advance(120);
   return g;
  };
  const g=start('match',true),rest=start('match',false);
  assert.ok(g.choreo?.manual);
  assert.ok(Math.abs(g.stamina-30-1.35*(foot?9.72:11.88))<1e-6);
  assert.ok(g.stamina-rest.stamina>6);
  assert.ok(Math.abs(start('practice',true).stamina-30-(foot?9.72:11.88))<1e-6);
  assert.equal(start('practice',false).stamina,rest.stamina);
  g.input('KeyA',false);
  assert.ok(!g.choreo);
  const gap=g.stamina-rest.stamina;
  g.advance(60);rest.advance(60);
  assert.ok(Math.abs(g.stamina-rest.stamina-gap)<1e-6);
 }
});

test('an early cut has its own soundtrack endpoint and finishes even on the first tick',()=>{
 for(const at of [0,10,42,120]){
  const session=recordGame('SP'),g=session.game;
  const limit=g.limit;
  if(at){tap(g,'KeyD');g.advance(at)}
  session.stopEarly();session.stopEarly();
  g.input('Space',true);g.advance(1000);
  assert.equal(g.ended,true);assert.ok(g.finishing&&g.now>=at+68);
  assert.equal(g.limit,limit);
  const rec=JSON.parse(JSON.stringify(session.snapshot()));
  assert.equal(rec.events.filter(e=>e[1]==='stop').length,1);
  const plan=stream(rec),repeat=plan.play(plan.end);
  assert.equal(plan.musicEnd,at);
  assert.equal(repeat.stoppedAt,at);
  assert.equal(repeat.now,g.now);assert.equal(repeat.ended,true);
  assert.equal(repeat.score,g.score);
  g.ceremony=100;assert.doesNotThrow(()=>toys(null,g,0));
 }
 const session=recordGame('SP');session.game.setMusicLimit(80);session.game.advance(300);
 assert.equal(session.game.ended,true);assert.equal(session.snapshot().stoppedAt,null);
});

test('all built-in recordings are levelled with headroom and personal music stays at unity',()=>{
 for(const x of tracks){
  const db=20*Math.log10(trackGain(x.id));
  assert.ok(Math.abs(x.integratedLUFS+db+19)<.01,x.id);
  assert.ok(x.peakDBTP+db<=-1,x.id);
 }
 assert.equal(trackGain('local:test'),1);
 assert.equal(trackOf('FS11').sourceUrl,'https://www.youtube.com/watch?v=S5P3Bl2jXy4');
});
