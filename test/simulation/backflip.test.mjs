import test from 'node:test';
import {isolateLocale} from '../support/locale.mjs';
import assert from 'node:assert/strict';
import {backflip} from '../../client/backflip.mjs';
import {guide} from '../../client/guide.mjs';
import {Game} from '../../client/game.mjs';
import {pressure} from '../../client/contact.mjs';
import {entry,groups,simulate} from '../../client/plan.mjs';
import {heightAt,targets,windowFor} from '../../client/physics.mjs';
import {recordGame,stream,coachRecord,replayVersion} from '../../client/replay.mjs';
import {msg,setLocale} from '../../client/i18n.mjs';
import {motionRig,samePose} from '../support/rig.mjs';
import {tap} from '../support/input.mjs';

test.beforeEach(isolateLocale);

function perform(g){
 tap(g,'ArrowDown');tap(g,'ArrowUp');tap(g,'ArrowDown');
 g.input('ArrowUp',true);tap(g,'Space');g.input('ArrowUp',false);
}
const {prep,flight,recovery,minimumSpeed,minimumStamina,cost,speedLoss,score}=backflip;

test('backward takeoff and landing succeed exactly at each threshold without Arm timing',()=>{
 const forward=Object.assign(new Game(),{speed:100,stamina:100});
 perform(forward);
 assert.ok(forward.note);assert.equal(forward.air,null);
 assert.deepEqual([forward.speed,forward.stamina,forward.score],[100,100,0]);
 const g=Object.assign(new Game(),{back:true,speed:minimumSpeed,stamina:minimumStamina});
 const entrySpeed=g.speed;
 perform(g);
 assert.equal(g.air.trick.code,'BF');
 assert.equal(g.stamina,minimumStamina-cost);
 g.advance(prep);
 assert.deepEqual(pressure(g).events.map(x=>x.type),['lift']);
 const {jump}=g.air;
 assert.equal(jump.frames,flight);
 assert.equal(heightAt(jump,0),0);
 assert.equal(heightAt(jump,flight/2),jump.apex);
 assert.equal(heightAt(jump,flight),0);
 assert.deepEqual(targets(jump).map(t=>t.turns),[1]);
 assert.equal(windowFor(jump,2,2),null);
 g.advance(flight/2);tap(g,'KeyS');
 assert.ok(pressure(g).air);
 assert.equal(g.air.close,null);assert.equal(g.air.open,null);
 g.advance(flight/2);
 assert.deepEqual(pressure(g).events.map(x=>x.type),['land']);
 assert.equal(g.foot,'R');assert.equal(g.edge,'Outside');assert.ok(g.back);
 assert.equal(g.speed,entrySpeed-speedLoss);
 assert.equal(g.score,score);assert.ok(!g.link);
 tap(g,'KeyD');
 g.advance(recovery-1);assert.equal(g.motion,null);
 g.advance(1);assert.equal(g.motion.kind,'stroke');
});

test('either backward edge gathers both blades before lift and lands on the right outside edge',()=>{
 const {draw,gap,onIce}=motionRig();
 for(const foot of ['L','R'])for(const edge of ['Inside','Outside'])for(const stamina of [minimumStamina,minimumStamina-1]){
  const g=Object.assign(new Game('match'),{back:true,foot,edge,speed:minimumSpeed,stamina});
  perform(g);
  g.advance(prep);draw(g);
  assert.deepEqual([g.foot,g.edge],[null,'Flat']);
  assert.deepEqual(pressure(g).events.map(e=>[e.type,e.side]),[['lift',null]]);
  onIce('L',.002);onIce('R',.002);
  g.advance(flight);draw(g);
  assert.deepEqual([g.back,g.foot,g.edge],[true,'R','Outside']);
  assert.deepEqual(pressure(g).events.map(e=>[e.type,e.side]),[['land','R']]);
  onIce('R',.002);
  assert.ok(gap('L')>.002);
  assert.equal(g.last.fall,stamina<minimumStamina);
 }
});

test('three full backward pushes from speed 48 reach 90 even with fractional playback ticks',()=>{
 for(const slices of [1,2,10]){
  const g=new Game('match');g.back=true;
  for(const key of ['RK','LK','RK']){
   g.act(key);
   for(let i=0;i<18*slices;i++)g.advance(1/slices);
  }
  perform(g);
  assert.equal(g.air?.trick.code,'BF');
  assert.ok(Math.abs(g.air.jump.speed-90)<1e-9);
 }
});

test('an acrobatic move in the second half never takes a jump bonus slot, including when stopped in mid-air',()=>{
 const take=recordGame('FS'),g=take.game;
 g.setMusicLimit(180);
 for(const code of ['KeyF','KeyD','KeyF','KeyD']){tap(g,code);g.advance(19)}
 tap(g,'ShiftLeft');g.advance(24);
 tap(g,'ArrowDown');tap(g,'ArrowUp');tap(g,'ArrowDown');
 g.input('Space',true);g.input('ArrowUp',true);
 g.input('ArrowUp',false);g.input('Space',false);
 assert.equal(g.air.trick.code,'BF');
 const entry=g.now;
 g.advance(prep+12);take.stopEarly();g.advance(300);
 assert.ok(g.ended&&g.finishing);
 assert.equal(g.secondHalf.passes.length,0);
 assert.equal(g.last.kind,'acro');assert.equal(g.last.score,score);
 const plan=stream(JSON.parse(JSON.stringify(take.snapshot())));
 assert.equal(plan.play(entry+prep).air.trick.code,'BF');
 const end=plan.play(plan.end);
 assert.deepEqual(end.last,g.last);
 assert.equal(end.score,g.score);
 assert.deepEqual(end.finishing,g.finishing);
});

test('choreographic backflip in a program has a complete approach, recovery and reproducible seek',()=>{
 assert.ok(groups['Choreo'].includes('backflip'));
 const idle=simulate([entry('backflip')]);
 assert.equal(idle.score,0);assert.equal(idle.rows[0].issue,'Low Speed');
 assert.equal(idle.play(idle.end).back,true);
 assert.equal(idle.play(idle.end).falls,0);
 assert.equal(idle.rows[0].verdict,'Takeoff Aborted');
 assert.equal(idle.rows[0].air,undefined);
 const fresh=simulate([entry('push',3),entry('backflip')]);
 assert.ok(fresh.rows[1].before>=minimumSpeed);
 assert.equal(fresh.rows[1].score,score);
 const program=simulate([entry('push',4),entry('backflip'),entry('backflip')]);
 const [,first,second]=program.rows;
 assert.equal(first.issue,'');assert.equal(second.issue,'Low Stamina');
 assert.equal(program.score,score);
 assert.equal(first.end,first.lift+flight+recovery);
 assert.equal(first.air,flight);
 assert.equal(first.stamina,first.energy-cost);
 assert.equal(second.score,0);assert.equal(second.verdict,'Fall');
 assert.equal(second.end,second.lift+flight+60);
 const replay=stream(JSON.parse(JSON.stringify(coachRecord(program,'BF'))));
 for(const at of [first.lift,first.lift+flight/2,first.lift+flight,first.end,second.lift+flight+20,program.end]){
  const a=program.play(at),b=replay.play(at);
  assert.deepEqual([a.air,a.last,a.stamina,a.score],[b.air,b.last,b.stamina,b.score]);
 }
});

test('an aborted flip crouches with continuous blade contact, no takeoff, fall or repeat penalty',()=>{
 for(const [speed,stamina] of [[0,0],[0,100],[minimumSpeed-.01,100],[minimumSpeed-.01,0]]){
  const g=Object.assign(new Game('match'),{back:true,speed,stamina});
  perform(g);assert.equal(g.motion?.kind,'abortFlip');
  assert.equal(g.air,null);
  g.advance(prep-1);assert.equal(g.lastAction,null);
  g.advance(1);
  assert.equal(g.lastAction.aborted,true);
  assert.equal(g.log.length,0);
  assert.deepEqual([g.lastAction.tip,g.lastAction.verdict,g.score],['Low Speed','Takeoff Aborted',0]);
  assert.deepEqual([g.speed,g.stamina,g.falls,g.busy,g.last],[speed,stamina,0,false,null]);
  g.speed=g.stamina=100;
  perform(g);g.advance(prep+flight);
  assert.equal(g.score,score);
 }
 const program=simulate([entry('backflip')]),{end}=program;
 const {draw,at,onIce,snapshot}=motionRig(),hips=[];
 const g=program.play(end-prep);
 for(let tick=end-prep;tick<=end;tick++){
  assert.equal(draw(g).kind,tick===end?'glide':'abortFlip');
  hips.push(at('Hips').y);assert.ok(at('Head').y>at('Hips').y);
  onIce('R',.002);onIce('L',.002);
  assert.equal(g.air,null);assert.deepEqual(pressure(g).events,[]);
  if(tick===end-Math.round(prep/2)){
   const pose=snapshot();
   draw(program.play(tick));samePose(pose,snapshot());
  }
  g.advance(1);
 }
 assert.ok(Math.min(...hips)<Math.min(hips[0],hips.at(-1))-.14);
});

test('stamina before the jump cost alone controls the landing once moving fast enough',()=>{
 for(const [speed,stamina] of [[minimumSpeed,100],[100,minimumStamina],[100,minimumStamina-.01],[minimumSpeed,0]]){
  const g=Object.assign(new Game('match'),{back:true,speed,stamina});
  perform(g);
  assert.equal(g.air?.trick.code,'BF');
  assert.equal(g.stamina,Math.max(0,stamina-cost));
  g.advance(prep+flight-1);
  assert.equal(g.last,null);assert.equal(g.falls,0);
  g.advance(1);
  const fall=stamina<minimumStamina;
  assert.equal(g.last.fall,fall);assert.equal(g.score,fall?0:score);
  if(!fall)continue;
  assert.equal(g.last.quality,'bad');assert.equal(g.last.tip,'Low Stamina');
  assert.equal(g.falls,1);assert.equal(g.recovery-g.now,60);
  assert.ok(g.speed<=Math.max(0,speed-speedLoss));assert.ok(g.stamina>=0);
 }
});

test('the command guide hints at both outcomes without exposing numbers',()=>{
 const hint=guide.find(d=>d.name==='Backflip').hint;
 for(const [language,words] of [['ko',/속도.*도약.*체력.*넘어/],['ja',/速度.*踏み切れず.*体力.*転倒/],['en',/speed.*takeoff.*stamina.*fall/]]){
  setLocale(language);
  assert.match(msg(hint),words);
  for(const text of [hint,'Takeoff Aborted','Low Speed','Low Stamina']){
   assert.doesNotMatch(msg(text),/\d/);
   if(language!=='ko')assert.doesNotMatch(msg(text),/[가-힣]/);
  }
 }
});

test('a failed flip inverts in the air, collapses onto a checked blade and rises after impact',()=>{
 const program=simulate([entry('backflip')],{speed:100,stamina:50}),{lift,air,end}=program.rows[0];
 const {draw,at,gap,onIce,snapshot}=motionRig(),g=program.play(lift+air/2);
 assert.equal(draw(g).kind,'backflip');assert.ok(at('Head').y<at('Hips').y);
 g.advance(air/2);
 const hips=[];
 for(let tick=lift+air;tick<end;tick++){
  assert.equal(draw(g).kind,'fall');
  onIce('R',.002);
  assert.ok(gap('L')>-.002);
  hips.push(at('Hips').y);
  if(tick===lift+air+20){
   const pose=snapshot();
   draw(program.play(tick));samePose(pose,snapshot());
  }
  g.advance(1);
 }
 assert.ok(Math.min(...hips)<Math.min(hips[0],hips.at(-1))-.25);
 assert.equal(draw(g).kind,'glide');
});

test('match replays and authored routines preserve a checked takeoff',()=>{
 const take=recordGame('SP'),g=take.game;
 tap(g,'ShiftLeft');g.advance(30);
 const start=g.now,turnScore=g.score;
 perform(g);g.advance(prep+flight+60);
 const current=take.snapshot(),plan=coachRecord(simulate([entry('backflip')]),'BF');
 assert.equal(current.v,replayVersion);assert.equal(plan.v,replayVersion);
 const match=stream(current);
 const flip=match.rows.at(-1);
 assert.deepEqual([flip.start,flip.end,flip.issue,flip.score],[start,start+prep,true,0]);
 assert.equal(match.play(start+prep/2).motion?.kind,'abortFlip');
 assert.deepEqual(match.play(match.end).lastAction,g.lastAction);
 assert.equal(match.score,turnScore);
 for(const replay of [match,stream(plan)]){
  const {lastAction,falls}=replay.play(replay.end);
  assert.equal(lastAction.aborted,true);assert.equal(lastAction.score,0);assert.equal(falls,0);
 }
});

test('a checked takeoff blends back into the moving glance with both tails still simulated',()=>{
 const {draw,at,rotation}=motionRig({hair:true});
 for(const ft of [null,'L','R'])for(const step of [1,2,3]){
  const g=Object.assign(new Game('match'),{back:true,foot:ft,edge:ft?'Outside':'Flat',speed:45});
  const tips=()=>[at('Tail11.L'),at('Tail11.R')];
  for(let i=0;i<60;i+=step){draw(g);g.advance(step)}
  perform(g);draw(g);
  let head=rotation('Head'),ends=tips();
  for(let i=0;i<prep+25;i+=step){
   g.advance(step);draw(g);
   const next=rotation('Head'),tails=tips();
   assert.ok(head.angleTo(next)<.05*step,'abrupt head turn');
   for(let j=0;j<2;j++)assert.ok(ends[j].distanceTo(tails[j])<.055*step,'tail snapped');
   head=next;ends=tails;
  }
 }
});

test('a checked takeoff does not restart a high spiral or a spin check when control returns',()=>{
 const {draw,at,rotation}=motionRig();
 for(const first of ['charlotte','comb','flyComb','layoverCombo','flyingAttitudeCombo']){
  const p=simulate([entry(first),entry('backflip'),entry('glide',1)],{speed:first==='charlotte'?55:100});
  const end=p.rows[1].end;
  const g=p.play(end-.001);
  assert.equal(draw(g).kind,'abortFlip',first);
  const head=rotation('Head'),foot=at('Foot.L');
  g.advance(.001);draw(g);
  assert.ok(head.angleTo(rotation('Head'))<.01,first);
  assert.ok(foot.distanceTo(at('Foot.L'))<.002,first);
 }
});
