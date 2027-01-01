import test from 'node:test';
import assert from 'node:assert/strict';
import {contentFixture} from '../support/content.mjs';
import {choreography,phraseDefinitions,jumps,sections} from '../../client/generated/elements.mjs';
import {poseInfo} from '../../client/rig/poses.mjs';
import {entry,simulate} from '../../client/plan.mjs';
import {locales} from '../../client/i18n.mjs';

test('all authored shapes map to poses and all spin recipes can exit on a blade',()=>{
 const rigNames=[...Object.values(phraseDefinitions),...Object.values(jumps)].map(item=>item.rig);
 for(const family of Object.values(choreography.bindings))rigNames.push(...Object.values(family).flat());
 for(const name of rigNames)assert.ok(Object.hasOwn(poseInfo,name.replace(/~$/,'')),name);
 for(const [key,spec] of Object.entries(sections['Spins'])){
  const run=simulate([entry(key)],{speed:100});
  const row=run.rows[0],last=run.play(run.end);
  assert.ok(row.spinStart!=null&&row.spinEnd>row.spinStart,key);
  assert.ok(!last.spin&&last.foot,key);
  if(spec.change)assert.equal(run.play(row.spinStart+spec.actions.find(a=>a.action==='variation').tick+1).pose,spec.change.pose,key);
 }
});

test('the localized editing choices match the YAML options',()=>{
 for(const key of ['gazes','leads','joins','endings','accents','gestures','paths','transitions']){
  for(const name of Object.values(choreography[key])){
   for(const lang of Object.keys(locales))assert.ok(locales[lang].messages[name],lang+' '+name);
  }
 }
});

test('a new phrase and spin compile into usable elements without runtime edits',async t=>{
 const {read,compile,load}=contentFixture(t);
 const lines=read('phrases'),elements=read('elements');
 lines.sampleLine={name:'Sample Move',rig:'arabesque',gesture:'wings',gaze:'high'};
 elements['Spins'].sampleSpin={
  name:'Sample Spin',default:4,max:8,entry:'↑',
  actions:[{tick:25,action:'hold',direction:'↓'},{part:1,action:'release'}]
 };
 compile({phrases:lines,elements});
 const {groups,phrases,entry,simulate}=await load('plan');
 assert.equal(phrases.sampleLine,'Sample Move');
 assert.ok(groups['Spins'].includes('sampleSpin'));
 const line={...entry('gap',2),phrase:'sampleLine'};
 const run=simulate([line,entry('sampleSpin')],{speed:90});
 assert.equal(run.issues,0);
 assert.equal(run.play(60).choreo.phrase,'sampleLine');
 assert.equal(run.play(run.end).lastAction.kind,'spin');
});

test('the compiler rejects duplicate authoring keys and missing translation variables',t=>{
 const {read,compile}=contentFixture(t);
 const language=read('locales/en');
 const key=Object.keys(language.messages).find(key=>/\{\w+\}/.test(key));
 language.messages[key]='Translation missing a placeholder';
 compile({'locales/en':language},/placeholders/);
 compile({phrases:'sampleLine: {}\nsampleLine: {}\n'},/Duplicate.*sampleLine/);
});

test('multi-direction motions in techniques, practice and badge demos require cardinal finishes',t=>{
 const {rejects}=contentFixture(t),error=/motion must end on a cardinal direction/;
 rejects('jumps',[[data=>data.Lo.motion='→↓↘',error]]);
 rejects('elements',[[data=>data['Spins'].attitude.change.motion='↓←↙',error]]);
 rejects('commands',[
  [data=>data['Linked Moves'][0].cmd='←+LK › Turn › →↑↗+Jump',error],
  [data=>data['Spins'][0].practice={pre:['←↑↖+Pose']},error]
 ]);
 rejects('badge-rules',[[data=>data.tasks.spin1.demo[0][1]='→↓↘+LK+RK',error]]);
});

test('exhibitions validate links and phrase names like competition programs',t=>{
 contentFixture(t).rejects('programs/EX01',[
  [p=>p[0]={k:'T',n:3,link:true},/EX01\.yml .*: link/],
  [p=>p[0]={k:'gap',n:2,phrase:'missing'},/EX01\.yml .*: missing/]
 ]);
});

test('session settings change the actual countdown, sample cues and file limits together',async ctx=>{
 const {read,compile,load}=contentFixture(ctx);
 const settings=read('session');
 Object.assign(settings.timing,{readyMs:100,countFrom:2,countMs:200});
 settings.workspace.titleLength=8;
 settings.practice.demo.leadTicks=21;
 compile({session:settings});
 const {CountIn}=await load('time'),cue=new CountIn();
 assert.deepEqual([99,1,200,200].map(ms=>cue.advance(ms)),['Ready',2,1,0]);
 const {demonstration,drills}=await load('training');
 assert.equal(demonstration(drills[0]).practiceCues[0].at,21);
 const {readSnapshot}=await load('draft'),{coachRecord}=await load('replay');
 const draft={items:[{k:'gap',n:2}],name:'123456789'};
 assert.equal(readSnapshot(draft).name,'12345678');
 assert.equal(coachRecord(draft,draft.name).name,'12345678');
});

test('session compiler rejects a wrong-format default, a fractional countdown and unsafe limits',ctx=>{
 contentFixture(ctx).rejects('session',[
  [s=>s.defaultTracks.SP='FS02',/session.yml: defaultTracks/],
  [s=>s.timing.countFrom=2.5,/timing.countFrom/],
  [s=>s.workspace.undoDepth=-1,/workspace.undoDepth/],
  [s=>s.practice.demo.directionTicks=0,/practice.directionTicks/]
 ]);
});

test('the compiler catches corrupted copy, inconsistent keys and unbound parameters',t=>{
 const {rejects}=contentFixture(t);
 rejects('locales/de',[
  [v=>v.messages.Practice='연습',/untranslated Korean/],
  [v=>v.messages['Jumps']='Sprung {count',/malformed placeholders/],
  [v=>v.keymap.guide='\ufffd',/malformed/],
  [v=>v.jumpStyle='invalid',/jumpStyle/]
 ]);
 rejects('locales/ko',[
  [v=>v.messages.Unknown='미등록 키',/Unknown/],
  [v=>delete v.messages.Axel,/Axel/]
 ]);
 rejects('badges',[[v=>v.glide1.en[0]='교대 가속',/untranslated Korean/]]);
});
