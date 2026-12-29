import test from 'node:test';
import assert from 'node:assert/strict';
import {Game} from '../../client/game.mjs';
import {entry,simulate} from '../../client/plan.mjs';
import {playbackSheet} from '../../client/result.mjs';
import {checkLedger} from '../support/judging.mjs';

// Use judged codes to isolate repeat limits from fatigue and takeoff speed.
function factors(format,...passes){
 const g=new Game('match',format);
 for(const pass of passes){
  pass.split('+').forEach((label,combo)=>g.add({kind:'jump',label,combo,lift:0,base:5,score:6,quality:'good'}));
 }
 return g.log.reverse().map(r=>r.repeat);
}

test('SP allows the same jump twice within the combination, FS also across elements',()=>{
 assert.deepEqual(factors('SP','3T+3T','2T'),[1,1,1]);
 assert.deepEqual(factors('SP','3T','3Lz+3T'),[1,1,.65]);
 assert.deepEqual(factors('FS','3T','3Lz+3T'),[1,1,1]);
 assert.deepEqual(factors('FS','3Lz+3T','3Lz','3T'),[1,1,1,1]);
 assert.deepEqual(factors('FS','2A','2A','2A+2T'),[1,1,.2,1]);
 assert.deepEqual(factors('FS','1S','1S','1S'),[1,1,1]);
});

test('FS excess receives partial credit only on the offending jump',()=>{
 assert.deepEqual(factors('FS','4Lz','4Lz+3T','4S','4S+2Lo','3T'),[1,1,1,1,.65,1,1]);
 assert.deepEqual(factors('FS','3Lz','3Lz+3T','3T','3F','3F+2Lo'),[1,1,1,1,1,.65,1]);
 assert.deepEqual(factors('FS','4T','3T','2T','3Lz+2T'),[1,1,1,1,.65]);
 assert.deepEqual(factors('FS','3T','3T','3T+2A'),[1,.8,.2,1]);
});

test('fall and repetition deductions cannot make a second landing worth less than a third',()=>{
 const g=new Game('match','FS');
 for(let i=0;i<3;i++)g.add({kind:'jump',label:'4T',lift:0,base:9.5,score:1.9,quality:'bad',fall:true});
 assert.deepEqual(g.log.reverse().map(r=>r.score),[1.9,1.52,.38]);
});

const solo=[entry('push',9),entry('Lz',4),entry('gap',5),entry('push',8),entry('Lz',4)];
function program(...tail){
 const run=simulate([...solo,...tail],{format:'FS',limit:1500});
 assert.equal(run.issues,0);
 checkLedger(run,run.play(run.end));
 assert.equal(run.rows.at(-1).total,run.score);
 return run;
}

test('an Euler alone cannot remove +REP, a listed follow-up or Axel sequence can',()=>{
 const eu=entry('Eu',1,true);
 for(const run of [program(),program(eu)]){
  assert.equal(run.rows[4].repeatLoss,2.30);
  assert.equal(run.rows[4].score,13.57);
  assert.match(playbackSheet(run),/BV ×0\.8.*\+REP/);
 }
 const linked=program(eu,entry('S',3,true));
 assert.equal(linked.play(linked.end).log.find(r=>r.label==='Eu').total,31.05);
 for(const run of [linked,program(entry('A',2,true))]){
  assert.equal(run.rows[4].repeatLoss,undefined);
  assert.equal(run.rows[4].score,16.10);
  assert.doesNotMatch(playbackSheet(run),/\+REP/);
 }
});

test('bonus displacement preserves the restored base and credits the correct editor rows',()=>{
 const run=program(entry('T',3,true),entry('A',2),entry('F',2),entry('T',1));
 const jumps=run.rows.filter(r=>r.actual);
 assert.deepEqual(jumps.map(r=>r.score),[14.95,14.95,6.12,4.62,2.52,.56]);
 assert.deepEqual(jumps.map(r=>r.bonus),[0,0,0,.33,.18,.04]);
 assert.equal(run.play(jumps[2].end).secondHalf.total,1.57);
 assert.equal(run.bonus,.55);
});
