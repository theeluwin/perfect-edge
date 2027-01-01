import test from 'node:test';
import assert from 'node:assert/strict';
import {entry,simulate} from '../../client/plan.mjs';
import {stream,coachRecord} from '../../client/replay.mjs';
import {motionRig,samePose} from '../support/rig.mjs';

const {draw,at,onIce,rotation,snapshot}=motionRig({snapshotHair:false});

test('a Y or I grip keeps the original two-blade pivot and spreads the lift across the reach',()=>{
 for(const from of ['camel','catch'])for(const to of ['Y','I'])for(const mirror of [false,true]){
  const stages=[{pose:from,turns:3,change:mirror},{pose:to,turns:3,change:true}];
  if(mirror)stages.unshift({pose:'up',turns:3});
  const run=simulate([{...entry('comb'),spin:{stages}},entry('glide',1)]);
  const parts=run.rows[0].spinParts,old=parts.at(-2).foot;
  const {start,poseStart,foot}=parts.at(-1);
  const label=from+' to '+to+' on '+foot;
  assert.equal(foot,mirror?'L':'R',label);
  assert.equal(poseStart-start,to==='Y'?14:26,label);
  const replay=stream(coachRecord(run,label));
  // The grip lands 14 ticks into the 29-tick change of foot.
  draw(run.play(start+14.5));
  onIce(old,1e-6,label);
  onIce(foot,1e-6,label);
  const g=run.play(start+13);
  let prev;
  for(let t=13;t<=27;t++,g.advance(1)){
   const state=draw(g),where=label+' at '+t;
   assert.equal(g.foot,foot,where);
   assert.equal(state.support,t<14.5?old:foot,where);
   onIce(state.support,1e-6,where);
   const toe=at('Toe.'+old).applyQuaternion(rotation('Root').invert());
   if(prev)assert.ok(toe.distanceTo(prev)<.33,where+' | abrupt lift');
   if(t===20)assert.ok(toe.y>.5,where+' | delayed lift');
   if(t===26)assert.ok(toe.y>1.5,where+' | unfinished extension');
   prev=toe;
   const expected=snapshot();
   draw(replay.play(start+t));
   samePose(expected,snapshot(),where+' | seek');
  }
 }
});
