import test from 'node:test';
import assert from 'node:assert/strict';
import {Game} from '../../client/game.mjs';
import {sections} from '../../client/generated/elements.mjs';
import {entry,simulate} from '../../client/plan.mjs';
import {Vector3} from 'three';
import {motionRig,samePose} from '../support/rig.mjs';

const variations=['scratch','sitbehind','attitude','sidecamel','layover','charlotte'];
const joints=['Head','Hips','Hand.L','Hand.R','Foot.L','Foot.R'];
const {draw,gap,at,snapshot}=motionRig({joints});
const up=new Vector3(0,1,0);

// Remove the spin about the vertical axis to measure the shape change itself.
function sample(g,previous,limit,label){
 const {angle,support,key}=draw(g);
 const points=joints.map(k=>at(k).applyAxisAngle(up,-angle));
 if(previous)points.forEach((p,i)=>{
  const distance=p.distanceTo(previous[i]);
  assert.ok(distance<limit,label+' | '+joints[i]+' moved '+distance+' m in one frame');
 });
 assert.ok(points[0].y>.45,label+' | head clearance');
 assert.ok(Math.abs(Math.min(gap('L'),gap('R')))<1e-6,label+' | blade contact');
 return {points,support,key};
}

test('both sides hold and release spin variations and the Charlotte without a pop or a dragging toe',()=>{
 for(const id of variations)for(const foot of ['L','R']){
  const spin=id!=='charlotte',free=foot==='L'?'R':'L';
  const {from,seq}=sections[spin?'Spins':'Choreo'][id].change;
  const g=Object.assign(new Game(),{foot,pose:from,speed:82});
  if(spin)g.startSpin(foot==='L'?1:-1);
  g.advance(36);
  let previous;
  for(let t=-1;t<=110;t++){
   if(t===0){
    g.act('Pose',Number(seq.at(-1)),seq);
    assert.equal(g.pose,id);
   }
   if(t===65){
    if(spin)g.endSpin();
    else g.setPose('neutral');
   }
   const label=id+' '+foot+' '+t;
   const {points,support,key}=sample(g,previous,.10,label);
   assert.equal(support,foot,label);
   assert.ok(gap(free)>.005,label+' | free blade clearance');
   assert.ok(at('Foot.L').distanceTo(at('Foot.R'))>.10,label+' | boot clearance');
   if(t===60){
    assert.ok(key.startsWith(id),label+' | held pose '+key);
    if(!spin){
     assert.ok(gap(free)>1.60,label+' | vertical split');
     assert.ok(at('Head').y<at('Hips').y,label+' | forward fold');
    }
   }
   previous=points;
   g.advance(1);
  }
 }
});

test('a Charlotte can resolve into an ordinary stroke, curve, reverse turn or two-foot glide',()=>{
 for(const action of [['RK'],['RK',6,'236'],['Turn',4],['AK']])for(const hold of [12,60]){
  const g=Object.assign(new Game(),{pose:'camel',speed:82});
  g.advance(36);
  g.setPose('charlotte');
  g.advance(hold);
  let previous=sample(g,null,0,action).points;
  g.act(...action);
  for(let t=0;t<=45;t++){
   previous=sample(g,previous,.15,action+' '+hold+' '+t).points;
   g.advance(1);
  }
 }
});

test('program playback and backward seeks reproduce the same transitions into and out of variations',()=>{
 for(const id of variations){
  const plan=simulate([entry(id,3),entry('connect',3)]),g=plan.play(0);
  const {spinEnd,end}=plan.rows[0],release=spinEnd??end,frames=[];
  let previous;
  for(let t=0;t<=end+48;t++){
   const {points,key}=sample(g,previous,.19,id+' '+t);
   if(t===100)assert.equal(key,id);
   if(t%19===0||t===release+18||t===release+19)frames.push([t,snapshot()]);
   previous=points;
   g.advance(1);
  }
  for(const [t,expected] of frames.reverse()){
   draw(plan.play(t));
   samePose(expected,snapshot(),id+' '+t);
  }
 }
});
