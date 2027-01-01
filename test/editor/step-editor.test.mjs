import test from 'node:test';
import {isolateLocale} from '../support/locale.mjs';
import assert from 'node:assert/strict';
import {steps as timing} from '../../client/generated/balance.mjs';
import {entry,simulate} from '../../client/plan.mjs';
import {position} from '../../client/game.mjs';
import {coachRecord,stream} from '../../client/replay.mjs';
import {stepSpec,customSteps,changeSteps,edgeCodes,edgeView,MAX_GLIDE,MAX_STEPS} from '../../client/steps.mjs';
import {editSequence,stepSummary} from '../../client/step-editor.mjs';
import {sequenceFixture} from '../support/sequence-dialog.mjs';
import {maxHold} from '../../client/choreography.mjs';
import {TICKS} from '../../client/time.mjs';
import {rowLabel} from '../../client/builder.mjs';
import {setLocale} from '../../client/i18n.mjs';

test.beforeEach(isolateLocale);

const stsq=(...steps)=>({...entry('steps'),steps});
const state=g=>[g.now,g.speed,g.stamina,g.score,g.distance,g.motion,g.twizzle,position(g)];
for(const choreo of [false,true]){
 const key=choreo?'moves':'steps',field=choreo?'hold':'glide';
 test(key+' use tenths of a second for direct and +/- edits, preserving other exact timings',t=>{
  const source=choreo?{...entry('choreo'),moves:[{k:'spiral',hold:137},{k:'bauer',hold:133}]}:
   stsq({k:'three',glide:17},{k:'counter',glide:13});
  const {get,click,type,commits}=sequenceFixture(t,editSequence,source);
  const panel=get('#stepPanel'),input='#stepGlide';
  const min=choreo?1:0,max=choreo?maxHold.spiral:MAX_GLIDE/TICKS;
  assert.match(panel.innerHTML,/class="valueTools".*aria-controls="stepGlide"/);
  assert.match(panel.innerHTML,/id="stepGlide"[^>]*step="0\.1" inputmode="decimal"/);
  assert.ok(panel.innerHTML.includes(choreo?'value="2.3"':'value="0.3"'));
  click({nudge:'1'});
  assert.ok(panel.innerHTML.includes(choreo?'value="2.4"':'value="0.4"'));
  assert.equal(type(input,'-1'),min.toFixed(1));
  assert.equal(get('[data-nudge="-1"]').disabled,true);
  assert.equal(type(input,'99'),max.toFixed(1));
  assert.equal(get('[data-nudge="1"]').disabled,true);
  assert.equal(type(input,'1.26'),'1.3');
  assert.equal(type(input,''),'1.3');
  click({nudge:'-1'});
  click({stepOp:'apply'});
  const [first,other]=commits[0][key];
  assert.equal(first[field],TICKS*1.2);
  assert.equal(other[field],source[key][1][field]);
  assert.equal(source[key][0][field],choreo?137:17);
 });
}

test('editing a preset starts from its exact turns and timing, including its trailing glide',()=>{
 for(const before of [[],[entry('A',1)],[entry('rest',2)],[entry('push',4)]]){
  for(const n of [0,4,18,30]){
   const automatic=simulate([...before,entry('steps',n)]);
   const row=automatic.rows.at(-1);
   const edited=simulate([...before,stsq(...row.parts.map(p=>p.spec))]);
   assert.deepEqual(edited.rows.at(-1).parts,row.parts);
   assert.deepEqual(state(edited.play(edited.end)),state(automatic.play(automatic.end)));
  }
 }
});

test('entry selection shows the actual stance and only the required setup time',t=>{
 setLocale('ko');
 const {dialog,get}=sequenceFixture(t,editSequence,stsq({k:'three'}));
 const panel=get('#stepPanel'),status=get('.stepEdges');
 assert.match(panel.innerHTML,/data-step-field="entry".*<\/label><div class="stepEdges">/);
 assert.match(status.innerHTML,/전진 왼발 아웃 → 후진 왼발 인/);
 assert.doesNotMatch(status.innerHTML,/진입 준비/);
 dialog.onchange({target:{dataset:{stepField:'entry'},value:'RBO'}});
 assert.match(status.innerHTML,/후진 오른발 아웃 → 전진 오른발 인/);
 assert.match(status.innerHTML,/진입 준비 \+0\.82/);
});

test('every entry edge drives an actual setup and a valid exit in all six turn families',()=>{
 for(const code of edgeCodes){
  for(const k of ['three','bracket','rocker','counter','mohawk','choctaw']){
   const p=simulate([stsq({k,entry:code})]);
   const part=p.rows[0].parts[0];
   const swap=['mohawk','choctaw'].includes(k),flip=['three','bracket','choctaw'].includes(k);
   const [foot,travel,edge]=code;
   const expected=(swap?(foot==='L'?'R':'L'):foot)+(travel==='F'?'B':'F')+(flip?(edge==='I'?'O':'I'):edge);
   assert.deepEqual([part.inCode,part.outCode],[code,expected]);
   assert.equal(part.from,position(edgeView(code)));
   assert.equal(part.to,position(p.play(part.start)));
   assert.equal(part.to,position(p.play(p.end)));
   assert.equal(part.start,travel==='B'?49:code==='LFO'?0:19);
   // A preparatory two-foot turn does not collect an extra technical score.
   assert.equal(p.play(p.end).log.length,1);
  }
 }
});

test('an edited Mohawk directly after a jump is not the Axel sequence shortcut',()=>{
 const p=simulate([entry('A',1),stsq({k:'mohawk'})]);
 const g=p.play(p.end);
 assert.equal(g.lastAction.label,'Mohawk');
 assert.equal(g.sequence,false);assert.equal(g.link,false);
 assert.equal(position(g),'Forward Left Foot Outside');
});

test('changes recalculate the inherited entry, while explicit edges remain fixed',()=>{
 const base=[{k:'three',glide:6},{k:'rocker'},{k:'bracket',entry:'RBO'}];
 const old=simulate([stsq(...base)]);
 assert.deepEqual(old.rows[0].parts.map(p=>p.inCode),['LFO','LBI','RBO']);
 const edit=changeSteps(base,1,'earlier');
 const changed=simulate([stsq(...edit.steps)]);
 assert.deepEqual(changed.rows[0].parts.map(p=>p.inCode),['LFO','LBO','RBO']);
 assert.equal(edit.index,0);
 assert.equal(base[0].k,'three');
 const inserted=changeSteps(edit.steps,1,'add');
 assert.equal(inserted.index,2);
 assert.deepEqual(inserted.steps[2],stepSpec());
 const moved=changeSteps(inserted.steps,2,'later');
 const removed=changeSteps(moved.steps,moved.index,'delete');
 assert.deepEqual(removed.steps,edit.steps);
 const extra=changeSteps(removed.steps,0,'add');
 const pause=changeSteps(extra.steps,1,'glide',6);
 assert.equal(simulate([stsq(...pause.steps)]).end-simulate([stsq(...extra.steps)]).end,6);
});

test('reverse twizzles, exact frame holds and setup actions survive saving and arbitrary seeks',()=>{
 let {steps}=changeSteps([stepSpec()],0,'type','reverse');
 ({steps}=changeSteps(steps,0,'revs',3));
 steps.push({k:'counter',entry:'RBI',glide:17},{k:'choctaw'},{k:'twizzle',revs:1});
 const p=simulate([entry('push',4),stsq(...steps),entry('F',2)]);
 const [tw,counter,choctaw,last]=p.rows[1].parts;
 assert.equal(p.play(tw.start+3).twizzle.sign,-1);
 assert.equal(tw.exit-tw.start,84);
 assert.equal(choctaw.start-counter.exit,17);
 assert.equal(last.exit-last.start,30);
 const saved=stream(JSON.parse(JSON.stringify(coachRecord(p,'Demo'))));
 steps[0].revs=8;
 assert.equal(p.items[1].steps[0].revs,3);
 assert.deepEqual(saved.rows,p.rows);
 for(const at of [p.end,choctaw.start,counter.start-15,tw.start+24,tw.exit,0,p.end]){
  assert.deepEqual(state(saved.play(at)),state(p.play(at)));
 }
 for(const lang of ['ko','en','ja']){
  setLocale(lang);
  const text=rowLabel(p.rows[1])+stepSummary(p.rows[1]);
  if(lang!=='ko')assert.doesNotMatch(text,/[가-힣]/);
  assert.match(text,/class="stepCount"/);
 }
});

test('invalid persisted steps are bounded and cannot inject element markup',()=>{
 assert.equal(customSteps([]),null);
 assert.deepEqual(stepSpec({k:'<b>',entry:'<svg>',glide:-6}),stepSpec());
 assert.equal(customSteps(Array(MAX_STEPS+10).fill(null)).length,MAX_STEPS);
 assert.equal(stepSpec({k:'twizzle',revs:99,glide:Infinity}).revs,8);
 assert.equal(stepSpec({glide:Infinity}).glide,MAX_GLIDE);
 const p=simulate([entry('gap',159),stsq({k:'twizzle',revs:8,glide:26},{k:'three'})]);
 assert.equal(p.rows[1].issue,'Time Up');
 assert.equal(p.rows[1].parts.length,1);
 assert.equal(p.rows[1].item.steps.length,2);
});

test('normal and reverse curved steps set the matching edge on either skating foot',()=>{
 for(const [entryCode,k,out] of [['LFO','curve','LFI'],['LBI','reverseCurve','LBO'],['RFI','curve','RFO'],['RBO','reverseCurve','RBI']]){
  const p=simulate([stsq({k,entry:entryCode})]),part=p.rows[0].parts[0];
  assert.equal(part.outCode,out);
  assert.equal(part.exit-part.start,19);
  assert.equal(p.play(p.end).lastAction.label,'Curved Step');
  assert.equal(p.play(p.end).score,timing.curve.score);
 }
});

test('late StSq edits retain steps beyond the segment clock without extending the saved replay',()=>{
 const items=[entry('gap',159),entry('steps',8)];
 const edit=simulate(items,{previewSteps:true});
 const real=simulate(items);
 assert.equal(edit.rows[1].issue,'Time Up');
 assert.ok(edit.rows[1].parts.length>real.rows[1].parts.length);
 const saved=stream(coachRecord(simulate([items[0],stsq(...edit.rows[1].parts.map(p=>p.spec))]),'Late'));
 assert.equal(saved.end,real.limit);
 assert.equal(saved.items[1].steps.length,edit.rows[1].parts.length);
 assert.deepEqual(saved.rows[1].parts,real.rows[1].parts);
});

test('the nested choreography slider commits only its own pose with the same 0.1 s grid',t=>{
 const source={...entry('choreo'),moves:[{k:'spiral',hold:137},{k:'bauer',hold:133}]};
 const {dialog,get,click,commits}=sequenceFixture(t,editSequence,source);
 const scale={id:'poseScale',value:'3.1'};
 assert.match(get('#stepPanel').innerHTML,/id="poseScale"[^>]+step="0.1"/);
 dialog.oninput({target:scale});
 assert.equal(get('#stepGlide').value,'3.1');
 dialog.onchange({target:scale});
 click({stepOp:'apply'});
 assert.deepEqual(commits[0].moves.map(m=>m.hold),[186,133]);
});
