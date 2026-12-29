import test from 'node:test';
import assert from 'node:assert/strict';
import {createCharacter,METRES} from '../../client/rig/model.mjs';
import {createPerformance} from '../../client/performance.mjs';
import {motionRig,samePose} from '../support/rig.mjs';
import {contentFixture} from '../support/content.mjs';
import {poseInfo,applyPose} from '../../client/rig/poses.mjs';
import {axisOf,cacheKeys} from '../../client/rig/rig-poses.mjs';
import {Game} from '../../client/game.mjs';
import {drills,demonstration} from '../../client/training.mjs';
import {tricks,angleAt} from '../../client/physics.mjs';
import {simulate,entry} from '../../client/plan.mjs';
import {stream,coachRecord} from '../../client/replay.mjs';

const {bones:b,draw,snapshot,contact:track}=motionRig({snapshotHair:false});

test('all authored poses produce normalized mirrored rotations at both playback scales',()=>{
 for(const scale of [1,METRES]){
  const {bones}=createCharacter({scale,rigOnly:true});
  const bank=cacheKeys(bones);
  for(const name of Object.keys(poseInfo)){
   applyPose(bones,name);
   const mirrored=bank[name+'~'];
   for(const [joint,q] of Object.entries(bank[name])){
    const other=joint.replace(/\.([LR])$/,(_,id)=>id==='R'?'.L':'.R');
    const r=mirrored[other];
    assert.ok(Math.abs(q.lengthSq()-1)<1e-8,name+' '+joint);
    assert.ok(bones[joint].quaternion.equals(q),name+' '+joint);
    assert.ok(r.x===q.x&&r.y===-q.y&&r.z===-q.z&&r.w===q.w,name+' '+other);
   }
  }
 }
});

test('the pose compiler rejects conflicting hand targets, bad blade contacts and dangling paths',t=>{
 const fixture=contentFixture(t);
 fixture.rejects('poses',[
  [data=>{data.poses.biellmann.armL=data.poses.glide.armL},/biellmann.*armL/],
  [data=>{data.poses.lunge.contact[1]='angle'},/lunge.contact/],
  [data=>{data.paths['glide:missing']=[0,0]},/paths.glide:missing/]
 ]);
});

test('every takeoff uses the actual edge, a stationary pick and the game flight clock',()=>{
 for(const t of tricks){
  const g=demonstration(drills.find(d=>d.code===t.code),3,{speed:96});
  while(!g.air&&g.now<g.demoEnd)g.advance(1);
  assert.equal(g.air?.trick.code,t.code);
  const end=Math.ceil(g.air.lift+g.air.jump.frames)+12;
  let pick=null,apex=0,landed=false;
  for(;g.now<end;g.advance(1)){
   const state=draw(g),row=track(g);
   assert.ok(Number.isFinite(row.h)&&row.h>=-1e-8);
   if(state.kind==='pick'){
    assert.ok(t.pick);
    const side=t.foot==='L'?'R':'L';
    assert.equal(state.support,side);
    const point=row[side];
    assert.equal(point[4],94);
    if(!pick)pick=point;
    else assert.ok(Math.hypot(point[0]-pick[0],point[1]-pick[1])<.0001);
   }
   if(state.kind==='jump'){
    const a=g.air;
    assert.ok(row.h>0&&state.height>0);
    assert.ok(Math.abs(state.angle-(t.back?Math.PI:0)-2*Math.PI*angleAt(a.jump,a.close,a.open,g.now-a.lift))<1e-8);
    apex=Math.max(apex,row.h);
   }else if(state.kind==='land'){
    landed=true;
    assert.ok(row[t.exitFoot],t.code);
    assert.ok(Math.abs(row.h)<1e-7);
   }
  }
  assert.ok(landed,t.code);
  assert.equal(!!pick,t.pick);
  assert.ok(apex>.17&&apex<.85);
 }
});

test('rendering immediately before and after an interrupted grip, spin or transfer gives the same skeleton',()=>{
 const g=new Game();
 const act=(dt,f,detail)=>{
  g.advance(dt);draw(g);const before=snapshot();
  f();draw(g);
  samePose(before,snapshot(),detail);
 };
 act(0,()=>g.act('Pose',6),'spiral entry');
 act(8,()=>g.act('AK',6,'236'),'camel spin');
 act(5,()=>g.act('Pose',4,'214'),'Yuna transition');
 act(22,()=>g.act('Pose',6),'interrupt Yuna');
 act(6,()=>g.hand(true,5),'catch');
 act(4,()=>g.act('Pose',4),'donut');
 act(7,()=>g.hand(false),'release');
 act(5,()=>g.act('RK'),'foot change');
 act(6,()=>g.act('Pose',2),'interrupt change');
 act(19,()=>g.act('Turn'),'spin exit');
 act(8,()=>g.act('LK'),'stroke');
 act(23,()=>g.act('Turn',5),'turn');
});

test('replaying combo jumps, choreography, spins and steps at arbitrary ticks matches linear playback',()=>{
 const p=simulate([entry('push',5),entry('Lz',4),entry('Eu',1,true),{...entry('S',3,true),variant:'rippon'},
  entry('gap',4),entry('push',3),entry('flyComb',6),entry('connect',4),entry('steps',5),
  entry('connect',3),entry('yuna',3),entry('connect',3),entry('illusion',5)]);
 const replay=stream(coachRecord(p,'Performance'));
 const g=p.play();
 const samples=[];
 for(let t=0;t<p.end;t++){
  const state=draw(g),row=track(g);
  if(!state.airborne&&state.support)assert.ok(row[state.support],'missing blade at tick '+t);
  assert.ok(Number.isFinite(row.h));
  assert.ok(Math.abs(row.h-state.height)<1e-7);
  if(t%37===0||t===p.end-1)samples.push([t,snapshot()]);
  g.advance(1);
 }
 for(const [t,expected] of samples.reverse()){
  draw(replay.play(t));
  samePose(expected,snapshot(),'seek '+t);
 }
});

test('spin axis is on the loaded blade and preserves the held-variation silhouette',()=>{
 const g=new Game();
 g.act('Pose',6);g.advance(22);g.act('AK',6,'236');g.advance(21);
 const shapes=[];
 for(const act of [()=>{},()=>g.act('Pose',4,'214'),()=>g.act('Pose',2),()=>g.act('Pose',4,'214')]){
  act();g.advance(60);
  draw(g);
  const point=axisOf(b,g.foot,1);
  assert.ok(point.length()*METRES<1e-7);
  shapes.push(b.Head.matrixWorld.elements[13]);
 }
 assert.equal(g.pose,'broken');
 assert.ok(Math.abs(shapes[0]-shapes[1])>20);
 assert.ok(Math.abs(shapes[0]-shapes[2])>20);
});

test('the twin-tail solver updates once per simulation tick and a frozen image stays still',()=>{
 const rig=createCharacter({rigOnly:true});
 const run=createPerformance(rig),g=new Game();
 g.startSpin(1);
 run(g);
 const tip=rig.bones['Tail8.R'];
 const initial=tip.quaternion.clone();
 for(let i=0;i<20;i++){g.advance(1);run(g)}
 assert.ok(initial.angleTo(tip.quaternion)>.001);
 const before=tip.matrixWorld.clone();
 run(g);samePose(before.elements,tip.matrixWorld.elements);
 g.advance(200);run(g);
 assert.ok(tip.matrixWorld.elements.every(Number.isFinite));
});

test('flying entry stays airborne through a change of position and an interrupted exit',()=>{
 const g=new Game();
 g.act('Pose',6);g.advance(25);g.act('Fly',6,'236');
 for(const [tick,action] of [[8,()=>g.act('Pose',2)],[13,()=>g.act('RK')],[16,()=>g.act('Turn')],[18,()=>g.act('Pose',8)]]){
  g.advance(25+tick-g.now);
  assert.equal(draw(g).kind,'hop');
  const before=snapshot();
  action();
  const state=draw(g);
  assert.ok(state.airborne&&state.height>0);
  samePose(before,snapshot(),'hop '+tick);
 }
 g.advance(4);assert.equal(draw(g).height,0);
});

test('manually interrupted posture and arm inputs never teleport the articulated rig',()=>{
 let seed=9;
 const random=n=>(seed=seed*48271%2147483647)%n;
 const commands=[['LK'],['RK'],['AK',4],['Turn',2,'','L'],['Turn',4],
  ['Pose',6],['Pose',4],['Pose',8],['Pose',2],['Pose',5],['Pose',1],['Pose',7],['Pose',9],
  ['AK',6,'236'],['Fly',6,'236'],['AK',4,'214'],['Turn',6,'236'],['Jump'],
  ['hand',true,5],['hand',true,8],['hand',false],['hand',false]];
 for(let i=0;i<12;i++){
  const g=new Game();g.fixed=true;
  for(let j=0;j<50;j++){
   g.advance(random(30));
   const cmd=commands[random(commands.length)];
   draw(g);const before=snapshot();
   if(cmd[0]==='hand')g.hand(...cmd.slice(1));else g.act(...cmd);
   draw(g);
   samePose(before,snapshot(),i+' '+j+' '+cmd.join(' '));
  }
 }
});
