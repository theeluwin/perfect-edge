import {test} from 'node:test';
import assert from 'node:assert/strict';
import {simulate,entry,clockTenths} from '../../client/plan.mjs';
import {LIMITS} from '../../client/game.mjs';
import {TICKS} from '../../client/time.mjs';

test('choreography uses exact tenth-second intervals without preparation or extra commands',()=>{
 const seconds=[.1,1.1,1.3,3.4,6.5,10.1];
 const p=simulate(seconds.map(s=>entry('gap',s)),{speed:70,stamina:60});
 assert.deepEqual(p.rows.map(r=>r.end-r.start),seconds.map(s=>Math.round(s*TICKS)));
 assert.ok(p.rows.every(r=>!r.cmd.length&&r.score===0));
 const g=p.play(p.end);
 assert.equal(g.log.length,0);
 assert.equal(g.events.length,0);
 assert.equal(g.score,0);
 assert.ok(g.stamina>60&&g.speed<70);
 assert.equal(clockTenths(p.end),'0:22.5');
 assert.equal(entry('gap',0).n,.1);
 assert.equal(entry('gap',1.17).n,1.2);
 assert.equal(entry('gap',1000).n,240);
});

test('an intentional blank separates jumps while preserving the landing edge',()=>{
 const items=[entry('A',1),entry('gap',.1),entry('T',1,true)];
 const p=simulate(items);
 const [first,gap,second]=p.rows;
 assert.equal(gap.end-first.end,6);
 assert.equal(second.start,gap.end);
 assert.equal(second.link,false);
 assert.match(second.issue,/Cannot Link/);
 const g=p.play(gap.start+2);
 assert.equal(g.link,false);
 assert.equal(g.foot,'R');
 assert.equal(g.edge,'Outside');
 assert.equal(g.pose,'neutral');
 assert.equal(g.current,1);
 assert.equal(g.last.label,'1A');
 assert.equal(g.score,first.score);
});

test('the segment limit accepts exact completion and flags truncated or skipped rows',()=>{
 for(const format of ['SP','FS']){
  const seconds=LIMITS[format]/TICKS;
  const p=simulate([entry('gap',seconds)],{format});
  assert.equal(p.limit,LIMITS[format]);
  assert.equal(p.end,LIMITS[format]);
  assert.equal(p.issues,0);
  assert.equal(p.play(p.end).format,format);
  const cut=simulate([entry('gap',seconds-.1),entry('gap',1),entry('push',4)],{format});
  assert.equal(cut.issues,2);
  assert.equal(cut.rows[1].end-cut.rows[1].start,6);
  assert.equal(cut.rows[2].start,cut.end);
 }
});

test('only the closing free passage may fill the remaining time without a warning',()=>{
 for(const format of ['SP','FS']){
  const limit=LIMITS[format];
  const prior=entry('gap',limit/TICKS-1.5);
  const ending={...entry('gap',3),ending:'beat',freeze:.6};
  for(const tail of [entry('gap',4),ending,{...ending,ending:'hold'}]){
   const p=simulate([prior,tail],{format});
   assert.equal(p.end,limit);
   assert.equal(p.issues,0);
   assert.equal(p.rows.at(-1).issue,'');
   assert.equal(p.items.at(-1).n,tail.n);
   const finish=p.play(limit);
   assert.equal(finish.now,limit);
   if(tail.ending==='hold'){
    assert.equal(finish.choreo.duration,90);
    assert.equal(finish.choreo.still.now,limit-12);
   }
  }
  const issue=tail=>simulate([prior,tail],{format}).rows.at(-1).issue;
  assert.equal(issue({...ending,freeze:1.9}),'Time Up');
  const hold={...ending,ending:'hold'};
  assert.equal(simulate([hold],{format,limit:47}).issues,1);
  assert.equal(simulate([hold],{format,limit:48}).issues,0);
  assert.equal(issue(entry('steps',14)),'Time Up');
  assert.equal(issue(entry('choreo',14)),'Time Up');
  assert.equal(issue(entry('push',8)),'Time Up');
  assert.equal(simulate([entry('gap',limit/TICKS),ending],{format}).issues,1);
 }
});

test('coach replay snapshots survive edits and direct seeks match frame-by-frame playback',()=>{
 const items=[entry('push',5),entry('Lz',4),entry('T',3,true),entry('gap',2.3),
  entry('connect',4),entry('comb',5),entry('connect',4),entry('steps',9),
  entry('connect',5),entry('A',2),entry('T',1,true)];
 const p=simulate(items,{format:'FS'});
 const h=p.play();
 items[0].n=1;items[1].n=1;
 assert.equal(p.items[0].n,5);
 assert.equal(p.items[1].n,4);
 const state=g=>[g.now,g.current,g.score,g.speed,g.stamina,g.distance,g.pose,g.foot,g.edge,g.back,
  g.air?.close,g.air?.open,g.spin?.turns,g.events,g.log.map(r=>[r.label,r.at,r.verdict,r.score])];
 for(const r of p.rows)assert.ok(Number.isInteger(r.start)&&Number.isInteger(r.end));
 const points=new Set(p.rows.flatMap(r=>[r.start,Math.floor((r.start+r.end)/2),r.end]));
 for(let tick=0;tick<=p.end;tick++){
  if(points.has(tick))assert.deepEqual(state(p.play(tick)),state(h));
  h.advance(1);
 }
 assert.equal(h.score,p.score);
 assert.equal(h.stamina,p.stamina);
});

test('linking strokes perform actual pushes and edge transfers with no bonus score',()=>{
 assert.equal(simulate([entry('connect')]).end,3*TICKS);
 const p=simulate([entry('connect',8.3)],{speed:30,stamina:50});
 assert.equal(p.end,498);assert.equal(p.score,0);
 const g=p.play(p.end);
 assert.ok(g.speed>85);assert.ok(g.stamina>50);
 assert.ok(g.events.some(e=>e.key==='LK'));assert.ok(g.events.some(e=>e.key==='RK'));
 const stepped=p.play();
 for(const f of [0,60,91,126,213,357,479]){
  while(stepped.now<f)stepped.advance(1);
  const h=p.play(f);
  assert.deepEqual([stepped.strokeEnd,stepped.motion,stepped.speed,stepped.stamina],[h.strokeEnd,h.motion,h.speed,h.stamina]);
 }
});

test('program simulation reports insufficient takeoff speed',()=>{
 assert.ok(simulate([entry('A',4)],{speed:5}).rows[0].issue);
});
