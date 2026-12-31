import test from 'node:test';
import assert from 'node:assert/strict';
import {documentFixture,StubElement} from '../support/browser.mjs';
import {isolateLocale} from '../support/locale.mjs';
import {setLocale} from '../../client/i18n.mjs';
import {seasonDesk} from '../../client/season-view.mjs';
import {portrait,seasonField} from '../../client/season-cast.mjs';
import {SkaterPresets,defaultLook} from '../../client/appearance.mjs';
import {wardrobe} from '../../client/wardrobe.mjs';

class Element extends StubElement {
 set innerHTML(value){this.html=value;this.replaceChildren()}
 get innerHTML(){return this.html}
 prepend(...children){this.children.unshift(...children)}
 insertAdjacentHTML(where,value){this.icon=value}
 querySelector(selector){
  assert.equal(selector,'[aria-pressed=true]');
  return this.children[0].children.find(b=>b['aria-pressed']==='true');
 }
 focus(){}
}
function setup(t,initial=null){
 isolateLocale(t);setLocale('ko');
 const $=documentFixture(t,Element);
 const run={saved:initial,skaters:new SkaterPresets()};
 const desk=seasonDesk({$,saved:()=>run.saved,save:(key,value)=>{run.saved=value;return true},
  silence(){},open:id=>run.open=id,look:()=>run.skaters.look,launch:a=>run.attempt=a,back:no=>desk.show(true,no)});
 desk.show(true);
 return {desk,run,$,body:$('seasonBody'),actions:$('seasonActions'),content:$('seasonContent'),
  controls:$('seasonControls'),buttons:()=>$('seasonBody').children[0].children};
}

test('the season selector hides the standard controls and shows exactly one program per chapter',t=>{
 const {desk,$,body,actions,buttons,run,controls,content}=setup(t);
 assert.deepEqual(buttons().map(b=>b.textContent),['챕터1','챕터2','챕터3','챕터4','챕터5']);
 assert.deepEqual(buttons().map(b=>b.disabled),[false,true,true,true,true]);
 assert.ok($('standardBody').hidden&&$('standardActions').hidden);
 assert.equal(actions.children.length,1);
 assert.match(body.innerHTML,/최고 기록/);
 assert.match(body.innerHTML,/<b>SP<\/b>/);
 assert.doesNotMatch(body.innerHTML,/<b>FS<\/b>/);
 actions.children[0].onclick();
 assert.deepEqual(run.attempt,{no:1,format:'SP',music:'SP04'});
 desk.results(desk.finish(run.attempt,15));
 assert.match(content.innerHTML,/<th>SP<\/th>/);
 assert.doesNotMatch(content.innerHTML,/<th>FS<\/th>/);
 assert.deepEqual(controls.children.map(b=>b.textContent),['다시 도전','다음 챕터']);
 controls.lastElementChild.onclick();
 assert.equal(buttons()[1]['aria-pressed'],'true');
 assert.equal(buttons()[2].disabled,true);
 buttons()[0].onclick();
 assert.match(body.innerHTML,/15\.00/);
 assert.equal(actions.lastElementChild.textContent,'연기 시작');
 $('standardTab').onclick();
 assert.ok(!$('standardBody').hidden&&!$('standardActions').hidden);
 assert.ok(body.hidden&&actions.hidden);
});

test('only the prologue and international final banners follow the current skater without reloading',t=>{
 const {desk,body,buttons,run,$}=setup(t,{version:2,chapter:1,unlocked:5});
 document.body=$('body');
 const screen=$('wardrobe'),stage={look:run.skaters.look,setLook(look){this.look=look}};
 screen.querySelector=$;
 const room=wardrobe({stage,skaters:run.skaters,screen,trigger:$('customize'),redraw(){},invalidate(){},save:()=>true});
 const click=dataset=>screen.onclick({target:{closest:()=>new StubElement(dataset)}});
 const rivals=['a','b','c'].map((id,i)=>seasonField(i+2,'ko').find(p=>p.id===id).look);
 function checkBanners(player){
  for(const [i,look] of [player,...rivals,player].entries()){
   buttons()[i].onclick();
   const banner=body.innerHTML.split('<div class="seasonStats">')[0];
   assert.ok(banner.includes(portrait(look)),'chapter '+(i+1));
  }
 }
 checkBanners(defaultLook);
 desk.show(false);
 room.show();
 click({field:'preset',value:'1'});
 click({field:'hair',value:'pony'});
 click({field:'hairColor',value:'#e8849b'});
 click({field:'emblem',value:'heart'});
 const player=stage.look;
 assert.deepEqual(run.skaters.look,defaultLook);
 click({action:'save'});
 desk.show(true);
 assert.ok(body.innerHTML.includes(portrait(player)));
 checkBanners(player);
 desk.show(false);
 room.show();
 click({field:'preset',value:'0'});
 room.cancel();
 desk.show(true);
 assert.deepEqual(stage.look,player);
 checkBanners(player);
});

test('only the final banner carries the title once the player has won',t=>{
 const {desk,body,buttons,run,actions,controls}=setup(t,{version:2,chapter:5,unlocked:5});
 const title=/<h3>국제 본선<span class="personalRecord">.*#bestMedal.*우승<\/span><\/h3>/;
 function skate(score){
  actions.lastElementChild.onclick();
  desk.results(desk.finish(run.attempt,score));
  controls.lastElementChild.onclick();
 }
 skate(75);
 assert.doesNotMatch(body.innerHTML,/personalRecord/);
 skate(94);
 assert.match(body.innerHTML,title);
 buttons()[3].onclick();
 assert.doesNotMatch(body.innerHTML,/personalRecord/);
 buttons()[4].onclick();
 skate(75);
 assert.match(body.innerHTML,title);
 assert.equal(run.saved.champion,true);
});

test('the winning ceremony returns to the same podium with a retry',t=>{
 const {desk,run,actions,content,controls}=setup(t,{version:2,chapter:5,unlocked:5});
 actions.lastElementChild.onclick();
 const result=desk.finish(run.attempt,93.30);
 assert.equal(desk.champion(result),true);
 desk.results(result);
 assert.match(content.innerHTML,/podiumPlayer" data-place="1"/);
 assert.match(content.innerHTML,/class="podiumScore">93[.]30</);
 assert.deepEqual(controls.children.map(b=>b.textContent),['다시 도전','챕터 선택']);
 assert.equal(run.saved.champion,true);
 assert.equal(desk.champion({...result,no:4}),false);
 assert.equal(desk.champion({...result,rows:[{id:'you',rank:2}]}),false);
 assert.equal(desk.champion(null),false);
 assert.deepEqual(desk.ranked(result).map(r=>r.total),result.rows.map(r=>r.total));
});

test('retrying a cleared chapter then aborting keeps the retried chapter selected',t=>{
 const {desk,run,controls,actions,buttons}=setup(t);
 actions.lastElementChild.onclick();
 desk.results(desk.finish(run.attempt,16));
 controls.children[0].onclick();
 assert.equal(run.attempt.no,1);
 desk.cancel();desk.show(true);
 assert.equal(buttons()[0]['aria-pressed'],'true');
 assert.equal(buttons()[1].disabled,false);
});

test('each event shows the same podium as the table and gives the player no nationality',t=>{
 const {desk,run,body,actions,content,controls,buttons}=setup(t);
 function play(score){
  actions.lastElementChild.onclick();
  const result=desk.finish(run.attempt,score);
  assert.equal(result.no,run.attempt.no);
  assert.equal(desk.champion(result),false);
  desk.results(result);
  assert.match(content.innerHTML,/class="seasonRows"[^>]*><table/);
 }
 play(14.99);
 assert.match(content.innerHTML,/seasonPodium/);
 assert.deepEqual(controls.children.map(b=>b.textContent),['시즌으로','다시 도전']);
 controls.children[0].onclick();
 assert.equal(buttons()[1].disabled,true);
 for(const [i,format] of ['SP','SP','FS','SP','FS'].entries()){
  assert.equal(buttons()[i]['aria-pressed'],'true');
  assert.ok(body.innerHTML.includes('<b>'+format+'</b>'));
  play([15,20,45,40,75][i]);
  assert.equal(run.open,'seasonView');
  const podium=[...content.innerHTML.matchAll(/class="podiumScore">([^<]+)/g)].map(m=>m[1]);
  const ranks=[...content.innerHTML.matchAll(/<td>([0-9]+[.][0-9]+)<\/td>/g)].map(m=>m[1]);
  assert.equal(podium.length,3);
  assert.deepEqual(podium,ranks.slice(0,3));
  const me=content.innerHTML.match(/<tr class="seasonMe">(.*?)<\/tr>/s)[1];
  assert.match(me,/<bdi>나<\/bdi>/);
  assert.doesNotMatch(me,/<small>/);
  if(i>2)assert.match(content.innerHTML,/<small>[A-Z]{3}<\/small>/);
  controls.lastElementChild.onclick();
 }
 assert.ok(buttons().every(b=>!b.disabled));
 assert.equal(run.saved.complete,true);
 assert.equal(run.saved.champion,false);
});

test('the replay tab keeps the same dialog, hiding both competition launch panels',t=>{
 const {$}=setup(t);
 $('replayTab').onclick();
 assert.equal($('replayTab')['aria-pressed'],'true');
 for(const id of ['standardActions','seasonActions','matchPanels'])assert.equal($(id).hidden,true);
 for(const id of ['replayList','replayStatus','replayActions'])assert.equal($(id).hidden,false);
 $('standardTab').onclick();
 assert.equal($('standardActions').hidden,false);
 assert.equal($('replayList').hidden,true);
 $('seasonTab').onclick();
 assert.equal($('seasonActions').hidden,false);
 assert.equal($('replayActions').hidden,true);
});
