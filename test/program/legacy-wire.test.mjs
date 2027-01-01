import test from 'node:test';
import assert from 'node:assert/strict';
import {load} from 'js-yaml';
import {readSnapshot} from '../../client/draft.mjs';
import {readProgram,readReplay,writeProgram,writeReplay} from '../../client/exchange.mjs';
import {Game} from '../../client/game.mjs';
import {setLocale} from '../../client/i18n.mjs';
import {entry} from '../../client/plan.mjs';
import {stream} from '../../client/replay.mjs';
import {createTrainer,drills} from '../../client/training.mjs';
import {documentFixture} from '../support/browser.mjs';
import {isolateLocale} from '../support/locale.mjs';

test('v1 draft aliases survive local recovery and export without translating user titles',()=>{
 const draft={format:'SP',items:[entry('push',2)],index:0,name:'내 구성',music:'local:own'};
 for(const [old,key] of [
  ['내 구성','My Program'],['쿼드 연결','Quad Combination'],['더블 연습','Double Jumps'],
  ['오일러 연결','Euler Combination'],['쇼트 구성','SP Practice'],['변형 스핀','Spin Variations']
 ]){
  const legacy={...draft,defaultName:old},current={...draft,defaultName:key};
  assert.deepEqual(readSnapshot(legacy),current);
  assert.deepEqual(readProgram(JSON.stringify({...legacy,kind:'program',v:1})),current);
  assert.deepEqual(load(writeProgram(current)),{...legacy,kind:'program',v:1});
 }
 const unknown={...draft,defaultName:'Unknown'};
 assert.equal(readSnapshot(unknown).defaultName,'My Program');
 assert.throws(()=>readProgram(JSON.stringify({...unknown,kind:'program',v:1})));
});

// Captured by v1.7. The spelling of the spin pin differs from its Korean UI label.
const match={kind:'match',v:25,format:'SP',end:390,score:4.05,limit:9600,
 events:[
  [0,'KeyF',1],[0,'KeyF',0],
  [30,'ArrowDown',1],[30,'ArrowRight',1],[30,'ArrowDown',0],[30,'KeyG',1],[30,'KeyG',0],[30,'ArrowRight',0],
  [60,'ArrowDown',1],[60,'KeyA',1],[60,'KeyA',0],[60,'ArrowDown',0],
  [150,'ArrowRight',1],[150,'KeyA',1],[150,'KeyA',0],[150,'ArrowRight',0],
  [240,'ShiftLeft',1],[240,'ShiftLeft',0],[250,'ShiftLeft',1],[250,'ShiftLeft',0],
  [270,'ArrowRight',1],[270,'KeyA',1],[270,'KeyA',0],[270,'ArrowRight',0]
 ],
 rows:[
  {start:30,at:240,label:'스핀 컴비네이션',issue:false,score:3.55},
  {start:250,at:250,label:'쓰리턴',issue:false,score:0},
  {start:270,at:329,label:'스파이럴',issue:false,score:.5}
 ]};
test('match pins retain their v1.7 spelling across locales and still reject mismatches',ctx=>{
 isolateLocale(ctx);
 const text=JSON.stringify(match);
 for(const locale of ['ko','en','ja']){
  setLocale(locale);
  const imported=readReplay(text);
  assert.deepEqual(load(writeReplay(imported)).rows,match.rows);
  assert.deepEqual(stream(imported).rows.map(row=>row.label),['Spin Combination','Three-Turn','Spiral']);
 }
 assert.throws(()=>readReplay(text.replace('쓰리턴','로커')));
});

test('legacy practice routes restore the same drill after hold and release keys change',ctx=>{
 documentFixture(ctx);
 const game=new Game();
 for(const id of ['choreography:Pose 홀드','jump:↓↘→+Jump › Arm 홀드 › Arm 해제','twizzle:↓↙←+Turn 홀드']){
  const expected=id.replaceAll('홀드','Hold').replaceAll('해제','Release');
  assert.ok(drills.some(drill=>drill.id===expected));
  let saved;
  const trainer=createTrainer({game:()=>game,refresh(){},saved:()=>({id,goal:3}),save:(_,data)=>saved=data});
  trainer.goals(4);
  assert.deepEqual(saved,{id:expected,goal:4});
 }
});
