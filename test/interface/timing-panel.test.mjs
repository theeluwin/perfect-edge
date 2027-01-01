import test from 'node:test';
import {isolateLocale} from '../support/locale.mjs';
import assert from 'node:assert/strict';
import {documentFixture} from '../support/browser.mjs';
import {jump} from '../../client/generated/balance.mjs';
import {Game} from '../../client/game.mjs';
import {resourceUnits} from '../../client/rules.mjs';
import {createAnalysisPanel} from '../../client/analysis-panel.mjs';
import {createTrainer,drills} from '../../client/training.mjs';
import {createTimingPanel} from '../../client/timing-panel.mjs';
import {setLocale,t} from '../../client/i18n.mjs';
import {simulate,entry} from '../../client/plan.mjs';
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
  assert.equal(get('timingName').innerHTML,t('Jump Timing'));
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
 trainer.select(drills.find(d=>d.name==='Spiral').index);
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
 trainer.select(drills.find(d=>d.name==='Axel').index);
 panel.reset();panel.paint(trainer.example(),null,true);
 assert.equal(get('demo').hidden,false);
 assert.equal(get('goals').hidden,false);
 assert.equal(get('chart').hidden,false);
 panel.reset();panel.paint(g,null,false);
 assert.equal(get('demo').hidden,false);
 assert.equal(get('goals').hidden,false);
 assert.doesNotMatch(get('hint').innerHTML,/시범|일시 정지/);
});

test('match resources stay live without the practice tips, and retire with the final pose',ctx=>{
 const get=documentFixture(ctx),g=new Game('match');
 for(const id of ['speed','energy'])get(id+'Bar').parentElement=get(id+'Meter');
 const panel=createAnalysisPanel({$:get,set:(id,value)=>get(id).textContent=value});
 const meters=get('meters');
 meters.hidden=true;get('jumpOptions').hidden=false;
 for(const [speed,energy] of [[0,100],[80.8,67.7],[9,0]]){
  g.speed=speed;g.stamina=energy;
  panel.match(g);
  assert.equal(meters.hidden,false);
  assert.equal(get('speedVal').textContent,String(resourceUnits(speed)));
  assert.equal(get('energyMeter')['aria-valuenow'],resourceUnits(energy));
  assert.equal(get('speedBar').style.width,resourceUnits(speed)+'%');
  assert.equal(get('jumpOptions').hidden,true);
  assert.equal(get('records').textContent,'');
 }
 g.outro=true;panel.match(g);
 assert.equal(meters.hidden,true);
 panel.match(new Game('match'));
 assert.equal(meters.hidden,false);
 g.outro=false;g.ended=true;panel.match(g);
 assert.equal(meters.hidden,true);
});

test('EX preview follows the actual speed and selected technique during playback and seeks',ctx=>{
 const get=documentFixture(ctx),moves=get('moves');
 for(const id of ['speed','energy'])get(id+'Bar').parentElement=get(id+'Meter');
 const panel=createAnalysisPanel({$:get,set:(id,value)=>get(id).textContent=value});
 const plan=simulate([entry('push',4),entry('A',2),entry('gap',5)],{format:'EX'});
 const speeds=new Set();
 moves.append(...plan.rows.map(r=>get('row'+r.index)));
 get('jumpOptions').hidden=false;
 for(const i of [0,1,2,0]){
  const player=plan.play(plan.rows[i].start);
  panel.paint(player,plan,false);
  assert.equal(get('jumpOptions').hidden,true);
  assert.equal(get('speedMeter')['aria-valuenow'],resourceUnits(player.speed));
  speeds.add(get('speedVal').textContent);
  assert.deepEqual(moves.children.filter(row=>row['aria-current']==='step'),[moves.children[i]]);
  assert.equal(get('records').textContent,'');
 }
 assert.ok(speeds.size>1);
});

test('touch practice follows the real pose and latest call independently of a saved Side Bend drill',ctx=>{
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
 trainer.select(drills.find(d=>d.name==='Axel').index);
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
  assert.ok(get('info').innerHTML.includes(t('Low Speed')));
 }
});

test('the timing guide hides impossible takeoff cues and restores them at speed',ctx=>{
 const {get,panel}=fixture(ctx),g=new Game();
 for(const speed of [80,0,jump.minimumSpeed-.01,jump.minimumSpeed]){
  g.speed=speed;panel.paint(g,null,true,true);
  const blocked=speed<jump.minimumSpeed;
  assert.equal(get('info').innerHTML.includes(t('Low Speed')),blocked);
  for(const name of ['lift','land'])assert.equal(get(name).hidden,blocked);
  if(blocked)for(const name of ['window','lock','release'])assert.ok(get(name).hidden);
 }
});

function touchCue(ctx){
 const get=documentFixture(ctx);
 setLocale('ko');
 document.body=get('body');
 document.body.classList.contains=key=>key==='touchPlay';
 for(const id of ['speedBar','energyBar'])get(id).parentElement=get(id+'Meter');
 const trainer={paint:()=>({hint:''}),canSetGoal:()=>false};
 const panel=createAnalysisPanel({$:get,set:(id,html)=>get(id).innerHTML=html,trainer});
 return {panel,read(g){panel.paint(g,null,false);return get('hint').innerHTML}};
}

test('a checked spin leaves the touch strip on the current stance instead of the previous call',ctx=>{
 const {read}=touchCue(ctx),g=new Game();
 g.startPractice();
 g.act('Jump',6,'236');g.advance(130);
 assert.equal(read(g),'1A · 악셀');
 const hit=g.lastAction;
 g.act('AK');g.advance(12);g.act('AK',6,'236');
 assert.equal(read(g),'후진 양발');
 g.advance(35);
 assert.equal(read(g),'후진 양발');
 assert.equal(g.lastAction,hit);
});

test('finishing or interrupting a held Pose clears the previous touch cue and preserves its score',ctx=>{
 const {panel,read}=touchCue(ctx);
 for(const exit of ['complete','release','interrupt']){
  const g=new Game(),hint=()=>read(g);
  g.act('Jump',6,'236');g.advance(130);
  const previous=g.log[0],score=g.score;
  assert.equal(hint(),'1A · 악셀');
  // A tap that never starts choreography should leave the latest call alone.
  g.input('KeyA',true);g.input('KeyA',false);
  assert.equal(hint(),'1A · 악셀');
  g.notify('Enter on one foot.');
  g.input('KeyA',true);g.advance(12);
  assert.ok(g.choreo?.manual);
  assert.equal(hint(),t(g.stateName));
  if(exit==='complete'){
   g.advance(g.choreo.start+g.choreo.duration-g.now);
   assert.ok(g.held.has('KeyA'));
   assert.equal(hint(),'후진 오른발 아웃');
   g.advance(10);
  }
  if(exit!=='interrupt'){
   g.input('KeyA',false);
   panel.reset();
   assert.equal(hint(),'후진 오른발 아웃');
   assert.equal(g.score,score);
   assert.equal(g.lastAction,previous);
  }
  // A new call can coincide with the very tick on which Pose ends.
  g.act('Turn');
  assert.equal(g.choreo,null);
  assert.equal(g.log[1],previous);
  assert.equal(hint(),'쓰리턴');
  g.input('KeyA',false);
  g.advance(70);
  assert.equal(hint(),'쓰리턴');
 }
});
