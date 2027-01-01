import test from 'node:test';
import assert from 'node:assert/strict';
import {documentFixture,memoryStorage} from '../support/browser.mjs';
import {isolateLocale} from '../support/locale.mjs';
import {setLocale,locales} from '../../client/i18n.mjs';
import {matchGuide,schedule} from '../../client/match-guide.mjs';
import {archive,coachRecord,recordGame} from '../../client/replay.mjs';
import {rowLabel} from '../../client/program-labels.mjs';
import {entry,simulate} from '../../client/plan.mjs';
import {showcases} from '../../client/showcase.mjs';
import {musicLimit} from '../../client/catalog.mjs';

function display(t){
 isolateLocale(t);setLocale('ko');
 const $=documentFixture(t),panel=$('panel');panel.querySelector=$;
 return {panel,guide:matchGuide(panel),now:$('.scoreNow'),ahead:$('.scoreAhead'),time:$('time')};
}
const short={format:'SP',music:'SP01',items:[entry('gap',1),entry('push',3),entry('T',2)]};

test('one timer follows each element, ignoring all intervening inputs and keeping the game independent',t=>{
 const {guide,panel,now,ahead,time}=display(t);
 const match=recordGame('SP');
 const data=structuredClone(short);
 const {rows}=schedule(data);
 assert.deepEqual(rows.map(r=>r.hint),['Pose','RK › LK','↓↘→+Jump']);
 guide.start(data);
 guide.paint(0);
 assert.equal(panel.hidden,false);
 assert.match(now.innerHTML,/Pose/);
 assert.doesNotMatch(now.innerHTML,/홀드|해제|초/);
 assert.match(ahead.innerHTML,/교대 스트로크.*RK.*2T · 더블 토루프.*↓↘→.*Jump.*RBO/);
 assert.equal(time.textContent,'0:00');
 guide.paint(55);
 const progress=now.style['--remaining'];
 assert.ok(progress>0&&progress<.1);
 guide.paint(55);
 assert.equal(progress,now.style['--remaining']);
 guide.paint(60);
 assert.equal(time.textContent,'0:01');
 assert.match(now.innerHTML,/RK.*inputSeparator.*».*LK/);
 assert.doesNotMatch(now.innerHTML,/Pose/);
 setLocale('en');guide.paint(60);
 assert.ok(now.innerHTML.includes(rowLabel(rows[1],true)));
 const jump=rows[2];
 assert.ok(jump.inputs.some(i=>i.key==='Arm'));
 guide.paint(jump.start);
 const card=now.innerHTML;
 assert.doesNotMatch(card,/Turn|RK|Arm|Release|Hold/);
 for(const tick of [jump.start,...jump.inputs.map(i=>i.at),jump.end-1]){
  guide.paint(tick);
  assert.equal(now.innerHTML,card);
  assert.equal(+now.style['--remaining'],(jump.end-tick)/(jump.end-jump.start));
 }
 assert.equal(match.game.now,0);
 assert.deepEqual(match.snapshot().events,[]);
 assert.deepEqual(data,short);
 guide.paint(jump.end,true);
 assert.equal(panel.hidden,true);
 assert.equal(guide.active,false);
 guide.start(null);guide.paint(1);assert.equal(panel.hidden,true);
});

test('the score ends at the last element without an extra release cue, keeping the pause list accessible',t=>{
 const {guide,panel,now}=display(t);
 const program={...short,items:[entry('gap',1)]};
 guide.start(program);
 guide.paint(59);
 assert.equal(panel.hidden,false);
 assert.match(now.innerHTML,/Pose/);
 guide.paint(60);
 assert.equal(panel.hidden,true);
 assert.equal(guide.active,true);
 guide.start(program);guide.paint(0);
 assert.equal(+now.style['--remaining'],1);
});

test('jumps show their canonical takeoff and command, even in a linked passage or with raised arms',t=>{
 const {guide,now}=display(t);
 const jumps={
  A:['LFO','↓↘→'],Eu:['RBO','↓↙←'],F:['LBI','↓↘→'],Lo:['RBO','→↘↓'],
  S:['LBI','↓↙←'],Lz:['LBO','→↘↓↙←'],T:['RBO','↓↘→']
 };
 const data={...short,items:Object.keys(jumps).map((k,i)=>({...entry(k,2,i===1||i===2),variant:i===0?'rippon':'normal'}))};
 guide.start(data);
 const {rows}=schedule(data);
 for(const r of rows){
  guide.paint(r.start);
  const [code,motion]=jumps[r.item.k];
  assert.equal(r.hint,motion+'+Jump');
  assert.ok(now.innerHTML.replace(/<[^>]+>/g,'').includes(motion+'›Jump'));
  assert.ok(now.innerHTML.includes('data-edge="'+(code.endsWith('O')?'out':'in')+'">'+code+'</span>'));
  assert.ok(now.innerHTML.includes(rowLabel(r,true)));
  assert.doesNotMatch(now.innerHTML,/Arm|Turn|LK|RK|홀드|해제/);
 }
});

test('a single defining action survives setup, variation, reverse spin entry and landing',t=>{
 const {guide,now}=display(t);
 const data={...short,items:[entry('backflip'),entry('rest'),entry('twizzle'),entry('flying'),
  {...entry('sit'),spin:{reverse:true,stages:[{pose:'sit',revs:2}]}},entry('choreo'),entry('steps')]};
 const {rows}=schedule(data);
 guide.start(data);
 assert.deepEqual(rows.slice(0,5).map(r=>r.hint),['↓↑↓↑+Jump','AK','↓↘→+Turn','↓↘→+AK+Jump','↓↙←+AK']);
 assert.match(rows[5].hint,/Pose|AK/);
 assert.match(rows[6].hint,/Turn/);
 for(const r of rows){
  guide.paint(r.start);
  if(r.item.k==='flying')assert.match(now.innerHTML.replace(/<[^>]+>/g,''),/↓↘→›AK\+Jump/);
  assert.doesNotMatch(now.innerHTML,/bladeTag|홀드|해제|Arm/);
 }
});

test('the special free skate score respects its audio cutoff and never exposes an autoplay function',()=>{
 const music='FS11';
 const score=schedule({format:'FS',music,items:showcases.FS01});
 assert.equal(score.end,musicLimit(music));
 assert.ok(score.rows.every(r=>r.start<r.end&&r.end<=score.end));
 assert.equal('play' in score,false);
});

test('opening the program menu reads only programs from persisted and in-memory recordings',()=>{
 for(const storage of [memoryStorage(),null]){
  const db=archive(storage);
  const saved=coachRecord(simulate(short.items),'SP');
  saved.music=short.music;
  db.save(saved);db.save(recordGame('FS').snapshot());
  assert.deepEqual(db.list({programsOnly:true}),[saved]);
 }
});

test('the next three slots are distinct elements, independent of the number of actions within each',t=>{
 const {guide,now,ahead}=display(t);
 const data={...short,items:showcases.SP01},score=schedule(data);
 guide.start(data);
 for(const locale of Object.keys(locales)){
  setLocale(locale);
  guide.paint(0);
  const titles=[...ahead.innerHTML.matchAll(/<strong>(.*?)<\/strong>/g)].map(m=>m[1]);
  assert.deepEqual(titles,score.rows.slice(1,4).map(r=>rowLabel(r,true)));
 }
 setLocale('ko');
 guide.paint(0);
 assert.match(now.innerHTML,/Pose/);
 assert.match(ahead.innerHTML,/Pose/);
 for(const [i,r] of score.rows.entries()){
  guide.paint(r.start);
  const upcoming=ahead.innerHTML;
  assert.ok(now.innerHTML.includes(rowLabel(r,true)));
  assert.equal(now.innerHTML.match(/class="scoreKeys"/g).length,1);
  assert.equal((upcoming.match(/class="scoreStep"/g)??[]).length,Math.min(3,score.rows.length-i-1));
  assert.doesNotMatch(now.innerHTML+upcoming,/홀드|해제|초<|Arm/);
  guide.paint((r.start+r.end)/2);
  assert.equal(ahead.innerHTML,upcoming);
  assert.ok(Math.abs(+now.style['--remaining']-.5)<1e-6);
 }
});

test('the paused program order uses the pause tick, keeps the current row centered, and cannot seek',t=>{
 const {guide}=display(t);
 const container={clientHeight:150,scrollHeight:400,querySelector(selector){
  assert.equal(selector,'[aria-current]');
  return this.innerHTML.includes('aria-current')?{offsetTop:200,offsetHeight:50}:null;
 }};
 guide.start(short);guide.paint(0);
 guide.renderList(container,60);
 assert.match(container.innerHTML,/<li aria-current="step"><time>0:01.0<\/time>.*?교대 스트로크/);
 assert.equal(container.scrollTop,150);
 assert.equal(container.innerHTML.match(/aria-current/g).length,1);
 assert.equal(container.innerHTML.match(/<li\b/g).length,short.items.length);
 assert.match(container.innerHTML,/elementMark/);
 assert.doesNotMatch(container.innerHTML,/data-seek|<button|<a\b/);
 guide.renderList(container,900);
 assert.doesNotMatch(container.innerHTML,/aria-current/);
 assert.equal(container.scrollTop,400);
 guide.start(null);assert.equal(guide.active,false);
});

test('each linked passage shows Pose only, and free gliding has no prescribed input',t=>{
 const {guide,now}=display(t);
 const data={...short,items:[entry('catch',3),entry('gap',1),entry('gap',2),{...entry('gap',1),smooth:false}]};
 const {rows}=schedule(data);
 guide.start(data);
 for(const r of rows.slice(1,3)){
  guide.paint(r.start);
  assert.equal(r.hint,'Pose');
  assert.doesNotMatch(now.innerHTML,/Arm|홀드|해제|초/);
  assert.equal(+now.style['--remaining'],1);
 }
 guide.paint(rows[3].start);
 assert.doesNotMatch(now.innerHTML,/moveToken/);
});
