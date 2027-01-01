import {liftTick,touchTick,SPIN_HOP_TICKS} from '../../client/spin-flight.mjs';
import {recovery,spin} from '../../client/generated/balance.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {near} from '../support/assertions.mjs';
import {Game,LIMITS} from '../../client/game.mjs';
import {entry as e,simulate} from '../../client/plan.mjs';
import {launch,windowFor,evaluate} from '../../client/physics.mjs';
import {SecondHalf,lockDeadline} from '../../client/rules.mjs';

import {cue as target,jumpCodes} from '../support/judging.mjs';

test('a centered spin stops travel but preserves rotation and a controlled exit',()=>{
 for(const fixed of [false,true]){
  const g=new Game();g.fixed=fixed;const speed=g.speed;
  g.startSpin();assert.equal(g.speed,0);assert.equal(g.spin.entrySpeed,speed);
  const pos=g.distance;g.advance(120);
  assert.equal(g.distance,pos);assert.equal(g.speed,0);
  assert.ok(g.spin.rpm>2&&g.spin.turns>4);
  const exit=g.spin.exitSpeed;g.endSpin();near(g.speed,exit);
  assert.ok(fixed?g.speed===speed:g.speed>0&&g.speed<speed);
  g.advance(12);assert.ok(g.distance>pos);
 }
 const g=new Game();g.input('ArrowDown',true);g.input('ArrowRight',true);
 g.input('ArrowDown',false);g.input('ShiftLeft',true);g.input('ArrowRight',false);
 g.advance(32);assert.ok(g.twizzle&&g.distance>0&&g.speed>0);
 const p=simulate([e('yuna',4)]),r=p.rows[0];
 assert.equal(r.spinEnd-r.spinStart,240);
 assert.equal(p.play(r.spinStart+45).speed,0);assert.ok(p.play(r.spinEnd).speed>0);
});
test('slow flying attempts use the ordinary entry, cost, axis, call and score',()=>{
 for(const pose of ['up','low','camel'])for(const path of ['236','214']){
  const attempt=(speed,fly=true)=>{
   const g=Object.assign(new Game('match'),{speed,pose});
   g.act(fly?'Fly':'AK',Number(path.at(-1)),path);
   return g;
  };
  assert.equal(attempt(0).spin,null);
  assert.equal(attempt(spin.minimumSpeed-.01).spin,null);
  assert.ok(attempt(spin.minimumFlyingSpeed).spin.flying);
  for(const speed of [spin.minimumSpeed,spin.minimumFlyingSpeed-.01]){
   const g=attempt(speed),plain=attempt(speed,false);
   assert.equal(g.note,'Low Speed');
   assert.deepEqual(g.spin,plain.spin);
   assert.equal(g.spin.hop,null);assert.equal(g.pose,pose);
   assert.equal(g.stamina,100-spin.cost.entry);
   for(const p of [g,plain]){p.advance(120);p.act('Turn')}
   assert.deepEqual(g.lastAction,plain.lastAction);
   assert.equal(g.distance,0);
   assert.ok(g.score>0);
  }
 }
});

test('the flying approach carries speed through the air, stops on landing and never drifts during later hops',()=>{
 for(const entrySpeed of [spin.minimumFlyingSpeed,75,100]){
  const fly=()=>{
   const g=new Game();
   g.advance(.375);g.speed=entrySpeed;g.startSpin(-1,true);
   return g;
  };
  const g=fly(),fractional=fly();
  g.advance(liftTick);
  const airSpeed=entrySpeed*spin.flightFraction;
  near(g.speed,airSpeed);
  const lift=g.distance;
  assert.ok(lift>0);
  g.advance(touchTick-liftTick);
  near(g.speed,airSpeed);
  near(g.distance-lift,airSpeed*(touchTick-liftTick)/100);
  const landing=g.distance;
  g.advance(SPIN_HOP_TICKS-touchTick);
  assert.ok(g.distance>landing);
  near(g.speed,0);
  const settled=g.distance;
  for(let i=0;i<SPIN_HOP_TICKS*4;i++)fractional.advance(.25);
  near(fractional.distance,settled);near(fractional.track.z,g.track.z);
  g.advance(10);g.act('Jump');g.advance(60);
  assert.equal(g.spin.hops,1);assert.equal(g.distance,settled);
 }
});

test('fatigue tightens the lock and limits affordable releases without altering flight',()=>{
 for(const code of jumpCodes){
  const fresh=launch(code,100,100);
  for(const [s,max] of [[0,2],[10,3],[25,4],[50,5],[75,6],[9,2],[49,4],[100,6]]){
   const j=launch(code,100,s);
   assert.deepEqual([j.frames,j.apex,j.rate],[fresh.frames,fresh.apex,fresh.rate]);
   assert.equal(lockDeadline(3,s),max);
   if(s<75)assert.equal(lockDeadline(4,s),2);
   for(const n of [1,2,3,4]){
    const {close,open}=target(fresh,n);
    const a=evaluate(j,close,open),b=evaluate(fresh,close,open);
    near(a.cost,b.cost);
    if(s<a.cost){
     assert.equal(a.quality,'warn');assert.equal(a.verdict,'Low Landing Stamina');
     assert.ok(a.score<b.score);
    }else{
     assert.equal(a.quality,b.quality);
     near(b.exitSpeed-a.exitSpeed,a.fatigueLoss);
    }
    assert.equal(a.fatigueLoss>0,n>=3&&s<75);
    if(s>=25)assert.deepEqual(windowFor(j,n,2),windowFor(fresh,n,2));
   }
  }
  const tired=launch(code,100,9);
  assert.equal(windowFor(tired,3,3),null);
  const good=windowFor(fresh,3,3);
  assert.equal(evaluate(tired,3,good.minOpen).quality,'warn');
  const slower=launch(code,75,100);
  assert.ok(slower.frames<fresh.frames);assert.equal(target(slower,4),undefined);
 }
});
test('recovery on two feet trades more speed for energy',()=>{
 const runs=['L',null].map(foot=>{
  const g=new Game('match');g.foot=foot;g.stamina=20;g.advance(13);
  const {speed,stamina}=g;g.advance(60);return [speed-g.speed,g.stamina-stamina];
 });
 near(runs[0][1],.3);near(runs[1][1],.6);assert.ok(runs[1][0]>runs[0][0]);
});
test('alternating and queued strokes build speed without restoring stamina',()=>{
 const g=new Game('match');g.stamina=27;
 g.act('RK');g.act('LK');
 near(g.stamina,27);
 g.advance(3.5);near(g.stamina,27);
 g.advance(14.5);near(g.stamina,27);
 assert.equal(g.foot,'L');
 g.advance(18);near(g.stamina,27);
 g.act('LK');g.advance(10);near(g.stamina,27);
 const plan=simulate([e('push',4)],{stamina:27});
 near(plan.stamina,27);
 near(plan.play(plan.end).stamina,plan.stamina);
 const capped=simulate([e('push',2)],{stamina:99.9});
 near(capped.stamina,99.9);assert.ok(capped.speed>48);
});

test('extended coasting reduces recovery after 90 ticks on one or both feet',()=>{
 for(const [foot,rate,late,drag] of [['L',.005,.5,.022],[null,.01,.5,.034]]){
  const g=new Game('match');
  g.foot=foot;g.stamina=20;
  g.advance(12);near(g.stamina,20);
  g.advance(78);near(g.stamina,20+78*rate);
  g.advance(60);near(g.stamina,20+(78+60*late)*rate);
  near(g.speed,48-(78+60)*drag);
 }
});

test('the first takeoff sets eligibility for the entire combination, with rollback in SP',()=>{
 const combo=n=>[e('gap',n),e('push',7),e('Lz',3),e('T',3,true)];
 const across=simulate(combo(76.5));
 assert.ok(across.rows[2].lift<4800&&across.rows[3].lift>4800);assert.equal(across.bonus,0);
 const late=simulate(combo(77));
 assert.deepEqual(late.rows.slice(-2).map(r=>r.bonus),[.59,.42]);near(late.bonus,1.01);
 const last=simulate([...combo(77),e('push',4),e('A',2)]);
 assert.deepEqual(last.rows.filter(r=>r.actual).map(r=>r.bonus),[0,0,.33]);
 assert.equal(last.rows[2].score,across.rows[2].score);
 assert.equal(last.rows[3].score,across.rows[3].score);
 const early=last.play(last.rows[3].end),done=last.play(last.end);
 near(early.secondHalf.total,1.01);near(done.secondHalf.total,.33);
 near(done.log.reduce((x,r)=>x+r.score,0),last.score);
 assert.equal(done.score,last.score);
});
test('FS has three slots, starting at the midpoint, including sequences and unsuccessful attempts',()=>{
 const half=new SecondHalf('FS',LIMITS.FS);
 const jump=(lift,combo=0,quality='perfect',repeat=1)=>({lift,combo,quality,base:5,repeat,score:7});
 const step=jump(7200),eu={...jump(7260,1),base:0},flip=jump(7320,2,'good',.65);
 for(const r of [step,eu,flip,jump(7400),jump(7600)])half.include(r);
 assert.deepEqual([step.bonus,eu.bonus,flip.bonus],[.5,0,.33]);
 near(half.total,1.83);near(half.include(jump(7800,0,'bad')),.83);
 near(half.total,1);assert.equal(step.score,7);assert.equal(flip.score,7);
 const g=new Game();g.add({...jump(8000),kind:'jump',label:'3T'});
 assert.equal(g.secondHalf.total,0);
});
test('automatic exit records the exact exhaustion or duration boundary',()=>{
 for(const energy of [3,100]){
  const g=new Game();g.stamina=energy;g.startSpin();
  const span=energy===3?66:900;
  g.advance(span-1);assert.ok(g.spin);
  g.advance(1);assert.equal(g.spin,null);
  assert.equal(g.spinExit.at,span);assert.equal(g.lastAction.at,span);
  assert.equal(g.distance,0);
 }
});

test('two seconds of choreography can steady the landing of a backflip without bypassing its cost',()=>{
 const before={stamina:79.3,speed:93};
 const passage=e('gap',2),flip=e('backflip');
 const dance=simulate([passage,flip],before);
 const coast=simulate([{...passage,smooth:false},flip],before);
 near(coast.rows[0].stamina,79.3+78*.005+30*.005*.5);
 near(dance.rows[0].stamina,79.3+108*.012);
 assert.equal(coast.issues,1);assert.equal(coast.rows[1].score,0);
 assert.equal(coast.rows[1].issue,'Low Stamina');assert.equal(coast.rows[1].verdict,'Fall');
 assert.equal(dance.issues,0);assert.equal(dance.rows[1].actual,'Backflip');
 near(dance.rows[1].stamina,dance.rows[1].energy-24);
 near(dance.play(dance.end).stamina,dance.stamina);
});
test('choreography rewards elapsed motion, not key repeats, edits or a stationary pose',()=>{
 const settings={speed:48,stamina:20};
 const line=simulate([e('gap',5)],settings);
 const parts=simulate([e('gap',2),e('gap',1),e('gap',2)],settings);
 near(line.stamina,20+168*.09+120*.06);near(line.stamina,parts.stamina);
 const g=Object.assign(new Game('match'),settings);
 for(let i=0;i<30;i++){g.input('KeyA',true);g.advance(8);g.input('KeyA',false)}
 near(g.stamina,20);
 const played=20+(line.stamina-20)*recovery.choreography.matchMultiplier;
 g.input('KeyA',true);g.advance(300);near(g.stamina,played);
 g.fixed=true;g.advance(60);near(g.stamina,played);
 const stopped=smooth=>simulate([{...e('gap',2),smooth}],{stamina:20,speed:0});
 near(stopped(true).stamina,stopped(false).stamina);
});
test('sustained skating positions recover after the setup and spins keep their full cost',()=>{
 for(const k of ['eagle','spiral','bauer','charlotte','choreo']){
  const p=simulate([e(k,k==='choreo'?8:3)],{speed:90,stamina:34});
  assert.equal(p.issues,0,k);assert.ok(p.stamina>34,k);
  near(p.play(p.end).stamina,p.stamina);
 }
 const g=Object.assign(new Game('match'),{stamina:40,speed:50});
 g.act('Pose',6);g.advance(30);near(g.stamina,40-30*.0075);
 g.advance(60);near(g.stamina,40-30*.0075+60*.030);
 const spin=simulate([e('sit',3)],{stamina:40});
 assert.ok(spin.stamina<40);assert.equal(spin.issues,0);
});

test('slow passages recover more at every speed tier, with a 35% boost for manual match Pose',()=>{
 const gains=[];
 for(const speed of [50,68,90]){
  const initial={speed,stamina:20};
  const planned=simulate([e('gap',2)],initial);
  const live=Object.assign(new Game('match'),initial);
  live.input('KeyA',true);live.advance(120);
  const gain=planned.stamina-initial.stamina;
  near(live.stamina-initial.stamina,1.35*gain);
  gains.push(gain);
 }
 near(gains[0],9.72);near(gains[2],1.296);
 assert.ok(gains[0]>gains[1]&&gains[1]>gains[2]);
});

test('a planned overdraw keeps the intended rotation and the live landing penalty',()=>{
 const p=simulate([e('A',4)],{speed:100,stamina:8});
 const r=p.rows[0];
 assert.equal(r.actual,'4A');assert.equal(r.issue,'Low Landing Stamina');
 assert.equal(r.quality,'warn');assert.equal(r.stamina,0);
 const live=Object.assign(new Game('match'),{speed:100,stamina:8});
 live.act('Jump',5,'236');
 live.advance(live.air.lift+r.close);live.input('KeyS',true);
 live.advance(r.open-r.close);live.input('KeyS',false);
 live.advance(live.air.lift+live.air.jump.frames-live.now);
 assert.equal(live.last.label,'4A');assert.equal(live.last.verdict,r.issue);
 assert.equal(live.last.quality,r.quality);near(live.score,p.score);
 assert.ok(live.link);near(live.speed,r.speed);
 assert.equal(p.play(p.end).last.verdict,r.issue);
 live.advance(36);assert.ok(live.link);live.advance(1);assert.ok(!live.link);
});

test('a tired program can transfer into Axel and keep a third jump without earning clean bonuses',()=>{
 const plan=simulate([e('A',4),e('A',1,true),e('T',1,true)],{speed:100,stamina:8});
 assert.deepEqual(plan.rows.map(r=>r.link),[false,true,true]);
 assert.ok(plan.rows.every(r=>r.issue==='Low Landing Stamina'));
 const end=plan.play(plan.end);
 assert.equal(end.last.chain,'4A + 1A + 1T + SEQ');
 assert.equal(end.score,plan.score);
 assert.deepEqual(end.log.map(r=>r.combo),[2,1,0]);
 for(const r of end.log)near(r.raw,r.base+r.goe);
});

test('free practice fixes stamina and keeps speed live without changing other skaters',()=>{
 const g=new Game();g.startPractice();
 const speed=g.speed;g.startSpin();g.advance(120);g.endSpin();
 assert.equal(g.stamina,100);assert.ok(g.speed<speed);
 g.spend(200);assert.equal(g.stamina,100);
 const drill=new Game();drill.spend(20);assert.ok(drill.stamina<100);
});
