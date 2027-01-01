import test from 'node:test';
import assert from 'node:assert/strict';
import {advanceTrack} from '../../client/track.mjs';
import {Game} from '../../client/game.mjs';
import {edgeCodes,edgeView} from '../../client/steps.mjs';
import {simulate} from '../../client/plan.mjs';
import {coachRecord,stream} from '../../client/replay.mjs';
import {showcases} from '../../client/showcase.mjs';
import {assemble} from '../../client/rig/assemble.mjs';
import {createCharacter} from '../../client/rig/model.mjs';
import {steelReflections} from '../../client/live-ice.mjs';

test('inside and outside marks mirror across the skating axis and preserve arc length',()=>{
 const left=new Game(),right=new Game(),inside=new Game();
 right.foot='R';inside.edge='Inside';
 let x=0,z=0,d=0;
 for(let f=0;f<123;f++){
  left.advance(1);
  d+=Math.hypot(left.track.x-x,left.track.z-z);
  ({x,z}=left.track);
 }
 right.advance(123);inside.advance(123);
 assert.ok(Math.abs(d-left.distance*.1)<1e-9);
 assert.ok(left.track.x>0);
 assert.equal(right.track.x,-left.track.x);
 assert.deepEqual(inside.track,right.track);
 const stopped={distance:0};
 advanceTrack(stopped,0);
 assert.equal(stopped.track,undefined);
});
test('a held edge keeps curving beyond one second and stays within the forward view',()=>{
 for(const code of edgeCodes){
  const g=Object.assign(new Game(),edgeView(code));
  const direction=['LFO','RFI','LBI','RBO'].includes(code)?1:-1;
  g.advance(60);
  const first=direction*g.track.heading;
  g.advance(60);
  const second=direction*g.track.heading;
  assert.ok(first>.25&&second-first>.10,code);
  g.advance(60*30);
  assert.ok(second<direction*g.track.heading&&direction*g.track.heading<Math.PI/4,code);
 }
});
test('edge rolls and pushes cross the tangent on transfer, flats keep their bearing',()=>{
 for(const key of ['LK','RK']){
  const g=new Game();g.advance(60);
  g.act(key,6,''); // LFO to LFI or RFO
  const half=g.motion.duration/2;
  for(let i=0;i<2*half;i++){
   const before=g.track.heading;g.advance(1);
   assert.equal(Math.sign(g.track.heading-before),i<half?1:-1,key);
  }
  g.act('AK',5,'');
  g.advance(g.motion.duration);
  const atFlat=g.track.heading;
  g.advance(60);
  assert.equal(g.track.heading,atFlat);
 }
});
test('the trajectory keeps its launch vector in flight and does not creep in a spin',()=>{
 const g=new Game();g.advance(27);
 g.act('Jump',5,'236');
 const heading=g.track.heading;
 assert.ok(g.air);
 g.advance(g.air.lift+g.air.jump.frames-1-g.now);
 assert.ok(g.air);
 assert.equal(g.track.heading,heading);
 const spin=new Game();
 spin.advance(40);spin.act('AK',6,'236');
 assert.ok(spin.spin);
 const hold={...spin.track};
 spin.advance(115);assert.deepEqual(spin.track,hold);
});
test('recorded and live programs reach the same point after a seek and hold their ending',()=>{
 const run=simulate(showcases.SP01,{format:'SP'}),recording=stream(coachRecord(run,'Edges'));
 const live=run.play();
 for(const t of [83,1300,2798,3485,run.end-8,run.end]){
  while(live.now<t)live.advance(Math.min(t-live.now,7));
  assert.deepEqual(live.track,recording.play(t).track);
  assert.deepEqual(live.track,run.play(t).track);
 }
 assert.deepEqual(run.play(run.end-8).track,live.track);
});
test('only the runner in contact picks up the blue or red reflection',()=>{
 const model=assemble(createCharacter()),reflect=steelReflections(model);
 const {color,position}=model.parts.find(x=>x.name==='Runners').geometry.attributes;
 const sample={point:{L:[0,0],R:[0,0]}};
 const pose={foot:'L',edge:'Outside'};
 reflect({foot:null},sample);
 const silver=color.array.slice();
 for(const [edge,hot,cold] of [['Outside',2,0],['Inside',0,2]]){
  pose.edge=edge;reflect(pose,sample);
  let tinted=0;
  for(let i=0;i<position.count;i++){
   if(position.getX(i)<0) {
    for(let k=0;k<3;k++)assert.equal(color.array[3*i+k],silver[3*i+k]);
   }else if(position.getY(i)<3&&color.array[3*i+hot]>color.array[3*i+cold])tinted++;
  }
  assert.ok(tinted>4);
  reflect(pose,{point:{}});
  assert.deepEqual(color.array,silver);
 }
 reflect({...pose,edge:'Flat'},sample);
 assert.deepEqual(color.array,silver);
 reflect(pose,sample,false);
 assert.deepEqual(color.array,silver);
});
