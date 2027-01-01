import test from 'node:test';
import assert from 'node:assert/strict';
import {Game} from '../../client/game.mjs';
import {edgeCue,edgeSignal} from '../../client/stroking.mjs';
import {edgeCodes,edgeView} from '../../client/steps.mjs';
import {sections} from '../../client/generated/elements.mjs';
import {assemble} from '../../client/rig/assemble.mjs';
import {createCharacter} from '../../client/rig/model.mjs';
import {steelReflections} from '../../client/live-ice.mjs';
import {motionRig} from '../support/rig.mjs';

const {draw,contact}=motionRig({snapshotHair:false});
const model=assemble(createCharacter()),paint=steelReflections(model);
const {position,color}=model.parts.find(p=>p.name==='Runners').geometry.attributes;
const samples={};
for(let i=0;i<position.count;i++){
 const side=position.getX(i)>0?'L':'R';
 if(position.getY(i)<3)samples[side]??=i;
}
const tint=side=>[color.getX(samples[side]),color.getY(samples[side]),color.getZ(samples[side])];
const both={point:{L:[],R:[]}};
function shade(edge){
 paint({foot:'L',edge},both);
 return tint('L');
}
const silver=shade('Flat'),blue=shade('Outside'),red=shade('Inside');
const near=(a,b)=>Math.abs(a-b)<1e-6;

test('rolls blend blue and red on the loaded blade without painting the scored flat silver',()=>{
 for(const code of edgeCodes){
  const g=Object.assign(new Game(),edgeView(code)),foot=g.foot;
  g.act(foot+'K',(foot==='L')===(g.edge==='Outside')?6:4);
  const m=g.motion,inside=m.fromEdge==='Inside';
  const start=inside?red:blue,end=inside?blue:red;
  const frames=[];
  let last;
  for(let i=0;i<=m.duration;i++){
   draw(g);paint(g,{point:contact()});
   const rgb=tint(foot),mix=(rgb[0]-start[0])/(end[0]-start[0]);
   assert.ok(!i||(mix>last&&mix-last<.16),code+' | abrupt tint at '+i);
   assert.ok(rgb.every((v,j)=>near(v,start[j]+(end[j]-start[j])*mix)));
   assert.deepEqual(tint(foot==='L'?'R':'L'),silver);
   if(i===m.duration/2){
    assert.equal(edgeSignal(edgeCue(g)),'');
    assert.ok(near(mix,.5));
   }
   last=mix;frames.push(rgb);
   g.advance(1);
  }
  assert.deepEqual(frames[0],start);
  assert.deepEqual(frames.at(-1),end);
  // Seeks and dropped presentation frames cannot change the colour.
  for(const now of [8,2,5,5,1]){
   paint({motion:m,now},both);
   assert.deepEqual(tint(foot),frames[now]);
  }
 }
});

test('turns and exchanges carry a single tint through contact, including the early cross-roll edge',()=>{
 for(const code of edgeCodes)for(const key of ['stroke','three','bracket','rocker','counter','mohawk','choctaw','chasse','crossRoll','toeStep']){
  const g=Object.assign(new Game(),edgeView(code)),next=g.foot==='L'?'R':'L';
  const spec=sections['Steps'][key];
  if(key==='stroke')g.act(next+'K',(next==='L')===(g.edge==='Outside')?6:4);
  else g.act('Turn',spec.entry,'',spec.switchFoot?next:null);
  const {duration}=g.motion;
  for(let i=0;i<=duration;i++,g.advance(1)){
   draw(g);
   const point=contact();
   paint(g,{point});
   const lit=['L','R'].filter(s=>tint(s).some((v,j)=>!near(v,silver[j])));
   const toe=key==='toeStep'&&i/duration>=.36&&i/duration<=.67;
   assert.equal(lit.length,toe?0:1,code+' '+key+' @'+i);
   if(lit.length)assert.ok(point[lit[0]]);
   if(key==='crossRoll'&&i/duration>=.3)assert.deepEqual(tint(lit[0]),blue);
  }
 }
});

test('a mid-roll tint still respects true flats, loss of contact, disabled feedback and spins',()=>{
 const g=new Game();
 g.act('LK',6);g.advance(5);
 for(const reset of [()=>paint(g,{point:{}}),()=>paint(g,both,false),()=>paint({...g,spin:{}},both),
  ()=>paint({...g,twizzle:{}},both),()=>paint({foot:null},both),()=>paint({foot:'L',edge:'Flat'},both)]){
  paint(g,both);
  assert.notDeepEqual(tint('L'),silver);
  reset();
  for(const side of ['L','R'])assert.deepEqual(tint(side),silver);
 }
});
