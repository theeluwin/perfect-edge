import test from 'node:test';
import assert from 'node:assert/strict';
import {Game} from '../../client/game.mjs';
import {launch,targets,jumpsByCode} from '../../client/physics.mjs';
import {locales,setLocale,t} from '../../client/i18n.mjs';
import {TICKS} from '../../client/time.mjs';
import {spinGroups} from '../../client/spins.mjs';
import {sections} from '../../client/generated/elements.mjs';
import {stepKeys} from '../../client/steps.mjs';
import {isolateLocale} from '../support/locale.mjs';
import {catalogue as goals} from '../../client/plush-catalogue.mjs';
import {earnedGoals} from '../../client/plush-goals.mjs';

test.beforeEach(isolateLocale);
function match(format='SP'){
 const g=new Game('match',format);
 g.setMusicLimit(380);g.speed=100;
 return g;
}
function finish(g){
 g.advance(900);
 assert.ok(g.ended);
 return earnedGoals(g).map(goal=>goal.id);
}
test('each plush has a unique, localized condition and stable identity',()=>{
 assert.equal(goals.length,100);
 assert.equal(new Set(goals.map(g=>g.id)).size,100);
 for(const lang of Object.keys(locales)){
  setLocale(lang);
  const labels=goals.map(goal=>goal.label());
  assert.equal(new Set(labels).size,100,lang);
  for(const goal of goals){
   const title=goal.title(),detail=goal.detail(),label=goal.label();
   assert.ok(title);
   assert.equal(typeof detail,'string');
   assert.equal(!!detail,/^(arm|spin|glide)-/.test(goal.id),goal.id);
   assert.equal(label,detail?title+' · '+detail:title);
   if(goal.group==='jump')assert.ok(!label.includes(' · '+t('Clean'))&&!label.includes('SEQ'),goal.id);
   assert.doesNotMatch(label,/undefined|[{}≥<>]/);
   if(lang!=='ko')assert.doesNotMatch(label,/[가-힣]/);
  }
 }
});
test('the album separates the skill from its minimum and omits score sheet annotations',()=>{
 setLocale('ko');
 const item=id=>goals.find(goal=>goal.id===id);
 assert.equal(item('jump-1A').label(),'1A · 악셀');
 assert.equal(item('jump-1Eu').label(),'1Eu · 오일러');
 assert.equal(item('chain-2A-2A').label(),'2A + 2A');
 assert.equal(item('arm-rippon').title(),'리폰');
 assert.equal(item('arm-rippon').detail(),'2회전 이상');
 assert.equal(item('spin-up').detail(),'6회전 이상');
 assert.equal(item('spin-changeCamel').detail(),'각 발 6회전 이상');
 assert.equal(item('spin-changeCombo').detail(),'각 자세 6회전 이상');
 assert.equal(item('glide-camel').detail(),'3초 이상');
 setLocale('en');
 assert.equal(item('arm-rippon').title(),'Rippon');
 assert.equal(item('arm-rippon').detail(),t('At Least {n} rev',{n:2}));
});
test('no partial match, early cut or non-competition run earns a plush',()=>{
 const g=match();
 g.act('Pose',6);g.advance(75);
 assert.ok(g.log.length);
 assert.deepEqual(earnedGoals(g),[]);
 g.stopEarly();assert.deepEqual(finish(g),[]);
 for(const mode of ['practice','plan','badge'])assert.deepEqual(earnedGoals({...g,mode,stoppedAt:null}),[]);
 assert.deepEqual(finish(match('SP')),['finish-SP']);
 assert.deepEqual(finish(match('FS')),['finish-FS']);
});

// Use actual entry edges, costs and fractional contacts on the competition
// clock. Only the opening stance and speed are supplied by the fixture.
function jumps(chain,variant='normal'){
 const g=match();
 for(const [i,token] of chain.split('-').entries()){
  const n=Number(token[0]),code=token.slice(1),{foot,edge,back,seq}=jumpsByCode[code];
  if(!i)Object.assign(g,{foot,edge,back});
  else{
   g.advance(15);
   if(code==='A'){g.act('Turn',2,'','L');g.advance(18)}
  }
  g.act('Jump',5,seq);
  const a=g.air;
  assert.equal(a.trick.code,code);
  if(n>=2){
   const target=targets(launch(code,a.jump.speed,a.jump.stamina,i,variant)).find(t=>t.turns===n);
   g.advance(a.lift-g.now+target.close);g.axis(true,variant);
   g.advance(target.open-target.close);g.axis(false);
  }
  g.advance(a.lift+a.jump.frames-g.now);
 }
 return g;
}
test('each clean jump, arm position and combination can be earned in a match',()=>{
 for(const {id,group} of goals){
  if(group!=='jump')continue;
  const [kind,...parts]=id.split('-');
  const g=kind==='arm'?jumps('2T',parts[0]):jumps(parts.join('-'));
  const ids=finish(g);
  assert.ok(ids.includes(id),id);
  if(kind==='chain')assert.equal(ids[0],id);
 }
});
test('every leg must be clean and linked even when the next landing is perfect',()=>{
 for(const i of [0,1,2]){
  const g=jumps('1A-1Eu-1F');
  g.log[i].quality='warn';
  assert.ok(!finish(g).includes('chain-1A-1Eu-1F'));
 }
 const g=jumps('1T-1T');
 g.log[0].combo=0;
 assert.deepEqual(finish(g),['jump-1T','finish-SP']);
});
test('a spin requires a held segment, including each foot of a change',()=>{
 function run(pose,other,change=false,flying=false){
  const g=match();
  g.setPose(pose);g.act(flying?'Fly':'AK',5,'236');
  g.advance(160);
  if(change)g.act('RK');
  if(other)g.setPose(other);
  g.advance(other?160:1);g.act('Turn');
  return finish(g);
 }
 for(const pose of Object.values(spinGroups).flat())assert.ok(run(pose).includes('spin-'+pose),pose);
 for(const [pose,other,change,flying,id] of [
  ['camel',null,false,true,'flyCamel'],['low',null,false,true,'flySit'],
  ['camel','camel',true,false,'changeCamel'],['camel','low',false,false,'combo'],
  ['camel','up',true,false,'changeCombo']
 ])assert.ok(run(pose,other,change,flying).includes('spin-'+id),id);
 assert.ok(run('camel','up',true).includes('spin-combo'));
 assert.deepEqual(run('camel',null,true),['spin-camel','finish-SP']);
 const g=match();g.startSpin();g.advance(5);g.endSpin();
 assert.deepEqual(finish(g),['finish-SP']);
});
test('the first six-turn tick qualifies, but shorter segments never pool across feet or poses',()=>{
 function spin(){
  const g=match();g.act('Pose',6);g.act('AK',5,'214');
  return g;
 }
 const complete=spin();
 while(Math.abs(complete.spin.turns)<6)complete.advance(1);
 const early=spin();early.advance(complete.now-1);
 for(const [g,qualified] of [[early,false],[complete,true]]){
  g.act('Turn');
  assert.ok(g.log[0].score>0);
  assert.equal(finish(g).includes('spin-camel'),qualified);
 }
 for(const change of ['foot','pose']){
  const g=spin();
  g.advance(90);
  if(change==='foot')g.act('RK');else g.act('Pose',2);
  g.advance(90);
  assert.equal(g.spin.segments.length,2);
  assert.ok(Math.abs(g.spin.turns)>6&&g.spin.segments.every(s=>s.turns<6));
  g.act('Turn');
  assert.deepEqual(finish(g),['finish-SP']);
 }
 const g=spin();g.advance(160);g.act('RK');g.act('Pose',2);g.advance(90);g.act('Turn');
 assert.deepEqual(finish(g),['spin-camel','finish-SP']);
});
test('the one-second glide call stays on the score sheet but only three continuous seconds earn a plush',()=>{
 for(const duration of [TICKS,3*TICKS-.25,3*TICKS]){
  const g=match();g.act('Pose',6);g.advance(duration);
  const score=g.score;
  assert.ok(score>0);
  g.act('Pose');
  assert.equal(finish(g).includes('glide-camel'),duration===3*TICKS);
  assert.equal(g.score,score);
  assert.equal(g.log.length,1);
  assert.equal(g.log[0].heldTicks,duration);
 }
 const cut=match();cut.setMusicLimit(3*TICKS-1);cut.act('Pose',6);
 assert.deepEqual(finish(cut),['finish-SP']);
 const release=match();release.speed=37;release.act('AK',6);
 assert.deepEqual(finish(release),['finish-SP']);
 assert.ok(release.log[0].heldTicks>0&&release.log[0].heldTicks<3*TICKS);
});
test('turning or spinning on the original pose interrupts a glide even when the next score is much later',()=>{
 const g=match();g.act('Pose',6);g.advance(90);
 g.act('AK',5,'236');g.advance(160);g.act('Turn');
 assert.deepEqual(finish(g),['spin-camel','finish-SP']);
 assert.equal(g.log[1].heldTicks,90);
 for(const duration of [3*TICKS-1,3*TICKS]){
  const run=match();run.act('Pose',6);run.advance(80);run.act('Turn',5,'236');
  run.advance(10);run.act('Turn');
  while(run.twizzle&&!run.ended)run.advance(1);
  assert.equal(run.pose,'camel');
  run.advance(duration);run.act('Pose');
  assert.equal(finish(run).includes('glide-camel'),duration===3*TICKS);
 }
});
test('the ledger identifies zero-point turns, direction, resolved glide holds and acrobatics',()=>{
 for(const key of stepKeys){
  const g=match();
  if(key==='curve'||key==='reverseCurve')g.act('LK',5,key==='curve'?'236':'214');
  else if(key==='twizzle')g.act('Turn',5,'236');
  else{
   const {entry,switchFoot}=sections['Steps'][key];
   g.act('Turn',entry,'',switchFoot?'R':null);
  }
  assert.ok(finish(g).includes('step-'+key),key);
 }
 for(const {id} of goals.filter(goal=>goal.id.startsWith('glide-'))){
  const g=match(),pose=id.slice(6);
  if(/^(bauer|lunge|eagle)/.test(pose))g.foot=null;
  g.setPose(pose==='bauerLay'?'bauerLayR':pose);
  assert.ok(finish(g).includes(id),id);
 }
 const short=match();short.act('Pose',6);short.advance(59);short.act('Pose');
 assert.deepEqual(finish(short),['finish-SP']);
 for(const stamina of [0,100]){
  const g=match();g.stamina=stamina;g.back=true;g.beginBackflip();
  assert.equal(finish(g).includes('acro-BF'),stamina===100);
 }
});
