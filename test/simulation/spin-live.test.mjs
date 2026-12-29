import test from 'node:test';
import {isolateLocale} from '../support/locale.mjs';
import assert from 'node:assert/strict';
import {Game,CHORD,currentSpinSegment} from '../../client/game.mjs';
import {recordGame,stream} from '../../client/replay.mjs';
import {simulate,entry} from '../../client/plan.mjs';
import {spinTiming} from '../../client/spins.mjs';
import {drills,monitor} from '../../client/training.mjs';
import {createTimingPanel} from '../../client/timing-panel.mjs';
import {setLocale,locales,t} from '../../client/i18n.mjs';
import {documentFixture} from '../support/browser.mjs';
import {down,up,tap,roll,chord} from '../support/input.mjs';

test.beforeEach(isolateLocale);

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
 assert.deepEqual(row.cmd,['→+Pose','↓↘→+AK','→+Arm','←+Pose','Arm 해제','RK','↓↙←+Pose','Turn']);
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
 const pose=monitor(drills.find(d=>d.name==='카멜'),g);
 const direction=monitor(drills.find(d=>d.name==='역방향 스핀'),g);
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
  assert.ok(get('timingName').innerHTML.includes(t('왼발')));
  assert.match(get('spinData').innerHTML,/1\.9<small>/);
  assert.ok(get('spinData').innerHTML.includes(t('총 {n}회전',{n:1})));
  assert.match(get('spinData').innerHTML,/rpm/);
 }
 tap(g,'KeyF');panel.paint(g,null,true,false);
 assert.ok(get('timingName').innerHTML.includes(t('오른발')));
 assert.match(get('spinData').innerHTML,/0\.0<small>/);
});
