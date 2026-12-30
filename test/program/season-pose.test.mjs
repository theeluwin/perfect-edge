import test from 'node:test';
import assert from 'node:assert/strict';
import {Vector3} from 'three';
import {createCharacter} from '../../client/rig/model.mjs';
import {assemble} from '../../client/rig/assemble.mjs';
import {addMedal,podiumPose} from '../../client/season-pose.mjs';

const point=joint=>new Vector3().setFromMatrixPosition(joint.matrixWorld);
const gaze=b=>new Vector3(0,0,1).transformDirection(b.Head.matrixWorld);

test('the winner bows, raises both hands, then holds a front-facing photo with open eyes',()=>{
 const model=assemble(createCharacter({look:{bottom:'skirt'}})),b=model.bones;
 addMedal(model,1);
 const eyes=model.parts.find(p=>p.name==='Expression').morphTargetInfluences;
 const medal=model.parts.find(p=>p.name==='Medal');
 const ribbon=()=>medal.getVertexPosition(0,new Vector3());
 podiumPose(model,0,.41);
 assert.ok(gaze(b).y<-.4);
 assert.ok(eyes.every(x=>x>.9));
 const bowed=ribbon();
 for(const t of [1.4,4.2]){
  podiumPose(model,0,t);
  assert.ok(point(b['Hand.L']).x>250 && point(b['Hand.R']).x< -250);
  for(const hand of [b['Hand.L'],b['Hand.R']])assert.ok(point(hand).y>point(b.Head).y+80);
 }
 assert.ok(eyes.every(x=>x===0));
 assert.ok(gaze(b).z>.99);
 assert.ok(bowed.z>ribbon().z+40);
 const hand=point(b['Hand.L']);
 podiumPose(model,0,.5);
 podiumPose(model,0,8);
 assert.deepEqual(point(b['Hand.L']),hand);
});

test('both rivals applaud toward the winner and return to camera without sliding their blades',()=>{
 const model=createCharacter({rigOnly:true}),b=model.bones;
 for(const slot of [1,2]){
  podiumPose(model,slot,0);
  const feet=[b['Foot.L'],b['Foot.R']],stance=feet.map(point);
  let widest=0,narrowest=Infinity;
  for(let frame=1;frame<=126;frame++){
   podiumPose(model,slot,frame/30);
   for(const [i,foot] of feet.entries())assert.deepEqual(point(foot),stance[i]);
   if(frame>=30&&frame<=85){
    assert.ok(gaze(b).x*(slot===1?1:-1)>.3);
    const gap=point(b['Hand.L']).distanceTo(point(b['Hand.R']));
    widest=Math.max(widest,gap);
    narrowest=Math.min(narrowest,gap);
   }
  }
  assert.ok(narrowest<30 && widest>90);
  assert.ok(gaze(b).z>.99);
  assert.ok(point(b['Hand.L']).y<point(b.Spine).y);
 }
});
