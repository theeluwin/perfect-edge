import test from 'node:test';
import {checkSample} from '../support/routine.mjs';
import assert from 'node:assert/strict';
import {near} from '../support/assertions.mjs';
import {showcases,galaSample,switchSample} from '../../client/showcase.mjs';
import {entry,simulate} from '../../client/plan.mjs';
import {musicLimit,trackOf,tracks} from '../../client/catalog.mjs';
import {TICKS} from '../../client/time.mjs';
import {evaluatePCS} from '../../client/pcs.mjs';
import {spinFamily} from '../../client/spins.mjs';
import {backflip} from '../../client/backflip.mjs';

// Musical accents constrain the authored examples, never the player's timing.
const cues=Object.fromEntries(tracks.map(x=>[x.id,x.cues]));

test('gala adaptations finish on the recording and changing back restores the sample',()=>{
 for(const {id,program} of tracks){
  if(program==='EX')continue;
  const limit=musicLimit(id,'EX');
  const original=simulate(showcases[id],{format:program,limit});
  const items=galaSample(id);
  assert.deepEqual(switchSample(original,id,'EX'),items);
  const gala=simulate(items,{format:'EX',limit});
  assert.equal(gala.issues,0,id);
  assert.equal(gala.end,limit,id);
  const marks=gala.rows.filter(r=>!['gap','connect'].includes(r.item.k))
   .flatMap(r=>[r.lift??r.spinStart??r.start,r.spinEnd??r.end]);
  for(const cue of cues[id])assert.ok(marks.some(m=>Math.abs(m-cue*TICKS)<=TICKS/10),id+' at '+cue);
  assert.deepEqual(switchSample(gala,id,program),original.items,id);
  const edited=structuredClone(gala.items);
  edited[edited.length-1].n=1.2;
  assert.equal(switchSample({...gala,items:edited},id,program),undefined);
 }
});

function checkFootwork(parts,id){
 const kinds=new Set(parts.map(p=>p.k));
 for(const k of ['chasse','crossRoll','toeStep'])assert.ok(kinds.has(k),id+' '+k);
 const feet=new Set(),rotations=new Set(),cluster=new Set(['rocker','bracket','counter']);
 for(const [i,p] of parts.entries()){
  if(p.k==='twizzle')rotations.add(p.spec.reverse);
  if(p.k==='crossRoll')assert.ok(p.inCode.endsWith('O')&&p.outCode.endsWith('O'),id);
  if(p.k==='curve'||p.k==='reverseCurve')assert.notEqual(p.inCode,p.outCode,id);
  const group=parts.slice(i,i+3);
  if(new Set(group.map(q=>q.k)).size===3&&group.every(q=>cluster.has(q.k)))
   feet.add(p.inCode[0]);
 }
 assert.deepEqual(feet,new Set(['L','R']),id+' difficult turns on both feet');
 assert.deepEqual(rotations,new Set([true,false]),id+' twizzles in both directions');
}

// A landing earns a technical score. A complete program also earns PCS.
// Keep different ranges for different contents so the short exhibition
// cannot regain a five-quad layout by hiding behind a broad FS ceiling.
function checkScores(run,jumps,id){
 const quads=jumps.filter(r=>r.item.n===4).length;
 const doubleLink=jumps.some(r=>r.link&&r.item.n===2);
 const [minTES,maxTES,minTotal,maxTotal]=run.format==='SP'?
  (quads?[53,60,92,101]:doubleLink?[36,41,74,82]:[42,54,80,94]):
  quads>=3?[95,105,170,185]:quads?[79,90,155,170]:[68,82,145,162];
 const {tes,total}=evaluatePCS(run);
 assert.ok(tes>=minTES&&tes<=maxTES,id+' TES '+tes);
 assert.ok(total>=minTotal&&total<=maxTotal,id+' total '+total);
}

function checkFreeLayout(jumps,spins,id){
 const groups=[];
 for(const r of jumps){
  if(!r.link)groups.push([]);
  groups.at(-1).push(r.item);
 }
 const combos=groups.filter(g=>g.length>1);
 assert.equal(combos.length,2,id+' combination or sequence passes');
 assert.ok(combos.filter(g=>g.slice(1).some(x=>x.k==='A')).length<=1,id+' Axel sequence');
 assert.ok(jumps.filter(r=>r.item.k==='Eu').length<=1,id+' Euler');
 const families=Object.groupBy(jumps,r=>r.item.k);
 assert.ok(Object.values(families).every(xs=>xs.length<=3),id+' jump type limit');
 const repeated=Object.values(Object.groupBy(jumps,r=>r.actual)).filter(xs=>xs.length>1);
 assert.ok(repeated.every(xs=>xs.length===2),id+' jump repetitions');
 assert.ok(repeated.filter(xs=>xs[0].item.n===4).length<=1,id+' repeated quad');
 // The middle spin is an expressive variation in these programs.
 const [fly,variation,combo]=spins;
 assert.ok(fly.item.spin.flying&&fly.rotations>=6,id+' flying spin');
 assert.ok(variation.rotations>=3,id+' featured spin');
 assert.ok(combo.rotations>=10&&combo.item.spin.stages.some(p=>p.change),id+' combination spin');
}

test('short and free skates offer the same number of tracks, including Danse macabre',()=>{
 const count=format=>tracks.filter(t=>t.program===format).length;
 assert.equal(count('SP'),count('FS'));
 assert.equal(trackOf('SP12').title,'Danse macabre, Op. 40');
 assert.equal(trackOf('SP12').titleKo,'죽음의 무도');
 assert.equal(trackOf('FS12').program,'FS');
 assert.equal(tracks.at(-1).title,'Me');
 assert.equal(tracks.at(-1).id,'FS11');
});

test('each soundtrack has its own program and step sequence',()=>{
 assert.deepEqual(Object.keys(showcases).sort(),Object.keys(cues).sort());
 const steps=Object.values(showcases).map(items=>items.filter(x=>x.k==='steps').map(x=>x.steps.map(p=>p.k).join(' ')).join('/'));
 assert.equal(new Set(steps).size,tracks.length);
});

test('a backflip in the final bars leaves two seconds to close a short program',()=>{
 const run=simulate([
  ...Array.from({length:12},()=>entry('connect',12)),entry('gap',8.1),
  entry('connect',2.6),entry('crossRoll'),entry('counter'),entry('twizzle'),
  entry('backflip'),{...entry('gap',2),ending:'beat',freeze:.6}
 ]);
 assert.equal(run.issues,0);
 assert.equal(run.end,run.limit);
 const r=run.rows.at(-2);
 assert.ok(r.before>=backflip.minimumSpeed);
 near(r.before-r.speed,backflip.speedLoss);
 assert.ok(r.energy>=backflip.minimumStamina);
 assert.equal(r.energy-r.stamina,backflip.cost);
 assert.equal(r.score,backflip.score);
 assert.equal(r.lift,Math.round(156.8*TICKS));
 assert.equal(r.air,backflip.flight);
 assert.equal(run.play(r.lift-1).back,true);
 const landing=run.play(r.lift+r.air);
 assert.equal(landing.last.kind,'acro');
 assert.equal(landing.foot,'R');
 assert.equal(landing.edge,'Outside');
 assert.equal(landing.back,true);
 assert.equal(run.end-r.end,2*TICKS);
});

test('Danse macabre has an editable spiral passage on both feet',()=>{
 const {rows}=simulate(showcases.SP12,{format:'SP',limit:musicLimit('SP12')});
 const spirals=['spiral','catch','Y'];
 const passage=rows.filter(r=>spirals.includes(r.item.k));
 assert.deepEqual(passage.map(r=>r.item.k),spirals);
 assert.ok(passage.every(r=>r.item.n>=3&&r.score>0));
 assert.equal(new Set(passage.map(r=>r.at)).size,2);
});

for(const [id,items] of Object.entries(showcases)){
 if(trackOf(id).program==='EX'){
  test('exhibition timing, technique accents and replay · '+id,()=>{
   const limit=musicLimit(id,'EX');
   const run=simulate(items,{format:'EX',limit});
   assert.deepEqual(galaSample(id),items);
   assert.equal(run.end,limit);
   assert.equal(run.score,0);
   assert.equal(run.stamina,100);
   assert.ok(run.rows.every(r=>r.energy===r.stamina));
   checkSample(run,id,{music:id});
   const marks=run.rows.flatMap(r=>[r.lift,r.landing,r.spinStart,r.spinEnd,r.start,r.end,
    ...(r.parts??[]).flatMap(p=>[p.start,p.poseStart])]).filter(Number.isFinite);
   for(const cue of cues[id])assert.ok(marks.some(m=>Math.abs(m-cue*TICKS)<=6.01),id+' accent at '+cue);
  });
  continue;
 }
 test('music, competition timing and replay · '+id,()=>{
  const {program:format,useTrackLength:special,durationSec:duration}=trackOf(id),short=format==='SP';
  assert.ok(items.length<=80,id+' fits in the editor');
  const run=simulate(items,{format,limit:musicLimit(id)}),{rows}=run;
  assert.equal(run.end,Math.round(duration*TICKS),id);
  checkSample(run,id,{music:id});
  assert.ok(run.bonus>0,id);
  assert.ok(rows.every(r=>r.stamina>(special?5:10)),id+' stamina reserve');
  // Every sample enters the low-energy range late in the program,
  // without burning through its remaining reserve or losing a jump.
  assert.ok(rows.some(r=>r.end>=run.end/2&&r.stamina<25),id+' late fatigue');
  assert.ok(rows.every(r=>r.item.k!=='connect'||r.item.n<=10),id+' connector length');

  // The backflip has flight time but is not an axial jump pass.
  const jumps=rows.filter(r=>r.air&&r.item.k!=='backflip');
  assert.ok(!rows.some(r=>r.item.k==='backflip'),id);
  assert.equal(jumps.filter(r=>!r.link).length,special?5:short?3:6,id);
  assert.equal(jumps.filter(r=>r.link).length,short?1:3,id);
  assert.ok(jumps.every(r=>r.quality==='perfect'&&r.item.link===r.link),id);
  assert.ok(jumps.every(r=>!r.repeatLoss),id+' all repeated jumps qualify for full value');
  checkScores(run,jumps,id);
  const spinRows=rows.filter(r=>r.spinStart!=null);
  assert.equal(spinRows.length,3,id);
  const sequence=rows.filter(r=>r.item.k==='steps'&&r.parts);
  assert.equal(sequence.length,1,id);
  assert.ok(sequence[0].parts.length>=20,id);
  checkFootwork(sequence[0].parts,id);

  if(short){
   assert.equal(jumps.filter(r=>r.item.k==='A'&&[2,3].includes(r.item.n)&&!r.link).length,1,id+' Axel');
   assert.equal(new Set(jumps.map(r=>r.item.k)).size,4,id+' varied jumps');
   assert.ok(jumps.filter(r=>r.item.n===4).length<=1,id+' quad count');
   const spins=spinRows.map(r=>r.item.k);
   const solo=spinRows.find(r=>['changeCamel','lay','biell'].includes(r.item.k));
   const fly=spinRows.find(r=>r.item.spin.flying);
   assert.notEqual(spinFamily(solo.item.spin.stages[0].pose),spinFamily(fly.item.spin.stages[0].pose),id+' flying landing position');
   if(jumps.some(r=>r.item.n===4))assert.equal(solo.item.k,'changeCamel',id+' change-foot solo');
   assert.ok(spins.some(k=>['comb','layoverCombo'].includes(k))&&spins.some(k=>['flySit','flying'].includes(k))&&
    spins.some(k=>['changeCamel','lay','biell'].includes(k)),id+' spin set');
   assert.ok(!items.some(e=>e.k==='choreo'),id+' no ChSq');
   assert.ok(items.some((e,i)=>e.k==='gap'&&items[i+1]?.k==='gap'),id+' linked choreography');
   assert.ok(cues[id].length>=12,id+' phrase markers');
  }

  if(!short){
   checkFreeLayout(jumps,spinRows,id);
   assert.ok(cues[id].length>=(special?10:15),id+' phrase markers');
   assert.equal(items.filter(e=>e.k==='choreo').length,1,id);
   assert.ok(jumps.some(r=>r.item.k==='A'&&r.item.n>=2),id+' Axel');
   const counts=new Map();
   for(const {item:{k,n}} of jumps)if(n>=3)counts.set(n+k,1+(counts.get(n+k)||0));
   assert.ok([...counts.values()].filter(n=>n>1).length<=2&&Math.max(...counts.values())<=2,id+' repeated jumps');
  }
  const marks=rows.filter(r=>!['gap','connect'].includes(r.item.k))
   .flatMap(r=>[r.lift??r.spinStart??r.start,r.spinEnd??r.end]);
  for(const cue of cues[id]){
   const error=Math.min(...marks.map(frame=>Math.abs(frame-cue*TICKS)));
   assert.ok(error<=3+1e-6,id+' accent at '+cue+'s off by '+error+' ticks');
  }
 });
}
