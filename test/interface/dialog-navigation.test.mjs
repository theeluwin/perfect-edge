import test from 'node:test';
import assert from 'node:assert/strict';
import {documentFixture,StubElement} from '../support/browser.mjs';
import {backdropClicks} from '../../client/ui.mjs';
import {createScoreSheet} from '../../client/result.mjs';
import {Game} from '../../client/game.mjs';
import {createTrial} from '../../client/badge-engine.mjs';
import {samplePicker} from '../../client/sample-picker.mjs';

function setup(t){
 class Element extends StubElement{
  addEventListener(type,fn){this[type]=fn}
  getBoundingClientRect(){return {left:20,right:340,top:15,bottom:420}}
  focus(){document.activeElement=this}
  querySelector(key){return get(key)}
  showModal(){this.open=true}
  close(){this.open=false}
 }
 const get=documentFixture(t,Element);
 document.body=new Element();
 return get;
}
const press=(target,clientX)=>({target,clientX,clientY:48,detail:1});

test('only a deliberate backdrop click dismisses the current dialog',t=>{
 const get=setup(t),dialog=get('dialog'),hit=backdropClicks(dialog);
 dialog.pointerdown(press(dialog,335));
 assert.equal(hit(press(dialog,335)),false);
 dialog.pointerdown(press(get('content'),35));
 assert.equal(hit(press(dialog,12)),false);
 dialog.pointerdown(press(dialog,12));
 assert.equal(hit(press(dialog,30)),false);
 dialog.pointerdown(press(dialog,12));
 assert.equal(hit(press(dialog,14)),true);
});

test('score sheets always allow dismissal and only match footer actions navigate away',t=>{
 const get=setup(t),dialog=get('scoreView'),hit=backdropClicks(dialog),actions=[];
 const sheet=createScoreSheet({$:get,set:(id,html)=>get(id).innerHTML=html,
  open:id=>get(id).showModal(),home:()=>actions.push('home'),watch:()=>actions.push('replay')});
 const game=new Game('match');
 game.advance(game.limit+600);
 assert.ok(game.ended);
 for(const detail of [0,1]){
  sheet(game,{match:true,best:true,saved:true});
  assert.ok(dialog.open&&!get('reportFooter').hidden);
  assert.equal(get('saveStatus').hidden,true);
  dialog.pointerdown(press(dialog,5));
  assert.equal(hit({...press(dialog,5),detail}),true);
  dialog.close();
  assert.deepEqual(actions,[]);
 }
 for(const dest of ['watchResult','return']){
  sheet(game,{match:true,best:true,saved:false});
  assert.ok(!get('saveStatus').hidden);
  assert.ok(get('summary').innerHTML.includes('bestMedal'));
  get(dest).onclick();
  dialog.close();
 }
 assert.deepEqual(actions,['replay','home']);
 for(const other of [new Game(),createTrial('link6').game]){
  sheet(other,{match:false,best:true});
  assert.equal(get('reportFooter').hidden,true);
  assert.ok(!get('summary').innerHTML.includes('bestMedal'));
  dialog.close();
 }
});

test('dismissing sample replacement returns to the same scrolled list before closing the picker',t=>{
 const get=setup(t),dialog=get('presetDialog'),sample=get('sample');
 sample.dataset.example='SP01';
 samplePicker({format:()=>'SP',replaceable:()=>false,apply(){assert.fail('unexpected replacement')}});
 get('loadPreset').onclick();
 const list=get('preset');
 list.scrollTop=120;
 list.onclick({target:{closest:()=>sample}});
 const tap=()=>{dialog.pointerdown(press(dialog,4));dialog.click(press(dialog,4))};
 tap();
 assert.ok(dialog.open&&get('sampleConfirm').hidden);
 assert.equal(list.scrollTop,120);
 assert.equal(document.activeElement,sample);
 tap();
 assert.equal(dialog.open,false);
});
