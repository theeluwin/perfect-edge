import test from 'node:test';
import assert from 'node:assert/strict';
import {cleanLook,defaultLook,styles,swatches,SkaterPresets} from '../../client/appearance.mjs';
import {fittingRoom} from '../../client/wardrobe.mjs';
import {Game} from '../../client/game.mjs';
import {Stage} from '../../client/stage.mjs';
import {SoftwareRenderer} from '../../client/rig/software.mjs';
import {LiveIce} from '../../client/live-ice.mjs';
import {Scene} from 'three';
import {createCharacter} from '../../client/rig/model.mjs';

test('reduced motion plays a single requested spin without advancing the title',()=>{
 const title=Object.assign(new Game(),{title:true,now:173});
 const room=fittingRoom({matches:true});
 assert.equal(room.advanceSpin(100),false);
 room.selectPose('spin');
 const start=room.frame(title).spin.turns;
 assert.equal(room.advanceSpin(250),true);
 assert.equal(room.frame(title).spin.turns,start+.25);
 assert.equal(room.advanceSpin(800),true);
 assert.equal(room.frame(title).spin.turns,start+1);
 assert.equal(room.advanceSpin(100),false);
 room.selectPose('spin');
 assert.equal(room.advanceSpin(500),true);
 assert.equal(room.frame(title).spin.turns,start+1.5);
 room.selectPose('spiral');
 assert.equal(room.advanceSpin(10),false);
 assert.equal(room.frame(title),title);
 assert.equal(title.now,173);
});

test('a local appearance round-trips independently of gameplay and invalid options fall back per field',()=>{
 assert.deepEqual(cleanLook(null),defaultLook);
 for(const [k,values] of Object.entries(swatches)){
  assert.equal(new Set(values).size,8);
  for(const v of values)assert.equal(cleanLook({[k]:v})[k],v);
 }
 const saved={...defaultLook,legBand:false,bracelet:false,bottom:'skirt',hair:'pony'};
 assert.deepEqual(cleanLook(JSON.parse(JSON.stringify(saved))),saved);
 assert.deepEqual(cleanLook({...saved,hair:'__proto__',topColor:'url(unknown)',bottom:[],score:99,legBand:0}),
  {...saved,hair:'twins',topColor:defaultLook.topColor,bottom:'pants',legBand:true});
});
test('a legacy look becomes the first skater with dye choices preserved by palette position',()=>{
 const skaters=new SkaterPresets({hair:'pony',top:'skating',topColor:'#bb3e55',bootColor:'#38ae98',
  skirtColor:'#ee759c',accentColor:'#ffbf47',legBand:false});
 assert.equal(skaters.active,0);
 assert.deepEqual(skaters.look,{...defaultLook,hair:'pony',top:'skating',topColor:'#ff4967',
  bootColor:'#23bd9c',skirtColor:'#ffb4d8',accentColor:'#ffcb60',legBand:false});
 skaters.active=1;
 assert.equal(skaters.look.top,'skating');
 assert.equal(skaters.look.emblem,'snowflake');
 assert.equal(skaters.look.legBand,true);
});

test('old sleeveless outfits keep their cut and embroidery with the new palette',()=>{
 const legacy={top:'sleeveless',hair:'pony',topColor:'#7aad91',bottomColor:'#f3d870',
  tieColor:'#7784e9',accentColor:'#ff615b',bootColor:'#ffa3c5',emblem:'moon'};
 const skaters=new SkaterPresets({active:1,slots:[legacy,legacy]});
 assert.deepEqual(Object.keys(styles.top),['shirt','skating','sleeveless','royal']);
 assert.equal(skaters.active,1);
 assert.deepEqual(skaters.slots[0],{...defaultLook,top:'sleeveless',hair:'pony',topColor:'#23bd9c',
  bottomColor:'#ffcb60',accentColor:'#ff4967',bootColor:'#ffb4d8',emblem:'moon'});
 assert.equal(skaters.look.emblem,'moon');
 assert.equal(skaters.look.top,'sleeveless');
 assert.ok(!('tieColor' in skaters.look));
});

test('both embellished tops survive preset saves and dye changes reuse the rig',()=>{
 const slots=['sleeveless','royal'].map(top=>({...defaultLook,top,emblem:'moon'}));
 const saved=new SkaterPresets(JSON.parse(JSON.stringify({slots})));
 assert.deepEqual(saved.slots,slots);
 const stage=Object.assign(Object.create(Stage.prototype),{scene:new Scene(),center:{value:0},ice:new LiveIce()});
 for(const look of saved.slots){
  stage.setLook(look);
  const model=stage.model;
  const cloth=model.parts.find(p=>p.name==='Shirt').geometry.attributes.color;
  for(const dye of [{topColor:'#202846'},{accentColor:'#ff4967'}]){
   const before=cloth.array.slice();
   stage.setLook({...stage.look,...dye});
   assert.equal(stage.model,model);
   assert.ok(cloth.array.some((v,i)=>before[i]!==v));
  }
 }
 stage.removeModel();
});

test('each skater edits, saves and resets independently, including hair and skin',()=>{
 const saved=new SkaterPresets();
 const draft=new SkaterPresets(saved);
 const first={...draft.look,hair:'bob',hairColor:'#734336',skinColor:'#4e3028',top:'skating',emblem:'heart',bracelet:false};
 draft.look=first;
 draft.active=1;
 assert.deepEqual(draft.look,saved.slots[1]);
 const second={...draft.look,hair:'pony',hairColor:'#272338',skinColor:'#ffe5d2',accentColor:'#ffb4d8',emblem:'none'};
 draft.look=second;
 assert.deepEqual(saved,new SkaterPresets());
 const restored=new SkaterPresets(JSON.parse(JSON.stringify(draft)));
 assert.deepEqual(restored,draft);
 assert.equal(restored.active,1);
 assert.deepEqual(restored.look,second);
 restored.active=0;
 assert.deepEqual(restored.look,first);
 restored.reset();
 assert.deepEqual(restored.look,defaultLook);
 assert.deepEqual(restored.slots[1],second);
 const damaged=new SkaterPresets({active:-1,slots:[null,{top:'bad',emblem:'toString'}]});
 assert.deepEqual(damaged,saved);
});

test('ponytail and twin-tail ribbons use the accessory dye even when all bands are disabled',()=>{
 for(const hair of ['pony','twins']){
  const accentColor='#23bd9c';
  const model=createCharacter({look:{hair,accentColor,tieColor:'#202846',legBand:false,bracelet:false,emblem:'none'}});
  const ties=model.parts.filter(p=>p.name.startsWith('Hair.Ribbon'));
  assert.equal(ties.length,hair==='pony'?1:2);
  for(const tie of ties)assert.equal(tie.material.color.getHexString(),accentColor.slice(1));
 }
});

test('switching an emblem rebuilds the mesh, changing its color reuses it',()=>{
 const stage=Object.assign(Object.create(Stage.prototype),{scene:new Scene(),center:{value:0},ice:new LiveIce(),
  renderer:Object.create(SoftwareRenderer.prototype)});
 for(const emblem of Object.keys(styles.emblem)){
  const old=stage.model;
  stage.setLook({...defaultLook,top:'skating',emblem});
  assert.notEqual(stage.model,old);
  const current=stage.model;
  stage.setLook({...stage.look,accentColor:'#ff4967'});
  assert.equal(stage.model,current);
 }
 stage.dispose();
});

test('switching a skater releases the old meshes and invalidates CPU renderer state for all preview poses',()=>{
 const stage=Object.assign(Object.create(Stage.prototype),{scene:new Scene(),center:{value:0},ice:new LiveIce(),
  renderer:Object.create(SoftwareRenderer.prototype)});
 const preview=fittingRoom(),title=Object.assign(new Game(),{title:true,pose:'camel',poseFrom:'camel',now:142});
 const before=JSON.stringify(title);
 let disposed=0;
 for(const hair of Object.keys(styles.hair)){
  const old=stage.model;
  const count=disposed+(old?.parts.length??0);
  for(const p of old?.parts??[])p.geometry.addEventListener('dispose',()=>disposed++);
  stage.renderer.layers=[old];
  stage.setLook({...defaultLook,hair,bottom:'skirt',top:'skating'});
  assert.equal(disposed,count);
  assert.equal(stage.renderer.layers,null);
  assert.deepEqual(stage.scene.children,[stage.model.root]);
  for(const pose of ['still','spiral','spin','still']){
   preview.pose=pose;
   const frame=preview.frame(title);
   assert.equal(frame===title,pose==='spiral');
   const state=stage.sample(frame);
   assert.equal(state.spin>0,pose==='spin');
   for(const part of stage.model.parts)assert.ok(part.geometry.attributes.position.array.every(Number.isFinite));
   for(const [w,h] of [[390,363],[320,244],[960,800],[308,370]]){
    const {scale,x,y}=preview.framing(w,h);
    assert.ok(scale>0&&x>0&&x<w&&y>0&&y<h);
   }
  }
 }
 assert.equal(JSON.stringify(title),before);
 stage.dispose();
});
