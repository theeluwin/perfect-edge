import test from 'node:test';
import assert from 'node:assert/strict';
import { Game } from '../../client/game.mjs';
import { entry, simulate } from '../../client/plan.mjs';
import { applyPose, poseInfo } from '../../client/rig/poses.mjs';
import { drills, demonstration } from '../../client/training.mjs';
import { showcases } from '../../client/showcase.mjs';
import { Vector3 } from 'three';
import { armClearance } from '../support/clearance.mjs';
import { motionRig } from '../support/rig.mjs';

// Probe the same landmarks as the full motion sweep.
const {draw, bones, at} = motionRig({snapshotHair:false});
const sides = ['L','R'];
const point = (name,y=0,z=0) => new Vector3(0,y,z).applyMatrix4(bones[name].matrixWorld);
function distance(p,a,b) {
  const d=b.clone().sub(a), v=p.clone().sub(a);
  const u=Math.max(0,Math.min(1,v.dot(d)/d.lengthSq()));
  return v.addScaledVector(d,-u).length();
}
const measure=armClearance(bones);
function checkArms(g,label) {
  draw(g);
  const {gap,side,part,probe}=measure();
  assert.ok(gap>0,label+' @'+g.now+' '+side+' probe '+probe+' vs '+part);
}

test('held Pose and folded gestures clear a rising free knee on either side',()=>{
  for (const foot of sides) {
    const g=Object.assign(new Game('match'),{foot,speed:95});
    g.input('KeyA',true);
    for (let i=0;i<320;i++,g.advance(1)) checkArms(g,'held '+foot);
    const plan=simulate([{...entry('gap',2.3),phrase:'extend',gesture:'embrace',lead:foot},entry('push',2)]);
    const clip=plan.play();
    for (let i=0;i<136;i++,clip.advance(1)) checkArms(clip,'embrace '+foot);
  }
});

test('tucking in a deep spin keeps the elbows beside the knees',()=>{
  for (const pose of ['low','pancake','sitbehind','broken']) for (const foot of sides) {
    const g=Object.assign(new Game(),{pose,foot,speed:82});
    g.startSpin(foot==='L'?1:-1);
    g.advance(45);
    g.hand(true,2);
    assert.equal(g.arms.L,'tuck');
    for (let i=0;i<30;i++,g.advance(1)) checkArms(g,pose);
  }
});

test('both open and tucked arms clear the folding knee during a sit foot change',()=>{
  for (const foot of sides) for (const tuck of [false,true]) {
    const g=Object.assign(new Game(),{pose:'low',foot,speed:82});
    g.startSpin(foot==='L'?1:-1);
    g.advance(30);
    if (tuck) g.hand(true,2);
    g.advance(25);
    g.act(foot==='L'?'RK':'LK');
    for (let i=0;i<=30;i++,g.advance(1)) checkArms(g,'sit exchange '+foot);
  }
});

test('high grips and overhead arms clear the head throughout a demonstration',()=>{
  const high=new Set(['Y','I','biellmann','hair','charlotte','catch','donut']);
  const covered=new Set();
  for (const drill of drills) {
    if (!high.has(drill.pose) && drill.variant!=='rippon') continue;
    covered.add(drill.pose);
    const g=demonstration(drill);
    for (let i=0;i<g.demoEnd;i+=2,g.advance(2)) checkArms(g,drill.name);
  }
  for (const pose of high) assert.ok(covered.has(pose),pose);
});

test('clearing the skull keeps both hands on the raised boot or blade',()=>{
  const holds = Object.entries(poseInfo).filter(([,row])=>
    row.gripL?.[0][0]==='bladeR' && row.gripR?.[0][0]==='bladeR');
  assert.ok(holds.length);
  for (const [pose] of holds) {
    applyPose(bones,pose);
    const ankle=point('Foot.R'), blade=point('Foot.R',-65,0);
    for (const side of sides) {
      const palm=point('Middle1.'+side);
      assert.ok(distance(palm,ankle,blade)<50,pose+' '+side);
    }
  }
});

test('a cross catch reaches around the ribs and releases without a one-frame wrist reversal',()=>{
  const plan=simulate(showcases.SP04);
  const release=plan.rows.find(r=>r.item.k==='catch').end;
  const g=plan.play(release-4);
  let wrist,velocity;
  for (let i=0;i<38;i++,g.advance(1)) {
    checkArms(g,'catch exit');
    const next=at('Hand.R'), delta=wrist && next.clone().sub(wrist);
    if (velocity) assert.ok(delta.distanceTo(velocity)<.06,'wrist acceleration @'+g.now);
    wrist=next;
    velocity=delta;
  }
  const spin=plan.rows.find(r=>r.item.k==='flying');
  const clip=plan.play(spin.start);
  for (let i=spin.start;i<spin.end;i++,clip.advance(1)) checkArms(clip,'flying camel');
});

test('hands clear the folding leg when a spin slows a backflip below takeoff speed',()=>{
 for(const k of ['upright','camel','lay','flying','scratch','layoverCombo']){
  const p=simulate([entry(k),entry('backflip')],{speed:100});
  const g=p.play(p.rows[1].start);
  assert.equal(g.motion?.kind,'abortFlip',k);
  while(g.motion){checkArms(g,k);g.advance(.5)}
 }
});

test('a releasing catch clears the incoming knee and a depleted pancake unfolds on either side',()=>{
 for(const [first,next,stamina] of [
  ['catch','glide',100],['catch','choctaw',100],['pancake','glide',10],['T','pancake',10]
 ]){
  const plan=simulate([entry(first),entry(next),entry('glide',1)],{speed:100,stamina});
  const row=plan.rows.find(r=>r.item.k===(stamina===100?'catch':'pancake'));
  if(stamina<100)assert.equal(row.issue,'Early Spin Exit');
  const clip=plan.play(row.end-45);
  const end=row.end+24;
  while(clip.now<end){
   checkArms(clip,first+' → '+next);
   clip.advance(.25);
  }
 }
});

test('custom spin transitions clear the released skate, knee and head on either axis',()=>{
 for(const [k,a,b] of [
  ['sit','broken','pancake'],['comb','catch','low'],['comb','donut','side'],
  ['comb','yuna','pancake'],['comb','layover','pancake'],['comb','layover','sitbehind']
 ])for(const reverse of [false,true]){
  const spin={reverse,stages:[a,b].map(pose=>({pose,turns:3}))};
  const plan=simulate([{...entry(k),spin},entry('glide',1)],{speed:100});
  const row=plan.rows[0];
  assert.equal(row.issue,'');
  const clip=plan.play(row.spinParts[1].start-1);
  while(clip.now<row.spinEnd){
   checkArms(clip,a+' → '+b);
   clip.advance(.25);
  }
 }
});
