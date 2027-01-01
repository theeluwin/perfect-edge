import test from 'node:test';
import assert from 'node:assert/strict';
import {contentFixture} from '../support/content.mjs';
import {Game} from '../../client/game.mjs';
import {simulate,entry} from '../../client/plan.mjs';

test('the analysis pass skips drawing state, playback and seeking retain it',()=>{
 const g=new Game('plan','SP',{analysisOnly:true});
 g.act('RK');g.advance(19);
 assert.equal(g.track,undefined);
 assert.equal(g.formMarks,undefined);
 const plan=simulate([entry('push',1),entry('gap',12),entry('three')]);
 const start=plan.play(19),last=plan.play(plan.end);
 assert.equal(start.speed,g.speed);
 assert.equal(start.stamina,g.stamina);
 for(const frame of [start,last]){
  assert.ok(frame.track);
  assert.ok(frame.formMarks.length);
  assert.ok(frame.events.length);
 }
 assert.equal(last.score,plan.score);
 assert.equal(last.stamina,plan.stamina);
 assert.equal(last.speed,plan.speed);
});

test('balance YAML changes live inputs, scoring and authored playback together',async t=>{
 const {read,compile,load}=contentFixture(t);
 const balance=read('balance'),ui=read('interface');
 balance.initial.matchSpeed=40;
 balance.spin.minimumFlyingSpeed=52;
 balance.glide.aboveSpeed.hydro=53;
 balance.scoring.secondHalfBonus=.15;
 balance.scoring.secondHalfSlots.SP=0;
 balance.input.chordTicks=2;
 balance.input.armBufferTicks=3;
 balance.input.unsteadyLinkTicks=34;
 balance.jump.cost.scale=3;
 Object.assign(balance.steps.twizzle,{ticksPerTurn:30,scorePerTurn:.6});
 ui.camera.minPitch=7;
 ui.bindings.LK='KeyZ';
 compile({balance,interface:ui});
 const {Game,CHORD,PRE}=await load('game');
 const {simulate,entry}=await load('plan');
 const {launch,targets}=await load('physics');
 const {canonicalKeys,defaultKeys}=await load('keymap');
 const {elevate}=await load('orbit');
 assert.equal((await load('rules')).secondHalfMultiplier,1.15);
 assert.equal(canonicalKeys.LK,'KeyD');
 assert.equal(defaultKeys.LK,'KeyZ');
 assert.equal(elevate(-1),7);
 const g=new Game('match');
 assert.equal(CHORD,2);
 assert.equal(g.speed,40);
 const flying=simulate([entry('flySit')]);
 assert.equal(flying.play(flying.rows[0].spinStart).spin.flying,false);
 assert.equal(flying.rows[0].issue,'Low Speed');
 const {drillHint,drills}=await load('guide');
 assert.match(drillHint(drills.find(d=>d.flying)),/≥ 52/);
 assert.equal((await load('generated/badges')).badgeRules.pose5.aboveSpeed,53);
 const {poseFloor}=await load('rules');
 assert.equal(poseFloor('hydro'),53);
 assert.ok(simulate([entry('hydro',1)],{speed:52}).issues);
 assert.equal(simulate([entry('hydro',1)],{speed:62}).issues,0);
 for(const lead of [3,4]){
  const testGame=new Game();
  testGame.act('Jump',6,'236');testGame.advance(PRE-lead);
  testGame.input('KeyS',true);testGame.advance(lead);
  assert.equal(testGame.air.close,lead===3?0:null);
 }
 const tired=new Game('match');
 tired.stamina=0;tired.act('Jump',6,'236');tired.advance(tired.air.lift+tired.air.jump.frames);
 assert.equal(tired.last.quality,'warn');assert.equal(tired.linkEnd,tired.now+34);
 assert.equal(g.secondHalf.slots,0);
 g.act('Turn',6,'236');
 g.advance(45);g.twizzle.finish=true;g.advance(18);
 assert.equal(g.score,1.2);
 const analysis=simulate([entry('twizzle')]);
 assert.equal(analysis.end,63);
 for(const state of [analysis,analysis.play(analysis.end)]){
  assert.equal(state.speed,g.speed);
  assert.equal(state.stamina,g.stamina);
  assert.equal(state.score,g.score);
 }

 // Even above the old 25-unit cutoff, a more expensive landing can
 // invalidate a cached release without changing its axis deadline.
 const reachesQuad=energy=>targets(launch('A',100,energy)).some(t=>t.turns===4);
 assert.equal(reachesQuad(100),true);
 assert.equal(reachesQuad(75),false);
});

test('the compiler rejects invalid physics, timings and unaffordable jumps',t=>{
 contentFixture(t).rejects('balance',[
  [b=>b.glide.aboveSpeed.hydro=100,/glide\.aboveSpeed\.hydro/],
  [b=>b.spin.minimumFlyingSpeed=0,/spin\.minimumFlyingSpeed/],
  [b=>b.spin.flightFraction=1.1,/spin\.flightFraction/],
  [b=>b.spin.cost.entry=-1,/spin\.cost\.entry/],
  [b=>b.scoring.soloRepeat=1.1,/scoring\.soloRepeat/],
  [b=>b.jump.cost.scale=null,/jump\.cost\.scale/],
  [b=>b.jump.lock.quad=[[75,4]],/jump\.lock\.quad/],
  [b=>b.input.turnChordTicks=1,/input\.turnChordTicks/],
  [b=>b.input.spinButtonTicks=20,/input\.spinButtonTicks/],
  [b=>b.input.spinButtonTicks=73,/input\.spinButtonTicks/],
  [b=>b.input.trailTicks=3,/input\.trailTicks/],
  [b=>b.input.unsteadyLinkTicks=13,/input\.unsteadyLinkTicks/],
  [b=>b.input.unsteadyLinkTicks=43,/input\.unsteadyLinkTicks/],
  [b=>b.steps.twizzle.ticksPerTurn=0,/steps\.twizzle\.ticksPerTurn/],
  [b=>b.jump.cost.scale=10,/cost exceeds full stamina/]
 ]);
});

test('the compiler rejects duplicate bindings, out-of-range views and invalid icon paths',t=>{
 contentFixture(t).rejects('interface',[
  [ui=>ui.bindings.LK=ui.bindings.RK,/interface.yml: bindings/],
  [ui=>ui.camera.minPitch=ui.camera.pitch+1,/interface.yml: camera/],
  [ui=>ui.families.jump.path='<bad>',/interface.yml: jump icon/]
 ]);
});

test('editable component weights, jump losses and connector timing are consumed by the runtime',async t=>{
 const {read,compile,load}=contentFixture(t);
 const balance=read('balance');
 balance.pcs.factor.SP=2;
 // Move all CO credit to activity so adjusting the weights is observable
 // independently of the final PCS factor or choice of music.
 for(const key in balance.pcs.CO)balance.pcs.CO[key]=key==='activity'?10:0;
 balance.connector.quick.first=30;
 balance.jump.energy.radiusCm=0;
 balance.jump.axis.armLoss=.02;
 compile({balance});
 const tuned=await load('plan'),judge=await load('pcs'),physics=await load('physics');
 const stock=await import('../../client/physics.mjs');
 const stockJudge=await import('../../client/pcs.mjs');
 const path={...entry('connect',3),path:'quick'};
 const normal=simulate([path]),changed=tuned.simulate([path]);
 assert.equal(changed.end,normal.end);
 assert.notEqual(changed.play(28).foot,normal.play(28).foot);
 const program=simulate([entry('push',4),entry('gap',2),entry('counter'),entry('sit',3)]);
 const f=stockJudge.features(program),old=stockJudge.scoreFeatures(f,'SP'),next=judge.scoreFeatures(f,'SP');
 assert.notEqual(next.CO,old.CO);
 assert.equal(next.PR,old.PR);
 assert.equal(next.SS,old.SS);
 assert.equal(next.factor,2);
 assert.equal(next.pcs,Math.round(200*(next.CO+next.PR+next.SS))/100);
 const jump=stock.launch('T',100,100,0,'rippon');
 const {close,open}=stock.targets(jump).find(t=>t.turns===2);
 const before=stock.evaluate(jump,close,open),after=physics.evaluate(jump,close,open);
 assert.ok(before.rotations>after.rotations);
 assert.ok(before.exitSpeed<after.exitSpeed);
});

test('the compiler checks component weights and connector intervals before playback',t=>{
 contentFixture(t).rejects('balance',[
  [b=>b.pcs.factor.FS=-1,/pcs\.factor\.FS/],
  [b=>b.pcs.PR.finish+=1,/pcs\.PR weights must sum/],
  [b=>b.pcs.detection.edgeSeconds=0,/pcs\.detection\.edgeSeconds/],
  [b=>b.connector.arc.minTicks=100,/connector\.arc\.minTicks/],
  [b=>b.connector.glide.doubleEvery=0,/connector\.glide\.doubleEvery/],
  [b=>b.jump.axis.armLoss=.5,/jump\.axis\.armLoss/]
 ]);
});
