import test from 'node:test';
import assert from 'node:assert/strict';
import {Game} from '../client/game.mjs';
import {entry,simulate} from '../client/plan.mjs';
import {coachRecord,stream} from '../client/replay.mjs';
import {motionRig,samePose} from './support/rig.mjs';

const {draw,at,rotation,gap,snapshot}=motionRig({
 joints:['Head','Chest','Hand.L','Hand.R','Foot.L','Foot.R']
});

// Bound sudden changes in the actual hands in the moving skating
// frame. A joint angle alone misses spikes caused by the root pivot.
function motion(g,ticks,update=()=>{}){
 let hands,velocity,head,maxWrist=0,maxHead=0;
 for(let t=0;t<=ticks;t++){
  update(t);
  const s=draw(g),p=[at('Hand.L'),at('Hand.R')],q=rotation('Head');
  assert.ok(Math.abs(gap(s.support))<.0025,'blade contact at '+t);
  if(hands){
   maxHead=Math.max(maxHead,q.angleTo(head));
   const v=p.map((x,i)=>x.clone().sub(hands[i]));
   if(velocity)for(let i=0;i<2;i++)maxWrist=Math.max(maxWrist,v[i].distanceTo(velocity[i]));
   velocity=v;
  }
  hands=p;head=q;
  if(t<ticks)g.advance(1);
 }
 return {maxHead,maxWrist};
}

test('linked turns, a choreographic pickup and twizzle checks flow through each marker and seek',()=>{
 const plan=simulate([entry('three'),entry('bracket'),entry('mohawk'),entry('choctaw'),
  entry('gap',2),entry('twizzle'),entry('counter'),entry('twizzle'),entry('push',3)]);
 const g=plan.play(),saved=stream(coachRecord(plan,'Edges')),samples=[];
 const {maxHead,maxWrist}=motion(g,plan.end,t=>{
  if(t%7===0){draw(g);samples.push([t,snapshot()])}
 });
 assert.ok(maxHead<20*Math.PI/180,'head rotation per frame '+maxHead);
 assert.ok(maxWrist<.08,'wrist second difference '+maxWrist);
 for(const [t,expected] of samples.reverse()){
  draw(saved.play(t));
  samePose(expected,snapshot(),'seek at '+t);
 }
});

test('alternating pushes do not whip either wrist at the exchange',()=>{
 for(const back of [false,true]){
  const g=Object.assign(new Game(),{back,speed:68});
  const {maxWrist}=motion(g,18*9,t=>{
   if(t%18===0)g.act(g.foot==='L'?'RK':'LK');
  });
  assert.ok(maxWrist<.014,'wrist second difference '+maxWrist);
 }
});

// Measure relative to the shoulder so a shift of the supporting hip
// cannot pass for an arm sweep. Scan both arms independently.
function armLines(g,ticks,update=()=>{}){
 const sides=['L','R'].map(side=>({side,lo:Infinity,hi:-Infinity,minBend:180,maxBend:0,peak:0}));
 for(let t=0;t<=ticks;t++){
  if(t)g.advance(1);
  update(t);
  draw(g);
  for(const arm of sides){
   const shoulder=at('UpperArm.'+arm.side),elbow=at('Forearm.'+arm.side),hand=at('Hand.'+arm.side);
   const reach=hand.clone().sub(shoulder);
   const bend=hand.sub(elbow).angleTo(elbow.sub(shoulder))*180/Math.PI;
   arm.minBend=Math.min(arm.minBend,bend);
   arm.maxBend=Math.max(arm.maxBend,bend);
   arm.lo=Math.min(arm.lo,reach.z);
   arm.hi=Math.max(arm.hi,reach.z);
   if(arm.prev)arm.peak=Math.max(arm.peak,reach.angleTo(arm.prev)*180/Math.PI);
   arm.prev=reach;
  }
 }
 return sides;
}

test('the leading arm changes over several pushes, with a soft elbow throughout',()=>{
 for(const back of [false,true]){
  const g=Object.assign(new Game(),{back,speed:68});
  const lines=armLines(g,18*18,t=>{
   if(t%18===0)g.act(g.foot==='L'?'RK':'LK');
  });
  for(const arm of lines){
   assert.ok(arm.hi-arm.lo>.24,'fore-aft travel '+(arm.hi-arm.lo));
   assert.ok(arm.minBend>7&&arm.maxBend<36,'elbow range '+arm.minBend+' to '+arm.maxBend);
   assert.ok(arm.peak<3,'degrees per tick '+arm.peak);
  }
 }
});

test('a held pose and a directed phrase each follow a single arm arc on entry',()=>{
 for(const foot of ['L',null]){
  const g=Object.assign(new Game('match'),{foot});
  g.input('KeyA',true);
  for(const arm of armLines(g,300))assert.ok(arm.peak<5,'held gesture degrees per tick '+arm.peak);
 }
 for(const phrase of ['bloom','salute','turnHead','moon']){
  const g=simulate([{...entry('gap',2.3),phrase},entry('push',2)]).play();
  for(const arm of armLines(g,136))assert.ok(arm.peak<6.4,phrase+' degrees per tick '+arm.peak);
 }
});

test('both directions carry a full twizzle through the check without a sudden stop',()=>{
 for(const sign of [1,-1]){
  const g=new Game();
  g.startTwizzle(sign);
  let angle=draw(g).angle,turn=0,velocity=0;
  for(let t=1;t<=42;t++){
   g.advance(1);
   if(t===13)g.twizzle.finish=true;
   const next=draw(g).angle;
   const v=sign*Math.atan2(Math.sin(next-angle),Math.cos(next-angle));
   assert.ok(v>=-1e-7&&Math.abs(v-velocity)<.05,'angular acceleration at '+t);
   angle=next;velocity=v;turn+=v;
   if(t===27)assert.equal(g.twizzle,null);
  }
  assert.ok(Math.abs(turn-2*Math.PI)<1e-6);
 }
});

test('a catch follows the free skate through a rising spiral, including replay seeks',()=>{
 for(const k of ['catch','Y']){
  const plan=simulate([{...entry('choreo',8),moves:[
   {k,side:'L',hold:90},{k:'bauer',join:'stroke',hold:90}
  ]}]);
  const t=plan.rows[0].parts[0].poseStart;
  const saved=stream(coachRecord(plan,'Catch')),g=plan.play(t-2);
  let foot,velocity;
  const states=[];
  for(let i=t-2;i<=t+14;i++){
   draw(g);
   const next=at('Foot.R');
   if(foot){
    const v=next.clone().sub(foot);
    if(i===t+1)assert.ok(v.y>0.015,'ankle stalled on the catch');
    if(velocity)assert.ok(v.distanceTo(velocity)<.055,'ankle second difference at '+i);
    velocity=v;
   }
   states.push([i,snapshot()]);
   foot=next;g.advance(1);
  }
  for(const [i,result] of states.reverse()){
   draw(saved.play(i));
   samePose(result,snapshot(),'seek at '+i);
  }
 }
});
