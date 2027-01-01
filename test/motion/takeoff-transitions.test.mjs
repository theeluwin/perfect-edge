import test from 'node:test';
import assert from 'node:assert/strict';
import {Game,PRE} from '../../client/game.mjs';
import {sections} from '../../client/generated/elements.mjs';
import {angleAt,jumpsByCode} from '../../client/physics.mjs';
import {entry,simulate} from '../../client/plan.mjs';
import {coachRecord,stream} from '../../client/replay.mjs';
import {liftTick} from '../../client/spin-flight.mjs';
import {motionRig,samePose} from '../support/rig.mjs';

const {draw,at,onIce,gap,snapshot,rotation}=motionRig({snapshotHair:false});

// Measure the hand relative to the chest, removing only the spin of the
// body. Even a tiny displacement can otherwise look large in a triple.
function relative(name,origin){
 return at(name).sub(at(origin)).applyQuaternion(rotation('Root').invert());
}

test('rapid Tano, Rippon and tucked releases carry through the check without changing angular travel',()=>{
 for(const speed of [30,100])for(const command of [5,7,8,9])for(const hold of [1,5,8,20,39]){
  const g=Object.assign(new Game(),{speed});
  g.act('Jump',5,jumpsByCode.A.seq);
  const a=g.air,prev={};
  g.advance(a.lift);
  for(let i=0;g.air;i++,g.advance(1)){
   draw(g);
   if(i===2||i===2+hold){
    const before=snapshot();
    g.hand(i===2,command);
    draw(g);
    samePose(before,snapshot(),'arm transition at '+i);
   }
   const state=draw(g);
   assert.ok(Math.abs(state.angle-2*Math.PI*angleAt(a.jump,a.close,a.open,i))<1e-8);
   for(const side of ['L','R']){
    const hand=relative('Middle3.'+side,'UpperChest'),prior=prev[side];
    const v=prior&&hand.clone().sub(prior.hand);
    const label=[speed,command,hold,i,side].join(' ');
    if(v)assert.ok(v.length()<.18,label+' | hand speed');
    if(prior?.v)assert.ok(v.distanceTo(prior.v)<.09,label+' | hand reversal');
    if(command===8&&hold>=20&&speed===100&&i===16)assert.ok(hand.y>.47,'held Rippon');
    prev[side]={hand,v};
   }
  }
  assert.equal(g.last.at,a.lift+a.jump.frames);
 }
});

test('a wrist change late in an Euler landing continues through the return to the skating edge',()=>{
 const g=Object.assign(new Game(),{speed:30,foot:'R',back:true,edge:'Outside'});
 g.act('Jump',5,jumpsByCode.Eu.seq);
 g.advance(g.air.lift+8);
 g.hand(true,8);
 g.advance(41);
 const age=g.now-g.last.at;
 assert.ok(age>26&&age<32);
 draw(g);
 const before=snapshot();
 g.hand(false);
 draw(g);
 samePose(before,snapshot(),'release on a checked edge');
 let last=relative('Middle3.R','UpperChest');
 for(let i=0;i<20;i++){
  g.advance(1);draw(g);
  const p=relative('Middle3.R','UpperChest');
  assert.ok(p.distanceTo(last)<.16,'wrist at '+i);
  last=p;
 }
});

test('a toe jump out of a high extension lowers the skate over the full preparation',()=>{
 for(const code of ['T','F','Lz'])for(const pose of ['side','charlotte','camel']){
  const {back,edge,foot,seq}=jumpsByCode[code],free=foot==='L'?'R':'L';
  const g=Object.assign(new Game(),{speed:96,foot,edge,back,started:true});
  g.setPose(pose);g.advance(60);draw(g);
  const before=snapshot();
  g.act('Jump',5,seq);draw(g);
  samePose(before,snapshot(),pose+' to '+code);
  let prior;
  const pick=g.air.lift-6;
  while(g.now<=pick){
   draw(g);onIce(g.now<pick?foot:free);
   const toe=relative('Toe.'+free,'Hips');
   if(prior)assert.ok(toe.distanceTo(prior)<.09,pose+' to '+code+' @'+g.now);
   prior=toe;g.advance(.25);
  }
 }
});

test('a Charlotte lowers the free skate before the flying sit or Axel takes off',()=>{
 for(const to of ['flySit','flyingAttitudeCombo','A']){
  const run=simulate([entry('charlotte'),entry(to),entry('glide',1)]);
  const {start,spinStart}=run.rows[1],g=run.play(start);
  const replay=stream(coachRecord(run,to));
  const lift=to==='A'?start+8+PRE:spinStart+liftTick;
  if(to!=='A')assert.equal(spinStart,start+12);
  let prev;
  for(let t=start;t<=lift;t++,g.advance(1)){
   const state=draw(g),label=to+' '+t;
   assert.equal(state.support,'L',label);
   onIce('L',1e-6,label);
   // Subtract spin rotation so a fast turn does not mask a leg snap.
   const tip=at('Toe.R').applyQuaternion(rotation('Root').invert());
   if(prev)assert.ok(tip.distanceTo(prev)<.33,label+' | abrupt free leg');
   if(t===start)assert.ok(tip.y>1.65,label+' | split');
   if(t===lift){
    if(to==='A')assert.equal(g.air?.lift,lift);
    else assert.ok(g.spin?.flying);
   }
   prev=tip;
   const expected=snapshot();
   draw(replay.play(t));
   samePose(expected,snapshot(),label+' | seek');
  }
 }
});

test('a forward rocker gathers the free skate without switching blades before the Lutz pick',()=>{
 for(const speed of [25,55,100])for(const delay of [0,12,24,32]){
  const g=Object.assign(new Game(),{speed});
  g.act('Turn',sections['Steps'].rocker.entry);
  g.advance(g.motion.duration+delay);
  draw(g);
  const expected=snapshot();
  g.act('Jump',5,jumpsByCode.Lz.seq);
  const pick=g.air.lift-6;
  draw(g);
  samePose(expected,snapshot(),'rocker to Lutz');
  let prev;
  for(;g.now<=pick;g.advance(.25)){
   const state=draw(g),label=speed+' '+delay+' '+g.now;
   const tip=at('Toe.R');
   if(prev)assert.ok(tip.distanceTo(prev)<.08,label+' | abrupt sweep');
   prev=tip;
   if(g.now<pick){
    assert.equal(state.support,'L',label);
    onIce('L',1e-6,label);
    assert.ok(gap('R')>0,label+' | early toe plant');
   }else{
    assert.equal(state.kind,'pick',label);
    onIce('R',1e-6,label);
   }
  }
 }
});
