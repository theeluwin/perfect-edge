import test from 'node:test';
import assert from 'node:assert/strict';
import {roll,tap,chord} from '../support/input.mjs';
import {memoryStorage} from '../support/browser.mjs';
import {recordGame,stream,archive,coachRecord,stamp,replayVersion,lastRetiredVersion} from '../../client/replay.mjs';
import {LIMITS} from '../../client/game.mjs';
import {simulate,entry} from '../../client/plan.mjs';

const roundTrip=value=>JSON.parse(JSON.stringify(value));
const state=g=>structuredClone({
  now:g.now, ended:g.ended, speed:g.speed, stamina:g.stamina, distance:g.distance,
  score:g.score, falls:g.falls, log:g.log, posture:[g.foot,g.back,g.edge,g.pose],
  held:g.held, pending:g.pending, inputs:g.events, pinned:g.pinned.code,
  air:g.air, chain:g.chain, spin:g.spin, motion:g.motion, arms:g.arms
});

// Record the same physical transitions used by the keyboard and touch pad.
// The initial two keys are deliberately cancelled before they can form a stroke.
function performance(format){
  const live=recordGame(format),g=live.game,checkpoints=new Map();
  const capture=()=>checkpoints.set(g.now,state(g));
  const press=code=>g.input(code,true),release=code=>g.input(code,false);
  live.pin(5);
  press('ArrowLeft');press('KeyF');press('KeyF');capture();
  g.advance(1);g.clearKeys();capture();
  g.advance(4);
  roll(g);capture();
  assert.equal(g.air.trick.code,'A');
  const {lift,target}=g.air;
  g.advance(lift-g.now);capture();
  g.advance(target.close);press('KeyS');capture();
  const partial=live.snapshot();
  g.advance(target.open-target.close);release('KeyS');capture();
  g.advance(15);capture();
  assert.equal(g.last.label,'2A');assert.equal(g.last.verdict,'Clean');
  assert.ok(g.score>0);
  g.advance(g.remaining+68);capture();
  assert.ok(g.ended);
  return {record:roundTrip(live.snapshot()),checkpoints,partial};
}

for(const format of ['SP','FS']){
  test(format+' replay preserves clears, same-frame ordering, actual landing and backward seeks',()=>{
    const {record,checkpoints,partial}=performance(format);
    assert.equal(record.kind,'match');
    assert.equal(record.end,LIMITS[format]+68);
    assert.equal(record.events.filter(e=>e[1]==='KeyF').length,1);
    assert.equal(record.events.filter(e=>e[1]==='clear').length,1);
    assert.deepEqual(record.rows.map(r=>r.label),['2A']);
    const replay=stream(record),final=checkpoints.get(record.end);
    assert.equal(replay.score,final.score);
    assert.equal(replay.end,record.end);
    for(const [at,expected] of [...checkpoints].reverse()){
      const seek=replay.play(at);
      assert.deepEqual(state(seek),expected);
      assert.equal(seek.current,at<record.rows[0].start?-1:0);
      seek.advance(record.end+100);assert.deepEqual(state(seek),final);
    }
    const running=replay.play();
    for(let n=0;running.now<record.end;n++)running.advance([1,2,7,31,101][n%5]);
    assert.deepEqual(state(running),final);
    assert.deepEqual(state(replay.play(-10)),checkpoints.get(0));
    assert.deepEqual(state(replay.play(record.end+1)),final);
    assert.equal(partial.rows.length,0);
    const mid=stream(roundTrip(partial)).play(record.end);
    assert.deepEqual(state(mid),checkpoints.get(partial.end));
    assert.equal(mid.ended,false);
    assert.ok(mid.held.has('KeyS'));
  });
}

test('a dedicated diagonal survives replay seek, overlapping holds and clearing',()=>{
 const live=recordGame('SP'),g=live.game;
 g.input('ArrowDownRight',true);g.advance(1);
 g.input('ArrowRight',true);g.advance(1);
 g.input('ArrowDownRight',false);g.advance(1);g.clearKeys();
 const tape=roundTrip(live.snapshot());
 assert.deepEqual(tape.events,[[0,'ArrowDownRight',1],[1,'ArrowRight',1],[2,'ArrowDownRight',0],[3,'clear']]);
 const replay=stream(tape);
 const end=replay.play(3);
 assert.deepEqual(state(end),state(g));
 assert.deepEqual(end.events.map(e=>e.key),['↘','→']);
 const middle=replay.play(1);
 assert.equal(middle.dir,3);
 assert.deepEqual([...middle.held],['ArrowDownRight','ArrowRight']);
 middle.advance(1);assert.equal(middle.dir,6);
 middle.advance(1);assert.equal(middle.dir,5);
});
test('match timeline uses separate jump labels, exact takeoff preparations and individual scores',()=>{
 const live=recordGame('SP'),g=live.game;
 roll(g);g.advance(20);roll(g);g.advance(115);
 const snapshot=live.snapshot(),record=roundTrip(snapshot),[second,first]=g.log;
 assert.equal(second.chain,'1A + 1T');
 // A saved display pin does not decide the element, its timing, or its score.
 record.rows=[{label:'forged',score:99}];record.score=99;
 const replay=stream(record);
 assert.deepEqual(replay.rows,live.rows);
 assert.equal(replay.score,g.score);
 const storage=memoryStorage(),key='if.replay.'+record.id;
 storage.setItem(key,JSON.stringify(record));
 assert.deepEqual(archive(storage).list(),[snapshot]);
 assert.equal(JSON.parse(storage.getItem(key)).score,99);
 record.events[0][1]='clear';record.events.length=0;record.limit=1;
 assert.deepEqual(replay.rows.map(r=>[r.kind,r.label,r.combo,r.item.k,r.item.n,r.item.link,r.score]),[
  ['jump','1A',0,'A',1,false,first.score],['jump','1T',1,'T',1,true,second.score]
 ]);
 const [a,b]=replay.rows;
 assert.equal(a.start,0);assert.equal(a.end,first.at);
 assert.equal(b.end,second.at);assert.ok(!Number.isInteger(b.start));
 assert.equal(replay.play(b.start-.01).current,0);
 assert.equal(replay.play(b.start).current,1);
 assert.equal(replay.play(b.start).air.trick.code,'T');
});
test('a raised-arm jump preserves its actual variant and the localizable arm label',()=>{
 const live=recordGame('SP'),g=live.game;
 roll(g);
 const {lift,target}=g.air;
 g.advance(lift+target.close);g.input('ArrowUp',true);g.input('KeyS',true);g.input('ArrowUp',false);
 g.advance(target.open-target.close);g.input('KeyS',false);g.advance(65);
 const [jump]=stream(live.snapshot()).rows;
 assert.equal(jump.item.variant,'rippon');assert.equal(jump.arm,g.last.arm);
});
test('poses, steps, twizzles and spins retain their own intervals and chronological scores',()=>{
 const live=recordGame('SP'),g=live.game;
 chord(g,['ArrowRight','KeyA']);g.advance(75);
 assert.equal(stream(live.snapshot()).rows[0].end,75);
 g.advance(15);tap(g,'ShiftLeft');g.advance(5);
 assert.equal(stream(live.snapshot()).rows[1].end,g.now);
 const turnEnd=g.motion.start+g.motion.duration;
 g.advance(45);roll(g,{code:'ShiftLeft'});g.advance(75);
 roll(g,{code:'KeyG'});g.advance(90);tap(g,'ShiftLeft');
 const rows=stream(roundTrip(live.snapshot())).rows;
 assert.deepEqual(rows,live.rows);
 assert.deepEqual(rows.map(r=>[r.kind,r.start,r.end]),[
  ['glide',0,90],['step',90,turnEnd],['step',140,g.log[1].at],['spin',215,305]
 ]);
 assert.deepEqual(rows.map(r=>[r.label,r.score]),g.log.toReversed().map(r=>[r.label,r.score]));
});

test('program recordings preserve the sequence, tenths, links and selected format',()=>{
  const items=[entry('push',5),entry('Lz',4),entry('T',3,true),
    entry('gap',.1),entry('gap',1.1),entry('push',3),entry('sit',3)];
  const plan=simulate(items,{format:'FS'}),record=coachRecord(plan,'  Test FS  ');
  assert.equal(record.kind,'plan');assert.equal(record.format,'FS');
  assert.equal(record.name,'Test FS');
  assert.equal(record.score,plan.score);
  assert.deepEqual(plan.rows.slice(3,5).map(r=>r.end-r.start),[6,66]);
  assert.ok(plan.rows[2].link);
  const expected=state(plan.play(plan.end));
  items[3].n=8;plan.items[2].link=false;
  assert.equal(record.items[3].n,.1);assert.equal(record.items[2].link,true);
  const storage=memoryStorage();
  assert.ok(archive(storage).save(record));
  const replay=stream(archive(storage).list()[0]);
  assert.equal(replay.end,plan.end);assert.equal(replay.score,plan.score);
  assert.equal(replay.limit,LIMITS.FS);
  assert.deepEqual(state(replay.play(plan.end+100)),expected);
  for(const at of [plan.rows[5].start,plan.rows[3].start+3,0,plan.rows[1].start+70]){
    const direct=replay.play(at),continuous=replay.play();
    for(let n=0;n<at;n++)continuous.advance(1);
    assert.deepEqual(state(direct),state(continuous));
    direct.advance(plan.end);assert.deepEqual(state(direct),expected);
  }
});

test('archive persists independent records, renames and deletes only the selected replay',()=>{
  const storage=memoryStorage(),library=archive(storage);
  const a=recordGame('SP').snapshot(),b=coachRecord(simulate([entry('gap',.1)]),'Gap');
  a.date=10;b.date=20;
  storage.setItem('if.language','en');
  storage.setItem('if.replay.invalid','{');
  assert.notEqual(a.id,b.id);
  assert.equal(library.save(a),true);assert.equal(library.save(b),true);
  const read=()=>archive(storage).list();
  assert.deepEqual(read(),[b,a]);
  assert.equal(library.rename(a,'   '),false);
  assert.equal(library.rename(a,'  기술 연습 / 練習  '),true);
  assert.deepEqual(read(),[b,{...a,name:'기술 연습 / 練習'}]);
  assert.equal(library.remove(b.id),true);
  assert.deepEqual(read().map(r=>r.id),[a.id]);
  assert.equal(storage.getItem('if.language'),'en');
});
test('denied storage keeps a session copy that can be played and removed',()=>{
  const denied=new Proxy({},{get(){throw new Error('Access denied')}});
  for(const storage of [null,denied]){
    const library=archive(storage),r=recordGame('SP').snapshot();
    assert.deepEqual(library.list(),[]);
    assert.equal(library.save(r),false);
    assert.deepEqual(library.list(),[r]);
    assert.equal(stream(library.list()[0]).play().now,0);
    assert.ok(library.remove(r.id));
    assert.deepEqual(library.list(),[]);
  }
});
test('quota failure preserves older durable records and the new session recording',()=>{
  const storage=memoryStorage(),library=archive(storage);
  const a=recordGame('SP').snapshot(),b=recordGame('FS').snapshot();
  a.date=1;b.date=2;
  assert.equal(library.save(a),true);
  storage.setItem=()=>{throw new Error('Quota exceeded')};
  assert.equal(library.save(b),false);
  assert.deepEqual(library.list(),[b,a]);
  assert.deepEqual(archive(storage).list(),[a]);
});
test('frame timestamps roll over at 60 Hz and incompatible records are rejected',()=>{
  assert.deepEqual([0,59,60,3599,3600,LIMITS.SP,LIMITS.FS].map(stamp),
    ['0:00:00','0:00:59','0:01:00','0:59:59','1:00:00','2:40:00','4:00:00']);
  const r=recordGame('SP').snapshot();
  assert.throws(()=>stream({...r,v:-1}));
  assert.throws(()=>stream({...r,format:'invalid'}));
});

test('archive cleanup removes only superseded performances, preserving current and future data',()=>{
 const storage=memoryStorage();
 const match=recordGame('SP').snapshot(),plan=coachRecord(simulate([entry('gap',3)]),'Routine');
 const key=id=>'if.replay.'+id;
 const put=r=>storage.setItem(key(r.id),JSON.stringify(r));
 const obsolete=[];
 for(const source of [match,plan]){
  assert.equal(source.v,replayVersion);
  for(let v=1;v<=lastRetiredVersion;v++){
   const r={...source,id:source.id+'-'+v,v};
   obsolete.push(r);
   put(r);
  }
 }
 put(match);
 put({...match,id:'future',v:replayVersion+1});
 const foreign={
  'wrong-id':JSON.stringify({...match,v:14}),
  'unknown-kind':JSON.stringify({id:'unknown-kind',v:14,kind:'program'}),
  'undefined':JSON.stringify({kind:'match',v:14}),
  'no-version':JSON.stringify({id:'no-version',kind:'plan'}),
  'damaged':'{'
 };
 for(const [id,value] of Object.entries(foreign))storage.setItem(key(id),value);
 const keep=['if.music','if.plan','if.program','if.keyboard','if.audio','if.language','if.best.FS','unrelated'];
 for(const k of keep)storage.setItem(k,'untouched');
 const library=archive(storage);
 assert.deepEqual(library.list(),[match]);
 for(const r of obsolete){
  assert.equal(storage.getItem(key(r.id)),null);
  assert.equal(library.save(r),false);
  assert.throws(()=>stream(r));
 }
 assert.ok(library.save(plan));
 assert.deepEqual(new Set(archive(storage).list().map(r=>r.id)),new Set([plan.id,match.id]));
 for(const k of keep)assert.equal(storage.getItem(k),'untouched');
 assert.ok(storage.getItem(key('future')));
 for(const [id,value] of Object.entries(foreign))assert.equal(storage.getItem(key(id)),value);
});

test('match pins include the final element score once a later bonus displaces the old one',()=>{
 const live=recordGame('SP'),g=live.game;
 g.advance(g.limit/2+10);
 const enter=label=>g.add({kind:'jump',lift:g.now,quality:'good',base:10,score:10,label});
 enter('3Lz');
 const partial=live.snapshot();
 enter('3T');
 const final=live.snapshot();
 assert.deepEqual(partial.rows.map(r=>r.score),[11]);
 assert.deepEqual(final.rows.map(r=>r.score),[10,11]);
 assert.equal(final.score,21);
});

test('seek checkpoints isolate caller edits and preserve the scoring ledger on both sides of a boundary',()=>{
 const plan=simulate([entry('connect',10),entry('Lz',3),entry('connect',9),
  entry('A',2),entry('connect',7),entry('F',3)],{limit:2200});
 const replay=stream(coachRecord(plan,'Checkpoints'));
 const expected=replay.play();expected.advance(plan.end);
 const spoiled=replay.play(1200);
 spoiled.log.length=0;spoiled.secondHalf.total=999;spoiled.held.add('KeyS');
 for(const at of [1801,1800,1799,1201,1200,1199,601,600,599]){
  const live=replay.play();live.advance(at);
  const sought=replay.play(at);
  assert.deepEqual(state(sought),state(live));
  assert.deepEqual(sought.secondHalf,live.secondHalf);
  sought.advance(plan.end);
  assert.deepEqual(state(sought),state(expected));
 }
});
