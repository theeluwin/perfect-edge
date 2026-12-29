import test from 'node:test';
import assert from 'node:assert/strict';
import {Vector3} from 'three';
import {createCharacter,METRES} from '../../client/rig/model.mjs';
import {motionRig} from '../support/rig.mjs';
import {HairPhysics} from '../../client/rig/physics.mjs';
import {assemble} from '../../client/rig/assemble.mjs';
import {createPerformance} from '../../client/performance.mjs';
import {simulate,entry} from '../../client/plan.mjs';

const model=assemble(createCharacter());

test('assembled meshes use finite channels and normalized weights on valid joints',()=>{
 for(const {name,geometry:g} of model.parts){
  const {position,skinWeight,skinIndex}=g.attributes;
  for(const channel of [...Object.values(g.attributes),...(g.morphAttributes.position??[])]){
   assert.equal(channel.count,position.count,name);
   assert.ok(channel.array.every(Number.isFinite),name);
  }
  assert.ok(g.index.array.every(k=>k<position.count),name);
  assert.ok(skinIndex.array.every(k=>k<model.names.length),name);
  for(let i=0;i<position.count;i++){
   let sum=0;
   for(let j=4*i;j<4*i+4;j++)sum+=skinWeight.array[j];
   assert.ok(Math.abs(sum-1)<1e-6,name+' vertex '+i);
  }
 }
});

test('the banked boot clears the ice between frames on a hydroblading exit',()=>{
 const draw=createPerformance(model,{hair:false});
 const boots=model.parts.find(p=>p.name==='Skates');
 const plan=simulate([entry('choreo'),entry('glide',1)],{speed:100});
 const clip=plan.play(plan.rows[0].end);
 assert.equal(clip.formMarks.at(-1).pose,'hydro');
 const vertex=new Vector3();
 while(clip.motion){
  draw(clip);
  let low=Infinity;
  for(let i=0;i<boots.geometry.attributes.position.count;i++){
   boots.getVertexPosition(i,vertex);
   low=Math.min(low,vertex.y*METRES);
  }
  assert.ok(low>0,'shoe below the ice at '+clip.now);
  clip.advance(.125);
 }
});

test('hair band pruning preserves strand positions on a turn, catch, jump and spin',()=>{
 const {bones,draw}=motionRig();
 const broad=new HairPhysics(bones),all=new HairPhysics(bones);
 const mask=2**all.contacts.segments.length-1;
 all.contacts.candidates=()=>mask;
 const run=simulate([entry('three'),entry('catch'),entry('connect',2),entry('A'),entry('flySit')],{speed:100});
 const g=run.play();
 draw(g);broad.reset();all.reset();
 let pruned=0;
 const candidates=broad.contacts.candidates.bind(broad.contacts);
 broad.contacts.candidates=p=>{
  const choice=candidates(p);
  if(choice!==mask)pruned++;
  return choice;
 };
 for(let t=0;t<run.end;t++){
  g.advance(1);draw(g);
  broad.update(1/60);all.update(1/60);
  for(let i=0;i<broad.strands.length;i++){
   const a=broad.strands[i].nodes,b=all.strands[i].nodes;
   for(let j=0;j<a.length;j++)assert.ok(a[j].p.equals(b[j].p),'hair '+i+' node '+j+' at '+t);
  }
 }
 assert.ok(pruned>0);
});
