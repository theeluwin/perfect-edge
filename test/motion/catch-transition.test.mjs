import test from 'node:test';
import assert from 'node:assert/strict';
import {entry,simulate} from '../../client/plan.mjs';
import {motionRig,samePose} from '../support/rig.mjs';

const {draw,at,rotation,snapshot}=motionRig({snapshotHair:false});

function followCatch(start,grip,measure){
 const plan=simulate([entry(start),entry(grip),entry('glide',1)],{speed:100});
 const t=plan.rows[1].start,g=plan.play(t+8);
 const frames=[];
 let previous;
 for(let i=8;i<=25;i++,g.advance(1)){
  draw(g);
  const label=start+' → '+grip+' @'+g.now;
  previous=measure(previous,label);
  if(i===12||i===16)frames.push([g.now,snapshot()]);
 }
 assert.equal(g.pose,grip);
 for(const [tick,pose] of frames.reverse()){
  draw(plan.play(tick));
  samePose(pose,snapshot(),start+' → '+grip+' seek @'+tick);
 }
}

test('a rising spiral retains a single spin exit rotation when the skate is caught',()=>{
 for(const spin of ['flyComb','comb'])for(const grip of ['Y','catch']){
  followCatch(spin,grip,(previous,label)=>{
   const yaw=rotation('Root'),foot=at('Foot.L');
   if(previous){
    assert.ok(yaw.angleTo(previous.yaw)<.25,label+' | exit yaw');
    assert.ok(foot.distanceTo(previous.foot)<.25,label+' | free skate');
   }
   return {yaw,foot};
  });
 }
});

test('reaching around the rising boot keeps one shoulder arc on either support foot',()=>{
 for(const start of ['choreo','upright','scratch']){
  followCatch(start,'catch',(previous,label)=>{
   const arm=rotation('UpperArm.R'),hand=at('Hand.R');
   if(previous){
    assert.ok(arm.angleTo(previous.arm)<.5,label+' | shoulder');
    assert.ok(hand.distanceTo(previous.hand)<.16,label+' | wrist');
   }
   return {arm,hand};
  });
 }
});

test('a slow spiral releases its grip continuously into the moving glide',()=>{
 const plan=simulate([entry('steps'),entry('catch'),entry('glide',1)],{speed:15});
 const g=plan.play(plan.rows[1].start);
 while(g.now<plan.rows[1].end&&!g.shortage)g.advance(1);
 assert.equal(g.shortage?.reason,'speed');
 assert.equal(g.formMarks.at(-1).pose,'catch');
 let hand,arm;
 for(let i=0;i<=96;i++,g.advance(.25)){
  draw(g);
  const next=at('Hand.R'),shoulder=rotation('UpperArm.R');
  if(hand){
   assert.ok(next.distanceTo(hand)<.035,'wrist at '+g.now);
   assert.ok(shoulder.angleTo(arm)<.09,'shoulder at '+g.now);
  }
  hand=next;arm=shoulder;
 }
});

test('an intentional transfer out of a held grip keeps the arm on its short path',()=>{
 const plan=simulate([entry('catch'),entry('glide',1)],{speed:100});
 const g=plan.play(plan.rows[1].start);
 let previous;
 for(let i=0;i<=44;i++,g.advance(.25)){
  draw(g);
  const wrist=at('Hand.R');
  if(previous)assert.ok(wrist.distanceTo(previous)<.08,'wrist at '+g.now);
  previous=wrist;
 }
});
