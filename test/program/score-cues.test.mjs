import test from 'node:test';
import assert from 'node:assert/strict';
import {entry,simulate} from '../../client/plan.mjs';
import {scoreCues} from '../../client/score-cues.mjs';
import {musicLimit} from '../../client/catalog.mjs';
import {showcases} from '../../client/showcase.mjs';
import {recovery} from '../../client/generated/balance.mjs';

const trace=(items,options)=>simulate(items,{...options,collectCues:true});

test('jump setup, grouped direction rolls and arm timing follow the actual flight',()=>{
 const plan=trace([{...entry('T',2),variant:'tanoL'},entry('A',1,true)]);
 const [toe,axel]=plan.rows;
 assert.ok(axel.link);
 assert.deepEqual(scoreCues(plan),[
  {at:0,cmd:'Turn',row:0},
  {at:20,cmd:'→+RK',row:0},
  {at:47,cmd:'↓↘→+Jump',row:0},
  {at:toe.lift+toe.close,cmd:'↖+Arm Hold',row:0},
  {at:toe.lift+toe.open,cmd:'Arm Release',row:0},
  {at:axel.start,cmd:'↓+Turn+LK',row:1},
  {at:axel.start+23,cmd:'↓↘→+Jump',row:1}
 ]);
});

test('a reverse flying spin keeps simultaneous transitions in execution order',()=>{
 const item={...entry('comb'),spin:{reverse:true,flying:true,stages:[
  {pose:'camel',turns:2},{pose:'low',turns:3,tight:true,hop:true,change:true},{pose:'scratch',turns:3}
 ]}};
 const plan=trace([item]),[row]=plan.rows,cues=scoreCues(plan);
 assert.deepEqual(cues.map(c=>c.cmd.replace(/ Hold$/,'')),row.cmd);
 assert.deepEqual(cues.filter(c=>c.at===row.spinParts[1].start).map(c=>c.cmd),
  ['Jump','RK','↓+Pose','↓+Arm Hold']);
 assert.equal(cues[1].cmd,'↓↙←+AK+Jump');
 assert.equal(cues.at(-1).at,row.spinEnd);
});

test('linked passages share a live Pose hold, resting gaps remain empty and the music cuts off later rows',()=>{
 const items=[entry('gap',1),entry('gap',2),{...entry('gap',1),smooth:false},entry('push',4),entry('Lo',2)];
 assert.deepEqual(scoreCues(trace(items,{limit:270})),[
  {at:0,cmd:'Pose Hold',row:0},{at:180,cmd:'Pose Release',row:1},
  {at:240,cmd:'RK',row:3},{at:259,cmd:'LK',row:3}
 ]);
 const long=scoreCues(trace([entry('gap',30)]));
 for(let i=0;i<long.length;i+=2){
  assert.equal(long[i].cmd,'Pose Hold');
  assert.equal(long[i+1].cmd,'Pose Release');
  assert.ok(long[i+1].at-long[i].at<=recovery.choreography.durationTicks);
 }
});

test('reading, replaying and seeking a score never affect the original simulation',()=>{
 const items=[entry('twizzle'),entry('steps',4),entry('connect',2),entry('choreo',6)];
 const plan=trace(items),plain=simulate(items),cues=scoreCues(plan);
 assert.deepEqual(plan.rows.map(({inputs,...r})=>r),plain.rows);
 assert.deepEqual(cues.filter(c=>c.row===0).map(c=>c.cmd),['↓↘→+Turn Hold','Turn Release']);
 assert.ok(cues.some(c=>c.row===1&&c.cmd.includes('Turn')));
 assert.ok(cues.some(c=>c.row===2&&c.cmd.endsWith('K')));
 assert.ok(cues.some(c=>c.row===3&&c.cmd.endsWith('Pose')));
 for(const at of [plan.end,30,0,plan.end])assert.deepEqual(plan.play(at).log,plain.play(at).log);
 assert.deepEqual(scoreCues(plan),cues);
});

test('every sample score is ordered and bounded by each original row',()=>{
 for(const [id,items] of Object.entries(showcases)){
  const plan=trace(items,{format:id.slice(0,2),limit:musicLimit(id,id.slice(0,2))});
  let prev=0;
  for(const {at,cmd,row} of scoreCues(plan)){
   const {start,end}=plan.rows[row];
   assert.ok(at>=prev&&at>=start&&at<=end&&at<=plan.limit,id+' '+row);
   assert.doesNotMatch(cmd,/undefined|null|·/);
   prev=at;
  }
  assert.ok(prev>0,id);
 }
});
