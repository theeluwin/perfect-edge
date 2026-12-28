import test from 'node:test';
import assert from 'node:assert/strict';
import {Game,SHORTAGE_TICKS,SPIN_HOP_TICKS} from '../client/game.mjs';
import {TICKS} from '../client/time.mjs';
import {tricks} from '../client/physics.mjs';
import {roll,down,up} from './support/input.mjs';
import {motionRig} from './support/rig.mjs';
import {spin,glide,jump} from '../client/generated/balance.mjs';
import {recordGame,stream} from '../client/replay.mjs';
import {simulate,entry} from '../client/plan.mjs';
import {createReadouts} from '../client/readouts.mjs';
import {setLocale,msg} from '../client/i18n.mjs';
import {documentFixture} from './support/browser.mjs';

test('attempted spins name the missing resources without spending them or delaying a retry',()=>{
 for(const [speed,stamina,reason,note] of [
  [5,90,'speed','속도 부족'],[60,1,'stamina','체력 부족'],[5,1,'stamina','속도 부족 · 체력 부족']
 ]){
  const g=Object.assign(new Game('match'),{speed,stamina});
  g.act('Fly',6,'236');
  assert.deepEqual(g.shortage,{reason,at:0});
  assert.equal(g.note,note);
  assert.equal(simulate([entry('flySit',4)],{speed,stamina}).rows[0].issue,note);
  assert.deepEqual([g.speed,g.stamina,g.score,g.spin,g.busy,g.log.length],[speed,stamina,0,null,false,0]);
  g.speed=spin.minimumSpeed;g.stamina=spin.minimumStamina;
  g.act('AK',6,'236');
  assert.ok(g.spin);assert.ok(g.noteEnd<=g.now);
 }
});

test('wrong inputs, a successful fallback and hops already in flight never trigger a refusal',()=>{
 const g=Object.assign(new Game(),{speed:spin.minimumFlyingSpeed-1,foot:null});
 g.act('Fly',6,'236');assert.equal(g.shortage,null);
 g.foot='L';g.act('Fly',6,'236');
 assert.equal(g.spin.flying,false);assert.equal(g.shortage,null);
 g.stamina=spin.cost.hop+1;
 g.act('Jump');g.act('Jump');
 assert.equal(g.spin.hops,1);assert.equal(g.shortage,null);
 g.advance(SPIN_HOP_TICKS);g.act('Jump');
 assert.equal(g.shortage.reason,'stamina');assert.equal(g.spin.hops,1);
});

test('an abandoned hold shows the failed gate, a completed hold may settle quietly',()=>{
 const g=Object.assign(new Game(),{speed:glide.aboveSpeed.bauerL+1});
 g.act('AK',4);assert.equal(g.shortage,null);
 g.advance(TICKS);assert.equal(g.shortage.reason,'speed');assert.equal(g.score,0);
 const tired=Object.assign(new Game('match'),{stamina:0,speed:80});
 tired.act('Pose',2);tired.advance(1);
 assert.equal(tired.shortage.reason,'stamina');assert.equal(tired.pose,'neutral');
 const done=Object.assign(new Game(),{speed:glide.aboveSpeed.bauerL+5});
 done.act('AK',4);done.advance(150);
 assert.ok(done.score>0);assert.equal(done.pose,'neutral');assert.equal(done.shortage,null);
});

test('the gauge follows the latest reason and locale, while the first gesture finishes uninterrupted',ctx=>{
 ctx.after(()=>setLocale('en'));setLocale('ko');
 const get=documentFixture(ctx);
 const tracks=['speed','energy'].map(id=>{
  const track=get(id+'Meter');
  track.classList.toggle=(key,value)=>{track[key]=value};
  get(id+'Bar').parentElement=track;
  return track;
 });
 const view=createReadouts(get,(id,html)=>get(id).innerHTML=html);
 const g=Object.assign(new Game(),{speed:0,stamina:0});
 view.meters(g);g.act('AK',4);view.meters(g);
 const first=g.shortage;
 assert.equal(first.reason,'speed');
 assert.equal(tracks[0].shortage,true);
 assert.equal(tracks[0].getAttribute('aria-valuetext'),'0 · 속도 부족');
 g.advance(SHORTAGE_TICKS-1);
 g.speed=75;g.foot='L';g.act('AK',6,'236');view.meters(g);
 assert.equal(g.shortage,first);
 assert.deepEqual(tracks.map(t=>t.shortage),[false,true]);
 setLocale('en');view.meters(g);
 assert.equal(msg(g.note),'Low Stamina');
 assert.equal(tracks[1].getAttribute('aria-valuetext'),'0 · Low Stamina');
 g.advance(1);g.act('AK',6,'236');
 assert.deepEqual(g.shortage,{at:SHORTAGE_TICKS,reason:'stamina'});
 g.advance(TICKS);view.meters(g);
 assert.deepEqual(tracks.map(t=>t.shortage),[false,false]);
 assert.equal(tracks[1].getAttribute('aria-valuetext'),undefined);
});

test('all seven jump entries check skating speed before reserving the takeoff',()=>{
 const min=jump.minimumSpeed;
 for(const mode of ['practice','match','plan'])for(const t of tricks){
  for(const speed of [0,min-.01,min-1e-12,min,100]){
   const g=Object.assign(new Game(mode),{speed,foot:t.foot,edge:t.edge,back:t.back});
   g.act('Jump',5,t.seq);
   if(speed>=min-1e-9){assert.equal(g.air?.trick,t);continue}
   assert.equal(g.noteResource,'speed');
   const call=g.lastAction;
   assert.deepEqual([call.label,call.verdict,call.tip,call.aborted],[t.name,'도약 중단','속도 부족',true]);
   assert.equal(g.last,null);
   assert.deepEqual([g.air,g.busy,g.speed,g.stamina,g.score,g.log.length],[null,false,speed,100,0,0]);
   g.advance(35);assert.equal(g.air,null);
   g.speed=min;g.act('Jump',5,t.seq);
   assert.equal(g.air?.trick,t);
  }
 }
});

test('a checked takeoff appears in the replay and practice panel without fictitious flight data',ctx=>{
 ctx.after(()=>setLocale('en'));setLocale('ko');
 const match=recordGame('SP'),g=match.game;
 g.advance(1600);roll(g);
 const first=g.lastAction;
 g.advance(8);roll(g);g.advance(8);
 const replay=stream(match.snapshot()),atEnd=replay.play(replay.end);
 assert.deepEqual(atEnd.lastAction,first);
 assert.equal(replay.rows.length,1);
 const [row]=replay.rows;
 assert.deepEqual([row.label,row.start,row.at,row.issue,row.score],['악셀',1600,1600,true,0]);
 assert.deepEqual([atEnd.log.length,atEnd.falls,atEnd.score,atEnd.secondHalf.total],[0,0,0,0]);
 const get=documentFixture(ctx);
 const view=createReadouts(get,(id,html)=>get(id).innerHTML=html);
 view.result(atEnd.lastAction);
 assert.match(get('result').innerHTML,/악셀.*도약 중단.*속도 부족/);
 assert.doesNotMatch(get('result').innerHTML,/회전|축|해제|바퀴|NaN|undefined/);
 const plan=simulate([entry('T',1)],{speed:0}).rows[0];
 assert.deepEqual([plan.verdict,plan.issue,plan.landing,plan.rotations],['도약 중단','속도 부족',undefined,undefined]);
});

test('a buffered toe loop checks exit speed, keeps the first landing and releases Arm intent',()=>{
 const g=Object.assign(new Game('match'),{speed:jump.minimumSpeed});
 roll(g);g.advance(16);roll(g);
 g.advance(g.air.lift+g.air.jump.frames-g.now+1);
 down(g,'KeyS');
 assert.equal(g.queue.length,1);
 assert.equal(g.armBuffer,g.queue[0]);
 g.advance(18);up(g,'KeyS');
 assert.ok(g.speed<jump.minimumSpeed);
 assert.equal(g.noteResource,'speed');
 assert.deepEqual([g.last.label,g.log.length,g.air,g.armBuffer,g.queue.length],['1A',1,null,null,0]);
 const pair=[entry('A',1),entry('T',1,true)];
 const row=simulate(pair,{speed:jump.minimumSpeed}).rows[1];
 assert.equal(row.issue,'속도 부족');
 assert.ok(!row.linkSlots&&!row.link&&!row.lift);
 assert.ok(simulate(pair,{speed:48}).rows[1].link);
});

test('a repeated rejected pose does not abruptly release a zero-speed check',()=>{
 const {draw,at}=motionRig();
 for(const k of ['hydro','charlotte']){
  const plan=simulate([entry(k),entry('glide',1)],{speed:0});
  const g=plan.play(12);
  draw(g);const hand=at('Hand.L');
  g.advance(.001);draw(g);
  assert.ok(hand.distanceTo(at('Hand.L'))<.001,k);
 }
});

test('an immediate push replaces a checked jump without cutting off an arm gesture',()=>{
 const {draw,at}=motionRig();
 for(const from of ['A','S','F','Lz'])for(const to of ['push','connect']){
  const p=simulate([entry(from),entry(to),entry('glide',1)],{speed:15});
  const g=p.play(p.rows[1].start);
  assert.equal(g.motion.kind,'stroke');
  g.advance(g.motion.duration-.001);draw(g);
  const wrist=at('Hand.R');
  g.advance(.001);draw(g);
  assert.ok(wrist.distanceTo(at('Hand.R'))<.001,from+' → '+to);
 }
});

test('early spin exits keep the same arm release across a free choreography boundary',()=>{
 const {draw,at}=motionRig();
 for(const k of ['upright','sit','camel','lay','pancake']){
  const p=simulate([entry(k),entry('gap'),entry('glide',1)],{speed:100,stamina:10});
  const g=p.play(p.rows[1].start-.001);
  draw(g);const wrist=at('Hand.R'),foot=at('Foot.R');
  g.advance(.001);draw(g);
  assert.ok(wrist.distanceTo(at('Hand.R'))<.001,k);
  assert.ok(foot.distanceTo(at('Foot.R'))<.001,k);
 }
});

test('a stationary skater keeps the failed spin gesture as the next phrase fades in',()=>{
 for(const k of ['sit','flyComb','lay']){
  const {draw,at}=motionRig();
  const p=simulate([entry(k),entry('gap'),entry('glide',1)],{speed:0});
  const g=p.play(p.rows[1].start-.001);
  draw(g);const hand=at('Hand.L');
  g.advance(.001);draw(g);
  assert.ok(hand.distanceTo(at('Hand.L'))<.001,k);
 }
});
