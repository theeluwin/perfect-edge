import {test} from 'node:test';
import assert from 'node:assert/strict';
import {customSpin,changeSpin,spinFromRun,maxStages,maxTurns,poseOptions,spinIssue,spinGroups,spinFamily} from '../../client/spins.mjs';
import {entry,groups,simulate,minDuration,maxDuration} from '../../client/plan.mjs';
import {readProgram,writeProgram,writeReplay,readReplay} from '../../client/exchange.mjs';
import {coachRecord,stream} from '../../client/replay.mjs';
import {Game,SPIN_HOP_TICKS} from '../../client/game.mjs';
import {chord,roll,tap} from '../support/input.mjs';
import {contentFixture} from '../support/content.mjs';
import {sequenceFixture} from '../support/sequence-dialog.mjs';
import {editSpin} from '../../client/spin-editor.mjs';
import {t as translate} from '../../client/i18n.mjs';

test('every timed spin can be opened as positions while preserving its source and first foot',()=>{
 for(const k of groups.Spins){
  const item=entry(k),r=simulate([item]).rows[0],spin=spinFromRun(k,r);
  const edited=simulate([{...item,spin}]).rows[0];
  assert.ok(!item.spin);
  assert.equal(edited.issue,'',k);
  assert.equal(edited.spinLabel,r.spinLabel,k);
  assert.equal(edited.spinParts.length,spin.stages.length);
  assert.equal(edited.spinParts[0].foot,r.spinSegments[0].foot);
  for(const [i,s] of spin.stages.entries()){
   assert.ok(poseOptions(k).includes(s.pose));
   assert.ok(edited.spinParts[i].turns>=s.turns);
  }
 }
});

test('moving through the entry clears transitions, incompatible flight and occupied hands',()=>{
 const recipe=customSpin('comb',{flying:true,reverse:true,stages:[
  {pose:'low',turns:4,change:true,hop:true},{pose:'biellmann',turns:3,change:true,hop:true,tight:true}]});
 const moved=changeSpin('comb',recipe,1,'move',0);
 assert.equal(moved.index,0);assert.equal(moved.spin.flying,false);
 assert.equal(moved.spin.reverse,true);
 assert.equal(recipe.stages[1].change,true);
 assert.deepEqual(moved.spin.stages[0],{pose:'biellmann',turns:3,change:false,hop:false,tight:false});
 const more=changeSpin('comb',moved.spin,0,'add');
 assert.equal(more.spin.stages.length,3);
 assert.deepEqual(changeSpin('comb',more.spin,1,'delete').spin,moved.spin);
 assert.equal(changeSpin('comb',more.spin,0,'turns',maxTurns+1).spin.stages[0].turns,maxTurns);
});

test('program and replay YML keep explicit spin positions and validated transition options',()=>{
 const spin=customSpin('comb',{stages:[
  {pose:'camel',turns:3},{pose:'low',turns:4,change:true,hop:true}
 ]});
 const items=[entry('push',4),{...entry('comb'),spin}];
 const draft={items,index:1,format:'SP',name:'Test'};
 const restored=readProgram(writeProgram(draft));
 assert.deepEqual(restored.items,items);
 const run=simulate(items),record=coachRecord(run,draft.name);
 const replay=readReplay(writeReplay(record));
 assert.deepEqual(replay.items,items);
 assert.equal(stream(replay).play(run.end).score,run.score);
 const c={pose:'camel',turns:2};
 const bad=spin=>assert.throws(()=>readProgram(JSON.stringify([{k:'camel',spin}]),'SP'));
 for(const invalid of [{turns:0},{turns:2.2},{pose:'bogus'},{hop:true},{change:true},
   {pose:'donut',tight:true},{turns:maxTurns+1},{unknown:1}])bad({stages:[{...c,...invalid}]});
 bad({stages:[c],reverse:1});bad({stages:[]});bad({stages:Array(maxStages+1).fill(c)});
 assert.throws(()=>readProgram(JSON.stringify([{k:'upright',spin:{flying:true,stages:[{pose:'up',turns:3}]}}]),'SP'));
 for(const k of ['sit','steps','push','gap'])assert.throws(()=>readProgram(JSON.stringify([{k,spin:{stages:[c]}}]),'SP'));
});

test('a Turn requested mid-hop exits on landing in both input and programmed spins',()=>{
 const g=new Game('match');
 chord(g,['ArrowRight','KeyA']);g.advance(12);roll(g,{code:'KeyG',hold:true});tap(g,'Space');
 const start=g.now;
 tap(g,'ShiftLeft');g.advance(SPIN_HOP_TICKS-1);
 assert.ok(g.spin);g.advance(1);
 assert.equal(g.spinExit.at,start+SPIN_HOP_TICKS);
 const plan=simulate([{k:'camel',spin:{flying:true,stages:[{pose:'camel',turns:1,tight:true}]}}]);
 const [row]=plan.rows;
 assert.equal(row.spinEnd-row.spinStart,SPIN_HOP_TICKS);
 assert.equal(row.spinParts[0].end,row.spinEnd);
 assert.equal(plan.play(plan.end).spinExit.at,row.spinEnd);
});

test('opening a timed recipe previews the original positions, cues and score at every duration',()=>{
 for(const k of groups.Spins)for(let n=minDuration(k);n<=maxDuration(k);n++){
  const items=[entry('push',3),entry(k,n)];
  const regular=simulate(items).rows.at(-1);
  const preview=simulate(items,{previewSteps:true}).rows.at(-1);
  const {spinParts,...unchanged}=preview;
  assert.deepEqual(unchanged,regular,k);
  assert.deepEqual(spinParts.flatMap(p=>p.cmd),regular.cmd,k);
  assert.equal(spinParts[0].start,regular.start,k);
  assert.equal(spinParts.at(-1).end,regular.spinEnd,k);
  const spin=spinFromRun(k,preview);
  assert.equal(spinIssue(k,spin),'',k);
  assert.deepEqual(spin.stages.map(s=>s.pose),spinParts.map(p=>p.pose),k);
 }
});

test('the four spin families have disjoint menus and combinations use the actual two-position call',()=>{
 const all=Object.values(spinGroups).flat();
 assert.deepEqual(poseOptions('comb'),all);
 for(const [k,choices] of Object.entries(spinGroups)){
  assert.deepEqual(poseOptions(k),choices);
  const source=customSpin(k,{stages:[{pose:choices.at(-1),turns:2}]});
  for(const pose of all){
   const {spin}=changeSpin(k,source,0,'pose',pose);
   assert.equal(spin.stages[0].pose,choices.includes(pose)?pose:source.stages[0].pose);
  }
 }
 for(const first of all)for(const last of all){
  const spin=customSpin('comb',{stages:[{pose:first,turns:2},{pose:last,turns:2,change:true}]});
  assert.equal(!spinIssue('comb',spin),spinFamily(first)!==spinFamily(last));
 }
 const first=customSpin('comb',{stages:[{pose:'up',turns:2},{pose:'biellmann',turns:2}]});
 assert.ok(spinIssue('comb',first));
 assert.equal(spinIssue('comb',changeSpin('comb',first,1,'add').spin),'');
 assert.equal(first.stages.length,2);
});

test('program, replay and authored preset validation all reject a one-family combination',t=>{
 const item=(k,...poses)=>({k,spin:{stages:poses.map(pose=>({pose,turns:2}))}});
 const invalid=item('comb','up','layback');
 for(const spin of [invalid,item('flyComb','camel'),item('layoverCombo','low','pancake')]){
  assert.throws(()=>readProgram(JSON.stringify([spin])));
  assert.throws(()=>readReplay(writeReplay(coachRecord(simulate([spin]),'Test'))));
 }
 const valid=item('comb','layback','low');
 assert.equal(readProgram(JSON.stringify([valid])).items[0].spin.stages.length,2);
 const fixture=contentFixture(t);
 fixture.rejects('programs/SP01',[
  [p=>p[0]=invalid,/combination requires two basic positions/],
  [p=>p[0]=item('sit','camel'),/: spin/]
 ]);
});

test('the spin dialog blocks invalid combinations without discarding work and omits secondary reset and command controls',t=>{
 const source=entry('comb');
 const {dialog,get,control,click,commits}=sequenceFixture(t,editSpin,source);
 const change=pose=>dialog.onchange({target:{dataset:{spin:'pose'},value:pose}});
 const status=get('.stepBottom').previous;
 const before=get('#stepDuration').textContent;
 assert.ok(before.startsWith(translate('Automatic')));
 assert.ok(dialog.innerHTML.includes(translate('Combination Spin')));
 assert.doesNotMatch(dialog.innerHTML,/data-step-op="reset"/);
 assert.doesNotMatch(get('#stepPanel').innerHTML,/spinCues|inputChord|moveToken/);
 click({stepOp:'delete'});click({stepOp:'delete'});
 assert.ok(control('apply').disabled);
 assert.ok(status.textContent);
 click({stepOp:'apply'});
 assert.ok(dialog.open);
 assert.deepEqual(commits,[]);
 click({stepOp:'add'});
 assert.equal(control('apply').disabled,false);
 change('layback');
 assert.ok(control('apply').disabled);
 change('low');
 assert.equal(status.textContent,'');
 assert.ok(get('#stepDuration').textContent.startsWith(translate('Custom')));
 click({stepOp:'apply'});
 assert.deepEqual(commits[0].spin.stages.map(s=>s.pose),['up','low']);
 assert.equal(commits[0].k,source.k);
 assert.ok(!source.spin);
});

test('spin count accepts a bounded integer without replacing the field or committing an empty edit',t=>{
 const source=entry('upright');
 const {dialog,get,click,type,commits}=sequenceFixture(t,editSpin,source);
 const key='[data-spin="turns"]',field=get(key),panel=get('#stepPanel');
 assert.match(panel.innerHTML,/<input type="number" data-spin="turns"[^>]+step="1"/);
 for(const label of ['Y Spin','I Spin'])assert.ok(panel.innerHTML.includes(translate(label)));
 const initial=get('#stepDuration').textContent;
 type(key,'');
 assert.equal(get('#stepDuration').textContent,initial);
 assert.equal(type(key,0),'1');
 assert.equal(type(key,maxTurns+10),String(maxTurns));
 assert.equal(type(key,4.6),'5');
 panel.innerHTML='input still focused';
 for(const value of ['1','12']){
  field.value=value;
  dialog.input({target:field});
  assert.ok(get('#stepList').innerHTML.includes('×'+value+'</b>'));
  assert.equal(panel.innerHTML,'input still focused');
 }
 click({stepOp:'apply'});
 assert.equal(commits[0].spin.stages[0].turns,12);
 assert.ok(!source.spin);
});
