import test from 'node:test';
import {isolateLocale} from '../support/locale.mjs';
import assert from 'node:assert/strict';
import {contentFixture} from '../support/content.mjs';
import {badgeSession} from '../../client/badge-session.mjs';
import {badgeTasks,badgeRules} from '../../client/generated/badges.mjs';
import {jumps} from '../../client/generated/elements.mjs';
import {position} from '../../client/game.mjs';
import {positionText,setLocale} from '../../client/i18n.mjs';
import {drive,finishSkate} from '../support/badge.mjs';
import {wizard} from '../../client/catalog.mjs';

test.beforeEach(isolateLocale);

test('each localized jump goal names the exact takeoff edge displayed by the live judge',()=>{
 for(const [id,{kind,jump:code}] of Object.entries(badgeRules)){
  if(kind!=='jump')continue;
  for(const [lang,[,goal]] of Object.entries(badgeTasks[id])){
   setLocale(lang);
   const takeoff=positionText(position(jumps[code]));
   assert.ok(goal.includes(takeoff),id+' '+lang+' '+goal+' / '+takeoff);
  }
 }
});

test('badge YAML drives the start, translated goal, demo inputs and actual pass condition',async t=>{
 const {read,compile,load}=contentFixture(t);
 const rules=read('badge-rules');
 rules.required=4;
 rules.tasks.glide2.required=2;
 rules.tasks.glide2.goal.supports=['R','L'];
 rules.tasks.glide2.goal.seconds=.5;
 rules.tasks.glide6.goal.repetitions=3;
 rules.tasks.glide6.goal.jumps=['F','T','A'];
 rules.jumpDemo.rotations=[1,3];
 rules.tasks.pose6.goal.recoveryPerSecond=12;
 rules.tasks.link5.goal.jumpTurns=3;
 rules.tasks.link6.goal.threshold=22;
 rules.tasks.glide2.demo=[[33,'RK'],[77,'LK+RK']];
 Object.assign(rules.tasks.pose6.start,{speed:46,stamina:61});
 compile({'badge-rules':rules});
 const {badgeTasks,badgeRules}=await load('generated/badges');
 assert.equal(badgeRules.glide1.required,4);
 assert.equal(badgeRules.glide2.required,2);
 assert.match(badgeTasks.glide2.ko[1],/2회/);
 assert.match(badgeTasks.glide6.ko[1],/3회/);
 assert.equal(badgeRules.link6.required,1);
 assert.equal(badgeRules.jump1.required,2);
 assert.deepEqual(badgeRules.jump1.rotations,[1,3]);
 for(const [id,code] of [['jump1','T'],['jump2','S'],['jump5','Lz'],['jump6','A']]){
  for(const [name,text] of Object.values(badgeTasks[id])){
   assert.ok(text.includes('1'+code+' → 3'+code),text);
   assert.doesNotMatch(name+text,/\{[^}]+\}/);
  }
 }
 assert.match(badgeTasks.glide6.en[1],/Flip → Toe Loop → Axel/);
 assert.match(badgeTasks.glide6.ko[1],/플립 → 토루프 → 악셀/);
 for(const [,condition] of Object.values(badgeTasks.link5))assert.match(condition,/3T/);
 for(const [,condition] of Object.values(badgeTasks.link6)){
  assert.match(condition,/22/);
  assert.match(condition,/48/);
  assert.match(condition,/Wizard Waltz/);
 }
 const {createTrial}=await load('badge-engine'),{demoTape}=await load('badge-demo');
 const entries=createTrial('glide6');
 assert.equal(entries.game.progressTotal,9);
 const {game:g,state}=createTrial('glide2');
 for(const pair of Object.values(badgeTasks.glide2))assert.match(pair[1],/0\.5/);
 const {events}=demoTape('glide2');
 assert.equal(events[0][0],33);
 for(const [at,code,down] of events){
  g.advance(at-g.now);g.input(code,!!down);
 }
 g.advance(120-g.now);assert.equal(state.done,false);
 g.advance(1);assert.equal(state.done,true);
 const {game}=createTrial('pose6');
 assert.equal(game.speed,46);assert.equal(game.stamina,61);
 assert.doesNotMatch(badgeTasks.pose6.ko[1],/초/);
 assert.equal(game.rule.recoveryPerSecond,12);
 const free=createTrial('link6');
 free.game.score=21;
 free.game.advance(demoTape('link6').end);finishSkate(free.game,free.game);
 assert.equal(free.state.successes,0);
 assert.equal(free.state.failed,true);
});

test('new tasks inherit field settings, keep stable IDs and follow authored order',async t=>{
 const {read,compile,load}=contentFixture(t);
 const rules=read('badge-rules'),copy=read('badges'),cards=read('badge-lessons');
 // Insert one extra task with a nonconsecutive ID before the other poses.
 // Moving its neighbors must never transfer an existing completion.
 rules.tasks={pose11:{...rules.tasks.pose1,guided:0},...rules.tasks};
 copy.pose11=copy.pose1;
 cards.pose11={...cards.pose1,heading:'Hint',live:null};
 Object.assign(rules.fields.pose,{required:4,guided:1});
 Object.assign(rules.tasks.pose1,{reset:false});
 compile({'badge-rules':rules,badges:copy,'badge-lessons':cards});
 const {badgeRules:compiled,lessons}=await load('generated/badges');
 const {badgeSession,badgeVersion,inField}=await load('badge-session');
 const {demoTape}=await load('badge-demo');
 assert.deepEqual(inField('pose').slice(0,2),['pose11','pose1']);
 assert.equal(compiled.pose11.ordinal,1);
 assert.equal(compiled.pose1.ordinal,2);
 assert.deepEqual(compiled.pose11.recall,[0,1,2,3]);
 assert.deepEqual(compiled.pose1.recall,[1,2,3]);
 assert.equal(compiled.pose11.reset,true);
 assert.equal(compiled.pose1.reset,false);
 assert.equal(lessons.pose11.live,null);
 assert.equal(lessons.pose11.heading,'Hint');
 const stored={v:badgeVersion,last:'pose1',passed:['pose1']};
 const shelf=badgeSession({saved:()=>stored,save:()=>true});
 assert.equal(shelf.selected,'pose1');
 assert.equal(shelf.successes('pose1'),4);
 assert.equal(shelf.successes('pose11'),0);
 shelf.select('pose11');
 const run=shelf.attempt();
 drive(run,run.game,demoTape(run.id));
 assert.equal(run.successes,1);
 assert.equal(run.game.foot,null);
 assert.equal(run.game.pose,'neutral');
});

test('the free skate demo lands clean jumps and hits the musical markers with live inputs',()=>{
 const shelf=badgeSession({saved:()=>null,save:()=>true});
 shelf.select('link6');
 const demo=shelf.attempt({kind:'demo'});
 demo.advance(wizard.durationFrames);finishSkate(demo);
 const markers=Object.fromEntries(wizard.markers.map(m=>[m.name,m.frame]));
 const jumps=demo.game.log.filter(r=>r.kind==='jump');
 assert.deepEqual(jumps.map(r=>r.label).reverse(),['2T','1A','1T','2F']);
 assert.equal(jumps[1].combo,1);
 assert.equal(demo.game.falls,0);
 assert.deepEqual(demo.game.log.filter(r=>r.kind==='spin').map(r=>r.verdict).reverse(),['9 rev','13 rev']);
 assert.equal(demo.game.result.tes,demo.game.score);
 assert.ok(demo.game.result.total>=demo.game.rule.threshold);
 for(const bar of ['bar13','bar17','bar25']){
  const entry=jumps.find(r=>r.lift===markers[bar]);
  assert.equal(entry?.quality,'perfect',bar);
 }
 assert.ok(demo.game.log.some(r=>r.kind==='spin'&&r.at===markers.finalBass));
 assert.equal(demo.state.done,true);
 assert.equal(shelf.successes('link6'),0);
});

test('the compiler rejects broken badge goals and demonstration cues',t=>{
 contentFixture(t).rejects('badge-rules',[
  [b=>b.required=0,/required/],
  [b=>b.tasks.pose6.goal.recoveryPerSecond=0,/pose6.*recoveryPerSecond/],
  [b=>b.tasks.link1.goal.jumps=['Eu','A'],/link1.*Axel/],
  [b=>b.tasks.link4.goal.sequence=['broken','broken'],/link4.*flying variation/],
  [b=>b.tasks.link5.goal.jumpTurns=9,/link5.*jump turns/],
  [b=>b.tasks.link5.goal.pushes=4,/link5.*pushes/],
  [b=>b.tasks.link6.goal.elements=['jump'],/link6.*elements/],
  [b=>b.progressVersion=0,/progressVersion/],
  [b=>b.fields.pose.guided=-1,/pose.*guided/],
  [b=>b.tasks.pose6.start.unlimitedStamina=true,/pose6.*stamina locked/],
  [b=>b.tasks.link6.start.unlimitedStamina=true,/link6.*stamina locked/],
  [b=>b.tasks.pose1.reset='always',/pose1.*reset/],
  [b=>b.fields.link.reset=1,/link.*reset/],
  [b=>b.timing.changeFootCueTurns=0,/timing/],
  [b=>b.jumpDemo.rotations=[1,3,2],/jumpDemo.rotations/],
  [b=>b.tasks.pose5.goal.preparation='invalid',/pose5.*preparation/],
  [b=>b.tasks.link5.required=1.5,/link5.*required/],
  [b=>b.tasks.link6.required=2,/link6.*required/],
  [b=>b.tasks.link6.goal.threshold=-1,/link6.*threshold/],
  [b=>b.tasks.glide1.goal.coastTicks=0,/glide1.*coastTicks/],
  [b=>b.tasks.glide2.goal.supports=['L'],/glide2.*supports/],
  [b=>b.tasks.glide2.goal.seconds=-1,/glide2.*seconds/],
  [b=>b.tasks.glide3.goal.seconds=0,/glide3.*seconds/],
  [b=>b.tasks.glide6.goal.repetitions=1.5,/glide6.*repetitions/],
  [b=>b.tasks.glide6.goal.jumps=['A','A','F'],/glide6.*duplicate/],
  [b=>b.tasks.glide6.start.entry='LFO',/glide6.*start flat/],
  [b=>b.tasks.step6.demo=[[35,'↓↘→+Turn'],[80,'Turn Release']],/step6.*hold/],
  [b=>b.tasks.link6.demo[0][0]='barZ-14',/link6.*marker/],
  [b=>b.tasks.link2.goal.jumps=['A','F'],/link2.*incompatible/],
  [b=>b.tasks.link2.goal.jumps=['A','Eu'],/link2.*jump chain/],
  [b=>b.tasks.spin5.goal.pose='invalid',/spin5.*spin pose/],
  [b=>b.tasks.step1.goal.step='missing',/step1.*unknown step/]
 ]);
});
