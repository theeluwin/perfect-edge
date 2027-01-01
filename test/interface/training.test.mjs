import {controlLegend} from '../../client/control-legend.mjs';
import {canonicalKeys,directionRoles} from '../../client/keymap.mjs';
import {recordInputs} from '../../client/match-input.mjs';
import test from 'node:test';
import {isolateLocale} from '../support/locale.mjs';
import assert from 'node:assert/strict';
import {documentFixture} from '../support/browser.mjs';
import {Game,position} from '../../client/game.mjs';
import {jumpsByCode,targets} from '../../client/physics.mjs';
import {guide} from '../../client/guide.mjs';
import {drills,monitor,demonstration,createTrainer} from '../../client/training.mjs';
import {setLocale} from '../../client/i18n.mjs';

test.beforeEach(isolateLocale);

const named=name=>drills.find(d=>d.name===name);
function perform(name,stride=1,goal=2,targets=[name]){
 const g=demonstration(named(name),goal);
 const watchers=targets.map(d=>monitor(named(d),g,goal));
 while(g.now<g.demoEnd){g.advance(stride);for(const w of watchers)w.update(g)}
 return {g,counts:watchers.map(x=>x.track.count)};
}

test('every guide entry has a repeatable demonstration resolved through real inputs',()=>{
 assert.deepEqual(drills.map(d=>d.name),guide.map(d=>d.name));
 assert.equal(new Set(drills.map(d=>d.id)).size,drills.length);
 assert.equal(new Set(drills.map(d=>d.name)).size,guide.length);
 for(const {name} of drills)for(const stride of [1,3,6,9]){
  const {g,counts}=perform(name,stride);
  assert.equal(counts[0],1,name+' at '+stride+' ticks');
  assert.ok(g.events.length>0);
  assert.equal(g.falls,0);
  assert.equal(g.held.size,0);
  assert.ok(!g.pending&&!g.air&&!g.spin&&!g.twizzle);
 }
});
test('practice demonstrations show the hold before releasing raised arms',()=>{
 for(const [name,hold] of [['Pull In and Open','Arm Hold'],['Tano','↖+Arm Hold'],['Rippon','↑+Arm Hold']]){
  const cues=demonstration(named(name)).practiceCues.map(step=>step.cmd);
  assert.deepEqual(cues.slice(-2),[hold,'Arm Release'],name);
 }
});

test('practice checks rotation, jump identity and real combination status',()=>{
 for(const d of drills.filter(d=>d.code))for(const goal of d.code==='Eu'?[1]:[1,2,3,4]){
  const {g,counts}=perform(d.name,2,goal);
  assert.equal(counts[0],1);
  assert.equal(g.last.trick.code,d.code);
  assert.equal(g.last.turns,goal);
  assert.equal(g.last.quality,'perfect',d.name);
 }
 assert.deepEqual(perform('Axel',1,2,['Flip','Toe Loop','Axel · Toe Loop','Rippon']).counts,[0,0,0,0]);
 assert.deepEqual(perform('Toe Loop · Mohawk · Axel',1,2,['Jump Sequence','Axel · Toe Loop']).counts,[1,0]);
 const g=demonstration(named('Axel'),2),m=monitor(named('Axel'),g,3);
 g.advance(g.demoEnd);m.update(g);
 assert.equal(m.track.count,0);
});

test('identical commands on different edges or in different phases do not count as the same skill',()=>{
 const rejected=[
  ['Left-Foot Curve','Left-Foot Reverse Curve','Right-Foot Curve'],
  ['Reverse Twizzle','Twizzle','Turning Rise'],
  ['Choctaw · S Step','Mohawk · C Step','Three-Turn'],
  ['Camel','Flying Camel','Spiral','Hop to Camel'],
  ['Two-Handed Catch-Foot Camel','Catch-Foot Camel','Two-Handed Catch-Foot Spiral'],
  ['Yuna Spin','Illusion Spin','Biellmann','Broken Leg Spin'],
  ['Outside Spread Eagle','Inside Spread Eagle','Two-Foot Glide'],
  ['Layback Ina Bauer','Ina Bauer · Arms Up'],
  ['Change of Foot','Jumped Change of Foot','Spin Hop'],
  ['Tano','Rippon'],['Rippon','Tano']
 ];
 for(const [name,...others] of rejected){
  assert.deepEqual(perform(name,1,2,others).counts,others.map(()=>0),name);
 }
});

test('a hold counts once and cannot be farmed by pausing or by matching the starting stance',()=>{
 const g=new Game();
 const m=monitor(named('Spiral'),g),l=monitor(named('Left Outside Edge'),g);
 g.advance(600);l.update(g);
 assert.equal(l.track.count,0);
 g.act('Pose',6);m.update(g);g.advance(59);m.update(g);
 assert.equal(m.track.count,0);
 g.advance(1);m.update(g);m.update(g);g.advance(200);m.update(g);
 assert.equal(m.track.count,1);
 g.act('Pose',5);m.update(g);g.act('Pose',6);m.update(g);g.advance(61);m.update(g);
 assert.equal(m.track.count,2);
});

test('a saved jump restores its entry and goal while the practice log and score stay intact',t=>{
 documentFixture(t);
 const data=new Map();
 let g=new Game();
 g.startPractice();
 g.act('Jump',6,'236');
 g.advance(Math.ceil(g.air.lift+g.air.jump.frames));
 assert.ok(g.link&&g.busy&&g.score>0);
 const score=g.score,now=g.now,log=g.log.slice(),distance=g.distance;
 const options={game:()=>g,refresh(){},saved:(k,d)=>data.get(k)||d,save:(k,v)=>data.set(k,v)};
 const trainer=createTrainer(options);
 trainer.reset(g);trainer.select(named('Lutz').index);trainer.goals(4);
 assert.ok(!g.link&&!g.busy&&!g.last);
 assert.equal(g.lastAction,log[0]);
 assert.equal(position(g),position(jumpsByCode.Lz));
 assert.equal(g.pinned.code,'Lz');assert.equal(g.goal,4);
 assert.ok(targets(g.preview).some(x=>x.turns===4));
 const trial=trainer.example();trial.advance(trial.demoEnd);trainer.paint(trial,true);
 assert.equal(position(g),position(jumpsByCode.Lz));assert.equal(g.score,score);
 assert.deepEqual(g.log,log);assert.equal(g.distance,distance);
 assert.equal(g.now,now);assert.equal(trial.last.label,'4Lz');
 g=new Game();g.startPractice();
 const again=createTrainer(options);again.reset(g);
 assert.equal(g.pinned.code,'Lz');assert.equal(g.goal,4);
 assert.equal(position(g),position(jumpsByCode.Lz));
 assert.ok(targets(g.preview).some(x=>x.turns===4));
 for(const lang of ['ko','en','ja']){
  setLocale(lang);
  for(const d of drills){
   const expected=position(d.code?jumpsByCode[d.code]:g);
   again.select(d.index);again.update(g);
   const {measure,hint}=again.paint(g);
   assert.equal(!!measure,!d.jumps);
   assert.equal(position(g),expected);
   assert.ok(hint.length>0);
   if(lang!=='ko')assert.doesNotMatch(hint,/[가-힣]/);
  }
 }
});

test('the displayed command alone launches each solo jump after waiting or selecting it again',ctx=>{
 documentFixture(ctx);
 const g=new Game();
 g.startPractice();
 let resets=0;
 const trainer=createTrainer({game:()=>g,refresh(){},saved:()=>null,save(){},resetInputs(){resets++}});
 function enter(d){
  for(const arrow of d.cmd.split('+')[0]){
   const next=directionRoles[arrow].map(role=>canonicalKeys[role]);
   for(const code of g.held)if(!next.includes(code))g.input(code,false);
   for(const code of next)g.input(code,true);
   g.advance(3);
  }
  g.input('Space',true);
  assert.equal(g.air?.trick.code,d.code);
  assert.equal(g.air.combo,0);
 }
 const jumps=drills.filter(d=>d.code);
 for(const d of jumps){
  trainer.select(d.index);
  const speed=g.speed;
  g.advance(600);trainer.update(g);
  assert.equal(g.speed,speed);
  enter(d);
  g.advance(16);
  g.act('Jump',6,'236');
  g.input('KeyS',true);
  assert.ok(g.queue.length);
  trainer.select(d.index);
  assert.ok(!g.air&&!g.busy&&!g.link&&!g.armBuffer&&!g.handDir);
  assert.equal(g.held.size+g.queue.length+g.moves.length+g.events.length,0);
  assert.deepEqual(g.arms,{L:'free',R:'free'});
  enter(d);
 }
 assert.equal(resets,2*jumps.length);
 assert.equal(g.log.length,0);
 assert.equal(g.unlimitedStamina,true);
});

test('only solo jump rows cancel a spin, stale pose, pending chord and shortage',ctx=>{
 documentFixture(ctx);
 const g=new Game();
 const trainer=createTrainer({game:()=>g,refresh(){},saved:()=>null,save(){}});
 g.act('Pose',6);g.startSpin();g.advance(20);
 g.input('KeyD',true);
 g.reportShortage({speed:true});
 const {spin,pose,pending}=g;
 assert.ok(spin&&pending);
 for(const name of ['Spiral','Three-Turn · Flip','Axel · Toe Loop']){
  trainer.select(named(name).index);
  assert.equal(g.spin,spin);assert.equal(g.pose,pose);assert.equal(g.pending,pending);
 }
 trainer.select(named('Flip').index);
 assert.ok(!g.spin&&!g.pending&&!g.shortage&&!g.note);
 assert.equal(g.pose,'neutral');
 g.act('Jump',6,'236');
 assert.equal(g.air?.trick.code,'F');
});

test('saved spin and combination routes still select the same drill after the Loop change',t=>{
 documentFixture(t);
 const g=new Game();
 for(const d of drills.filter(d=>d.id.includes('→↘↓+'))){
  const id=d.id.replaceAll('→↘↓+','→↓↘+');
  let saved;
  const trainer=createTrainer({game:()=>g,refresh(){},saved:()=>({id,goal:3}),save:(_,value)=>saved=value});
  trainer.goals(4);
  assert.equal(saved.id,d.id);
 }
});

test('an exhausted jump example can finish without a reachable release window',()=>{
 const g=demonstration(named('Axel'),4,{stamina:0,fixed:false});
 g.advance(g.demoEnd);
 assert.equal(g.held.size,0);
 assert.equal(g.air,null);
});

test('the practice title shows one persistent success mark only for the active target',t=>{
 setLocale('ko');
 const get=documentFixture(t),g=new Game();
 const trainer=createTrainer({game:()=>g,refresh(){},saved:()=>null,save(){}});
 trainer.select(named('Spiral').index);
 trainer.paint(g);
 const heading=get('drill').children.find(e=>e.className==='drillHeading');
 const [name,check]=heading.children;
 assert.equal(name.textContent,'스파이럴');
 assert.match(check.innerHTML,/#checkMark/);
 assert.equal(check.getAttribute('aria-label'),'성공');
 assert.equal(check.hidden,true);
 const demo=trainer.example();demo.advance(demo.demoEnd);
 trainer.paint(demo,true);assert.equal(check.hidden,true);
 trainer.paint(g);assert.equal(check.hidden,true);
 g.act('Pose',6);trainer.update(g);g.advance(60);trainer.update(g);trainer.paint(g);
 assert.equal(check.hidden,false);
 g.advance(180);trainer.update(g);trainer.paint(g);
 assert.equal(check.hidden,false);
 setLocale('en');trainer.paint(g);
 assert.equal(check.getAttribute('aria-label'),'Success');
 assert.equal(check.hidden,false);
 trainer.select(named('Axel').index);trainer.paint(g);
 assert.equal(check.hidden,true);
});

test('combo practice checks two turns per named position on the intended feet, even between monitor updates',()=>{
 const d=named('Camel · Sit · Upright');
 function routine(camel,sit,up,{swap=true,step=true}={}){
  const g=new Game(),m=monitor(d,g);
  function act(t,...args){g.act(...args);g.advance(t);if(step)m.update(g)}
  act(17,'Pose',6);
  act(camel,'AK',6,'236');
  m.update(g);
  act(sit,'Pose',2);
  if(swap)act(4,'RK');
  act(up,'Pose',8);
  act(1,'Turn');
  m.update(g);
  return m.track.count;
 }
 assert.equal(routine(3,2,125),0);
 assert.equal(routine(70,26,75),0);
 assert.equal(routine(75,75,6),0);
 assert.equal(routine(75,75,75,{swap:false}),0);
 assert.equal(routine(75,75,75,{step:false}),1);
 assert.equal(routine(75,75,75),1);
});

test('a drill keeps each diagonal in the command, with remapped keys only in its tooltip',ctx=>{
 const get=documentFixture(ctx),g=new Game();
 let layout=controlLegend();
 const trainer=createTrainer({game:()=>g,refresh(){},saved:()=>null,save(){},controls:()=>layout});
 trainer.select(named('Loop').index);
 const command=get('drill').children.find(el=>el.className==='drillCommand');
 const read=()=>{
  trainer.paint(g);
  assert.equal(command.children.length,1);
  const chord=command.children[0].children[0].children[0].innerHTML;
  assert.match(chord,/>→↘↓<.*>Jump</);
  return chord;
 };
 assert.match(read(),/title="→ › ↓ \+ → › ↓ › Space"/);
 layout=controlLegend({Down:'KeyS',Right:'KeyD',Jump:'KeyJ'});
 assert.match(read(),/title="D › S \+ D › S › J"/);
 document.body={classList:{contains:cls=>cls==='phoneControls'}};
 assert.doesNotMatch(read(),/title=/);
 assert.equal(g.pinned.code,'Lo');
 trainer.select(named('Raise Arms').index);trainer.paint(g);
 assert.equal(command.children.length,1);
 trainer.select(named('Lutz · Euler · Salchow').index);trainer.paint(g);
 const [first,...rest]=command.children[0].children;
 assert.match(first.children[0].innerHTML,/>→<.*>\+<.*>LK</);
 assert.deepEqual(rest.map(step=>step.children[0].textContent),['»','»','»','»']);
 assert.match(rest[1].lastElementChild.children[0].innerHTML,/>→↘↓↙←<.*>›<.*>Jump</);
});

test('jump checks track each requirement independently and never award the target',ctx=>{
 setLocale('ko');
 const get=documentFixture(ctx),g=new Game();
 const trainer=createTrainer({game:()=>g,refresh(){},saved:()=>null,save(){}});
 const panel=kind=>get('drill').children.find(el=>el.className===kind);
 const checks=panel('entryChecks'),success=panel('drillHeading').children[1];
 const met=()=>[...checks.innerHTML.matchAll(/class="condition met">.*?<\/svg>([^<]*)</g)].map(m=>m[1]);
 trainer.select(named('Loop').index);
 trainer.goals(3);g.speed=65;trainer.paint(g);
 assert.match(checks.innerHTML,/<strong>3Lo<\/strong>/);
 assert.deepEqual(met(),['오른발','후진','아웃','속도 ≥ 65']);
 assert.equal(success.hidden,true);
 Object.assign(g,{foot:'L',edge:'Inside',speed:64.99});
 trainer.paint(g);
 assert.deepEqual(met(),['후진']);
 Object.assign(g,{foot:null,back:false,edge:'Outside'});
 trainer.paint(g);
 assert.deepEqual(met(),[]);
 trainer.goals(2);trainer.paint(g);
 assert.match(checks.innerHTML,/<strong>2Lo<\/strong>/);
 assert.deepEqual(met(),['속도 ≥ 20']);
 trainer.select(named('Euler').index);trainer.paint(g);
 assert.match(checks.innerHTML,/<strong>1Eu<\/strong>/);
 setLocale('en');trainer.paint(g);
 assert.deepEqual(met(),['Right Foot','Backward','Outside','Speed ≥ 20']);
 trainer.select(named('Raise Arms').index);trainer.paint(g);
 assert.equal(checks.innerHTML,'');
});

test('practice follows each combination take-off, including the Euler, without crediting a demo',ctx=>{
 const get=documentFixture(ctx),g=new Game();
 const trainer=createTrainer({game:()=>g,refresh(){},saved:()=>null,save(){}});
 trainer.select(named('Axel · Euler · Flip').index);
 const demo=trainer.example(),seen=new Set();
 const checks=get('drill').children.find(el=>el.className==='entryChecks');
 while(demo.now<demo.demoEnd){
  trainer.paint(demo,true);
  if(demo.air){
   assert.match(checks.innerHTML,new RegExp('<strong>'+demo.air.trick.code+'</strong>'));
   seen.add(demo.air.trick.code);
  }
  demo.advance(3);
 }
 assert.deepEqual([...seen],['A','Eu','F']);
 assert.equal(get('drill').children.find(el=>el.className==='drillHeading').children[1].hidden,true);
});

test('a spin uses its entry speed while the hold check waits for two full turns',ctx=>{
 setLocale('ko');
 const get=documentFixture(ctx),g=new Game();
 const trainer=createTrainer({game:()=>g,refresh(){},saved:()=>null,save(){}});
 trainer.select(named('Stationary Spin').index);
 const checks=get('drill').children.find(el=>el.className==='entryChecks');
 g.startSpin();trainer.update(g);trainer.paint(g);
 assert.equal(g.speed,0);
 assert.equal(checks.innerHTML.match(/condition met/g).length,2);
 assert.match(checks.innerHTML,/2회전 유지/);
 g.advance(60);
 trainer.update(g);trainer.paint(g);
 assert.equal(checks.innerHTML.match(/condition met/g).length,3);
});

test('a loop rolls from right through down-right to down across keyboard layouts',()=>{
 for(const layout of [controlLegend(),controlLegend({Left:'KeyA',Up:'KeyW',Down:'KeyS',Right:'KeyD',Jump:'KeyJ'}),
  controlLegend({Down:'Slash',Right:'Numpad6',Jump:'NumpadEnter'})]){
  const g=Object.assign(new Game(),{foot:'R',back:true,edge:'Outside',goal:1});
  const events=recordInputs(g);
  const {Right,Down,Jump}=layout.bindings;
  for(const [code,down] of [[Right,true],[Down,true],[Right,false],[Jump,true],[Jump,false],[Down,false]]){
   g.input(canonicalKeys[layout.roleOf(code,false)],down);g.advance(1);
  }
  assert.equal(g.air?.trick.code,'Lo');
  assert.deepEqual(events,[
   [0,'ArrowRight',1],[1,'ArrowDown',1],[2,'ArrowRight',0],
   [3,'Space',1],[4,'Space',0],[5,'ArrowDown',0]
  ]);
  assert.equal(g.held.size,0);
 }
});
