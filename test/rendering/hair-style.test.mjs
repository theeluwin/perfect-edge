import test from 'node:test';
import assert from 'node:assert/strict';
import {createCharacter} from '../../client/rig/model.mjs';
import {assemble} from '../../client/rig/assemble.mjs';
import {HairPhysics} from '../../client/rig/physics.mjs';
import {createPerformance} from '../../client/performance.mjs';
import {simulate,entry} from '../../client/plan.mjs';
import {sit} from '../../client/seated.mjs';
import {Line3,Vector3} from 'three';
import {cacheKeys} from '../../client/rig/rig-poses.mjs';
import {setQuats} from '../../client/rig/poses.mjs';

test('the five cuts share the same pose bank, with moving chains only for tied hair',()=>{
 const base=createCharacter({rigOnly:true}).names.filter(k=>!k.startsWith('Tail'));
 const plan=simulate([entry('three'),entry('catch'),entry('connect',2),entry('A',2),entry('flySit')],{speed:100});
 const poses=[];
 for(const [hair,chains] of [['short',0],['bob',0],['bun',0],['pony',1],['twins',2]]){
  const model=createCharacter({look:{hair}});
  assert.deepEqual(model.names.filter(k=>!k.startsWith('Tail')),base);
  assert.equal(model.parts.some(p=>p.name==='Hair.Bun'),hair==='bun');
  assert.equal(model.parts.filter(p=>p.name.startsWith('Hair.Ribbon')).length,chains);
  assemble(model);
  const {bones}=model;
  const draw=createPerformance(model);
  for(const t of [0,plan.rows[1].end-1,plan.rows[3].end-18,plan.end-1]){
   draw(plan.play(t));
   const body=base.flatMap(k=>bones[k].matrixWorld.elements);
   if(!poses[t])poses[t]=body;
   else assert.deepEqual(body,poses[t]);
   for(const k of model.names)assert.ok(bones[k].matrixWorld.elements.every(Number.isFinite),k);
  }
  const hairSolver=new HairPhysics(bones);
  assert.equal(hairSolver.strands.length,chains);
  sit(model,2);
  hairSolver.reset();
  sit(model,2+1/60);
  hairSolver.update(1/60);
  for(const p of model.parts){
   const {position,normal,skinIndex}=p.geometry.attributes;
   assert.ok(position.array.every(Number.isFinite)&&normal.array.every(Number.isFinite));
   assert.ok(skinIndex.array.every(i=>i<model.names.length));
  }
 }
});

test('the centre ponytail follows a spin, retains link lengths and stays still on pause',()=>{
 const model=createCharacter({look:{hair:'pony'},rigOnly:true});
 const draw=createPerformance(model),{bones}=model;
 const plan=simulate([entry('flySit')],{speed:100});
 const g=plan.play();
 const tip=bones['Tail11.C'],joint=bones['Tail8.C'];
 draw(g);
 const initial=joint.quaternion.clone();
 let angle=0;
 for(let i=0;i<80;i++){
  g.advance(1);draw(g);
  angle=Math.max(angle,joint.quaternion.angleTo(initial));
  for(let j=1;j<=11;j++){
   const bone=bones['Tail'+j+'.C'];
   const [x,y,z]=bone.matrixWorld.elements.slice(12);
   const [a,b,c]=bone.parent.matrixWorld.elements.slice(12);
   assert.ok(Math.abs(Math.hypot(x-a,y-b,z-c)-bone.position.length())<1e-6);
  }
 }
 assert.ok(angle>.001);
 const paused=tip.matrixWorld.clone();
 draw(g);
 assert.deepEqual(paused.elements,tip.matrixWorld.elements);
});

test('the centre ponytail clears the raised shin on either side of a high catch',()=>{
 const {bones}=createCharacter({look:{hair:'pony'},rigOnly:true});
 const bank=cacheKeys(bones),solver=new HairPhysics(bones);
 const at=key=>bones[key].getWorldPosition(new Vector3());
 for(const side of ['L','R'])for(const pose of ['haircut','biellmann']){
  setQuats(bones,bank[pose+(side==='L'?'~':'')]);
  bones.Root.updateWorldMatrix(true,true);
  solver.reset();
  const leg=new Line3(at('Shin.'+side),at('Foot.'+side));
  for(let i=0;i<12;i++){
   solver.update(1/60);
   for(const node of solver.strands[0].nodes.slice(1)){
    const p=at(node.joint.name);
    const d=leg.closestPointToPoint(p,true,new Vector3()).distanceTo(p);
    assert.ok(d>=35+node.radius,pose+' '+side+' '+node.joint.name);
   }
  }
 }
});
