import test from 'node:test';
import {isolateLocale} from '../support/locale.mjs';
import assert from 'node:assert/strict';
import {createTrial} from '../../client/badge-engine.mjs';
import {badgeJumpSpeed} from '../../client/badge-goals.mjs';
import {badgeRules} from '../../client/generated/badges.mjs';
import {demoTape,badgeRoute} from '../../client/badge-demo.mjs';
import {jump} from '../../client/generated/balance.mjs';
import {launch,targets} from '../../client/physics.mjs';
import {drive,finishSkate} from '../support/badge.mjs';
import {setLocale,t} from '../../client/i18n.mjs';
import {wizard} from '../../client/catalog.mjs';
import {tasks as all} from '../../client/badge-session.mjs';

test.beforeEach(isolateLocale);

function play(id,{tape=demoTape(id),end=tape.end,chunk=Infinity,events=tape.events}={}){
 const attempt=createTrial(id),{game:g}=attempt;
 drive(g,g,{events,end},{chunk});
 return attempt;
}
function passed({state:s,game:g}){
 assert.equal(s.failed,false);
 assert.equal(s.done,true,JSON.stringify(s));
 assert.equal(s.successes,g.rule.rotations?.length??g.rule.supports?.length??1);
}
function failed({state:s,game:g}){
 assert.equal(s.successes,0,JSON.stringify(s));
 assert.equal(s.done,false);
 assert.equal(s.failed,false);
 assert.equal(g.ended,false);
}
function remap(id,f){return demoTape(id).events.map(([at,code,down])=>f(at,code,down))}
const delay=(id,after,by)=>remap(id,(at,c,d)=>[at>=after?at+by:at,c,d]);
const tap=(at,code)=>[[at,code,1],[at+1,code,0]];

test('all 36 trials resolve from real, localized rehearsal keys at different render rates',()=>{
 assert.equal(all.length,36);
 for(const id of all){
  const tape=demoTape(id),{cues,end}=tape;
  assert.deepEqual(cues.map(c=>c.cmd),badgeRoute(id));
  for(const {cmd} of cues)for(const language of ['en','ja']){
   setLocale(language);assert.doesNotMatch(t(cmd),/[가-힣]/);
  }
  for(const chunk of [Infinity,1,3.125,8]){
   const trial=play(id,{chunk,tape}),g=trial.game;
   passed(trial);
   if(g.mode==='match'){assert.equal(g.limit,end);assert.ok(g.ended&&g.now>end)}
   else assert.equal(g.now,end);
   assert.equal(g.held.size,0,id);
   assert.equal(g.falls,0,id);
   const locked=!['recovery','free'].includes(g.rule.kind);
   assert.equal(g.unlimitedStamina,locked,id);
   if(locked)assert.equal(g.stamina,100,id);
  }
  const untouched=createTrial(id);
  untouched.game.advance(240);
  assert.ok(!untouched.state.done&&!untouched.state.failed);
  assert.equal(untouched.game.stamina,untouched.game.rule.start.stamina);
 }
 assert.throws(()=>createTrial('jump7'));
});

test('each speed round measures real pushes and coasts back into the next start',()=>{
 const {game:g,state:s}=play('glide1',{end:34});
 assert.equal(s.progress,0); // Choosing the first blade gives no momentum.
 assert.equal(g.speed,g.rule.start.speed);
 const third=play('glide1',{end:165});
 assert.equal(third.state.progress,3);
 assert.ok(third.game.speed>=g.rule.minSpeed);
 assert.equal(third.state.done,false);
 third.game.advance(1);
 passed(third);
 const speed=third.game.speed;
 assert.equal(third.state.endSpeed,speed);
 assert.ok(third.state.resetting);
 third.game.input('KeyF',true);
 third.game.advance(g.rule.coastTicks/2);
 assert.ok(Math.abs(third.game.speed-(speed+s.startSpeed)/2)<1e-6);
 third.game.advance(g.rule.coastTicks/2);
 assert.ok(!third.state.resetting);
 assert.equal(third.game.speed,s.startSpeed);
 assert.equal(third.game.foot,null);
 assert.equal(third.game.held.size,0);
 assert.equal(third.game.queue.length,0);
 const reversed=remap('glide1',(a,c,d)=>[a,c==='KeyD'?'KeyF':'KeyD',d]);
 passed(play('glide1',{events:reversed}));
 failed(play('glide1',{events:remap('glide1',(a,c,d)=>[a,'KeyD',d])}));
});

test('two-foot glides start flat and alternate distinct supports for four full holds',()=>{
 const {game:g,state:s}=createTrial('glide2');
 assert.deepEqual([g.foot,g.edge,g.back],[null,'Flat',false]);
 assert.deepEqual(g.rule.supports,['L','R','L','R']);
 const tap=code=>{g.input(code,true);g.advance(2);g.input(code,false)};
 const finish=()=>{tap('KeyG');g.advance(12)};
 // Flat alone, a wrong support and a last-minute switch to the correct
 // support cannot replace beginning on two feet and returning to both.
 finish();g.advance(120);
 tap('KeyF');g.advance(30);
 tap('KeyD');g.advance(30);
 finish();g.advance(120);
 assert.equal(s.successes,0);
 for(const [i,key] of ['KeyD','KeyF','KeyD','KeyF'].entries()){
  tap(key);g.advance(10);
  assert.equal(s.progress,1);
  finish();
  assert.equal(s.progress,2);
  g.advance(59);
  assert.equal(s.successes,i);
  g.advance(1);
  assert.equal(s.successes,i+1);
  assert.equal(g.foot,null);
  assert.ok(g.speed<s.startSpeed);
  g.advance(120);
  assert.equal(s.successes,i+1);
 }
 assert.equal(g.stamina,100);
 passed({game:g,state:s});
});

test('two-foot Turn requires a steady backward glide then a steady forward glide',()=>{
 assert.equal(play('glide3',{end:75}).state.progress,0);
 assert.equal(play('glide3',{end:76}).state.progress,1);
 assert.equal(play('glide3',{end:153}).state.successes,0);
 passed(play('glide3',{end:154}));
 const fast=play('glide3',{events:[...tap(20,'ShiftLeft'),...tap(50,'ShiftLeft')]});
 failed(fast);
 assert.equal(fast.state.progress,0);
});

test('both edge drills accept a neutral toggle or an explicit edge, after the full hold',()=>{
 for(const id of ['glide4','glide5']){
  const {game:g,state:s}=play(id,{end:76});
  assert.equal(s.progress,0);
  assert.equal(g.edge,'Inside');
  g.advance(1);
  assert.equal(s.progress,1);
  assert.equal(s.value,0);
  assert.equal(play(id,{end:154}).state.successes,0);
  passed(play(id,{end:155}));
  const outside=g.foot==='L'?'ArrowLeft':'ArrowRight';
  const inside=g.foot==='L'?'ArrowRight':'ArrowLeft';
  const key='Key'+(g.foot==='L'?'D':'F');
  const edge=(at,dir)=>[[at,dir,1],...tap(at,key),[at+1,dir,0]];
  passed(play(id,{events:[...edge(20,inside),...edge(98,outside)]}));
  failed(play(id,{events:[...edge(20,inside),...edge(98,inside)]}));
 }
});

test('jump entries return to forward flat on both blades with no takeoff or stale input',()=>{
 const resets=[[80,12],[172,12],[308,30],[462,30],[616,30]];
 for(const [i,[end,duration]] of resets.entries()){
  const index=i+1;
  const {game:g,state:s}=play('glide6',{end:end-1});
  assert.equal(s.progress,index-1);
  g.advance(1);
  assert.equal(s.progress,index);
  assert.equal(s.value,0);
  assert.ok(s.resetting);
  g.input('KeyF',true);
  g.advance(duration);
  assert.equal(s.resetting,false);
  assert.deepEqual([g.back,g.foot,g.edge],[false,null,'Flat']);
  assert.equal(g.held.size,0);
  assert.equal(g.moves.length,0);
  assert.equal(g.events.at(-1).key,['LK','LK','RK','RK','LK'][i]);
  // A mistaken foot or jump attempt does not erase prior target states.
  g.act('RK');g.advance(36);g.act('Jump');g.advance(30);
  assert.equal(s.progress,index);
 }
 // A player can stop to read the next stance without re-accelerating.
 const unhurried=play('glide6',{events:delay('glide6',190,2400),end:demoTape('glide6').end+2400});
 assert.ok(unhurried.game.speed<60);
 passed(unhurried);
 const demo=play('glide6',{end:769});
 assert.equal(demo.state.progress,5);
 assert.equal(demo.state.successes,0);
 demo.game.advance(1);
 passed(demo);
 assert.equal(demo.game.last,null);
 assert.equal(demo.game.score,0);
});

test('jump lessons advance through exactly one, two and three turns of the same jump',()=>{
 for(const [id,{kind,jump:code}] of Object.entries(badgeRules)){
  if(kind!=='jump')continue;
  const {game:start}=createTrial(id);
  assert.deepEqual([start.back,start.foot,start.edge,start.goal],[false,null,'Flat',1]);
  assert.deepEqual(start.rule.rotations,[1,2,3]);
  const tape=demoTape(id);
  const jumpCodes=tape.cues.filter(c=>c.cmd.endsWith('+Jump'));
  assert.deepEqual(jumpCodes.map(c=>c.turns),[1,2,3]);
  assert.ok(!badgeRoute(id,1).some(c=>c.includes('Arm')));
  assert.deepEqual(badgeRoute(id,2).slice(-2),['Arm Hold','Arm Release']);
  const trial=play(id,{tape}),g=trial.game;
  passed(trial);
  assert.equal(g.stamina,100);
  const landings=g.log.filter(r=>r.kind==='jump').reverse();
  assert.deepEqual(landings.map(r=>r.label),['1'+code,'2'+code,'3'+code]);
  for(const [stage,row] of landings.entries()){
   assert.equal(row.jump.stamina,100);
   assert.equal(row.quality,'perfect');
   assert.equal(row.combo,0);
   assert.equal(row.goal,stage+1);
   const {game,state}=play(id,{tape,end:row.at});
   assert.equal(state.successes,stage+1);
   assert.equal(game.goal,Math.min(3,stage+2));
   assert.equal(state.done,stage===2);
   if(stage>0)assert.ok(row.jump.speed>landings[stage-1].jump.speed);
  }
 }
});

test('a double cannot substitute for a single, nor can a clean quad substitute for a triple',()=>{
 const early=play('jump1',{tape:demoTape('jump1',2)});
 assert.equal(early.game.last.label,'2T');
 assert.equal(early.game.last.quality,'perfect');
 failed(early);
 const tape=demoTape('jump1'),launchAt=tape.events.findLast(([at,c,d])=>c==='Space'&&d)[0];
 const before=play('jump1',{tape,end:launchAt});
 const air=before.game.air,quad=targets(air.jump).find(w=>w.turns===4);
 const events=tape.events.filter(([at,c,d])=>at<=launchAt||c!=='KeyS');
 events.push([air.lift+quad.close,'KeyS',1],[air.lift+quad.open,'KeyS',0]);
 const high=play('jump1',{tape,events});
 assert.equal(high.game.last.label,'4T');
 assert.equal(high.game.last.quality,'perfect');
 assert.equal(high.state.successes,2);
 assert.equal(high.state.done,false);
 assert.equal(high.game.goal,3);
 const other=play('jump1',{tape:demoTape('jump4')});
 failed(other);
 assert.equal(other.game.last.trick.code,'F');
 assert.equal(other.game.pinned.code,'T');
 failed(play('jump1',{events:tap(3,'Space')}));
 const noAxis=play('jump1',{events:tape.events.filter(([,c])=>c!=='KeyS')});
 assert.equal(noAxis.state.successes,1);
 assert.equal(noAxis.game.goal,2);
 const miss=play('jump1',{events:tape.events.filter(([,c,d])=>c!=='KeyS'||d)});
 assert.ok(miss.game.falls);
 assert.equal(miss.state.successes,1);
});

test('the speed hint is the first whole speed with an attainable timing window',()=>{
 for(const {kind,jump:code} of Object.values(badgeRules)){
  if(kind!=='jump')continue;
  for(const n of [1,2,3]){
   const speed=badgeJumpSpeed(code,n);
   if(n>1)assert.ok(speed>=badgeJumpSpeed(code,n-1));
   const possible=v=>v>=jump.minimumSpeed&&targets(launch(code,v,100)).some(t=>t.turns===n);
   assert.ok(possible(speed));
   assert.ok(!possible(speed-1));
  }
 }
});

test('spin revolutions are per posture and per foot, and only manual exits count',()=>{
 const waiting=play('spin1',{end:195});assert.equal(waiting.state.progress,1);
 assert.equal(waiting.state.done,false);
 waiting.game.advance(910);failed(waiting);
 failed(play('spin2',{tape:demoTape('spin3')}));
 failed(play('spin2',{events:[...demoTape('spin1').events.slice(0,-2),[99,'ArrowDown',1],...tap(101,'KeyA'),[103,'ArrowDown',0],...tap(115,'ShiftLeft')]}));
 failed(play('spin4',{tape:demoTape('spin1')}));
 failed(play('spin4',{events:demoTape('spin4').events.filter(([,c,d])=>c!=='KeyS'||d)}));
 // Qualifying turns must be on each foot, never pooled across them.
 for(const [id,index] of [['spin1',1],['spin5',2],['spin5',3],['spin6',2],['spin6',3],['spin6',5]]){
  const {at}=demoTape(id).cues[index];
  failed(play(id,{events:delay(id,at,-53)}));
 }
 failed(play('spin5',{events:demoTape('spin5').events.filter(([at])=>at>25)}));
 const sit=play('spin5',{end:300});
 assert.equal(sit.game.pose,'low');
 assert.equal(sit.game.spin.changes,1);
 assert.equal(sit.state.progress,1);
 assert.ok(sit.state.value<sit.game.rule.turns);
});

test('steps require their precise transitions, both signs of a two-turn released twizzle qualify',()=>{
 for(const id of ['step1','step2','step3','step4','step5']){
  const t=play(id,{end:40});assert.equal(t.state.done,false);
  t.game.advance(30);passed(t);
  assert.notEqual(t.state.entry,t.state.exit);
 }
 failed(play('step1',{events:[[26,'ArrowLeft',1],...tap(30,'ShiftLeft'),[32,'ArrowLeft',0]]}));
 const both=play('step1',{events:[...tap(5,'KeyG'),...tap(40,'ShiftLeft')]});
 failed(both);
 const reverse=remap('step6',(a,c,d)=>[a,c==='ArrowRight'?'ArrowLeft':c,d]);
 passed(play('step6',{events:reverse}));
 failed(play('step6',{events:delay('step6',80,-30)}));
 failed(play('step6',{events:demoTape('step6').events.slice(0,-1),end:300}));
});

test('choreography must travel on the correct blades, with the right grip and a continuous hold',()=>{
 const mirror=(a,c,d)=>[a,c==='ArrowLeft'?'ArrowRight':c,d];
 passed(play('pose2',{events:remap('pose2',mirror)}));
 passed(play('pose4',{events:remap('pose4',mirror)}));
 failed(play('pose2',{events:demoTape('pose2').events.filter(([,c])=>c!=='ArrowLeft')}));
 const poseAt=demoTape('pose1').events.find(([,c,d])=>c==='KeyA'&&d)[0];
 assert.equal(play('pose1',{end:poseAt+59}).state.done,false);
 passed(play('pose1',{end:poseAt+60}));
 const spread=demoTape('pose3').events.at(-1)[0]+12+60;
 failed(play('pose3',{end:spread-1}));
 passed(play('pose3',{end:spread}));
});

test('all choreography starts at rest, coasts to zero under input lock and needs fresh pushes',()=>{
 for(const id of ['pose1','pose2','pose3','pose4','pose5','pose6']){
  const {game:g,state:s}=createTrial(id);
  assert.equal(g.speed,0);
  const tape=demoTape(id);
  const end=id==='pose6'?680:tape.events.at(-1)[0]+(id==='pose2'?0:75);
  drive(g,g,{...tape,end},{chunk:1});
  assert.ok(s.resetting,id);
  let speed=g.speed,stamina=g.stamina;
  for(let i=0;i<130&&s.resetting;i++){
   g.input('KeyF',true);g.advance(1);
   assert.ok(g.speed<=speed+1e-6);
   assert.ok(Math.abs(g.stamina-stamina)<1, id+' should ease into the new stamina level');
   stamina=g.stamina;
   speed=g.speed;
  }
  assert.equal(s.resetting,false);
  assert.deepEqual([g.speed,g.foot,g.back,g.stamina,g.held.size],[0,null,false,g.rule.start.stamina,0]);
  g.advance(120);
  assert.equal(g.speed,0);
  assert.equal(s.successes,1);
 }
});

test('a low backbend and a spiral contribute to progress before the final hold',()=>{
 for(const id of ['pose5','pose2']){
  const transition=demoTape(id).cues.find(c=>/Arm|↖/.test(c.cmd)).at;
  const ready=play(id,{end:transition-1});
  assert.equal(ready.game.progressTotal,2);
  assert.equal(ready.game.pose,ready.game.rule.preparation);
  assert.equal(ready.state.progress,1);
  assert.equal(ready.state.value,0);
  const partial=play(id,{end:transition+32});
  assert.equal(partial.state.progress,1);
  assert.ok(partial.state.value>0&&partial.state.value<1);
  failed(partial);
  passed(play(id));
 }
});

test('chain hints expire on missed links, and an occupied blade does not erase a valid first step',()=>{
 for(const [id,end] of [['link2',95],['link3',52]]){
  const {game,state}=play(id,{end});
  assert.equal(state.progress,1);
  game.advance(100);
  assert.equal(state.progress,0);
  if(id==='link2')assert.equal(game.pinned.code,'A');
 }
 const retry=[...demoTape('link3').events,...tap(50,'ShiftLeft'),...tap(50,'KeyF')].sort((a,b)=>a[0]-b[0]);
 passed(play('link3',{events:retry}));
});

test('each link is continuous and uses the actual prior exit, not matching labels in isolation',()=>{
 // Two good jumps separated by a late transfer are not a sequence.
 const seq=play('link1');
 assert.equal(seq.game.last.chain,'1T + 1A + SEQ');
 failed(play('link1',{events:delay('link1',85,70),end:320}));
 failed(play('link1',{events:demoTape('link1').events.filter(([at])=>at<85||at>90)}));
 failed(play('link2',{events:delay('link2',91,85),end:320}));
 failed(play('link3',{events:delay('link3',98,120),end:405}));
 const sit=demoTape('link4');
 // No fly, an early variation counting the airborne turn, an early
 // exit, and a support change each invalidate this single-spin link.
 failed(play('link4',{events:sit.events.filter(([,key])=>key!=='Space')}));
 const cue=cmd=>sit.cues.find(c=>c.cmd===cmd).at;
 failed(play('link4',{events:delay('link4',cue('↓↙←+Pose'),-31)}));
 failed(play('link4',{events:delay('link4',cue('Turn'),-52)}));
 failed(play('link4',{events:[...sit.events,...tap(cue('↓↙←+Pose')-42,'KeyF')].sort((a,b)=>a[0]-b[0])}));
 const slow=play('link4',{events:sit.events.filter(([tick])=>tick>=cue('↓+Pose'))});
 failed(slow);
 assert.ok(slow.game.log.some(r=>r.kind==='spin'&&!r.label.startsWith('Flying')));
 passed(play('link4'));
});

test('the spin-to-2T demonstration builds enough speed on both live attempts',()=>{
 const {game:g,state}=createTrial('link5');
 const tape=demoTape('link5');
 for(let i=1;i<=g.rule.required;i++){
  drive(g,g,tape,{chunk:1});
  assert.equal(state.successes,i);
  assert.equal(g.last.label,'2T');
  assert.ok(g.last.jump.speed>=badgeJumpSpeed('T',2));
  assert.equal(g.last.verdict,'Clean');
  g.advance(120); // Leave time to read the next cue. Keep the real exit speed.
 }
});

test('spin to double toe loop scores the elements and allows free choice of the approach',()=>{
 const tape=demoTape('link5');
 // Move the stroke before the spin so the right exit goes straight into 2T.
 const push=tape.cues.find(c=>c.cmd==='→+RK').at;
 const jump=tape.cues.find(c=>c.cmd.endsWith('+Jump')).at;
 const bare=tape.events.filter(([at])=>at<push||at>=jump);
 const direct=play('link5',{events:[...tap(8,'KeyF'),...bare]});
 passed(direct);
 assert.deepEqual(direct.game.log.map(r=>r.kind),['jump','spin']);
 assert.equal(direct.game.log[1].verdict,'2 rev');
 assert.ok(direct.game.last.jump.speed<40);
 // A sit spin, a change to a different exit foot, intermediate strokes
 // and a two-foot direction change all lead to valid approaches.
 passed(play('link5',{events:[[7,'ArrowDown',1],...tap(10,'KeyA'),[12,'ArrowDown',0],...tape.events]}));
 for(const [pause,keys] of [
  [0,tap(75,'KeyF')],
  [70,[...tap(113,'KeyF'),...tap(146,'KeyD'),...tap(176,'KeyF')]],
  [130,[...tap(120,'KeyG'),...tap(150,'ShiftLeft'),...tap(180,'ShiftLeft'),...tap(206,'KeyF')]]
 ]){
  const events=[...bare.map(([at,k,v])=>[at>=jump?at+pause:at,k,v]),...keys].sort((a,b)=>a[0]-b[0]);
  passed(play('link5',{events,end:tape.end+pause}));
 }
 const short=play('link5',{events:remap('link5',(at,k,v)=>[k==='ShiftLeft'?at-52:at,k,v])});
 assert.equal(short.game.last.verdict,'Clean');
 assert.equal(short.game.log[1].quality,'warn');
 failed(short);
 const under=play('link5',{events:delay('link5',tape.cues.at(-1).at,-5)});
 assert.equal(under.game.last.quality,'warn');
 failed(under);
 const single=play('link5',{events:demoTape('link5').events.filter(([,key])=>key!=='KeyS')});
 assert.equal(single.game.last.label,'1T');
 failed(single);
 assert.equal(direct.game.last.label,'2T');
});

test('the Euler drill checks all three exact singles and their edges in one clean chain',()=>{
 const events=[...demoTape('link2').events,[44,'KeyS',1],[58,'KeyS',0]].sort((a,b)=>a[0]-b[0]);
 const attempt=play('link2',{events});
 assert.equal(attempt.game.last.chain,'2A + Eu + 1F');
 assert.equal(attempt.game.log[2].quality,'warn');
 failed(attempt);
 const demo=play('link2');
 assert.deepEqual(demo.game.log.map(r=>r.trick.code),['F','Eu','A']);
 assert.deepEqual(demo.game.log.map(r=>r.combo),[2,1,0]);
 assert.equal(play('link2',{end:141}).game.pinned.code,'F');
 failed(play('link2',{end:143}));
 const double=demoTape('jump6',2).events;
 const when=double.find(([at,k,v])=>k==='Space'&&v)[0];
 const arm=double.filter(([,k])=>k==='KeyS').map(([at,k,d])=>[at-when+30,k,d]);
 const higher=play('link2',{events:[...demoTape('link2').events,...arm].sort((a,b)=>a[0]-b[0])});
 assert.equal(higher.game.log.at(-1).label,'2A');
 assert.ok(['good','perfect'].includes(higher.game.log.at(-1).quality));
 failed(higher);
});

test('Wizard Waltz cuts input at 48 s and judges the displayed hundredth after the match ending',()=>{
 const limit=wizard.durationFrames;
 assert.equal(limit,2880);
 const rule=badgeRules.link6;
 assert.equal(rule.threshold,30);
 for(const [score,pass] of [[0,false],[29.99,false],[29.994,false],[29.999,true],[30,true],[30.01,true]]){
  const {game:g,state:s}=createTrial('link6');
  assert.equal(g.mode,'match');
  g.score=score;
  g.advance(limit-1);
  assert.ok(!g.outro&&!s.done&&!s.failed);
  g.advance(1);
  assert.equal(g.now,limit);assert.ok(g.outro&&!g.ended);
  g.input('KeyD',true);assert.equal(g.held.size,0);
  finishSkate(g,g);
  assert.equal(s.done,pass);assert.equal(s.failed,!pass);
  g.advance(1);assert.equal(s.successes,Number(pass));
 }
});

test('a fall during free skating leaves the clock, controls and scoring live',()=>{
 const events=[...demoTape('link2').events.slice(0,6),[44,'KeyS',1],[130,'KeyS',0]];
 const {game:g,state:s}=play('link6',{events,end:200});
 assert.equal(g.falls,1);assert.equal(s.failed,false);assert.equal(g.ended,false);
 g.input('ShiftLeft',true);g.advance(2);g.input('ShiftLeft',false);g.advance(50);
 assert.equal(g.lastAction.kind,'step');
 g.advance(10000);assert.ok(g.ended&&g.now>wizard.durationFrames);
 assert.equal(s.failed,true);
});

test('the recovery lesson waits for real landing stamina, and requires the backflip each time',()=>{
 const tape=demoTape('pose6'),at=tape.cues.find(c=>c.cmd==='Pose Hold').at;
 const before=play('pose6',{end:at+120});
 assert.ok(before.game.stamina<80);
 before.game.advance(60);
 assert.ok(before.game.stamina>=80);
 assert.equal(before.state.progress,1);
 failed(before);
 const slow=play('pose6',{events:tape.events.filter(([at])=>at<380||at>534)});
 assert.ok(slow.game.lastAction.aborted);
 failed(slow);
 // Holding for a fixed duration is not a hidden requirement. Judge the
 // actual energy at takeoff, even after a shorter recovery from 76.
 const ready=createTrial('pose6');
 ready.game.stamina=76;
 drive(ready.game,ready.game,{...tape,events:delay('pose6',277,-100)});
 assert.equal(ready.game.last.fall,false);passed(ready);
 const still=createTrial('pose6');
 still.game.input('KeyA',true);still.game.advance(180);
 assert.ok(still.game.stamina<80);
 const fall=createTrial('pose6');
 fall.game.stamina=30;
 drive(fall.game,fall.game,demoTape('pose6'));
 assert.equal(fall.game.last.fall,true);
 failed(fall);
});

test('a late jump is judged once, and ending a qualifying attempt early cannot earn a badge',()=>{
 const limit=wizard.durationFrames;
 // Accelerate again after coasting for almost the entire piece.
 const late=play('link6',{events:[
  [limit-165,'KeyF',1],[limit-163,'KeyF',0],
  ...demoTape('jump6',1).events.map(([t,c,d])=>[limit-112+t,c,d])
 ]});
 assert.equal(late.game.log.filter(r=>r.kind==='jump'&&r.at>limit).length,1);
 const {game,state}=createTrial('link6');
 drive(game,game,{...demoTape('link6'),end:limit-1});
 game.stopEarly();
 finishSkate(game,game);assert.equal(state.successes,0);
 assert.ok(game.result.total>=game.rule.threshold);
});
