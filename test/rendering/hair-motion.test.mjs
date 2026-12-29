import test from 'node:test';
import assert from 'node:assert/strict';
import {Scene,Vector3} from 'three';
import {defaultLook} from '../../client/appearance.mjs';
import {Game} from '../../client/game.mjs';
import {LiveIce} from '../../client/live-ice.mjs';
import {createPerformance} from '../../client/performance.mjs';
import {createCharacter} from '../../client/rig/model.mjs';
import {Stage} from '../../client/stage.mjs';
import {fittingRoom} from '../../client/wardrobe.mjs';

const titleGame=()=>Object.assign(new Game(),{title:true,fixed:true,speed:34,foot:'L',
 pose:'camel',poseFrom:'camel',poseAt:-100,started:true});

test('the title spiral starts with settled hair on first load and on return from the fitting room',()=>{
 for(const hair of ['pony','twins']){
  const model=createCharacter({look:{hair},rigOnly:true}),{bones}=model;
  const sample=createPerformance(model),title=titleGame(),room=fittingRoom();
  const tips=()=>model.names.filter(k=>k.startsWith('Tail11.')).map(k=>
   bones.Head.worldToLocal(bones[k].getWorldPosition(new Vector3())));
  for(const now of [0,45,150]){
   title.now=now;
   if(now)sample(room.frame(title));
   sample(title);
   assert.equal(title.now,now);
   let previous=tips();
   assert.equal(previous.length,hair==='pony'?1:2);
   for(let i=0;i<20;i++){
    title.now++;sample(title);
    const next=tips();
    for(const [j,p] of next.entries())assert.ok(p.distanceTo(previous[j])<1,hair+' at '+title.now);
    previous=next;
   }
  }
 }
});

test('a boot recolor keeps both positions and momentum through a spiral or spin',()=>{
 for(const hair of ['pony','twins']){
  const stage=Object.assign(Object.create(Stage.prototype),{scene:new Scene(),center:{value:0},ice:new LiveIce()});
  stage.setLook({...defaultLook,hair});
  const room=fittingRoom(),title=titleGame();
  const reference=createCharacter({look:{hair},rigOnly:true}),sample=createPerformance(reference);
  const tips=reference.names.filter(k=>k.startsWith('Tail11.'));
  const compare=g=>{
   sample(g);stage.sample(g);
   for(const k of tips)assert.deepEqual(stage.model.bones[k].matrixWorld.elements,reference.bones[k].matrixWorld.elements);
  };
  for(const [pose,bootColor] of [['spiral','#7784e9'],['spin','#fffcf5']]){
   room.pose=pose;
   for(let i=0;i<24;i++){title.now++;compare(room.frame(title))}
   const skates=stage.model.parts.find(p=>p.name==='Skates').geometry.attributes.color;
   const before=skates.array.slice();
   stage.setLook({...stage.look,bootColor});
   assert.ok(skates.array.some((v,i)=>v!==before[i]));
   compare(room.frame(title));
   for(let i=0;i<5;i++){title.now++;compare(room.frame(title))}
  }
  stage.removeModel();
 }
});
