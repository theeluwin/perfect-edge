import test from 'node:test';
import assert from 'node:assert/strict';
import {Game} from '../client/game.mjs';
import {createTrial} from '../client/badge-engine.mjs';
import {demoTape} from '../client/badge-demo.mjs';
import {drive} from './support/badge.mjs';
import {entry,simulate} from '../client/plan.mjs';
import {stream,coachRecord} from '../client/replay.mjs';
import {motionRig,samePose} from './support/rig.mjs';

const {draw,at,gap,rotation,snapshot}=motionRig({snapshotHair:false});
const opposite=foot=>foot==='L'?'R':'L';

// Strip the angular velocity of the spin before measuring changes of shape.
test('a sit foot change folds the free knee and passes through a low two-blade pivot on either side',()=>{
 for(const pose of ['low','lowback','pancake','broken','sitbehind'])for(const foot of ['L','R']){
  const g=Object.assign(new Game(),{pose,foot,speed:82});
  g.startSpin(foot==='L'?1:-1);
  g.advance(60);draw(g);
  const start=snapshot(),other=opposite(foot);
  g.act(other+'K');draw(g);
  samePose(start,snapshot(),'on input');
  let pivot=false,prev;
  for(let frame=0;frame<=30;frame++,g.advance(1)){
   const state=draw(g),where=pose+' '+foot+' '+frame;
   assert.ok(at('Hips').y<.52,where+' | upright break');
   assert.ok(Math.abs(gap(state.support))<1e-6,where+' | ice contact');
   assert.ok(at('Foot.L').distanceTo(at('Foot.R'))>.09,where+' | boot clearance');
   if(gap(foot)<.001&&gap(other)<.001)pivot=true;
   if(frame===30)assert.equal(state.support,other);
   const inv=rotation('Root').invert();
   const points=['Head','Hand.L','Hand.R','Foot.L','Foot.R'].map(k=>at(k).applyQuaternion(inv));
   if(prev)points.forEach((p,i)=>assert.ok(p.distanceTo(prev[i])<.13,where+' | abrupt motion'));
   prev=points;
  }
  assert.ok(pivot,pose+' | transfer with both knees bent');
 }
});

test('the combination lesson shows a balanced exchange and three settled sit turns on the second foot',()=>{
 const {game:g}=createTrial('spin6',{demo:true});
 const width=()=>at('Hand.L').distanceTo(at('Hand.R'));
 let initialWidth,settled,last,pivot=false;
 const sweep={L:0,R:0};
 drive(g,g,demoTape('spin6'),{chunk:1,paint(){
  if(!g.spin||g.pose!=='low')return;
  const {support,angle}=draw(g);
  if(!g.spin.changes){initialWidth=width();return}
  const free=opposite(support);
  const blade=at('Foot.'+free).applyQuaternion(rotation('Root').invert());
  sweep[free]=Math.max(sweep[free],Math.abs(blade.x));
  if(gap(free)<.001){
   assert.ok(width()>initialWidth+.25,'open the arms at two-blade contact');
   pivot=true;
  }
  if(support===g.foot&&blade.z>.58){settled??=angle;last=angle}
 }});
 assert.ok(pivot&&sweep.L>.20&&sweep.R>.20,'both free skates trace an outward arc');
 assert.ok(Math.abs(last-settled)>=6*Math.PI);
});

test('an interrupted sit exchange and a seek through the same exchange retain the actual blade axis',()=>{
 const run=simulate([{...entry('sit',5),spin:{stages:[{pose:'low',turns:4},{pose:'low',turns:4,change:true}]}}]);
 const replay=stream(coachRecord(run,'Sit'));
 const start=run.rows[0].spinParts[1].start,g=run.play(start-1);
 for(let t=0;t<=30;t++){
  g.advance(1);draw(g);
  const expected=snapshot(),copy=replay.play(start+t);
  draw(copy);
  samePose(expected,snapshot(),'seek '+t);
  copy.act('Turn');draw(copy);
  samePose(expected,snapshot(),'exit '+t);
 }
});

test('the free skate trails a low backbend into hydroblading even after an extended hold',()=>{
 for(const foot of ['L','R'])for(const wait of [12,26,41,90]){
  const g=Object.assign(new Game(),{foot}),free=opposite(foot);
  g.body(1);
  for(let frame=0;frame<=wait+24;frame++,g.advance(1)){
   if(frame===wait)g.body(7);
   draw(g);
   assert.ok(Math.abs(gap(foot))<1e-6);
   assert.ok(gap(free)>.02,foot+' | toe clearance at '+frame);
   assert.ok(at('Foot.'+free).z<-.30,foot+' | forward kick at '+frame);
  }
  assert.equal(g.pose,'hydro');
  assert.ok(at('Head').y<.7);
 }
});
