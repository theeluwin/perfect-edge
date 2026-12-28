import {Vector3} from 'three';
import {METRES} from '../../client/rig/model.mjs';
// Inscribed capsules on the visible character in unscaled bind units.
// All probes below are mutable. No per-frame allocations on a full sweep.
export function armClearance(bones){
 const points=[];
 function anchor(name,y=0,z=0){
  const p=new Vector3();
  points.push({p,b: bones[name],y,z});
  return p;
 }
 const sides=['L','R'],crown=anchor('Head',72,-4);
 const segments=[['torso',anchor('Spine'),anchor('UpperChest'),52],
  ...sides.map(s=>['thigh.'+s,anchor('Thigh.'+s),anchor('Shin.'+s),33])];
 const arms=sides.map(s=>{
  const elbow=anchor('Forearm.'+s),wrist=anchor('Hand.'+s);
  return {s,elbow,wrist,probes:[[elbow,26],[new Vector3(),28],[new Vector3(),18],
   [wrist,13],[anchor('Middle1.'+s),17],[anchor('Middle3.'+s),13]]};
 });
 const a=new Vector3(),b=new Vector3(),hit={};
 function sample(){
  for(const {p,b,y,z} of points)p.set(0,y,z).applyMatrix4(b.matrixWorld);
  let min=Infinity;
  for(const {s,elbow,wrist,probes} of arms){
   probes[1][0].lerpVectors(elbow,wrist,.18);
   probes[2][0].lerpVectors(elbow,wrist,.5);
   for(let i=0;i<probes.length;i++){
    const [p,r]=probes[i];
    let near=p.distanceTo(crown)-87-r,which='head';
    for(const [key,start,end,radius] of segments){
     a.subVectors(end,start);b.subVectors(p,start);
     const u=Math.max(0,Math.min(1,b.dot(a)/a.lengthSq()));
     const gap=b.addScaledVector(a,-u).length()-radius-r;
     if(gap<near){near=gap;which=key}
    }
    if(near<min){min=near;hit.side=s;hit.part=which;hit.probe=i}
   }
  }
  hit.gap=min*METRES;
  return hit;
 }
 return sample;
}
