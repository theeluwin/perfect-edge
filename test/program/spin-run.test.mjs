import {test} from 'node:test';
import assert from 'node:assert/strict';
import {rowLabel} from '../../client/program-labels.mjs';
import {Game} from '../../client/game.mjs';
import {entry,simulate} from '../../client/plan.mjs';
import {spinPoses,spinTiming} from '../../client/spins.mjs';
import {tap as inputTap} from '../support/input.mjs';
import {spin as rules} from '../../client/generated/balance.mjs';

const recipe=(stages,options={})=>({...entry('comb'),spin:{...options,stages}});
const armFree=g=>{
 assert.equal(g.grip,null);
 assert.equal(g.held.has('KeyS'),false);
 assert.deepEqual(g.arms,{L:'free',R:'free'});
};

test('a custom spin matches direct presses: reverse fly, hopping foot change, acceleration, scratch and exit',()=>{
 const item=recipe([{pose:'camel',turns:2},{pose:'low',turns:3,tight:true,change:true,hop:true},
  {pose:'scratch',turns:3}],{reverse:true,flying:true});
 const run=simulate([item]),row=run.rows[0];
 const g=new Game('match');
 const down=key=>g.input(key,true),up=key=>g.input(key,false);
 const tap=key=>inputTap(g,key);
 const reach=turns=>{
  const from=g.spin.turns;
  while(g.spin&&Math.abs(g.spin.turns-from)<turns)g.advance(1);
  assert.ok(g.spin);
 };
 down('ArrowRight');tap('KeyA');up('ArrowRight');g.advance(12);
 down('ArrowDown');down('ArrowLeft');up('ArrowDown');
 down('KeyG');tap('Space');up('KeyG');up('ArrowLeft');
 reach(2);
 tap('Space');tap('KeyF');down('ArrowDown');tap('KeyA');down('KeyS');up('ArrowDown');
 reach(3);
 up('KeyS');down('ArrowUp');tap('KeyA');up('ArrowUp');g.advance(spinTiming.variation);
 down('ArrowDown');down('ArrowRight');up('ArrowDown');tap('KeyA');up('ArrowRight');
 reach(3);
 tap('ShiftLeft');
 assert.equal(row.issue,'');
 assert.deepEqual(row.cmd,['→+Pose','↓↙←+AK+Jump','Jump','RK','↓+Pose','↓+Arm','Arm Release','↑+Pose','↓↘→+Pose','Turn']);
 assert.deepEqual(row.spinParts.flatMap(p=>p.cmd),row.cmd);
 assert.deepEqual(row.spinParts.map(p=>p.foot),['L','R','R']);
 assert.equal(g.now,row.spinEnd);assert.equal(g.score,row.score);
 assert.equal(g.lastAction.label,row.spinLabel);
 assert.deepEqual(g.spinExit.segments,row.spinSegments);
 assert.deepEqual(g.spinExit,run.play(g.now).spinExit);
 assert.equal(g.stamina,run.play(g.now).stamina);
 assert.equal(g.edge,run.play(g.now).edge);
});

test('the editor preserves a requested flight but labels and scores the performed spin on a slow approach',()=>{
 for(const item of [entry('flySit',4),entry('flying',4),recipe([{pose:'low',turns:3},{pose:'camel',turns:3}],{flying:true})]){
  const run=simulate([item],{speed:rules.minimumFlyingSpeed-1}),row=run.rows[0];
  const flight=simulate([item],{speed:70});
  assert.equal(row.issue,'Low Speed');
  assert.ok(!run.play(row.spinStart).spin.flying);
  assert.equal(row.spinLabel,run.play(row.spinEnd).lastAction.label);
  assert.doesNotMatch(rowLabel(row),/Flying|플라잉/);
  assert.deepEqual(run.items,flight.items);
  assert.ok(flight.play(flight.rows[0].spinStart).spin.flying);
  assert.equal(flight.issues,0);
 }
});

test('each actual pose reaches its requested turn count independently of entry and catch preparation',()=>{
 for(const pose of Object.keys(spinPoses)){
  const run=simulate([recipe([{pose,turns:3}])]);
  const row=run.rows[0],[part]=row.spinParts;
  assert.equal(row.issue,'',pose);
  const at=run.play(part.poseStart),before=run.play(part.end-1);
  assert.equal(at.pose,pose);
  assert.equal(before.pose,pose);
  assert.ok(before.spin.turns-at.spin.turns<3);
  assert.ok(part.turns>=3&&part.turns<3.1);
  assert.equal(row.rotations-at.spin.turns,part.turns);
  assert.equal(part.end,row.spinEnd);
  armFree(run.play(run.end));
 }
});

test('an existing hold supplies preparation and a speed change does not restart a variation',()=>{
 const run=simulate([recipe([{pose:'camel',turns:2},{pose:'layover',turns:2},{pose:'layover',turns:2,tight:true}])]);
 const {spinParts:[a,b,c],spinSegments}=run.rows[0];
 assert.deepEqual(b.cmd,['→↘↓↙←+Pose']);
 assert.deepEqual(c.cmd,['↓+Arm','Arm Release','Turn']);
 assert.equal(b.poseStart,a.end);assert.equal(c.poseStart,b.end);
 assert.ok(c.end-c.poseStart<b.end-b.poseStart);
 assert.deepEqual(spinSegments.map(s=>s.pose),['camel','layover']);
});

test('program time, spin time and fatigue stop a blocked stage and release the arms',()=>{
 const item=recipe([{pose:'biellmann',turns:40},{pose:'up',turns:2}]);
 for(const [options,issue] of [[{limit:62},'Time Up'],[{stamina:4},'Early Spin Exit'],[{},'Spin Time Limit Exceeded']]){
  const run=simulate([item],options),r=run.rows[0];
  assert.equal(r.issue,issue);
  assert.equal(r.spinParts.length,1);
  assert.equal(r.spinParts[0].end,r.spinEnd);
  assert.ok(r.spinParts[0].turns<40);
  assert.ok(r.spinEnd-r.spinStart<=rules.maximumTicks);
  assert.equal(run.play(run.end).score,run.score);
  armFree(run.play(run.end));
 }
 const failed=simulate([item],{speed:1}).rows[0];
 assert.equal(failed.issue,'Low Speed');
 assert.equal(failed.spinStart,undefined);
 const preview=simulate([item],{limit:62,previewSteps:true});
 assert.ok(preview.end>62);
 assert.equal(preview.rows[0].issue,'Spin Time Limit Exceeded');
});

test('a compatible catch flows into the donut before releasing for a new foot',()=>{
 const run=simulate([recipe([{pose:'catch',turns:2},{pose:'donut',turns:2},{pose:'low',turns:2,change:true}])]);
 const [a,b,c]=run.rows[0].spinParts;
 assert.equal(b.poseStart,a.end);
 assert.deepEqual(b.cmd,['←+Pose']);
 assert.deepEqual(c.cmd,['Arm Release','RK','↓+Pose','Turn']);
 assert.equal(run.play(b.poseStart).pose,'donut');
 armFree(run.play(c.poseStart));
});

test('seeking through a grip, a foot change and an exit restores the same live state as frame playback',()=>{
 const spin=recipe([{pose:'up',turns:6,tight:true},{pose:'Y',turns:3},{pose:'low',turns:3,change:true,hop:true},
  {pose:'biellmann',turns:3},{pose:'layover',turns:4}]);
 const run=simulate([entry('gap',8),spin,entry('push',2)]),row=run.rows[1];
 spin.spin.stages[1].pose='I';
 assert.equal(run.items[1].spin.stages[1].pose,'Y');
 const game=run.play(),state=g=>[g.pose,g.foot,g.arms,g.grip,g.spin,g.spinExit,g.events,g.stamina,g.score];
 const points=new Set([run.end,...row.spinParts.flatMap(p=>[p.start,p.poseStart,p.end-1,p.end])]);
 while(game.now<run.end){
  game.advance(1);
  if(points.has(game.now))assert.deepEqual(state(run.play(game.now)),state(game));
 }
 assert.equal(game.score,run.score);
 assert.equal(game.stamina,run.stamina);
 assert.deepEqual(game.spinExit.segments,row.spinSegments);
});
