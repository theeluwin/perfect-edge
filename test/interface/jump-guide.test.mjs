import test from 'node:test';
import assert from 'node:assert/strict';
import {Game} from '../../client/game.mjs';
import {tricks} from '../../client/physics.mjs';
import {availableJumps} from '../../client/jump-guide.mjs';
import {createAnalysisPanel} from '../../client/analysis-panel.mjs';
import {input} from '../../client/generated/balance.mjs';
import {setLocale} from '../../client/i18n.mjs';
import {documentFixture} from '../support/browser.mjs';
import {tap} from '../support/input.mjs';
import {isolateLocale} from '../support/locale.mjs';

test.beforeEach(isolateLocale);
test.beforeEach(()=>{setLocale('ko')});
const press=(g,key,ticks)=>{g.input(key,true);g.advance(ticks)};
function attempt(g,step=3,button=3){
 press(g,'ArrowDown',step);press(g,'ArrowRight',3);
 g.input('ArrowDown',false);g.advance(button);
 tap(g,'Space');g.input('ArrowRight',false);
}
const codes=g=>availableJumps(g).map(t=>t.code);

test('the available jump names follow the live skate including Euler, not the selected target',()=>{
 const g=new Game();
 assert.deepEqual(codes(g),['A']);
 attempt(g);assert.deepEqual(codes(g),[]);
 g.advance(120);assert.deepEqual(codes(g),['T','Lo','Eu']);
 g.act('LK',6);g.advance(30);assert.deepEqual(codes(g),['S','F']);
 g.act('LK',4);g.advance(30);assert.deepEqual(codes(g),['Lz']);
 g.act('AK');g.advance(30);assert.deepEqual(codes(g),[]);
 Object.assign(g,{foot:'R',edge:'Outside',speed:0});
 assert.deepEqual(codes(g),[]);
});

test('each stance lists exactly the jumps the simulator accepts, including shared motions',()=>{
 for(const foot of [null,'R','L'])for(const back of [true,false])for(const edge of foot?['Inside','Outside']:['Flat']){
  const stance={foot,back,edge};
  const eligible=codes(Object.assign(new Game(),stance));
  for(const target of tricks){
   const g=Object.assign(new Game(),stance,{pinned:target});
   g.act('Jump',5,target.seq);
   assert.equal(g.air?.trick.code===target.code,eligible.includes(target.code));
   assert.equal(g.note,'');
  }
 }
});

test('missed rolls, late buttons and repeated taps stay in history without a prompt',()=>{
 for(const [step,button] of [[input.directionTicks+1,3],[2,input.buttonTicks+1]]){
  const g=new Game();attempt(g,step,button);
  assert.equal(g.air,null);assert.equal(g.note,'');
  assert.equal(g.log.length,0);
  assert.equal(g.events.at(-1).key,'Jump');
 }
 const g=new Game();
 for(let i=0;i<3;i++){tap(g,'Space');g.advance(6)}
 assert.equal(g.note,'');assert.equal(g.events.length,3);
 g.act('RK',6);tap(g,'ArrowUp');tap(g,'Space');g.advance(26);
 assert.equal(g.note,'');assert.equal(g.air,null);
});

test('touch keeps the latest call and inputs during missed or slow takeoffs and still signals low speed on the meter',ctx=>{
 const get=documentFixture(ctx);
 document.body=get('body');
 document.body.classList.contains=k=>k==='touchPlay';
 for(const id of ['speed','energy'])get(id+'Bar').parentElement=get(id+'Meter');
 const g=new Game(),cue={hint:''};
 const panel=createAnalysisPanel({$:get,set:(id,html)=>get(id).innerHTML=html,trainer:{paint:()=>cue,canSetGoal:()=>false}});
 const paint=()=>panel.paint(g,null,false);
 paint();assert.equal(get('jumpNames').textContent,'악셀');
 attempt(g);g.advance(120);paint();
 assert.equal(get('hint').innerHTML,'1A · 악셀');
 assert.equal(get('jumpNames').textContent,'토루프 · 루프 · 오일러');
 g.act('Jump',4,'63214');tap(g,'Space');tap(g,'Space');paint();
 assert.equal(get('hint').innerHTML,'1A · 악셀');
 assert.match(get('records').innerHTML,/Jump/);
 g.speed=0;attempt(g);paint();
 assert.equal(g.lastAction.aborted,true);
 assert.equal(get('speedMeter').getAttribute('aria-valuetext'),'0 · 속도 부족');
 assert.equal(get('hint').innerHTML,'1A · 악셀');
 assert.equal(get('jumpNames').textContent,'—');
 g.speed=75;attempt(g);assert.equal(g.air.trick.code,'T');
});

test('practice availability is localized and stays out of badge trials and demos',ctx=>{
 const get=documentFixture(ctx);
 for(const id of ['speed','energy'])get(id+'Bar').parentElement=get(id+'Meter');
 const g=new Game(),cue={hint:'Ready'};
 const panel=createAnalysisPanel({$:get,set:(id,html)=>get(id).innerHTML=html,trainer:{paint:()=>cue,canSetGoal:()=>false}});
 const show=()=>panel.paint(g,null,false);
 show();assert.equal(get('jumpNames').textContent,'악셀');
 setLocale('en');show();assert.equal(get('jumpNames').textContent,'Axel');
 g.act('Jump',2,'632');
 panel.paint(g,null,false,cue);
 assert.equal(get('jumpOptions').hidden,true);
 assert.equal(get('hint').innerHTML,'Ready');
 panel.paint(g,null,true);assert.equal(get('jumpOptions').hidden,true);
 show();assert.equal(get('jumpOptions').hidden,false);
});
