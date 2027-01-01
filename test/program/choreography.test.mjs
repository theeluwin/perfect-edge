import test from 'node:test';
import {isolateLocale} from '../support/locale.mjs';
import assert from 'node:assert/strict';
import {Game} from '../../client/game.mjs';
import {poseFloor} from '../../client/rules.mjs';
import {entry,simulate,durationValue,maxDuration} from '../../client/plan.mjs';
import {movement,customMovements,changeMovements,maxHold,maxMoves,transitions} from '../../client/choreography.mjs';
import {stepName,stepSummary} from '../../client/step-editor.mjs';
import {stream,coachRecord} from '../../client/replay.mjs';
import {rowLabel} from '../../client/builder.mjs';
import {setLocale} from '../../client/i18n.mjs';

test.beforeEach(isolateLocale);

const chsq=moves=>({...entry('choreo'),moves});
const compare=g=>[g.now,g.score,g.pose,g.foot,g.edge,g.back,g.speed,g.stamina,g.log,g.events];
test('opening a ChSq gives the exact timed recipe even after a two-foot approach',()=>{
 for(const prefix of [[],[entry('rest',1)],[entry('connect',3.2)],[entry('A',1)]]){
  for(const n of [6,8,12,15]){
   const a=simulate([...prefix,entry('choreo',n)]);
   const row=a.rows.at(-1),specs=row.parts.map(p=>p.spec);
   assert.equal(row.end-row.start,60*n);
   assert.equal(row.parts.length,3);
   const b=simulate([...prefix,chsq(specs)]);
   assert.deepEqual(b.rows.at(-1).parts,row.parts);
   assert.deepEqual(compare(b.play(b.end)),compare(a.play(a.end)));
   assert.equal(b.play(b.end).pose,'neutral');
   assert.equal(row.score,Math.round(row.parts.reduce((sum,p)=>sum+p.score,0)*100)/100);
  }
 }
});
test('all ChSq positions run real entries, permit mirrored variations and release the grip',()=>{
 const poses={
  spiral:['camel','camel'],catch:['catch','catch'],bauer:['bauerLayL','bauerLayR'],eagle:['eagleOut','eagleIn'],
  lunge:['lungeL','lungeR'],hydro:['hydro','hydro'],fan:['side','side'],charlotte:['charlotte','charlotte'],Y:['Y','Y']
 };
 for(const k of Object.keys(maxHold)){
  const result=simulate([entry('connect',4),chsq([{k,hold:90,side:'L',join:'reverse'},{k,hold:120,side:'R',join:'three'}])]);
  const row=result.rows[1];
  assert.equal(row.issue,'');
  assert.deepEqual(row.parts.map(p=>result.play(p.poseStart+1).pose),poses[k]);
  assert.equal(result.play(row.start+5).twizzle.sign,-1);
  assert.equal(row.parts[0].exit-row.parts[0].poseStart,90);
  assert.equal(result.play(row.end).log.filter(x=>x.kind==='glide').length,2);
  const g=result.play(row.end);
  assert.equal(g.held.size,0);assert.equal(g.grip,null);assert.equal(g.pose,'neutral');
  assert.ok(!g.motion&&!g.twizzle);
 }
});
test('edited sequence transitions and exact holds survive saving and seeking',()=>{
 const moves=Object.keys(transitions).map((join,i)=>({k:i%2?'Y':'bauer',join,hold:71+i,side:i%2?'R':'L'}));
 const run=simulate([entry('push',5),chsq(moves),entry('connect',4),entry('A',2)]);
 const saved=stream(JSON.parse(JSON.stringify(coachRecord(run,'test'))));
 const row=run.rows[1];
 assert.equal(row.parts.length,moves.length);
 moves[0].k='eagle';
 assert.equal(row.item.moves[0].k,'bauer');
 assert.deepEqual(saved.rows,run.rows);
 const live=run.play();
 const points=new Set(row.parts.flatMap(p=>[p.start,p.poseStart,p.poseStart+8,p.exit]));
 for(let i=0;i<=run.end;i++){
  if(points.has(i))assert.deepEqual(compare(live),compare(saved.play(i)));
  live.advance(1);
 }
 for(const lang of ['en','ja','ko']){
  setLocale(lang);
  const rendered=rowLabel(row)+stepSummary(row)+row.parts.map(({spec})=>stepName(spec)).join(' ');
  assert.match(rendered,/ChSq/);assert.match(rendered,/class="stepCount"/);
  if(lang!=='ko')assert.doesNotMatch(rendered,/[가-힣]/);
 }
});
test('duration controls bound individual holds and recover safely from malformed data',()=>{
 assert.equal(customMovements([]),null);
 assert.equal(customMovements([{}]),null);
 assert.equal(customMovements(Array(20).fill({})).length,maxMoves);
 assert.deepEqual(movement({k:'<b>',side:'<b>',join:'<b>'}),movement());
 for(const [k,seconds] of Object.entries(maxHold)){
  assert.equal(movement({k,hold:0}).hold,60);
  assert.equal(movement({k,hold:1800}).hold,seconds*60);
 }
 for(const k of ['spiral','catch','hydro','lunge','bauer','eagle','glide','rest','choreo','sit','comb','flyComb','yuna']){
  assert.ok(entry(k,30).n<30);assert.equal(entry(k,30).n,maxDuration(k));
  assert.equal(simulate([{k,n:500}]).rows[0].item.n,maxDuration(k));
 }
 assert.equal(durationValue('gap',90),12);
 assert.equal(durationValue('connect',5.94),5.9);
 const list=[movement({k:'spiral',hold:420}),movement({k:'bauer'})];
 let next=changeMovements(list,0,'type','lunge');
 assert.equal(next.moves[0].hold,240);assert.equal(list[0].hold,420);
 next=changeMovements(next.moves,0,'add');
 assert.equal(next.moves[1].k,'eagle');
 assert.equal(next.index,1);assert.equal(next.moves.length,3);
 next=changeMovements(next.moves,next.index,'hold',111);
 assert.equal(next.moves[1].hold,111);assert.equal(next.moves[0].hold,240);
 assert.equal(changeMovements(list,1,'delete').moves.length,2);
});
test('automatic StSq alternates direction and rhythm without changing the selected duration',()=>{
 for(const n of [18,20,28,30]){
  const result=simulate([entry('connect',4),entry('steps',n)]);
  const row=result.rows[1];
  assert.equal(row.end-row.start,n*60);
  assert.ok(row.parts.some(p=>p.k==='twizzle'&&p.spec.reverse));
  assert.ok(row.parts.some(p=>p.k==='twizzle'&&!p.spec.reverse));
  assert.ok(new Set(row.parts.map(p=>p.spec.glide)).size>=6);
  assert.ok(new Set(row.parts.map(p=>p.k)).size>=8);
 }
});

test('a scored entrance does not hide insufficient skating speed in a choreographic pose',()=>{
 const result=simulate([chsq([{k:'spiral',join:'counter'},{k:'eagle'}])],{speed:5});
 const row=result.rows[0];
 assert.ok(row.score>0);
 assert.equal(row.issue,'Insufficient Speed or Time');
 assert.ok(row.parts.every(part=>part.issue===row.issue));
});

test('speed-dependent glides use the displayed integer on both edges and release when slow',()=>{
 for(const [pose,dir,floor] of [['eagleOut',8,25],['eagleIn',2,25],['bauerL',4,30],['bauerR',6,30],['hydro',7,40]]){
  for(const initial of [floor+.99,floor+1,floor+9]){
   const g=new Game();
   g.speed=initial;
   if(pose==='hydro'){g.act('Pose',1);g.act('Pose',dir)}
   else g.act('AK',dir);
   assert.equal(poseFloor(pose),floor);
   assert.equal(g.pose,initial<floor+1?'neutral':pose);
   if(initial<floor+1)assert.equal(g.note,'Low Speed');
   g.advance(80);
   assert.equal(g.score>0,initial>floor+1);
   assert.equal(g.pose,initial>floor+1?pose:'neutral');
  }
 }
});

test('a partially scored glide that runs out of speed is flagged in both editors',()=>{
 const single=simulate([entry('hydro',3)],{speed:46});
 const sequence=simulate([chsq([{k:'hydro',hold:180},{k:'spiral',hold:72}])],{speed:46});
 for(const p of [single,sequence]){
  assert.ok(p.score>0);
  assert.equal(p.rows[0].issue,'Insufficient Speed or Time');
  assert.equal(p.play(120).pose,'neutral');
 }
 assert.equal(sequence.rows[0].parts[1].issue,'');
});
