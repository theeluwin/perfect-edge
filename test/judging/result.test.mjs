import test from 'node:test';
import {isolateLocale} from '../support/locale.mjs';
import assert from 'node:assert/strict';
import {evaluatePCS} from '../../client/pcs.mjs';
import {readFileSync} from 'node:fs';
import {announcedScore} from '../../client/ceremony.mjs';
import {createTrial} from '../../client/badge-engine.mjs';
import {badgeTasks} from '../../client/generated/badges.mjs';
import {Game} from '../../client/game.mjs';
import {setLocale,t,points,locales} from '../../client/i18n.mjs';
import {simulate} from '../../client/plan.mjs';
import {showcases} from '../../client/showcase.mjs';
import {coachRecord,recordGame,stream} from '../../client/replay.mjs';
import {roll} from '../support/input.mjs';
import {scoreSheet,playbackSheet,scoreText,elementCounts,paintReplayStatus} from '../../client/result.mjs';

test.beforeEach(isolateLocale);

test('the free skate result uses the same localized title as the selected task',()=>{
 const {game}=createTrial('link6');
 for(const [language,[name]] of Object.entries(badgeTasks.link6)){
  setLocale(language);
  assert.ok(scoreSheet(game).includes('<small>'+name+'</small>'),language);
  assert.doesNotMatch(scoreSheet(game),/class="components"/);
 }
});

function skate(){
 const g=new Game('match','FS');
 g.advance(g.limit/2+1);
 const add=(kind,label,score,extra={})=>g.add({kind,label,score,verdict:'Valid',quality:'good',...extra});
 const jump=(label,combo=0)=>add('jump',label,6,{combo,base:6,lift:g.now,verdict:'Clean'});
 jump('3Lz');jump('2T',1);
 add('spin','Camel Spin',1.4,{verdict:'4 rev'});
 add('step','Twizzle',.55);
 add('glide','Spiral',1.1);
 add('acro','Backflip',3.5);
 jump('3Lz');
 add('jump','1A',.2,{quality:'warn',base:.3,lift:g.now,verdict:'Low Landing Stamina'});
 return g;
}

test('results count jump elements, spins, steps and choreography with a chronological call for each landing',()=>{
 setLocale('ko');
 const g=skate(),before=g.log.slice();
 const sheet=scoreSheet(g,true);
 assert.deepEqual(g.log,before);
 assert.deepEqual([...sheet.matchAll(/data-family="([^"]+)"/g)].map(m=>m[1]),
  ['jump','spin','steps','choreo','jump','jump','spin','steps','choreo','choreo','jump','jump']);
 assert.match(sheet,/<small>FS<\/small> [0-9]+\.\d{2}\u00a0<small>점<\/small>/);
 assert.doesNotMatch(sheet,/총점|점프 요소/);
 assert.match(sheet,/점프<\/dt>/);
 assert.match(sheet,/<td class="neutral">성공/);
 assert.match(sheet,/<td class="good">클린/);
 assert.match(sheet,/<td class="good">4회전/);
 assert.deepEqual(elementCounts(g.log),{jump:3,spin:1,step:1,choreo:2});
 assert.deepEqual([...sheet.matchAll(/<th scope="col">([^<]+)<\/th>/g)].map(m=>m[1]),['시간','기술','판정','점수']);
 const order=[...sheet.matchAll(/<tr><td>[\d:.]+<\/td><td>(.*?)<\/td>/g)].map(m=>m[1].replace(/<[^>]*>/g,''));
 assert.deepEqual(order,['3Lz','2T','카멜 스핀','트위즐','스파이럴','백플립','3Lz','1A']);
 assert.deepEqual([...sheet.matchAll(/class="elementMark"([^>]*)/g)].map(m=>m[1].trim()),
  ['data-next','data-prev','','','','','','']);
 assert.match(sheet,/class="scoreTotal"><strong>.*?<\/strong><small class="bonus">후반 가산점/);
 // The first Lutz was in combination, so the later solo keeps its full value.
 assert.doesNotMatch(sheet,/class="factor"/);
 assert.match(sheet,/후반 가산점 \+1\.80/);
 assert.match(sheet,/href="#bestMedal"/);
 assert.match(sheet,/착지 불안정/);
 assert.doesNotMatch(sheet,/속도|체력|축 형성|해제|체공|클린 .*회/);
 assert.doesNotMatch(scoreSheet(g,false),/bestMedal/);
});

test('under-rotation uses the localized name alone without changing the quarter call',()=>{
 const g=new Game();
 for(const verdict of ['Under-Rotated','Landed on the Quarter (q)'])
  g.add({kind:'jump',label:'2T',verdict,score:1,quality:'warn'});
 for(const lang of Object.keys(locales)){
  setLocale(lang);
  const sheet=scoreSheet(g);
  assert.ok(sheet.includes('<td class="warn">'+t('Under-Rotated')+'</td>'),lang);
  assert.doesNotMatch(sheet,/[（(](?:&lt;|<)[)）]/,lang);
  assert.match(sheet,/[（(]q[)）]/,lang);
 }
});

test('both timed modes keep the full ledger while practice limits its history',()=>{
 for(const mode of ['match','plan']){
  const g=new Game(mode,'FS');
  for(let i=0;i<311;i++)g.award('step'+i,.5,'');
  const sheet=scoreSheet(g,false);
  assert.equal(elementCounts(g.log).step,311);
  assert.ok(sheet.indexOf('step0')>0&&sheet.indexOf('step0')<sheet.indexOf('step310'));
  assert.equal((sheet.match(/<tr><td>/g)||[]).length,311);
 }
 const practice=new Game();
 for(let i=0;i<311;i++)practice.award('step'+i,.5,'');
 assert.equal(practice.log.length,300);
});

test('preview and saved program show the full competition sheet without advancing the player',()=>{
 const preview=simulate(showcases.SP12,{format:'SP'});
 const saved=stream(coachRecord(preview,'SP'));
 const finished=preview.play(preview.end),result=evaluatePCS(preview);
 assert.ok(result.pcs>0&&result.total>finished.score);
 assert.ok(finished.secondHalf.total>0);
 for(const locale of ['ko','en','ja']){
  setLocale(locale);
  const expected=scoreSheet(finished,false,result);
  assert.ok(expected.includes(scoreText('SP',result.total)));
  for(const k of ['tes','pcs','CO','PR','SS'])
   assert.ok(expected.includes('<dt>'+k.toUpperCase()+'</dt><dd>'+result[k].toFixed(2)+'</dd>'));
  for(const plan of [preview,saved]){
   const current=plan.play(1);
   assert.equal(playbackSheet(plan),expected);
   assert.equal(current.now,1);
   assert.equal(current.log.length,0);
  }
 }
});

test('a recorded competition uses the same calls and scores as its original result',()=>{
 const live=recordGame('SP'),g=live.game;
 roll(g);
 g.advance(150);
 assert.ok(g.log.length);
 live.stopEarly();
 g.advance(g.limit);
 const replay=stream(live.snapshot());
 assert.equal(playbackSheet(replay),scoreSheet(g,false,evaluatePCS(replay)));
});

test('each locale covers the complete score sheet, empty competition and replay action',()=>{
 const status={classList:{toggle(key,on){this[key]=on}}};
 for(const locale of ['ko','en','ja']){
  setLocale(locale);
  const sheet=scoreSheet(skate(),true),empty=scoreSheet(new Game('match'),false);
  assert.ok(empty.includes(t('No elements judged yet.')));
  if(locale!=='ko')assert.doesNotMatch(sheet+empty,/[가-힣]|\{\w+\}/);
  for(const durable of [true,false]){
   paintReplayStatus(status,durable);
   assert.equal(status.classList.warn,!durable);
   assert.equal(status.hidden,durable);
   assert.equal(status.textContent,durable?'':t('Session Only'));
   assert.equal(status.title,durable?'':t('This replay is only available during this session.'));
  }
 }
});

test('competition setup has no reference tabs and the results offer one replay control and a home button',()=>{
 const page=readFileSync(new URL('../../client/index.html',import.meta.url),'utf8');
 const dialog=id=>page.split('<dialog id="'+id+'"')[1].split('</dialog>')[0];
 assert.doesNotMatch(dialog('matchView'),/matchHelp|matchGuide|matchSettings|referenceTabs/);
 const sheet=dialog('scoreView');
 assert.match(sheet,/<h2>[^]*?<button class="close" aria-label="{{Close}}"><svg aria-hidden="true"><use href="#x"\/><\/svg><\/button>\s*<\/h2>/);
 const footer=sheet.split('id="reportFooter"')[1];
 assert.match(footer,/id="return" class="homeAction"[^>]*>\s*<svg><use href="#house"\/><\/svg><\/button>\s*<button [^>]*id="watchResult"/);
 assert.doesNotMatch(sheet,/closedby=|autofocus/);
 assert.match(dialog('scoreView'),/id="scoreTitle">{{Score Sheet}}/);
 assert.equal((page.match(/class="scoreDialog"/g)||[]).length,1);
 assert.doesNotMatch(page,/id="(?:historyView|report)"|Competition Results/);
 assert.match(page,/id="showReport".+?#sheetIcon.+?{{Score Sheet}}/);
 assert.match(dialog('scoreView'),/id="watchResult".+?#play.+?{{Watch Replay}}/);
 assert.doesNotMatch(dialog('gameMenu'),/liveSettings|Settings/);
 assert.doesNotMatch(dialog('scoreView'),/Save Replay/);
 assert.match(page,/id="skipBow"[^>]*aria-label="{{Skip}}".+?#next/);
});

test('score units have exactly one unbreakable gap in plain and styled totals',()=>{
 for(const [locale,unit] of [['ko','점'],['en','pts'],['ja','点']]){
  setLocale(locale);
  assert.equal(points(71.9),'71.90\u00a0'+unit);
  assert.equal(scoreText('SP',71.9).replace(/<[^>]*>/g,''),'SP '+points(71.9));
 }
});

test('all score sheets share chronological timestamps, icons, calls and scores',()=>{
 setLocale('ko');
 const g=new Game();
 g.now=66;g.award('Twizzle',.7,'');
 g.now=3714;g.award('Spiral',1.1,'','glide');
 g.add({label:'Camel Spin',kind:'spin',quality:'warn',verdict:'1 rev',score:0});
 const history=scoreSheet(g);
 assert.doesNotMatch(history,/class="components"/);
 assert.match(history,/<small>연습<\/small> 1.80/);
 assert.doesNotMatch(history,/축 형성|착지 속도|체력|<small>SP/);
 assert.match(history,/<td class="warn">1회전/);
 assert.deepEqual([...history.matchAll(/<tr><td>([^<]+)<\/td>/g)].map(m=>m[1]),['0:01.1','1:01.9','1:01.9']);
 assert.ok(history.indexOf('스파이럴')<history.indexOf('카멜 스핀'));
 const details=sheet=>sheet.slice(sheet.indexOf('<dl>'));
 assert.equal(details(history),details(scoreSheet({...g,mode:'match'})));
 assert.doesNotMatch(scoreSheet(new Game()),/<table/);
 for(const sheet of [history,scoreSheet(skate())]){
  assert.match(sheet,/<table class="ledger"><thead>.*<\/thead><tbody tabindex="0"><tr>/);
  assert.equal(sheet.match(/<tbody/g).length,1);
 }
});

test('practice totals, counts and times use the same rolling window',()=>{
 for(const lang of ['ko','en','ja']){
  setLocale(lang);
  const g=new Game();
  for(let i=0;i<305;i++){g.now=i*60;g.award('Twizzle',.1,'')}
  const sheet=scoreSheet(g);
  assert.match(sheet,/30\.00/);
  assert.match(sheet,/<dd>300<\/dd>/);
  assert.match(sheet,/<tbody tabindex="0"><tr><td>0:05\.0<\/td>/);
  if(lang!=='ko')assert.doesNotMatch(sheet,/[가-힣]/);
 }
});
test('reopening the same playback sheet does not repeat its final seek',()=>{
 let calls=0;
 const source=simulate(showcases.SP12);
 const plan={...source,play(at){if(at===source.end)calls++;return source.play(at)}};
 setLocale('ko');
 const sheet=playbackSheet(plan);
 assert.equal(playbackSheet(plan),sheet);
 assert.equal(calls,1);
 setLocale('ja');
 assert.notEqual(playbackSheet(plan),sheet);
 assert.equal(calls,2);
 playbackSheet({...plan});
 assert.equal(calls,3);
});

test('the announcement never flashes a placeholder or rounds beyond the final score',()=>{
 for(const score of [0,.01,70.53,134.29]){
  assert.equal(announcedScore(score,0),'0.00');
  let last=0;
  for(let age=0;age<1400;age+=13){
   const value=announcedScore(score,age);
   assert.match(value,/^\d+\.\d{2}$/);
   assert.ok(+value>=last&&+value<=score);
   last=+value;
  }
  assert.equal(last,score);
  assert.equal(announcedScore(score,0,true),score.toFixed(2));
 }
});
