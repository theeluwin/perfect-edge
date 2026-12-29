import {drive,finishSkate} from '../support/badge.mjs';
import test from 'node:test';
import {isolateLocale} from '../support/locale.mjs';
import assert from 'node:assert/strict';
import {badgeSession,badgeVersion,fields,tasks,family,inField} from '../../client/badge-session.mjs';
import {emblem} from '../../client/badges.mjs';
import {demoTape} from '../../client/badge-demo.mjs';
import {setLocale} from '../../client/i18n.mjs';
import {wizard,trackOf,resolveMusic} from '../../client/catalog.mjs';

test.beforeEach(isolateLocale);

function fixture(cache){
 const storage={saved:()=>structuredClone(cache),save:(_,x)=>{cache=structuredClone(x);return true}};
 return ()=>badgeSession(storage);
}

function perform(run,tape=demoTape(run.id)){
 drive(run,run.game,tape);
 return run;
}
function chord(run,...codes){
 for(const c of codes)run.input(c,true);
 run.advance(2);
 for(const c of codes)run.input(c,false);
 run.advance(26);
}

test('the shelf is open from the start and demonstrations never grant progress',()=>{
 const b=fixture()();
 assert.equal(b.selected,'glide1');
 for(const id of [...tasks].reverse()){
  b.select(id);
  for(const rate of [1,.5]){
   const demo=b.attempt({kind:'demo',rate});demo.advance(4000);
   assert.ok(demo.finished&&demo.state.done,id);
   assert.equal(demo.award,false);
   assert.equal(b.successes(id),0);
  }
 }
 perform(b.attempt({rate:.5}));
 assert.equal(b.passed.size,0);
 assert.equal(b.successes(b.selected),0);
});

test('looped demos reuse immutable input while every run has its own clock and skater',()=>{
 const b=fixture()();
 b.select('jump1');
 const first=b.attempt({kind:'demo'});
 first.advance(first.tape.end);
 const next=b.attempt({kind:'demo'});
 assert.equal(first.tape,next.tape);
 assert.notEqual(first.game,next.game);
 assert.equal(next.game.now,0);
 assert.throws(()=>{first.tape.events[0][0]++},TypeError);
 assert.throws(()=>{first.tape.cues[0].cmd='Arm'},TypeError);
 next.advance(next.tape.end);
 assert.equal(next.state.successes,first.state.successes);
 assert.deepEqual(next.game.log,first.game.log);
 assert.equal(b.count('jump'),0);
});

test('only finished tasks persist and an interrupted jump ladder starts over',()=>{
 const open=fixture();
 const b=open();
 b.select('jump1');
 const first=b.attempt();perform(first,demoTape('jump1',1));
 assert.equal(first.successes,1);
 assert.equal(b.successes('jump1'),0);
 assert.equal(open().attempt().successes,0);
 b.select('glide1');b.select('jump1');
 const passed=perform(b.attempt());
 assert.equal(passed.successes,3);
 assert.ok(open().passed.has('jump1'));
 assert.equal(open().attempt().successes,0);
});

test('glide repetitions persist only when every cycle or entry has been completed',()=>{
 for(const [id,count] of [['glide2',4],['glide3',3],['glide4',3],['glide5',3]]){
  const open=fixture(),b=open();
  b.select(id);
  const run=b.attempt();
  assert.equal(run.required,count);
  if(id==='glide2'){
   const tape=demoTape(id);
   perform(run,{...tape,end:tape.events.at(-1)[0]-1});
  }else for(let i=1;i<count;i++)perform(run);
  assert.equal(run.successes,count-1);
  assert.ok(!run.game.outro&&!open().passed.has(id));
  assert.equal(open().attempt().successes,0);
 }
 const open=fixture(),b=open();
 b.select('glide6');
 const run=b.attempt(),tape=demoTape('glide6');
 perform(run,{...tape,end:tape.events.at(-1)[0]-1});
 assert.equal(run.state.progress,5);
 assert.equal(run.successes,0);
 assert.ok(!run.game.outro&&!open().passed.has('glide6'));
 assert.equal(open().attempt().state.progress,0);
 run.advance(2);
 assert.equal(run.successes,0);
 run.advance(60);
 assert.ok(run.game.outro&&open().passed.has('glide6'));
});

test('a normal challenge survives a miss and a fall then settles on the final success',()=>{
 const b=fixture()();
 b.select('step1');
 const run=b.attempt();
 assert.ok(run.started);
 run.advance(4200);
 assert.equal(run.successes,0);
 perform(run);
 assert.equal(run.successes,1);
 chord(run,'KeyD','KeyF'); // Both feet, so this turn is not a three-turn.
 chord(run,'ShiftLeft');
 assert.equal(run.successes,1);
 chord(run,'ArrowLeft','KeyD');
 const jump=demoTape('link2').events.slice(0,6);
 perform(run,{events:[...jump,[44,'KeyS',1],[130,'KeyS',0]],end:200});
 assert.equal(run.game.falls,1);
 assert.equal(run.successes,1);
 chord(run,'ShiftLeft');
 assert.equal(run.successes,2);
 chord(run,'ShiftLeft');
 assert.equal(run.state.successes,run.required);
 assert.equal(run.successes,run.required);
 assert.ok(run.game.outro&&!run.finished);
 const history=run.game.events.slice();
 chord(run,'KeyD');
 assert.deepEqual(run.game.events,history);
 finishSkate(run);
 const at=run.game.now;
 perform(run);
 assert.equal(run.game.now,at);
 assert.equal(run.state.successes,run.required);
 assert.ok(run.finished&&run.game.finishing);
 assert.equal(b.passed.size,1);
});

test('the final turn rejects a buffered stroke on the exact exit tick',()=>{
 for(const extra of [0,5,120]){
  const b=fixture()();
  b.select('step1');
  const run=b.attempt(),g=run.game;
  for(let i=1;i<run.required;i++)chord(run,'ShiftLeft');
  run.input('ShiftLeft',true);run.advance(2);run.input('ShiftLeft',false);
  run.advance(3);
  run.input('KeyF',true);run.advance(2);run.input('KeyF',false);
  assert.equal(g.queue.length,1);
  const exit=g.motion.start+g.motion.duration;
  run.advance(exit-g.now+extra);
  assert.ok(g.outro);
  assert.equal(g.foot,'L');
  assert.equal(g.motion,null);
  assert.equal(g.queue.length,0);
  assert.equal(g.pending,null);
  assert.equal(g.finishing.start,exit);
  assert.equal(run.successes,run.required);
  finishSkate(run);
  assert.equal(g.now,exit+68);
 }
});

test('a catch releases the grip between attempts even when Arm is still held',()=>{
 const b=fixture()();
 b.select('pose2');
 const run=b.attempt();
 const tape=demoTape('pose2');
 const held={...tape,events:tape.events.filter(([,key,down])=>key!=='KeyS'||down)};
 perform(run,held);
 run.advance(360);
 assert.equal(run.successes,1);
 assert.equal(run.game.held.size,0);
 assert.equal(run.game.grip,null);
 assert.deepEqual(run.game.arms,{L:'free',R:'free'});
 assert.equal(run.state.progress,0);
 assert.ok(!run.finished&&!run.game.outro);
 for(const n of [2,3]){
  perform(run,held);
  assert.equal(run.successes,n);
 }
 assert.ok(run.finished);
 const retry=b.attempt();
 assert.equal(retry.successes,0);
 assert.equal(retry.game.held.size,0);
 for(let i=0;i<retry.required;i++)perform(retry);
 assert.ok(retry.finished&&retry.game.outro);
 assert.equal(retry.award,false);
 b.select('pose6');
 const recovery=b.attempt();
 recovery.input('KeyA',true);recovery.advance(90);recovery.release();
 recovery.advance(240);
 assert.equal(recovery.successes,0);
 perform(recovery);
 assert.equal(recovery.state.successes,1);
 assert.ok(!recovery.finished&&!recovery.game.outro);
 assert.equal(recovery.game.last.kind,'acro');
 assert.equal(recovery.game.last.fall,false);
});

test('choreography and links re-enter through a two-foot glide with live speed and no stale keys',()=>{
 for(const id of [...inField('pose'),...inField('link')]){
  const open=fixture(),b=open();
  b.select(id);
  const run=b.attempt(),g=run.game,{start}=g.rule;
  if(g.rule.kind==='free')continue;
  assert.ok(g.rule.reset,id);
  assert.equal(run.required,g.rule.kind==='pose'?3:2,id);
  if(g.family==='pose')assert.equal(g.foot,null,id);
  for(let n=1;n<=run.required;n++){
   let flat=false,reset=false;
   const check=()=>{
    if(!run.state.resetting)return;
    reset=true;
    if(!g.foot&&g.pose==='neutral')flat=true;
    run.input('ShiftLeft',true);run.input('KeyD',true);
   };
   drive(run,g,demoTape(id),{chunk:3.125,paint:check});
   for(let tick=0;tick<90&&run.state.resetting;tick++){run.advance(1);check()}
   assert.equal(run.successes,n,id);
   const last=n===run.required;
   assert.equal(open().passed.has(id),last,id);
   assert.equal(run.finished,last,id);
   assert.equal(reset,!last,id);
   assert.ok(!run.state.resetting,id);
   if(last)continue;
   assert.ok(flat,id);
   assert.deepEqual([g.foot,g.back,g.edge,g.pose],[start.foot,start.back,start.edge,'neutral'],id);
   assert.equal(g.held.size+g.queue.length+g.moves.length,0,id);
   assert.ok(!g.motion&&!g.twizzle&&!g.link&&!g.pending,id);
   assert.equal(run.state.progress,0,id);
   if(g.family==='pose'){
    assert.equal(g.speed,0,id);
    assert.equal(g.stamina,start.stamina,id);
    assert.equal(g.started,false,id);
   }else assert.equal(g.stamina,100,id);
   if(g.last?.kind==='acro')assert.ok(g.stamina<g.last.jump.stamina,id);
  }
 }
});

test('free skate accepts input until the cut and judges the combined score once',()=>{
 const b=fixture()();
 b.select('link6');
 const idle=b.attempt();idle.advance(3000);
 assert.ok(idle.finished&&idle.state.failed);
 assert.equal(idle.game.limit,wizard.durationFrames);
 assert.ok(idle.game.now>wizard.durationFrames);
 assert.equal(idle.successes,0);
 const run=b.attempt();
 perform(run,{...demoTape('link6'),end:wizard.durationFrames-1});
 assert.ok(run.game.score>0&&run.game.score<run.game.rule.threshold);
 assert.equal(run.successes,0);
 assert.equal(run.finished,false);
 run.input('ArrowDown',true);
 assert.ok(run.game.held.has('ArrowDown'));
 run.advance(1);assert.equal(run.successes,0);finishSkate(run);
 assert.ok(run.finished&&run.state.done);
 assert.equal(run.successes,1);
 assert.equal(run.game.held.size,0);
 assert.equal(trackOf(wizard.id),undefined);
 assert.equal(resolveMusic(wizard.id),'');
});

test('stale runs cannot credit a different selection, disabled storage keeps local progress',()=>{
 const b=badgeSession({saved:()=>null,save:()=>false});
 const former=b.attempt();
 b.select('glide4');
 perform(former);
 assert.equal(b.successes('glide1'),0);
 const stale=b.attempt(),current=b.attempt();
 perform(stale);
 assert.equal(current.successes,0);
 perform(current);
 assert.equal(current.successes,1);
 assert.equal(b.sessionOnly,true);
});

test('loading ignores unknown IDs and duplicate passes',()=>{
 const b=fixture({v:badgeVersion,last:'unknown',passed:['jump6','unknown','jump6']})();
 assert.equal(b.selected,'glide1');
 assert.deepEqual([...b.passed],['jump6']);
 assert.equal(b.successes('jump6'),3);
 for(const id of ['glide1','glide2','glide3'])assert.equal(b.successes(id),0);
});

test('shelf progress lights exactly the passed arcs and closes the ring on the final task',()=>{
 for(const field of fields){
  const ids=inField(field);
  for(let count=0;count<=ids.length;count++){
   const mark=emblem(field,new Set(ids.slice(0,count)));
   const earned=count===ids.length;
   assert.equal(mark.includes('emblem earned'),earned);
   assert.equal(mark.match(/class="lit"/g)?.length??0,earned?1:count);
   assert.equal(mark.match(/class="empty"/g)?.length??0,ids.length-count);
   assert.equal(mark.includes('<circle class="lit"'),earned);
  }
 }
});

test('all six badges can be earned with live controls and each ring closes once',()=>{
 const reopen=fixture(),b=reopen();
 for(const id of tasks){
  const award=inField(family(id)).at(-1)===id;
  b.select(id);
  const run=b.attempt(),g=run.game;
  const {foot}=g;
  const perTape=g.rule.rotations?.length??g.rule.supports?.length??1;
  for(let n=1;n<=run.required/perTape;n++){
   if(n>1&&(g.family==='spin'||g.family==='step')){
    // Re-enter the exercise from its natural exit. Do not restore a
    // snapshot or overwrite speed, direction, stance or stamina.
    if(g.foot||g.pose!=='neutral')chord(run,'KeyD','KeyF');
    if(g.back)chord(run,'ShiftLeft');
    if(foot)chord(run,foot==='L'?'ArrowLeft':'ArrowRight',foot==='L'?'KeyD':'KeyF');
   }
   perform(run);
   if(run.state.resetting)run.advance(40);
   assert.equal(run.state.successes,n*perTape,id+' #'+n+' '+g.lastAction?.label+' '+g.lastAction?.quality);
   assert.equal(run.successes,n*perTape);
   assert.equal(run.finished,run.successes===run.required);
   if(run.finished){
    assert.ok(g.outro&&g.ended&&g.finishing,id);
    assert.deepEqual([g.air,g.motion,g.spin,g.twizzle,g.pending],[null,null,null,null,null],id);
    assert.equal(g.queue.length+g.held.size,0,id);
    assert.equal(g.pose,'neutral',id);
    assert.deepEqual(g.arms,{L:'free',R:'free'},id);
   }
   assert.equal(run.award,award&&run.successes===run.required,id);
  }
  assert.ok(reopen().passed.has(id),id);
  assert.equal(perform(b.attempt()).award,false);
 }
 setLocale('ja');
 assert.equal(reopen().next(),undefined);
 for(const f of fields){
  assert.equal(reopen().count(f),6);
 }
});

test('a completed free skate passes on total alone, even without jumps or steps',()=>{
 for(const key of ['Space','ShiftLeft']){
  const reopen=fixture(),b=reopen();
  b.select('link6');
  const run=b.attempt(),g=run.game,tape=demoTape('link6');
  const events=tape.events.filter(([,code])=>code!==key);
  perform(run,{events,end:wizard.durationFrames-1});
  assert.equal(run.successes,0);
  run.advance(1);finishSkate(run);
  const omitted=key==='Space'?'jump':'step';
  assert.ok(!g.log.some(row=>row.kind===omitted));
  assert.ok(g.result.total>=g.rule.threshold);
  assert.equal(run.successes,1);
  assert.ok(reopen().passed.has('link6'));
 }
});

test('every retired syllabus starts fresh once, then keeps new passes and selection',()=>{
 for(let v=1;v<badgeVersion;v++){
  const open=fixture({v,last:'link1',passed:tasks,successes:{glide1:3}});
  const b=open();
  assert.equal(b.selected,'glide1');
  assert.equal(b.passed.size,0);
  b.select('jump1');perform(b.attempt());
  const fresh=open();
  assert.equal(fresh.selected,'jump1');
  assert.deepEqual([...fresh.passed],['jump1']);
 }
});

test('legacy progress resets on first open only and other storage versions survive',()=>{
 let cache={last:'link6',passed:['link6'],successes:{glide1:2,link6:1}},writes=0;
 const open=()=>badgeSession({saved:()=>cache,save:(_,state)=>{writes++;cache=state;return true}});
 const b=open();
 assert.equal(writes,1);
 assert.equal(cache.v,badgeVersion);
 assert.equal(b.selected,'glide1');
 assert.ok(tasks.every(id=>b.successes(id)===0));
 perform(b.attempt());
 assert.equal(open().successes('glide1'),0);
 assert.equal(writes,1);
 cache={...cache,v:badgeVersion+1};
 b.select('link1');
 const older=open();
 older.select('jump1');
 assert.ok(older.sessionOnly&&b.sessionOnly);
 assert.equal(writes,1);
 assert.equal(cache.v,badgeVersion+1);
});
