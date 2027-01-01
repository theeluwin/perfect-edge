import test from 'node:test';
import {isolateLocale} from '../support/locale.mjs';
import assert from 'node:assert/strict';
import {Game,CHORD,currentSpinSegment} from '../../client/game.mjs';
import {recordGame,stream} from '../../client/replay.mjs';
import {readReplay,writeReplay} from '../../client/exchange.mjs';
import {input} from '../../client/generated/balance.mjs';
import {simulate,entry} from '../../client/plan.mjs';
import {spinTiming} from '../../client/spins.mjs';
import {drills,monitor} from '../../client/training.mjs';
import {createTimingPanel} from '../../client/timing-panel.mjs';
import {setLocale,locales,t} from '../../client/i18n.mjs';
import {documentFixture} from '../support/browser.mjs';
import {down,up,tap,roll,chord} from '../support/input.mjs';

test.beforeEach(isolateLocale);

// A negative lag puts the action before the final release of Down.
function spinRoll(g,side,buttons,lag){
 down(g,'ArrowDown');g.advance(3);down(g,side);g.advance(3);
 if(lag>=0){up(g,'ArrowDown');g.advance(lag)}
 for(const key of buttons)down(g,key);
 if(lag<0){g.advance(-lag);up(g,'ArrowDown')}
 g.advance(CHORD);
 for(const key of buttons)up(g,key);
 up(g,side);
}

test('a spin accepts either skate chord just before completion and through its own button window',()=>{
 for(const side of ['ArrowRight','ArrowLeft'])for(const keys of [['KeyG'],['KeyD','KeyF'],['KeyF','KeyD']]){
  const right=side==='ArrowRight';
  for(const lag of [-CHORD,-CHORD+1,-1,0,input.buttonTicks+1,input.spinButtonTicks,input.spinButtonTicks+1]){
   const g=new Game();
   spinRoll(g,side,keys,lag);
   if(lag===-CHORD)assert.equal(g.pose,right?'lungeR':'lungeL');
   else if(lag>input.spinButtonTicks)assert.equal(g.pose,right?'bauerR':'bauerL');
   else assert.equal(g.spin?.sign,right?1:-1,keys+' '+side+' '+lag);
  }
  const both=new Game();both.startPractice();both.foot=null;
  spinRoll(both,side,keys,input.spinButtonTicks);
  assert.equal(both.spin,null);assert.equal(both.shortage.reason,'support');
  const direct=new Game();chord(direct,[right?'ArrowDownRight':'ArrowDownLeft',...keys]);
  assert.equal(direct.pose,right?'lungeR':'lungeL');
 }
});

test('the extra spin window is never available to Jump, Turn, single skates or Pose',()=>{
 for(const code of ['Space','ShiftLeft','KeyD','KeyF','KeyA']){
  const g=new Game();
  spinRoll(g,'ArrowRight',[code],input.buttonTicks+1);
  assert.equal(g.spin,null);assert.equal(g.air,null);assert.equal(g.twizzle,null);
  assert.notEqual(g.motion?.stepKey,'curve');
 }
});

test('replaying or sharing the same arrows uses the spin tolerance of the original tape',()=>{
 for(const lag of [-1,input.buttonTicks+1]){
  const take=recordGame('SP');
  spinRoll(take.game,'ArrowRight',['KeyD','KeyF'],lag);
  const current=take.snapshot();
  for(let v=21;v<=current.v;v++){
   const copy=readReplay(writeReplay({...current,v})),g=stream(copy).play(copy.end);
   assert.equal(copy.v,v);
   if(v<25)assert.equal(g.pose,lag<0?'lungeR':'bauerR');
   else assert.deepEqual(g.spin,take.game.spin);
  }
 }
});

function flying(g){
 chord(g,['ArrowRight','KeyA']);
 g.advance(12);
 roll(g,{side:'ArrowLeft',code:'KeyG',hold:true});
 tap(g,'Space');up(g,'KeyG');
 assert.ok(g.spin.flying);
 assert.equal(g.spin.sign,-1);
}

test('a flying entry, catch, release and simultaneous pose and foot change retain one continuous tape',()=>{
 const take=recordGame('SP'),g=take.game;
 flying(g);g.advance(30);
 down(g,'ArrowRight');down(g,'KeyS');up(g,'ArrowRight');g.advance(15);
 chord(g,['ArrowLeft','KeyA']);g.advance(52);
 assert.equal(g.pose,'donut');
 up(g,'KeyS');
 chord(g,['ArrowDown','KeyF','KeyA']);
 assert.equal(g.foot,'R');assert.equal(g.pose,'low');
 assert.equal(currentSpinSegment(g),null);
 g.advance(16);down(g,'ArrowDown');down(g,'KeyS');up(g,'ArrowDown');
 g.advance(33);up(g,'KeyS');tap(g,'ShiftLeft');
 const {turns,segments}=g.spinExit;
 assert.ok(turns<0);
 assert.deepEqual(segments.map(s=>[s.pose,s.foot,s.start,s.end]),[
  ['camel','L',12,42],['catch','L',42,57],['donut','L',57,109],['low','R',109,158]
 ]);
 assert.ok(segments.every(s=>s.turns>0));
 assert.ok(Math.abs(segments.reduce((sum,s)=>sum+s.turns,0)+turns)<1e-8);
 const saved=stream(take.snapshot());
 assert.deepEqual(saved.play(g.now).spinExit,g.spinExit);
 assert.deepEqual(saved.play(100).spin.segments.map(s=>s.pose),['camel','catch','donut']);
});

test('holding the catch through a donut then changing feet matches the authored variation',()=>{
 const run=simulate([{...entry('comb'),spin:{stages:[
  {pose:'catch',turns:2},{pose:'donut',turns:2},{pose:'yuna',turns:3,change:true}
 ]}}]);
 const g=new Game('match');
 const hold=turns=>{
  while(g.spin&&(currentSpinSegment(g)?.turns??0)<turns)g.advance(1);
  assert.ok(g.spin);
 };
 chord(g,['ArrowRight','KeyA']);g.advance(12);roll(g,{code:'KeyG'});
 g.advance(spinTiming.grip);down(g,'ArrowRight');down(g,'KeyS');up(g,'ArrowRight');hold(2);
 chord(g,['ArrowLeft','KeyA']);hold(2);
 up(g,'KeyS');tap(g,'KeyF');g.advance(spinTiming.variation);
 roll(g,{side:'ArrowLeft',code:'KeyA'});hold(3);tap(g,'ShiftLeft');
 const row=run.rows[0];
 assert.deepEqual(row.cmd,['→+Pose','↓↘→+AK','→+Arm','←+Pose','Arm Release','RK','↓↙←+Pose','Turn']);
 assert.deepEqual(row.spinSegments,g.spinExit.segments);
 assert.equal(row.spinEnd,g.now);assert.equal(row.score,g.score);
 assert.deepEqual(run.play(g.now).spinExit,g.spinExit);
});

test('a skate never consumes a variation roll or hop inside the chord window',()=>{
 for(const delay of [0,CHORD-1,CHORD+1]){
  const g=new Game();flying(g);g.advance(45);
  roll(g,{code:'KeyF',hold:true,side:'ArrowLeft'});
  g.advance(delay);tap(g,'KeyA');up(g,'KeyF');
  assert.equal(g.pose,'yuna');assert.equal(g.foot,'R');
  g.advance(60);
  down(g,'KeyD');g.advance(delay);tap(g,'Space');up(g,'KeyD');
  assert.equal(g.spin.hops,1);
  assert.equal(g.foot,'L');assert.equal(g.spin.changes,2);
 }
});

test('the pose drill resets on a new axis while the direction drill keeps the whole spin',()=>{
 const g=new Game();
 const pose=monitor(drills.find(d=>d.name==='Camel'),g);
 const direction=monitor(drills.find(d=>d.name==='Reverse Spin'),g);
 function update(){pose.update(g);direction.update(g)}
 flying(g);g.advance(31);update();
 tap(g,'KeyF');g.advance(25);update();
 assert.ok(Math.abs(g.spin.turns)>2);
 assert.equal(direction.track.count,1);assert.equal(pose.track.count,0);
 assert.equal(pose.track.progress,currentSpinSegment(g).turns);
 g.advance(28);tap(g,'ShiftLeft');update();
 assert.equal(pose.track.count,1);
});

test('a music cutoff releases the held key without adding a synthetic transition to the spin',()=>{
 for(const k of ['donut','biell','camel']){
  const program=simulate([entry(k,4)],{limit:110});
  const g=program.play(program.end);
  assert.equal(g.spinExit.at,110);assert.equal(g.spinExit.segments.at(-1).end,110);
  assert.equal(g.held.size,0);assert.equal(g.grip,null);
  assert.deepEqual(g.arms,{L:'free',R:'free'});
 }
});

test('the practice and playback counters show the current foot, completed tenths and total turns',ctx=>{
 const get=documentFixture(ctx),g=new Game();
 const panel=createTimingPanel(get,(id,text)=>get(id).innerHTML=text);
 flying(g);
 while(Math.abs(g.spin.turns)<1.95)g.advance(.1);
 for(const lang of Object.keys(locales))for(const practice of [true,false]){
  setLocale(lang);panel.paint(g,null,practice,false);
  assert.ok(get('timingName').innerHTML.includes(t('Left Foot')));
  assert.match(get('spinData').innerHTML,/1\.9<small>/);
  assert.ok(get('spinData').innerHTML.includes(t('Total · {n} rev',{n:1})));
  assert.match(get('spinData').innerHTML,/rpm/);
 }
 tap(g,'KeyF');panel.paint(g,null,true,false);
 assert.ok(get('timingName').innerHTML.includes(t('Right Foot')));
 assert.match(get('spinData').innerHTML,/0\.0<small>/);
});
