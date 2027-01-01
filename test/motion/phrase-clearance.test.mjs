import assert from 'node:assert/strict';
import test from 'node:test';
import {Game} from '../../client/game.mjs';
import {entry,simulate} from '../../client/plan.mjs';
import {motionRig,samePose} from '../support/rig.mjs';

const {draw,at,bones,contact,gap,onIce,snapshot}=motionRig({snapshotHair:false});

test('hydroblading rises into a fan spiral behind either support without snapping the knee',()=>{
 const sides=new Set();
 for(const from of ['hydro','choreo']){
  const plan=simulate([entry(from),entry('fan'),entry('glide',1)],{speed:100});
  const cut=plan.rows[1].start,g=plan.play(cut-1);
  assert.equal(g.pose,'hydro');
  const foot=g.foot,free=foot==='L'?'R':'L';
  sides.add(foot);
  let shin,tip,velocity;
  for(let t=-1;t<=25;t++,g.advance(1)){
   const label=from+' to fan at '+t;
   draw(g);
   onIce(foot,1e-6,label);
   assert.ok(gap(free)>.04,label+' | blade clearance');
   assert.ok(at('Shin.'+free).distanceTo(at('Head'))>.17,label+' | knee near head');
   const q=bones['Shin.'+free].quaternion,p=at('Toe.'+free);
   if(shin){
    assert.ok(q.angleTo(shin)<.12,label+' | knee snap');
    const delta=p.clone().sub(tip);
    if(velocity)assert.ok(delta.distanceTo(velocity)<.05,label+' | sudden change of toe velocity');
    velocity=delta;
   }
   shin=q.clone();tip=p;
  }
  assert.equal(g.pose,'side');
  assert.ok(tip.y>1.4);
 }
 assert.deepEqual(sides,new Set(['L','R']));
});

test('the free skate swings clear between a high arabesque and a low forward extension',()=>{
 for(const high of ['arabesque','wing'])for(const join of ['snap','auto','soft']){
  for(const pair of [[high,'extend'],['extend',high]]){
   const plan=simulate([...pair.map(phrase=>({...entry('gap',3),phrase,join})),entry('glide',1)]);
   const cut=plan.rows[1].start;
   for(const foot of ['L','R']){
    const g=Object.assign(plan.play(cut-44),{foot});
    const free=foot==='L'?'R':'L';
    for(let t=-44;t<=44;t++,g.advance(1)){
     const label=[...pair,join,foot,t].join(' ');
     draw(g);
     onIce(foot,1e-6,label);
     assert.ok(!contact()[free],label+' | spurious second blade track');
     assert.ok(gap(free)>.02,label+' | free toe too low');
    }
   }
  }
 }
});

test('a slow phrase leaves only one blade track on entry and exit',()=>{
 for(const [speed,edge] of [[0,'Outside'],[5,'Flat'],[16,'Inside']]){
  const plan=simulate([{...entry('gap',1),phrase:'current'},entry('glide',1)],{speed});
  for(const foot of ['L','R']){
   const g=Object.assign(plan.play(0),{foot,edge});
   const free=foot==='L'?'R':'L';
   for(let t=0;t<=plan.rows[0].end;t++,g.advance(1)){
    const label=[speed,edge,foot,t].join(' ');
    draw(g);
    onIce(foot,1e-6,label);
    assert.ok(!contact()[free],label+' | spurious second blade track');
   }
  }
 }
});

test('releasing Pose during the rise or the hold preserves the pose and clears the returning skate',()=>{
 for(const foot of ['L','R'])for(const cut of [15,44]){
  const g=Object.assign(new Game('practice'),{foot,edge:'Inside',speed:5});
  const free=foot==='L'?'R':'L';
  g.input('KeyA',true);
  g.advance(cut);
  assert.ok(g.choreo?.manual);
  draw(g);
  const held=snapshot();
  g.input('KeyA',false);
  draw(g);
  samePose(held,snapshot(),'release '+foot+' at '+cut);
  let previous=at('Foot.'+free);
  for(let t=1;t<=75;t++){
   const label=[foot,cut,t].join(' ');
   g.advance(1);draw(g);
   onIce(foot,1e-6,label);
   assert.ok(!contact()[free],label+' | spurious second blade track');
   const ankle=at('Foot.'+free);
   assert.ok(ankle.distanceTo(previous)<.05,label+' | ankle discontinuity');
   previous=ankle;
  }
 }
});
