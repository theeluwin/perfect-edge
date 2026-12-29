import assert from 'node:assert/strict';
import test from 'node:test';
import {Color,Raycaster,Vector3} from 'three';
import {createCharacter} from '../../client/rig/model.mjs';
import {assemble} from '../../client/rig/assemble.mjs';
import {updateSkirt} from '../../client/rig/skirt.mjs';
import {defaultLook,swatches} from '../../client/appearance.mjs';
import {orbit} from '../../client/orbit.mjs';
import {fittingRoom} from '../../client/wardrobe.mjs';
import {applyPose} from '../../client/rig/poses.mjs';
import {createPerformance} from '../../client/performance.mjs';
import {simulate,entry} from '../../client/plan.mjs';
import {sit} from '../../client/seated.mjs';
import {Game} from '../../client/game.mjs';

const skater=options=>assemble(createCharacter({look:{...defaultLook,...options}}));
const part=(model,name)=>model.parts.find(m=>m.name===name);
const positions=(model,name)=>part(model,name).geometry.attributes.position;
const colors=(model,name)=>part(model,name).geometry.attributes.color.array;
const dressed=skater({top:'skating',bottom:'skirt'});
const draw=createPerformance(dressed,{hair:false});
const garment=part(dressed,'Skirt');
const fabric=positions(dressed,'Skirt');

test('the skirt overlays fitted legs and costume changes preserve every joint and blade',()=>{
 const classic=skater(),leggings=skater({bottom:'leggings',top:'skating'});
 assert.equal(part(classic,'Skirt'),undefined);
 assert.equal(part(leggings,'Skirt'),undefined);
 assert.deepEqual(positions(leggings,'Trousers').array,positions(dressed,'Trousers').array);
 assert.notDeepEqual(positions(classic,'Trousers').array,positions(leggings,'Trousers').array);
 assert.notDeepEqual(positions(classic,'Shirt').array,positions(dressed,'Shirt').array);
 assert.deepEqual(classic.names,dressed.names);
 for(const name of classic.names)assert.deepEqual(classic.bones[name].position,dressed.bones[name].position);
 assert.deepEqual(positions(classic,'Runners').array,positions(dressed,'Runners').array);
});

test('boot colours and removable bands are independent of the steel and the other accessories',()=>{
 const classic=skater(),white=skater({bootColor:'#fffcf5'}),bare=skater({bracelet:false,legBand:false});
 assert.notDeepEqual(colors(classic,'Skates'),colors(white,'Skates'));
 assert.deepEqual(positions(classic,'Skates').array,positions(white,'Skates').array);
 assert.deepEqual(positions(bare,'Skates').array,positions(classic,'Skates').array);
 assert.deepEqual(colors(bare,'Skates'),colors(classic,'Skates'));
 assert.ok(positions(bare,'Trousers').count<positions(classic,'Trousers').count);
 assert.ok(positions(bare,'Shirt').count<positions(classic,'Shirt').count);
 for(const name of ['Runners','Twintails','SkinSurface']){
  assert.deepEqual(colors(classic,name),colors(white,name));
  assert.deepEqual(colors(classic,name),colors(bare,name));
 }
});

test('the left trouser stripe and fitted anklet follow the shin above the boot',()=>{
 for(const bottom of ['pants','leggings','skirt']){
  const build=legBand=>createCharacter({look:{...defaultLook,bottom,legBand}});
  const model=build(true),plain=build(false),left='Trousers • leg.L';
  for(const name of ['Trousers • leg.R','Skate.L','Skate.R']){
   assert.deepEqual(positions(model,name).array,positions(plain,name).array);
   assert.deepEqual(colors(model,name),colors(plain,name));
  }
  const leg=part(model,left),first=positions(plain,left).count,last=positions(model,left).count;
  assert.ok(first<last);
  for(const pose of ['salute','camel','biellmann']){
   applyPose(model.bones,pose);
   model.root.updateMatrixWorld(true);
   const foot=model.bones['Foot.L'].getWorldPosition(new Vector3());
   const axis=model.bones['Shin.L'].getWorldPosition(new Vector3()).sub(foot).normalize();
   for(let i=first;i<last;i++){
    const v=leg.getVertexPosition(i,new Vector3()).sub(foot);
    const h=v.dot(axis),r=v.addScaledVector(axis,-h).length();
    if(bottom==='pants')assert.ok(h>27&&h<38&&r>31&&r<34);
    else assert.ok(h>62&&h<75&&r>17&&r<23);
   }
  }
 }
});

test('every boot has a matching darker sole and contrasting laces',()=>{
 const light=c=>.2126*c.r+.7152*c.g+.0722*c.b;
 for(const bootColor of swatches.bootColor){
  const boot=new Color(bootColor),model=skater({bootColor,legBand:false});
  const {color}=part(model,'Skates').geometry.attributes;
  const shades=new Set(Array.from({length:color.count},(_,i)=>new Color().fromBufferAttribute(color,i).getHex()));
  assert.ok(shades.delete(boot.getHex()));
  assert.ok(shades.delete(boot.clone().multiplyScalar(.72).getHex()));
  assert.equal(shades.size,1);
  const lace=new Color([...shades][0]);
  const ratio=(light(lace)+.05)/(light(boot)+.05);
  assert.ok(Math.abs(Math.max(ratio,1/ratio)-2.4)<.03,bootColor);
  assert.equal(ratio>1,light(boot)<.2);
 }
});

test('the four-point accent stays on the left chest even in a backbend',()=>{
 const model=createCharacter({look:{...defaultLook,top:'skating',accentColor:'#38ae98'}});
 const star=part(model,'Shirt • star'),body=part(model,'Shirt • skating');
 const {position,color}=star.geometry.attributes;
 const {s,c}=orbit(fittingRoom().yaw);
 for(let i=0;i<position.count;i++){
  assert.equal(new Color().fromBufferAttribute(color,i).getHex(),0x38ae98);
  // Even the inner point must clear the centre line in the angled preview.
  const x=position.getX(i),y=position.getY(i),z=position.getZ(i);
  assert.ok(x>0&&x<65&&y>830&&y<880);
  assert.ok(x*s+z*c>0);
 }
 const ray=new Raycaster(),sample=new Vector3();
 for(const pose of ['spin','bauerback','yuna','yboth']){
  applyPose(model.bones,pose);
  model.root.updateMatrixWorld(true);
  body.computeBoundingSphere();
  ray.ray.direction.set(0,0,-1).transformDirection(model.bones.UpperChest.matrixWorld);
  // Sample inside the triangles too, where a flat decal could cross the bent shirt.
  const index=star.geometry.index.array;
  for(let i=0;i<index.length;i+=3){
   const center=ray.ray.origin.set(0,0,0);
   for(let k=0;k<3;k++)center.add(star.getVertexPosition(index[i+k],sample));
   center.divideScalar(3);
   const hit=ray.intersectObject(body,false)[0];
   assert.ok(hit&&hit.distance<3,pose);
  }
 }
});

test('the hem rises smoothly with spin speed in either direction, keeping the waist attached',()=>{
 const model=skater({bottom:'skirt'}),p=positions(model,'Skirt');
 const average=speed=>{
  updateSkirt(model,speed);
  let height=0;
  for(let i=0;i<p.count;i++)height+=p.getY(i);
  return height/p.count;
 };
 const still=average(0),waist=p.getY(0);
 const slow=average(2),fast=average(5);
 assert.ok(still<slow&&slow<fast);
 assert.equal(average(-5),fast);
 assert.equal(average(0),still);
 assert.equal(p.getY(0),waist);
});

// Check the thigh envelope in the same world space as the skinned fabric.
function clearance(){
 const b=dressed.bones,vertex=new Vector3();
 let gap=Infinity;
 for(const side of ['L','R']){
  const hip=b['Thigh.'+side].getWorldPosition(new Vector3());
  const leg=b['Shin.'+side].getWorldPosition(new Vector3()).sub(hip);
  const length=leg.length();
  leg.normalize();
  for(let i=0;i<fabric.count;i++){
   garment.getVertexPosition(i,vertex).sub(hip);
   const along=Math.max(0,vertex.dot(leg));
   const radius=40.4-(40.4-29)*along/length;
   gap=Math.min(gap,vertex.addScaledVector(leg,-along).length()-radius);
  }
 }
 return gap;
}

test('both sides of a spiral, sit entry, Biellmann and seated score reveal clear the fitted thighs',()=>{
 for(const pose of ['camel','low','biellmann','hydro'])for(const foot of ['L','R']){
  draw(Object.assign(new Game(),{pose,foot,speed:82,now:100}));
  assert.ok(clearance()>0,pose+' '+foot);
 }
 sit(dressed,2);
 assert.ok(clearance()>0);
});

test('spin, split and jumping panels remain finite and replay seeks recover their exact shape',()=>{
 for(const key of ['pancake','Y','A','charlotte']){
  const plan=simulate([entry(key,3),entry('connect',3)],{speed:100});
  const g=plan.play(),saved=[];
  for(let t=0;t<plan.end;t+=7){
   draw(g);
   assert.ok(fabric.array.every(Number.isFinite));
   if(t%49===0)saved.push([t,fabric.array.slice()]);
   g.advance(7);
  }
  for(const [t,expected] of saved.reverse()){
   draw(plan.play(t));
   assert.deepEqual(fabric.array,expected,key+' '+t);
  }
 }
});
