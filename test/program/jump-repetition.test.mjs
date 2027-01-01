import test from 'node:test';
import assert from 'node:assert/strict';
import {archive,recordGame,stream} from '../../client/replay.mjs';
import {readReplay,writeReplay} from '../../client/exchange.mjs';
import {memoryStorage} from '../support/browser.mjs';
import {down,up,tap,roll} from '../support/input.mjs';
import {cue} from '../support/judging.mjs';

// Only the second pass earns a half bonus. Its 3T is airborne at the
// first replay checkpoint, after the first landing of the combination.
function skate(link){
 const take=recordGame('FS'),g=take.game;
 g.setMusicLimit(840);
 function land(turns){
  const {jump,lift}=g.air,{close,open}=cue(jump,turns);
  g.advance(lift+close-g.now);down(g,'KeyS');
  g.advance(open-close);up(g,'KeyS');
  g.advance(Math.ceil(lift+jump.frames)-g.now);
  assert.equal(g.last.verdict,'Clean');
 }
 function lutz(strokes){
  for(let i=0;i<strokes;i++){
   tap(g,g.foot==='L'?'KeyF':'KeyD');g.advance(24);
  }
  down(g,'ArrowRight');down(g,'ArrowDown');up(g,'ArrowRight');
  down(g,'ArrowLeft');up(g,'ArrowDown');tap(g,'Space');up(g,'ArrowLeft');
  land(4);
 }
 tap(g,'ShiftLeft');g.advance(30);
 lutz(8);g.advance(48);lutz(7);
 if(link){g.advance(16);roll(g);land(3)}
 g.advance(g.remaining+100);
 assert.ok(g.ended);
 return take;
}

test('two solo 4Lz keep full GOE and reduce only the second base and its half bonus',()=>{
 const {game:g}=skate(false);
 assert.equal(g.last.chain,'4Lz');
 assert.equal(g.last.goe,3.45);
 assert.equal(g.last.bonus,.92);
 assert.equal(g.last.score,13.57);
 assert.equal(g.score,28.52);
});

test('4Lz then 4Lz + 3T restores the Lutz and its bonus in the match, archive and replay',()=>{
 const take=skate(true),record=take.snapshot();
 assert.equal(take.game.last.chain,'4Lz + 3T');
 assert.equal(record.score,37.59);
 assert.deepEqual(record.rows.slice(-3).map(r=>r.score),[14.95,16.1,6.54]);
 const storage=memoryStorage();
 assert.ok(archive(storage).save(record));
 const [saved]=archive(storage).list();
 assert.deepEqual(saved,record);
 const replay=stream(readReplay(writeReplay(saved)));
 assert.equal(replay.score,record.score);
 for(const at of [record.end,600,0,600]){
  const g=replay.play(at);
  if(at===600)assert.equal(g.air.trick.code,'T');
  g.advance(record.end-at);
  assert.equal(g.score,record.score);
  assert.equal(g.secondHalf.total,1.57);
  assert.deepEqual(g.log.filter(r=>r.kind==='jump').reverse().map(r=>[r.label,r.repeat,r.bonus??0,r.score]),
   [['4Lz',1,0,14.95],['4Lz',1,1.15,16.1],['3T',1,.42,6.54]]);
 }
});

test('pre-change v21 files are rejudged only with consistent original points',()=>{
 const record={...skate(true).snapshot(),v:21};
 record.rows.at(-2).score=10.47;
 record.score=31.96;
 const imported=readReplay(writeReplay(record));
 assert.equal(imported.score,37.59);
 assert.equal(imported.rows.at(-2).score,16.10);
 record.rows.at(-2).score+=.01;
 record.rows.at(-1).score-=.01;
 assert.throws(()=>readReplay(writeReplay(record)));
 const plan={kind:'plan',v:21,format:'FS',score:30.79,items:[
  {k:'push',n:9},{k:'Lz',n:4},{k:'gap',n:5},{k:'push',n:8},{k:'Lz',n:4},{k:'T',n:3,link:true}
 ]};
 assert.equal(readReplay(JSON.stringify(plan)).score,36.02);
 assert.throws(()=>readReplay(JSON.stringify({...plan,score:30.80})));
});
