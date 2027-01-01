import test from 'node:test';
import assert from 'node:assert/strict';
import {readoutsFixture} from '../support/readouts.mjs';
import {Game} from '../../client/game.mjs';
import {backflip} from '../../client/backflip.mjs';
import {near} from '../support/assertions.mjs';

function gauges(ctx,reduced=false){
 const {view,tracks}=readoutsFixture(ctx,{reduced});
 return g=>{
  view.meters(g);
  return tracks.map(el=>Number(el.style['--shortage-tint']??0));
 };
}

test('free practice reports each element’s cost at match rates without spending stamina',ctx=>{
 const {view,get}=readoutsFixture(ctx);
 for(const perform of [
  g=>g.act('Turn',4),
  g=>{g.act('Turn',6,'236');g.act('Turn');g.advance(27)},
  g=>{g.act('Jump',6,'236');g.advance(g.air.lift+g.air.jump.frames)},
  g=>{g.act('Jump',6,'236');g.advance(g.air.lift+1);g.hand(true);g.advance(g.air.jump.frames-1)},
  g=>{g.back=true;g.speed=backflip.minimumSpeed;g.act('Jump',8,backflip.seq);g.advance(g.air.lift+g.air.jump.frames)},
  g=>{g.act('Fly',4,'214');g.advance(54);g.act('RK');g.act('Jump');g.hand(true);g.advance(60);g.endSpin()}
 ]){
  const live=new Game('match'),g=new Game();
  g.startPractice();live.speed=g.speed;
  perform(live);perform(g);
  assert.ok(live.stamina<100);
  near(g.lastAction.staminaDelta,live.stamina-100);
  assert.equal(g.stamina,100);
  assert.equal(live.lastAction.staminaDelta,undefined);
  view.result(g.lastAction);
  assert.match(get('result').innerHTML,/#bolt.*−[0-9]/);
  view.result(g.lastAction,true);
  assert.doesNotMatch(get('result').innerHTML,/energyDelta/);
  const initial=g.lastAction.staminaDelta;
  g.advance(220);
  near(g.lastAction.staminaDelta,initial);
 }
});

test('a held pose updates the same recovery reading and a new step gets its own cost',ctx=>{
 const {view,get,writes}=readoutsFixture(ctx);
 const g=new Game(),live=new Game('match');
 g.startPractice();live.speed=g.speed;live.stamina=65;
 for(const h of [g,live]){h.act('Pose',6);h.advance(60)}
 const call=g.lastAction;
 near(call.staminaDelta,live.stamina-65);
 view.result(call);
 const first=get('result').innerHTML;
 assert.match(first,/energyDelta gain.*\+[0-9]/);
 view.result(call);
 assert.equal(writes.length,1);
 for(const h of [g,live])h.advance(120);
 assert.equal(g.lastAction,call);
 near(call.staminaDelta,live.stamina-65);
 view.result(call);assert.notEqual(get('result').innerHTML,first);
 const recovery=call.staminaDelta,before=live.stamina;
 for(const h of [g,live])h.act('Turn',4);
 near(g.lastAction.staminaDelta,live.stamina-before);
 assert.equal(call.staminaDelta,recovery);
});

test('the shortage tint follows the playback clock, including a paused or repeated frame',ctx=>{
 const paint=gauges(ctx);
 const g=Object.assign(new Game(),{speed:0,stamina:0});
 g.advance(74);g.reportShortage({speed:true,stamina:true});
 const trace=[];
 for(let tick=0;tick<=60;tick++){
  const [speed,energy]=paint(g);
  assert.equal(speed,energy);
  assert.ok(speed>=0&&speed<.4);
  trace.push(speed);g.advance(1);
 }
 const pulses=trace.filter((v,i)=>v>.1&&trace[i-1]<=.1);
 assert.equal(pulses.length,2);
 assert.ok(trace.slice(42).every(v=>v===0));
 const replay=Object.assign(new Game(),{speed:0,stamina:0});
 replay.advance(74);replay.reportShortage({speed:true,stamina:true});
 replay.advance(28);
 for(let i=0;i<4;i++)assert.deepEqual(paint(replay),[trace[28],trace[28]]);
 replay.notify('');assert.deepEqual(paint(replay),[0,0]);
});

test('tapping Jump again mid-check does not restart the pulse or add a landing',ctx=>{
 const paint=gauges(ctx);
 const g=Object.assign(new Game(),{speed:0});
 g.act('Jump',5,'236');g.advance(10);
 const peak=paint(g);
 assert.ok(peak[0]>.1);
 g.act('Jump',5,'236');
 assert.deepEqual(paint(g),peak);
 g.advance(32);assert.deepEqual(paint(g),[0,0]);
 assert.deepEqual(g.log,[]);
});

test('a landed jump with insufficient stamina only pulses the energy gauge',ctx=>{
 const paint=gauges(ctx);
 const g=Object.assign(new Game('match'),{speed:35,stamina:0});
 g.act('Jump',5,'236');
 g.advance(g.air.lift+g.air.jump.frames+10);
 assert.equal(g.last.verdict,'Low Landing Stamina');
 const [speed,energy]=paint(g);
 assert.equal(speed,0);assert.ok(energy>.1);
});

test('reduced motion uses a single quiet tint and clears it without a pulse',ctx=>{
 const paint=gauges(ctx,true);
 const g=new Game();
 g.reportShortage({stamina:true});
 const [speed,energy]=paint(g);
 assert.equal(speed,0);assert.ok(energy>0&&energy<.3);
 for(const dt of [10,11,9,11]){
  g.advance(dt);assert.deepEqual(paint(g),[0,energy]);
 }
 g.advance(1);assert.deepEqual(paint(g),[0,0]);
});

test('a checked backflip and a tired landing cue the corresponding meter',ctx=>{
 const paint=gauges(ctx);
 const slow=Object.assign(new Game(),{speed:backflip.minimumSpeed-1,stamina:100,back:true});
 slow.beginBackflip();slow.advance(10);
 const [speed,energy]=paint(slow);
 assert.ok(speed>.1);assert.equal(energy,0);
 slow.advance(21);assert.deepEqual(paint(slow),[speed,0]);
 const tired=Object.assign(new Game(),{speed:100,stamina:backflip.minimumStamina-1,back:true});
 tired.beginBackflip();tired.advance(backflip.prep+backflip.flight+10);
 assert.deepEqual(paint(tired),[0,speed]);
});
