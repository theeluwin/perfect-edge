import test from 'node:test';
import assert from 'node:assert/strict';
import {durationValue,entry,groups,minDuration,maxDuration,simulate} from '../../client/plan.mjs';
import {readProgram,writeProgram,readReplay,writeReplay} from '../../client/exchange.mjs';
import {readSnapshot} from '../../client/draft.mjs';
import {stream} from '../../client/replay.mjs';
import {contentFixture} from '../support/content.mjs';

test('every timed element accepts tenths, while counts and automatic StSq remain discrete',()=>{
 for(const k of ['gap',...Object.values(groups).flat()]){
  if(!maxDuration(k)||k==='push')continue;
  for(let i=minDuration(k)*10;i<=maxDuration(k)*10;i++){
   assert.equal(durationValue(k,i/10),i/10,k);
   assert.equal(entry(k,i/10).n,i/10,k);
  }
 }
 assert.equal(minDuration('steps'),4);
 assert.equal(minDuration('choreo'),6);
 assert.equal(entry('steps',0).n,0);
 assert.equal(entry('steps',.1).n,4);
 assert.equal(entry('choreo',4.9).n,6);
 assert.equal(entry('comb',4.16).n,4.2);
 assert.equal(entry('push',1.6).n,2);
 assert.equal(entry('T',2.4).n,2);
 assert.equal(entry('Eu',2).n,1);
});

test('tenths schedule exactly six ticks without rounding takeoffs or generated sub-moves',()=>{
 const run=(k,n)=>simulate([entry(k,n)],{speed:100,stamina:100}).rows[0];
 for(const k of ['glide','rest','gap','connect','sit','comb','spiral','bauer','steps','choreo']){
  const seconds=Math.max(2,minDuration(k));
  const base=run(k,seconds),longer=run(k,seconds+.1);
  assert.equal(longer.end-base.end,6,k);
  if(longer.spinStart!=null)assert.equal(longer.spinEnd-longer.spinStart,seconds*60+6,k);
 }
 for(const [k,seconds,field] of [['steps',4.1,'steps'],['choreo',6.1,'moves']]){
  const initial=simulate([entry('rest',1),entry(k,seconds)]);
  const row=initial.rows[1],parts=row.parts.map(p=>p.spec);
  assert.equal(row.end-row.start,Math.round(seconds*60));
  const edited=simulate([entry('rest',1),{...entry(k),[field]:parts}]);
  assert.deepEqual(edited.rows[1].parts,row.parts);
  assert.equal(edited.end,initial.end);
 }
});

test('draft, editable YAML and replay retain the same durations and exact recipe frames',()=>{
 const items=[entry('glide',2.3),entry('sit',4.1),entry('connect',3.6),entry('steps',6.8),
  entry('choreo',9.9),entry('spiral',1.5),entry('rest',3.1),
  {...entry('steps'),steps:[{k:'three',glide:19,entry:''}]},
  {...entry('choreo'),moves:[{k:'spiral',hold:73,join:'flow',side:''},{k:'eagle',hold:89,join:'stroke',side:'R'}]}];
 const parsed=readProgram(writeProgram({format:'SP',items}));
 assert.deepEqual(readSnapshot(parsed).items,items);
 assert.deepEqual(parsed.items,items);
 const replay=readReplay(writeReplay(readReplay(writeProgram(parsed))));
 assert.deepEqual(replay.items,items);
 const run=simulate(items);
 assert.equal(replay.end,run.end);
 assert.deepEqual(stream(replay).rows,run.rows);
 for(const [k,n] of [['sit',2.01],['glide',6.1],['steps',3.9],['choreo',5.9],['T',2.5],['push',3.4]]){
  assert.throws(()=>readProgram(JSON.stringify([{k,n}])),/Invalid Perfect Edge YAML/);
 }
});

test('authored presets and the initial step length follow the same precision as imports',ctx=>{
 const {read,compile}=contentFixture(ctx);
 const ui=read('interface'),presets=read('presets');
 ui.editor.stepSeconds=18.3;
 presets[0].items=[{k:'sit',n:2.3},{k:'steps',n:0},{k:'steps',n:4.1}];
 compile({interface:ui,presets});
 presets[0].items[0].n=2.31;
 compile({presets},/invalid length for sit/);
});
