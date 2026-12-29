import test from 'node:test';
import assert from 'node:assert/strict';
import {Color,Raycaster,Vector3} from 'three';
import {emblemPath} from '../../client/rig/emblems.mjs';
import {createCharacter} from '../../client/rig/model.mjs';
import {applyPose} from '../../client/rig/poses.mjs';

const marks=['star','snowflake','moon','heart'];
const badges=model=>model.parts.filter(p=>marks.some(mark=>p.name==='Shirt • '+mark));

test('chest emblems apply only to the competition top and can be removed independently',()=>{
 for(const top of ['shirt','skating']){
  for(const emblem of ['none','heart']){
   const model=createCharacter({look:{top,emblem}});
   assert.equal(badges(model).length,top==='shirt'||emblem==='none'?0:1);
  }
 }
 assert.equal(emblemPath('none'),'');
 assert.equal(new Set(marks.map(emblemPath)).size,marks.length);
});

test('each emblem forms a flat-colour silhouette that follows the chest in high extensions',()=>{
 const accentColor='#7784e9',ray=new Raycaster(),v=new Vector3();
 for(const emblem of marks){
  const model=createCharacter({look:{top:'skating',emblem,accentColor}});
  const [badge]=badges(model),shirt=model.parts.find(p=>p.name==='Shirt • skating');
  assert.equal(badge.name,'Shirt • '+emblem);
  const {index,attributes:{position,color}}=badge.geometry;
  for(let i=0;i<position.count;i++){
   assert.equal(new Color().fromBufferAttribute(color,i).getHexString(),accentColor.slice(1));
  }
  // Every face must point forward and retain positive area after float rounding.
  for(let i=0;i<index.count;i+=3){
   const [a,b,c]=[0,1,2].map(k=>new Vector3().fromBufferAttribute(position,index.getX(i+k)));
   assert.ok(b.sub(a).cross(c.sub(a)).z>0,emblem);
  }
  for(const pose of ['yuna','yboth','aframe']){
   applyPose(model.bones,pose);
   model.root.updateMatrixWorld(true);
   shirt.computeBoundingSphere();
   ray.ray.direction.set(0,0,-1).transformDirection(model.bones.UpperChest.matrixWorld);
   for(let i=0;i<index.count;i+=3){
    const center=ray.ray.origin.set(0,0,0);
    for(let j=0;j<3;j++)center.add(badge.getVertexPosition(index.getX(i+j),v));
    center.divideScalar(3);
    const [hit]=ray.intersectObject(shirt,false);
    assert.ok(hit&&hit.distance<3,emblem+' '+pose);
   }
  }
 }
});
