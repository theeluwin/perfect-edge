import assert from 'node:assert/strict';
import {near} from './assertions.mjs';
import {createCharacter,METRES} from '../../client/rig/model.mjs';
import {createPerformance} from '../../client/performance.mjs';
import {floorContact} from '../../client/rig/rig-poses.mjs';
import {trackSample} from '../../client/rig/ice-contact.mjs';
import {Vector3,Quaternion} from 'three';

// Each suite owns its own skeleton. Physical distances use metres. Snapshots
// keep the full world matrices so changes of rotation and translation both count.
export function motionRig({joints,snapshotHair=true,hair=false}={}){
 const model=createCharacter({rigOnly:true}),bones=model.bones;
 const draw=createPerformance(model,{hair});
 const names=joints??Object.keys(bones).filter(k=>snapshotHair||!k.startsWith('Tail'));
 const at=name=>bones[name].getWorldPosition(new Vector3()).multiplyScalar(METRES);
 const rotation=name=>bones[name].getWorldQuaternion(new Quaternion());
 const gap=side=>floorContact(bones,1,side)*METRES;
 const onIce=(side,epsilon=1e-6,label='')=>
  near(gap(side),0,epsilon,(label?label+' | ':'')+side+' blade gap in metres');
 const snapshot=()=>names.flatMap(key=>bones[key].matrixWorld.elements);
 const contact=({distance=0,speed=0}={})=>trackSample(bones,{
  x:0,z:distance*.1,yaw:0,speed:speed*.06,vx:0,vz:speed*.06
 });
 return {bones,draw,at,rotation,gap,onIce,snapshot,contact};
}

export function samePose(expected,actual,label=''){
 assert.equal(actual.length,expected.length,label);
 let delta=0;
 for(let i=0;i<expected.length;i++)delta=Math.max(delta,Math.abs(expected[i]-actual[i]));
 assert.ok(delta<1e-6,label+' | max bone matrix change '+delta);
}
