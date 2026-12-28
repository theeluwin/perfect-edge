import test from 'node:test';
import assert from 'node:assert/strict';
import {badgeSession} from '../client/badge-session.mjs';
import {demonstration,drills} from '../client/training.mjs';
import {Game} from '../client/game.mjs';
import {entry,simulate} from '../client/plan.mjs';
import {recordGame,coachRecord,stream} from '../client/replay.mjs';
import {Vector3} from 'three';
import {motionRig,samePose} from './support/rig.mjs';
import {roll,tap,up} from './support/input.mjs';

const joints=['Hips','Head','Hand.L','Hand.R','Foot.L','Foot.R'];
const {draw,gap,snapshot,at:point,rotation}=motionRig({joints});
const wrap=x=>Math.atan2(Math.sin(x),Math.cos(x));

function checkSeeks(record,frames){
 const replay=stream(record);
 for(const [at,expected] of frames.reverse()){
  draw(replay.play(at));
  samePose(snapshot(),expected,'seek at '+at);
 }
}

test('a spin release keeps its direction, slows continuously and settles backwards',()=>{
 for(const sign of [1,-1])for(const tight of [true,false])for(const age of [80,84,90,104,115]){
  const g=new Game();
  g.startSpin(sign);
  if(tight)g.hand(true,5);
  g.advance(age-1);
  const before=draw(g).angle;
  g.advance(1);g.endSpin();
  assert.equal(g.spin,null);
  let angle=draw(g).angle,speed=sign*wrap(angle-before);
  assert.ok(speed>.2);
  for(let t=1;t<=75;t++){
   g.advance(1);
   const next=draw(g).angle,v=sign*wrap(next-angle);
   assert.ok(v>=-1e-7&&v<=speed+1e-7&&speed-v<.06,'spin deceleration at '+t);
   angle=next;speed=v;
  }
  assert.ok(Math.abs(wrap(angle-Math.PI))<1e-6);
 }
});

test('a new stroke can interrupt a spin check without a jerk or a replay discontinuity',()=>{
 const plan=simulate([entry('yuna',6),entry('connect',5)]);
 const start=plan.rows[0].spinEnd,g=plan.play(start-1),samples=[];
 let angle=draw(g).angle,velocity;
 for(let at=start;at<start+45;at++){
  g.advance(1);
  const next=draw(g).angle,v=wrap(next-angle);
  if(velocity!=null)assert.ok(Math.abs(v-velocity)<.05,'yaw acceleration at '+at);
  angle=next;velocity=v;
  if((at-start)%4===0)samples.push([at,snapshot()]);
 }
 checkSeeks(coachRecord(plan,'Spin exit'),samples);
});

test('rapid foot exchanges retain their arm swing through a long sequence and direct seeks',()=>{
 const take=recordGame('SP'),g=take.game,samples=[];
 for(let i=0;i<620;i++){
  if(i%18===0){
   const key=g.foot==='L'?'KeyF':'KeyD';
   g.input(key,true);g.input(key,false);
  }
  draw(g);
  if(i>450&&i%19===0)samples.push([i,snapshot()]);
  g.advance(1);
 }
 checkSeeks(take.snapshot(),samples);
});

test('a backflip leaves two blades, inverts the body once and checks on the right blade',()=>{
 const program=simulate([entry('push',4),entry('backflip')]),{lift,air}=program.rows[1];
 const g=program.play(lift),samples=[];
 let angle=0,total=0;
 for(let t=0;t<=air;t++){
  draw(g);
  const up=new Vector3(0,1,0).applyQuaternion(rotation('Hips'));
  const next=Math.atan2(up.z,up.y),pitch=wrap(next-angle);
  assert.ok(pitch>=-1e-7&&pitch<.25,'pitch at '+t);
  total+=pitch;angle=next;
  if(t===0)assert.ok(Math.max(Math.abs(gap('L')),Math.abs(gap('R')))<.002);
  else if(t===air)assert.ok(Math.abs(gap('R'))<.002&&gap('L')>.02);
  else assert.ok(Math.min(gap('L'),gap('R'))>0,'blade contact in flight at '+t);
  assert.ok(point('Head').y>.6);
  if(t===Math.floor(air/2))assert.ok(up.y<-.98);
  if(t%5===0||t===air)samples.push([lift+t,snapshot()]);
  if(t<air)g.advance(1);
 }
 // The landing posture inclines the hips a few degrees into the check.
 assert.ok(Math.abs(total-2*Math.PI)<.1);
 checkSeeks(coachRecord(program,'Somersault'),samples);
});

// Inspect changes of shape in the turning frame. A fast, steady spin
// must not hide a popped knee or count as an abrupt arm movement.
function watchShape(maxStep,maxChange){
 const up=new Vector3(0,1,0);
 let previous,velocity;
 return g=>{
  const s=draw(g),points=joints.map(k=>point(k).applyAxisAngle(up,-s.angle));
  if(previous){
   const v=points.map((p,i)=>p.clone().sub(previous[i]));
   v.forEach((x,i)=>{
    const where=joints[i]+' at '+g.now+' in '+s.key;
    assert.ok(x.length()<maxStep,'step '+where);
    if(velocity)assert.ok(x.distanceTo(velocity[i])<maxChange,'velocity change '+where);
   });
   velocity=v;
  }
  previous=points;
  return s;
 };
}

test('reaching each jump entry keeps the same uninterrupted glide as practice',()=>{
 const b=badgeSession({saved:()=>null,save:()=>true});
 b.select('glide6');
 const run=b.attempt({kind:'demo'}),sparse=b.attempt({kind:'demo'}),g=run.game;
 const practice=Object.assign(new Game(),g.rule.start);
 practice.startPractice();
 const inspect=watchShape(.12,.07),seen=new Set();
 // Compare every automatic reset with the same physical actions in practice,
 // independent of the demo timing and the number of repeated entries.
 const resets=[];
 let index=0;
 for(let i=0;i<=run.tape.end;i++){
  if(i){
   if(g.trial.resetting&&!practice.motion){
    const key=practice.foot?'AK':'Turn';
    resets.push(key);practice.act(key);
   }
   run.advance(1);practice.advance(1);
  }
  while(run.tape.events[index]?.[0]===i){
   const [,code,down]=run.tape.events[index++];
   practice.input(code,!!down);
  }
  const {support}=inspect(g),expected=snapshot();
  if(!g.motion&&g.foot){
   assert.equal(support,g.foot);
   assert.ok(Math.abs(gap(support))<1e-6);
  }
  if(g.trial.value>0)seen.add(g.trial.progress);
  assert.equal(g.air,null);
  assert.equal(g.score,0);
  draw(practice);
  samePose(expected,snapshot(),'practice comparison at '+i);
  if(i%7===0){
   sparse.advance(i-sparse.game.now);draw(sparse.game);
   samePose(expected,snapshot(),'sparse jump-entry playback at '+i);
  }
 }
 assert.equal(run.state.successes,1);
 assert.equal(seen.size,g.progressTotal);
 assert.deepEqual(resets,['AK','AK','AK','Turn','AK','Turn','AK','Turn']);
});

test('changing between camel and sit sweeps the free foot clear of the ice on either leg',()=>{
 for(const foot of ['L','R']){
  const g=Object.assign(new Game(),{foot,pose:'camel'});
  g.startSpin();g.advance(35);
  const free=foot==='L'?'R':'L',inspect=watchShape(.14,.06);
  inspect(g);
  for(const pose of ['low','camel']){
   g.setPose(pose);
   for(let t=0;t<28;t++){
    g.advance(1);
    assert.equal(inspect(g).support,foot);
    assert.ok(gap(free)>.04,'free blade at '+t);
   }
  }
 }
});

test('spin hops and flying entries retain the moving figure through touchdown',()=>{
 for(const d of drills.filter(d=>d.flying||d.goal.startsWith('hop'))){
  const g=demonstration(d),inspect=d.flying?watchShape(.30,.15):watchShape(.20,.08);
  let airtime=0;
  while(g.now<g.demoEnd){
   g.advance(1);
   const s=inspect(g);
   if(s.airborne){
    assert.ok(gap('L')>0&&gap('R')>0);
    airtime++;
   }
  }
  assert.ok(airtime>0,d.id);
 }
});


test('a standing flying spin rises upright and absorbs the impact on the entry skate',()=>{
 for(const foot of ['L','R'])for(const pose of ['neutral','up']){
  const g=Object.assign(new Game(),{foot,pose});
  const free=foot==='L'?'R':'L';
  roll(g,{code:'KeyG',hold:true,side:foot==='L'?'ArrowRight':'ArrowLeft'});
  tap(g,'Space');up(g,'KeyG');
  assert.ok(g.spin.flying);
  const hips=[],inspect=watchShape(.14,.075);
  for(let tick=0;tick<=42;tick++,g.advance(1)){
   const state=inspect(g),hip=point('Hips'),head=point('Head');
   hips.push(hip.y);
   assert.equal(state.support,foot);
   assert.ok(gap(free)>.005,'free blade at '+tick);
   assert.ok(Math.hypot(hip.x,hip.z)<.09,'pivot radius at '+tick);
   assert.ok(head.y-hip.y>.45,'upright torso at '+tick);
   if(tick>7&&tick<21)assert.ok(gap(foot)>0&&gap(foot)<.16,'flight at '+tick);
   else assert.ok(Math.abs(gap(foot))<1e-6,'edge contact at '+tick);
  }
  assert.ok(hips[3]<hips[0]-.02&&hips[7]>hips[3]+.07,'knee drive');
  assert.ok(hips[27]<hips[21]-.06&&hips[42]>hips[27]+.06,'landing compression and rise');
 }
});

test('a flying spin carries the same ballistic arc through an early foot and pose change',()=>{
 for(const pose of ['neutral','camel','low'])for(const foot of ['L','R']){
  const g=Object.assign(new Game(),{pose,foot});
  const next=foot==='L'?'R':'L';
  g.act('Fly',6,'236');
  const heights=[],inspect=watchShape(.23,.10);
  for(let tick=0;tick<=64;tick++,g.advance(1)){
   if(tick===10)g.act(next+'K');
   if(tick===14)g.act('Pose',8);
   const state=inspect(g);
   heights.push(point('Hips').y);
   if(tick>=9&&tick<=21){
    const gravity=(heights[tick]-2*heights[tick-1]+heights[tick-2])*60**2;
    assert.ok(Math.abs(gravity+9.81)<1e-6,pose+' acceleration at '+tick);
   }
   if(tick===21||tick===64){
    const pivot=tick===21?foot:next;
    assert.equal(state.support,pivot);
    assert.ok(Math.abs(gap(pivot))<1e-6);
   }
  }
 }
});
