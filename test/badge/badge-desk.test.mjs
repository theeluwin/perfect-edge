import {controlLegend} from '../../client/control-legend.mjs';
import {bindingRows} from '../../client/keymap.mjs';
import {drive,finishSkate} from '../support/badge.mjs';
import {roll,tap} from '../support/input.mjs';
import test from 'node:test';
import {isolateLocale} from '../support/locale.mjs';
import assert from 'node:assert/strict';
import {backflip} from '../../client/backflip.mjs';
import {spin} from '../../client/generated/balance.mjs';
import {demoTape} from '../../client/badge-demo.mjs';
import {canonicalKeys} from '../../client/keymap.mjs';
import {armMeter,flightDisplay} from '../../client/badge-arm.mjs';
import {launch,targets as jumpTargets,windowFor} from '../../client/physics.mjs';
import {STEP} from '../../client/time.mjs';
import {badgeVersion,tasks} from '../../client/badge-session.mjs';
import {badgeDesk} from '../../client/badges.mjs';
import {createAnalysisPanel} from '../../client/analysis-panel.mjs';
import {documentFixture,StubElement} from '../support/browser.mjs';
import {wizard} from '../../client/catalog.mjs';
import {lessonPage,taskDetails} from '../../client/badge-lessons.mjs';
import {setLocale,locales,t} from '../../client/i18n.mjs';
import {commandLine} from '../../client/inputs.mjs';

test.beforeEach(isolateLocale);

function screen(ctx,initial){
 setLocale('ko');
 const get=documentFixture(ctx);
 document.body={dataset:{},style:{setProperty(){},removeProperty(){}}};
 for(const id of ['speedBar','energyBar'])get(id).parentElement=get(id+'Meter');
 const shelf=get('badgeShelf'),desk=get('badgeDesk'),cues=get('badgeCues');
 shelf.querySelector=get;get('badgeTasks').querySelector=get;
 get('badgeTrial').style.setProperty=(name,value)=>{get('badgeTrial').style[name]=value};
 cues.querySelector=()=>null;cues.style.setProperty=()=>{};
 get('trialCues').querySelector=()=>null;
 get('lessonCues').querySelector=()=>null;get('lessonCues').style.setProperty=()=>{};
 for(const id of ['lessonNext','passList','passNext','passContinue'])get(id).focus=()=>{};
 let run,track,saved=initial,dialog=null;
 const chimes=[];
 const ui=badgeDesk({now:()=>0,chime:kind=>chimes.push(kind),saved:()=>saved,save:(_,state)=>{saved=state;return true},
  binding:role=>'<kbd>'+role+'</kbd>',
  openDialog:id=>{assert.equal(dialog,null);dialog=id},
  closeDialog:()=>{if(dialog==='badgeLesson')ui.restoreRink();dialog=null},
  scene(next,music){run=next;track=music}});
 const click=dataset=>desk.onclick({target:{closest:()=>({dataset,blur(){}})}});
 const intro=()=>click({badge:'start'});
 const start=()=>{intro();get('lessonNext').onclick();get('lessonNext').onclick()};
 const select=task=>click({task});
 ui.open();
 return {get,ui,start,select,chimes,intro,get dialog(){return dialog},get run(){return run},get track(){return track}};
}

test('rehearsal loops restart the skater only, and changing task replaces the input route',ctx=>{
 const view=screen(ctx),{get,ui,start,select}=view;
 assert.equal(get('badgeShelf').innerHTML.match(/role="tab"/g).length,6);
 assert.equal(get('badgeDesk').innerHTML.match(/data-task=/g).length,6);
 const before=view.run;
 ui.advance(before.tape.end);ui.update();
 assert.notEqual(before,view.run);
 assert.equal(view.run.successes,0);
 assert.equal(ui.onShelf,true);
 assert.match(get('badgeCues').innerHTML,/RK/);
 select('glide3');
 assert.doesNotMatch(get('badgeCues').innerHTML,/RK/);
 assert.match(get('badgeCues').innerHTML,/Turn/);
 select('glide2');start();
 assert.ok(ui.canPause&&ui.running);
 assert.equal(view.run.game.now,0);
 assert.equal(get('badgeTrial').hidden,false);
 const panel=createAnalysisPanel({$:get,set:(id,html)=>get(id).innerHTML=html,trainer:null});
 const paint=()=>panel.paint(view.run.game,null,false,ui.instruction());
 paint();
 assert.ok(get('goals').hidden&&get('demo').hidden);
 assert.equal(get('timingName').innerHTML,'현재 자세');
 assert.doesNotMatch(get('badgeDesk').innerHTML,/시범/);
 assert.doesNotMatch(get('result').innerHTML,/가속하세요/);
 assert.match(get('result').innerHTML,/아직 판정된 기술이 없습니다/);
 assert.equal(view.run.game.foot,null);
 ui.input('KeyD',true);ui.advance(2);ui.input('KeyD',false);ui.advance(34);ui.update();
 assert.equal(get('badgeTrial').style['--fraction'],'50%');
 ui.input('KeyG',true);ui.advance(2);ui.input('KeyG',false);ui.advance(56);
 ui.update();
 assert.ok(parseInt(get('badgeTrial').style['--fraction'])>0);
 ui.advance(54);
 ui.update();paint();
 assert.match(get('taskStatus').innerHTML,/1 \/ 4/);
 assert.match(get('taskStatus').innerHTML,/class="filled"/);
 assert.equal(view.dialog,null);
 assert.deepEqual(view.chimes,['hit']);
 assert.equal(Number(get('energyVal').innerHTML),100);
 ui.advance(150);ui.update();paint();
 assert.equal(view.dialog,null);
 assert.equal(get('timingName').innerHTML,'현재 자세');
 assert.doesNotMatch(get('spinData').innerHTML,/0.0 \/ 1/);
 assert.match(get('taskStatus').innerHTML,/1 \/ 4/);
 assert.ok(ui.running);
 ui.back();
 assert.match(get('badgeDesk').innerHTML,/data-task="glide2" aria-current="true"/);
 assert.doesNotMatch(get('badgeDesk').innerHTML,/0 \/ \d|taskCount/);
 assert.equal(get('badgeTrial').hidden,true);
 ui.close();assert.equal(ui.active,false);
});

test('alternate stroke preview loops at full speed and never shows a forced coast',ctx=>{
 const view=screen(ctx),{ui,intro,get}=view;
 intro();
 const first=view.run;
 let peak=0;
 for(let tick=0;tick<first.tape.end-1;tick++){
  ui.advance(1);ui.update();
  const n=Number(get('lessonReadout').innerHTML.match(/<b>([0-9]+)<\/b>/)[1]);
  assert.ok(n>=peak-1);
  peak=Math.max(peak,n);
  assert.equal(first.state.resetting,false);
 }
 assert.ok(peak>=80);
 ui.advance(1);ui.update();
 assert.notEqual(view.run,first);
 assert.match(get('lessonReadout').innerHTML,/36/);
});

test('lesson briefs share a compact display of actual start values and thresholds',ctx=>{
 const view=screen(ctx);
 for(const id of ['glide1','pose6','link4','link6']){
  view.select(id);
  const run=view.run,r=run.game.rule;
  const facts=lessonPage(run,1,key=>key);
  assert.equal((facts.match(/class="lessonTargets"/g)||[]).length,1);
  const metrics=[...facts.matchAll(/class="lessonMetric" data-value="(\w+)">[^<]+<b>([^<]+)<\/b>/g)];
  assert.deepEqual(metrics.map(([,key,value])=>[key,value]),{
   glide1:[['speed',String(r.start.speed)],['speed','≥ '+r.minSpeed]],
   pose6:[['stamina','≥ '+backflip.minimumStamina],['speed','≥ '+backflip.minimumSpeed]],
   link4:[['speed','≥ '+spin.minimumFlyingSpeed]],
   link6:[['score','≥ '+r.threshold?.toFixed(2)+'\u00a0점']]
  }[id]);
 }
});

test('the spin lesson names the supporting skate when the weight crosses, not on keydown',ctx=>{
 const view=screen(ctx),{ui,get}=view;
 for(const id of ['spin5','spin6']){
  view.select(id);view.intro();
  const swap=view.run.tape.cues.find(c=>c.cmd==='RK');
  ui.advance(swap.at+8);ui.update();
  assert.equal(view.run.game.foot,'R');
  assert.match(get('lessonReadout').innerHTML,/왼발.*회전/);
  ui.advance(15);ui.update();
  assert.match(get('lessonReadout').innerHTML,/오른발.*회전/);
  get('lessonSkip').onclick();ui.back();
 }
});

test('edge lesson and live directions use the matching blade, with toggle reserved for the note',ctx=>{
 const view=screen(ctx),{get,select,start}=view;
 for(const [id,inside,outside] of [['glide4','→+LK','←+LK'],['glide5','←+RK','→+RK']]){
  select(id);
  assert.deepEqual(view.run.tape.cues.map(c=>c.cmd),[inside,outside]);
  start();
  const card=get('lessonPage').innerHTML;
  assert.match(card,/경기에서는/);assert.match(card,/방향키 없이/);
  assert.match(get('trialCues').innerHTML,/moveToken direction/);
  assert.doesNotMatch(get('badgeTrial').innerHTML,/방향키 없이/);
  view.ui.back();
 }
});

test('the backflip lesson shows both resources and tests the energy available on takeoff',ctx=>{
 const view=screen(ctx),{ui,get,select,start}=view;
 select('pose6');start();
 assert.match(get('lessonReadout').innerHTML,/체력.*속도/);
 assert.match(get('liveRoute').innerHTML,/후진.*속도 ≥ 80.*체력 ≥ 80/);
 assert.doesNotMatch(get('liveRoute').innerHTML,/Pose|undefined|2초/);
 const game=view.run.game;
 let airborne=false;
 drive(ui,game,demoTape('pose6'),{chunk:6,paint(){
  ui.update();
  if(!game.air)return;
  airborne=true;
  const energy=get('liveRoute').innerHTML.split('<span class="condition').find(part=>part.includes('체력 ≥'));
  assert.match(energy,/^ met"/);
 }});
 assert.ok(airborne);
 assert.equal(view.run.successes,1);
 assert.equal(get('badgeTrial').style['--fraction'],'0%');
});

test('the free skate has a match clock and only reveals its verdict at the bench',ctx=>{
 const view=screen(ctx),{ui,get,select,start}=view;
 select('link6');
 assert.equal(ui.competition,false);
 start();
 assert.ok(ui.competition&&get('badgeTrial').hidden);
 assert.equal(view.track,wizard.id);
 assert.equal(view.run.game.limit,wizard.durationFrames);
 ui.advance(wizard.durationFrames);
 finishSkate(ui,view.run.game);
 assert.ok(!ui.running&&!ui.canPause);
 ui.revealResult();
 assert.match(get('freeVerdict').innerHTML,/^목표 30\.00\s점$/);
 assert.doesNotMatch(get('freeVerdict').innerHTML,/다시 도전|<button|통과/);
 assert.equal(view.dialog,null);
 ui.retry();
 assert.equal(view.run.id,'link6');
 assert.equal(view.run.game.now,0);
 assert.ok(ui.running);
 ui.back();
 assert.ok(!ui.competition&&ui.onShelf);
});

test('a free skate completing the set awards at the bench once, without a modal',ctx=>{
 const passed=[1,2,3,4,5].map(n=>'link'+n);
 const view=screen(ctx,{v:badgeVersion,last:'link6',passed});
 const {ui,get,chimes}=view;
 view.start();
 drive(ui,view.run.game,demoTape('link6'));
 assert.equal(view.run.award,true);
 assert.deepEqual(chimes,[]);
 ui.revealResult();ui.finish(5000);ui.revealResult();
 assert.match(get('freeVerdict').innerHTML,/연결 · 뱃지 획득/);
 assert.equal(view.dialog,null);
 assert.equal(ui.showAward(),false);
 assert.deepEqual(chimes,['award']);
 ui.back();
 assert.ok(ui.onShelf);
});

test('a missed Toe Loop leaves the badge prompt and its current step intact',ctx=>{
 const view=screen(ctx,{v:badgeVersion,last:'jump1',passed:[]});
 const {ui,get}=view;
 view.start();ui.update();
 const before=ui.instruction().hint,route=get('trialCues').innerHTML;
 assert.match(route,/Jump/);
 roll(ui,{interval:3});
 tap(ui,'Space');tap(ui,'Space');
 ui.advance(6);ui.update();
 assert.equal(view.run.game.air,null);
 assert.equal(view.run.successes,0);
 assert.equal(ui.instruction().hint,before);
 assert.equal(get('trialCues').innerHTML,route);
});

test('only multi-turn jump cues combine hold and release, including the double after a spin',ctx=>{
 const view=screen(ctx),{ui,get}=view;
 const strip=get('trialCues');
 for(const id of ['jump1','jump2','jump3','jump4','jump5','jump6','link5']){
  view.select(id);view.start();
  assert.doesNotMatch(strip.innerHTML,/armCue/,id);
  const tape=demoTape(id),end=tape.cues.find(c=>c.cmd==='Arm Hold').at;
  drive(ui,view.run.game,{...tape,end});
  ui.update();
  assert.equal(view.run.game.goal,2);
  assert.equal(strip.innerHTML.match(/>Arm</g)?.length,1,id);
  assert.match(strip.innerHTML,/armStep isCurrent/,id);
  assert.ok(ui.timing);
  ui.back();
 }
 view.select('spin4');view.start();
 assert.doesNotMatch(strip.innerHTML,/armCue/);
 assert.match(strip.innerHTML,/홀드.*해제/);
});

test('the preview, briefing and trial share command order and release styling with the guide',ctx=>{
 const view=screen(ctx);
 for(const lang of Object.keys(locales)){
  setLocale(lang);
  view.select('spin4');view.ui.render();
  const preview=view.get('badgeCues').innerHTML;
  view.intro();
  const briefing=view.get('lessonCues').innerHTML;
  view.get('lessonNext').onclick();view.get('lessonNext').onclick();
  const trial=view.get('trialCues').innerHTML;
  for(const step of ['Arm Hold','Arm Release']){
   const expected=commandLine(t(step));
   for(const bar of [preview,briefing,trial])assert.ok(bar.includes(expected),lang+' '+step);
  }
  view.ui.back();
 }
});

test('a buffered hold, live window and release use one stationary cue until landing',ctx=>{
 const view=screen(ctx,{v:badgeVersion,last:'jump1',passed:[]});
 const {ui,get}=view,strip=get('trialCues'),meter=get('arm');
 const root={firstElementChild:meter,hidden:true};
 const paint=flightDisplay(root);
 const update=()=>{ui.update();paint(view.run.game,ui.timing)};
 view.start();
 const tape=demoTape('jump1'),g=view.run.game;
 drive(ui,g,{...tape,end:tape.cues.find(c=>c.cmd==='Arm Hold').at-6});
 update();
 assert.equal(root.hidden,false);
 assert.equal(meter.dataset.phase,'hold');
 assert.ok(root.innerHTML.includes(commandLine(t('Arm Hold'))));
 assert.ok(root.innerHTML.includes(commandLine(t('Arm Release'))));
 assert.equal(parseFloat(meter.style['--fill']),0);
 // Painting the flight meter must not reset the command strip's scroll.
 Object.defineProperty(strip,'innerHTML',{writable:false});
 ui.input(canonicalKeys.Arm,true);update();
 assert.equal(g.armBuffer,g.air);
 const before=parseFloat(meter.style['--fill']);
 assert.ok(before>0);
 ui.advance(g.air.lift-g.now);update();
 assert.equal(g.air.close,0);
 assert.ok(parseFloat(meter.style['--fill'])>before);
 const band=windowFor(g.air.jump,2,0);
 ui.advance(band.minOpen-STEP);update();
 assert.equal(meter.dataset.phase,'hold');
 assert.ok(parseFloat(meter.style['--fill'])<parseFloat(meter.style['--from']));
 ui.advance(STEP);update();
 assert.equal(meter.dataset.phase,'release');
 assert.ok(parseFloat(meter.style['--fill'])>parseFloat(meter.style['--from']));
 ui.input(canonicalKeys.Arm,false);update();
 assert.equal(meter.dataset.phase,'hit');
 ui.advance(band.maxOpen-band.minOpen+STEP);update();
 assert.equal(meter.dataset.phase,'hit');
 assert.equal(view.run.successes,1,'the input check cannot award the landing');
});

test('the Arm cue includes both release boundaries and never rewards a missed window',()=>{
 for(const code of ['T','S','Lo','F','Lz','A'])for(const goal of [2,3]){
  const jump=launch(code,90,100),target=jumpTargets(jump).find(t=>t.turns===goal);
  for(const close of [0,target.close,target.maxClose]){
   const {minOpen,maxOpen}=windowFor(jump,goal,close);
   for(const frame of [minOpen-STEP,minOpen,maxOpen,maxOpen+STEP]){
    const el=new StubElement(),paint=armMeter(el),lift=75;
    const air={jump,trick:{code},target,goal,lift,close,open:null};
    const g={air,rule:{jump:code},now:lift+frame};
    paint(g);
    const inside=frame>=minOpen&&frame<=maxOpen;
    assert.equal(el.dataset.phase==='release',inside);
    air.open=frame;g.now+=4;paint(g);
    assert.equal(el.dataset.phase,inside?'hit':'miss');
   }
  }
  const el=new StubElement(),late=target.maxClose+STEP;
  armMeter(el)({air:{jump,trick:{code},target,goal,lift:0,close:late,open:null},rule:{jump:code},now:late});
  assert.equal(el.dataset.phase,'miss');
  assert.equal(el.style['--from'],'100%');
  assert.equal(el.style['--to'],'100%');
 }
});

test('the triple keeps the target and speed visible but lets the player recall the double’s keys',ctx=>{
 const view=screen(ctx,{v:badgeVersion,last:'jump1',passed:[]});
 const {ui,get}=view;
 view.start();
 const tape=demoTape('jump1');
 const takeoffs=tape.cues.filter(c=>c.cmd.includes('Jump'));
 drive(ui,view.run.game,{...tape,end:takeoffs[2].at-1});
 ui.update();
 assert.equal(view.run.successes,2);
 assert.equal(get('showHint').hidden,false);
 assert.match(get('liveRoute').innerHTML,/3T.*속도/);
 assert.match(get('trialCues').innerHTML,/armStep/);
 assert.equal(ui.timing,false);
 assert.equal(get('trialCues')['aria-hidden'],'true');
 get('badgeTrial').onclick({target:{closest:()=>({dataset:{badge:'hint'},blur(){}})}});
 assert.equal(get('trialCues')['aria-hidden'],'false');
 assert.match(get('trialCues').innerHTML,/Jump.*Arm/);
});

test('recall keeps the checks and cues mounted when switching keyboard help in either direction',ctx=>{
 const view=screen(ctx,{v:badgeVersion,last:'glide6',passed:[]});
 const {ui,get}=view;
 view.start();
 const button=get('showHint'),strip=get('trialCues'),checks=get('liveRoute');
 drive(ui,view.run.game,{...demoTape('glide6'),end:110});
 ui.update();
 assert.equal(button.hidden,false);
 assert.equal(strip['aria-hidden'],'true');
 assert.match(strip.innerHTML,/moveToken/);
 const stable=el=>Object.defineProperty(el,'innerHTML',{writable:false});
 stable(strip);stable(checks);
 for(const visible of [true,false,true]){
  get('badgeTrial').onclick({target:{closest:()=>({dataset:{badge:'hint'}})}});
  ui.update();
  assert.equal(strip['aria-hidden'],String(!visible));
  assert.equal(button['aria-pressed'],String(visible));
 }
});

test('the third choreography repetition leaves the target, with optional key help',ctx=>{
 const view=screen(ctx,{v:badgeVersion,last:'pose1',passed:[]});
 const {ui,get}=view;
 view.start();
 for(const n of [1,2]){
  drive(ui,view.run.game,demoTape('pose1'));
  ui.advance(48);ui.update();
  assert.equal(view.run.successes,n);
  assert.equal(view.run.game.foot,null);
  assert.equal(view.run.game.back,false);
  assert.equal(get('showHint').hidden,n===1);
  assert.equal(get('trialCues')['aria-hidden'],String(n!==1));
  assert.match(get('liveRoute').innerHTML,/속도/);
 }
 get('badgeTrial').onclick({target:{closest:()=>({dataset:{badge:'hint'},blur(){}})}});
 assert.match(get('trialCues').innerHTML,/aria-current="step"/);
 drive(ui,view.run.game,demoTape('pose1'));
 ui.update();
 assert.equal(view.run.successes,3);
 assert.ok(ui.closing);
});

test('the lesson is a looping demo, with two pages, optional cues and a fresh clock on entry',ctx=>{
 const view=screen(ctx),{get,ui,intro,select}=view;
 select('glide6');intro();
 assert.equal(view.dialog,'badgeLesson');
 assert.match(get('lessonPage').innerHTML,/악셀.*토루프.*플립/);
 ui.advance(view.run.tape.end-1);ui.update();
 assert.match(get('lessonReadout').innerHTML,/플립.*후진 왼발 인/);
 ui.advance(1);ui.update();
 assert.match(get('lessonReadout').innerHTML,/악셀/);
 assert.doesNotMatch(get('lessonReadout').innerHTML,/1 \/ 2/);
 assert.equal(view.run.successes,0);
 get('lessonNext').onclick();
 assert.match(get('lessonPage').innerHTML,/목표/);
 assert.doesNotMatch(get('lessonPage').innerHTML,/moveToken direction|속도 60/);
 get('lessonPrev').onclick();get('lessonSkip').onclick();
 assert.equal(view.dialog,null);
 assert.equal(view.run.game.now,0);
 assert.equal(get('lessonCategory').textContent,'활주 6');
 assert.equal(get('showHint').hidden,true);
 assert.match(get('liveRoute').innerHTML,/악셀.*1 \/ 2/);
 assert.equal(get('trialCues')['aria-hidden'],'false');
 drive(ui,view.run.game,{...demoTape('glide6'),end:100});
 ui.update();
 assert.equal(get('showHint').hidden,false);
 assert.match(get('liveRoute').innerHTML,/악셀.*2 \/ 2/);
 assert.equal(get('trialCues')['aria-hidden'],'true');
 assert.equal(get('badgeTrial').style['--fraction'],'50%');
 assert.equal(get('taskStatus').innerHTML.match(/<span class=/g).length,3);
 get('badgeTrial').onclick({target:{closest:()=>({dataset:{badge:'hint'},blur(){}})}});
 assert.equal(get('trialCues')['aria-hidden'],'false');
});

test('all lesson pages and menu summaries resolve in every locale',ctx=>{
 const view=screen(ctx);
 for(const id of tasks){
  view.select(id);
  for(const lang of Object.keys(locales)){
   setLocale(lang);
   const pages=[...taskDetails(id),...[0,1].map(n=>lessonPage(view.run,n,key=>key))];
   assert.doesNotMatch(pages[2],/lessonRepeat|×\s*\d/,id+' '+lang);
   for(const page of pages){
    assert.ok(page.length>0,id+' '+lang);
    assert.doesNotMatch(page,/undefined|NaN|\{[a-zA-Z]+\}/,id+' '+lang);
   }
  }
 }
});

test('lesson goals precede hints and the physical keys follow skating controls, not tape order',ctx=>{
 const {intro,get}=screen(ctx,{v:badgeVersion,last:'jump1',passed:[]});
 intro();
 const text=get('lessonPage').innerHTML;
 assert.equal(get('badgeLesson').dataset.page,'0');
 assert.match(get('lessonNext').innerHTML,/다음.*href="#back"/);
 assert.ok(text.indexOf('목표')<text.indexOf('힌트'));
 assert.match(text,/lessonKeys upper.*<kbd>Arm.*lessonKeys action.*<kbd>Turn.*<kbd>Jump.*lessonKeys skate.*<kbd>LK.*<kbd>RK/);
 get('lessonPage').scrollTop=20;
 get('lessonNext').onclick();
 assert.equal(get('lessonPage').scrollTop,0);
 assert.match(get('lessonNext').innerHTML,/href="#play".*도전하기/);
 get('lessonPrev').onclick();
 assert.match(get('lessonNext').innerHTML,/다음.*href="#back"/);
 assert.match(get('badgeDesk').innerHTML,/후진 왼발 인 엣지에서 도약해 1S → 2S → 3S/);
 assert.doesNotMatch(get('badgeDesk').innerHTML,/bladeTag|jumpLadder/);
 assert.match(text,/bladeTag/);
});

for(const effect of ['pass','award'])test('live '+effect+' shows completed checks, then separate task and award pages',ctx=>{
 const passed=effect==='award'?[1,3,4,5,6].map(n=>'glide'+n):[];
 const view=screen(ctx,{v:badgeVersion,last:'glide2',passed});
 const {ui,get,start,chimes}=view;
 start();
 for(const [i,key] of ['KeyD','KeyF','KeyD','KeyF'].entries()){
  assert.equal(get('showHint').hidden,i<2);
  for(const [code,dt] of [[key,36],['KeyG',85]]){
   ui.input(code,true);ui.advance(2);ui.input(code,false);ui.advance(dt);
   ui.update();ui.update();
  }
  assert.equal(view.run.successes,i+1);
 }
 assert.ok(ui.closing&&!ui.canPause&&ui.running&&!view.dialog);
 assert.equal((get('taskStatus').innerHTML.match(/class="filled"/g)||[]).length,4);
 assert.equal(get('badgeTrial').style['--held'],'100%');
 assert.equal(get('badgeTrial').style['--fraction'],'100%');
 assert.equal(document.body.dataset.finishing,'badge');
 ui.input('KeyD',true);assert.equal(view.run.game.held.size,0);
 ui.advance(240);ui.update();ui.update();
 assert.ok(!ui.running);
 ui.finish(900);
 assert.equal(view.dialog,null);
 ui.finish(1700);ui.finish(2000);
 assert.equal(view.dialog,'badgeComplete');
 assert.match(get('passSummary').innerHTML,/과제 통과.*활주 2.*양발 활주/);
 assert.doesNotMatch(get('passSummary').innerHTML,/뱃지 획득|속도|\/ 6/);
 assert.deepEqual(chimes,['hit','hit','hit','pass']);
 if(effect==='award'){
  assert.equal(get('passList').hidden,true);
  get('passContinue').onclick();
  assert.match(get('passSummary').innerHTML,/뱃지 획득.*활주/);
  assert.doesNotMatch(get('passSummary').innerHTML,/양발 활주|과제 통과/);
  assert.equal(chimes.at(-1),'award');
 }
 assert.equal(ui.showAward(),false);
 assert.equal(get('passList').hidden,false);
 assert.equal(get('passNext').hidden,false);
 get('passList').onclick();
 assert.equal(ui.onShelf,true);
 assert.equal(document.body.dataset.finishing,undefined);
 start();ui.update();
 assert.equal(view.run.successes,0);
});

test('the live card follows each of the 36 routines, including partial spin turns and the free score',ctx=>{
 const view=screen(ctx),{get,ui,select,start,chimes}=view;
 let partial=false;
 for(const id of tasks){
  const initialChimes=chimes.length;
  select(id);start();
  const tape=demoTape(id);
  drive(ui,view.run.game,tape,{chunk:10,paint(){
   ui.update();
   if(ui.competition)return;
   const p=parseInt(get('badgeTrial').style['--fraction']);
   assert.ok(p>=0&&p<=100,id);
   if(id==='spin1'&&p>0&&p<100)partial=true;
  }});
  if(ui.competition){
   const before=chimes.length;
   ui.revealResult();ui.revealResult();
   assert.equal(chimes.length,before+1);
   assert.match(get('freeVerdict').innerHTML,/통과/);
   assert.equal(view.dialog,null);
  }
  assert.equal(view.run.successes,id==='glide2'?4:view.run.game.rule.rotations?3:1,id);
  ui.finish(2000);
  assert.equal(chimes.at(-1),view.run.successes===view.run.required?'pass':'hit',id);
  assert.equal(ui.showAward(),view.run.award,id);
  const hits=view.run.game.rule.kind==='entries'?view.run.game.progressTotal:view.run.successes;
  assert.equal(chimes.length-initialChimes,hits+Number(view.run.award),id);
  if(view.run.successes<view.run.required&&!view.run.game.rule.rotations){
   if(view.run.state.resetting){ui.advance(60);ui.update()}
   assert.equal(view.run.state.resetting,false,id);
   const guided=view.run.required===3;
   assert.equal(get('showHint').hidden,guided,id);
   assert.equal(get('trialCues')['aria-hidden'],String(!guided),id);
   if(guided){ui.back();continue}
   get('badgeTrial').onclick({target:{closest:()=>({dataset:{badge:'hint'},blur(){}})}});
   assert.match(get('trialCues').innerHTML,/aria-current="step"/,id);
  }
  if(view.dialog)get('passList').onclick();else ui.back();
 }
 assert.ok(partial);
});

test('each lesson groups action-first bindings once per token colour',ctx=>{
 const view=screen(ctx);
 const legend=controlLegend({Left:'Backspace',Arm:'Numpad2',Jump:'KeyJ'});
 let widest=0;
 for(const id of tasks){
  view.select(id);
  const html=lessonPage(view.run,0,legend.binding);
  const rows=[...html.matchAll(/class="lessonKeys (\w+)">(.*?)<\/div>/g)];
  assert.equal(new Set(rows.map(row=>row[1])).size,rows.length,id);
  widest=Math.max(widest,rows.length);
  for(const [,group,body] of rows){
   const pairs=[...body.matchAll(/class="moveToken (\w+)">[^<]+<\/span>\s*<kbd /g)];
   assert.ok(pairs.length&&pairs.every(pair=>pair[1]===group),id);
   assert.equal(pairs.length,body.match(/<kbd /g).length,id);
  }
 }
 assert.equal(widest,4);
});

test('the lesson and help render identical physical caps for both default and wide bindings',ctx=>{
 const {run}=screen(ctx,{v:badgeVersion,last:'glide2',passed:[]});
 for(const mapping of [undefined,{LK:'Space',RK:'ShiftLeft',AK:'ShiftRight'},{LK:'KeyD',RK:'KeyK',AK:'KeyG'}]){
  const legend=controlLegend(mapping);
  const lesson=lessonPage(run,0,legend.binding);
  const manual=bindingRows(legend.binding);
  for(const role of ['LK','RK','AK']){
   const pair=legend.binding(role);
   assert.ok(lesson.includes(pair)&&manual.includes(pair),pair);
   assert.equal(legend.roleOf(legend.bindings[role],false),role);
  }
 }
});
