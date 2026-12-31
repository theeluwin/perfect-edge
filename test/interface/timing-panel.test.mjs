import test from 'node:test';
import {isolateLocale} from '../support/locale.mjs';
import assert from 'node:assert/strict';
import {documentFixture} from '../support/browser.mjs';
import {jump} from '../../client/generated/balance.mjs';
import {Game} from '../../client/game.mjs';
import {createAnalysisPanel} from '../../client/analysis-panel.mjs';
import {createTrainer,drills} from '../../client/training.mjs';
import {createTimingPanel} from '../../client/timing-panel.mjs';
import {setLocale,t} from '../../client/i18n.mjs';
import {simulate} from '../../client/plan.mjs';
import {showcases} from '../../client/showcase.mjs';

test.beforeEach(isolateLocale);

function fixture(ctx){
 const get=documentFixture(ctx),writes=[],seeks=[];
 const panel=createTimingPanel(get,(id,value)=>{
  writes.push(id);get(id).innerHTML=value;
 },at=>seeks.push(at));
 return {get,writes,seeks,panel};
}

test('a steady launch does not redraw its guide, while speed, goal and airborne lock changes do',ctx=>{
 const {get,writes,panel}=fixture(ctx);
 const g=new Game();
 g.goal=2;g.speed=80;
 const paint=()=>panel.paint(g,null,true,true);
 paint();assert.equal(get('goals').hidden,false);
 writes.length=0;
 for(let i=0;i<60;i++){g.now++;paint()}
 assert.deepEqual(writes,[]);
 g.speed+=.01;paint();
 assert.ok(writes.includes('land'));
 g.goal=3;paint();assert.ok(get('info').innerHTML.includes('3'+g.pinned.code));
 g.air={trick:g.pinned,jump:g.preview,lift:g.now,goal:3,close:null};
 paint();const first=get('cursor').style.left;
 writes.length=0;g.now++;paint();
 assert.notEqual(get('cursor').style.left,first);
 assert.deepEqual(writes,['info']);
 g.air.close=1;paint();
 assert.equal(get('actual').hidden,false);
 assert.ok(writes.includes('land'));
 g.air=null;paint();assert.equal(get('cursor').hidden,true);
 for(const lang of ['ko','ja','en']){
  setLocale(lang);panel.reset();paint();
  assert.equal(get('timingName').innerHTML,t('점프 타이밍'));
 }
});

test('sequence seek controls survive backward jumps and transitions to a fresh chart',ctx=>{
 const {get,seeks,panel}=fixture(ctx);
 const {rows}=simulate(showcases.SP12,{format:'SP'});
 const row=rows.find(r=>r.parts?.length>1),g=new Game();
 for(const i of [0,1,0]){
  g.now=row.parts[i].start;panel.paint(g,row,false,false);
  const b=get('stepTrack').children[i];
  assert.equal(b['aria-current'],'step');
  get('stepTrack').onclick({target:{closest:()=>b}});
  assert.equal(seeks.at(-1),row.parts[i].start);
 }
 panel.paint(g,null,false,false);
 assert.equal(get('stepTrack').hidden,true);
 assert.equal(get('goals').hidden,true);
 assert.equal(get('chart').hidden,false);
});

test('the same panel follows a practice drill, a live spin, a preview and a demo without stale controls',ctx=>{
 const get=documentFixture(ctx),g=new Game();
 setLocale('ko');
 for(const id of ['speedBar','energyBar'])get(id).parentElement=get(id+'Meter');
 const trainer=createTrainer({game:()=>g,refresh(){},saved:()=>null,save(){}});
 const panel=createAnalysisPanel({$:get,set:(id,html)=>get(id).innerHTML=html,seek(){},trainer,replayLabel:()=>'<b>current move</b>',invalidate(){}});
 trainer.select(drills.find(d=>d.name==='스파이럴').index);
 panel.paint(g,null,false);
 assert.equal(get('demo').hidden,false);
 assert.equal(get('goals').hidden,true);
 assert.equal(get('spinData').hidden,false);
 assert.match(get('spinData').innerHTML,/drillMetric/);
 g.speed=85;g.startSpin();g.advance(90);
 panel.paint(g,null,false);
 const during=get('spinData').innerHTML;
 assert.match(during,/rpm/);
 g.endSpin();panel.paint(g,null,false);
 assert.match(get('result').innerHTML,/class="good".+회전/);
 const plan=simulate(showcases.SP12,{format:'SP'}),preview=plan.play();
 panel.reset();panel.paint(preview,plan,false);
 assert.equal(get('demo').hidden,true);
 assert.equal(get('goals').hidden,true);
 assert.equal(get('hint').innerHTML,'<b>current move</b>');
 panel.paint(preview,plan,false);
 assert.equal(get('hint').innerHTML,'<b>current move</b>');
 panel.paint(preview,{rows:[]},false);
 assert.equal(get('hint').innerHTML,'');
 assert.doesNotMatch(get('spinData').hidden?'':get('spinData').innerHTML,/drillMetric/);
 trainer.select(drills.find(d=>d.name==='악셀').index);
 panel.reset();panel.paint(trainer.example(),null,true);
 assert.equal(get('demo').hidden,false);
 assert.equal(get('goals').hidden,false);
 assert.equal(get('chart').hidden,false);
 panel.reset();panel.paint(g,null,false);
 assert.equal(get('demo').hidden,false);
 assert.equal(get('goals').hidden,false);
 assert.doesNotMatch(get('hint').innerHTML,/시범|일시 정지/);
});

test('touch practice follows the real pose and latest call independently of a saved Side Bend lesson',ctx=>{
 const get=documentFixture(ctx),g=new Game();
 setLocale('ko');
 document.body=get('body');
 document.body.classList.contains=key=>key==='touchPlay';
 for(const id of ['speedBar','energyBar'])get(id).parentElement=get(id+'Meter');
 const saved=()=>({id:drills.find(d=>d.pose==='lean'&&!d.spin).id});
 const trainer=createTrainer({game:()=>g,refresh(){},saved,save(){}});
 trainer.reset(g);
 const panel=createAnalysisPanel({$:get,set:(id,html)=>get(id).innerHTML=html,trainer});
 function hint(){
  trainer.update(g);
  panel.paint(g,null,false);
  return get('hint').innerHTML;
 }
 for(const key of ['KeyD','KeyF','KeyD']){
  g.input(key,true);g.input(key,false);g.advance(24);
  assert.doesNotMatch(hint(),/측굴/);
  assert.equal(g.pose,'neutral');
  assert.equal(g.log.length,0);
 }
 g.act('Pose',7);
 assert.equal(hint(),'측굴');
 g.act('Pose');
 assert.doesNotMatch(hint(),/측굴/);
 g.act('Jump',6,'236');
 assert.equal(hint(),'악셀');
 g.advance(100);
 assert.equal(hint(),'1A · 악셀');
 g.act('Jump',4,'63214');
 assert.equal(hint(),'1A · 악셀');
 g.advance(110);
 assert.equal(hint(),'1A · 악셀');
 setLocale('en');
 assert.equal(hint(),'1A · Axel');
 assert.ok(!get('result').innerHTML);
 document.body.classList.contains=()=>false;
 assert.match(hint(),/Side Bend/);
 assert.match(get('records').innerHTML,/slot/);
 assert.match(get('result').innerHTML,/1A/);
});

test('live touch practice and badge trials defer launch previews until pause',ctx=>{
 const get=documentFixture(ctx);
 let live=true,previews=0;
 document.body=get('body');
 document.body.classList.contains=key=>live&&key==='touchPlay';
 for(const id of ['speedBar','energyBar'])get(id).parentElement=get(id+'Meter');
 const g=new class extends Game{
  get preview(){previews++;return super.preview}
 }();
 const trainer=createTrainer({game:()=>g,refresh(){},saved:()=>null,save(){}});
 trainer.select(drills.find(d=>d.name==='악셀').index);
 const panel=createAnalysisPanel({$:get,set:(id,html)=>get(id).innerHTML=html,trainer});
 for(const challenge of [null,{hint:'Trial',measure:null}]){
  panel.reset();
  live=true;previews=0;
  const paint=()=>panel.paint(g,null,false,challenge);
  for(let i=59;i>=0;i--){g.speed=i;paint()}
  assert.equal(previews,0);
  assert.match(get('records').innerHTML,/padInputs/);
  if(challenge)assert.equal(get('hint').innerHTML,challenge.hint);
  live=false;paint();
  assert.equal(previews,1);
  assert.equal(get('demo').hidden,!!challenge);
  assert.ok(get('info').innerHTML.includes(t('속도 부족')));
 }
});

test('the timing guide hides impossible takeoff cues and restores them at speed',ctx=>{
 const {get,panel}=fixture(ctx),g=new Game();
 for(const speed of [80,0,jump.minimumSpeed-.01,jump.minimumSpeed]){
  g.speed=speed;panel.paint(g,null,true,true);
  const blocked=speed<jump.minimumSpeed;
  assert.equal(get('info').innerHTML.includes(t('속도 부족')),blocked);
  for(const name of ['lift','land'])assert.equal(get(name).hidden,blocked);
  if(blocked)for(const name of ['window','lock','release'])assert.ok(get(name).hidden);
 }
});
