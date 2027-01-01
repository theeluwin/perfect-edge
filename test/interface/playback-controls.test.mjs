import test from 'node:test';
import assert from 'node:assert/strict';
import {documentFixture} from '../support/browser.mjs';
import {orbit,transport,orderPanel} from '../../client/viewer.mjs';
import {defaultAngle} from '../../client/stage.mjs';

test('sub-degree camera motion leaves unchanged slider values and labels alone',t=>{
 const get=documentFixture(t),stage={canvas:get('canvas')};
 const view=orbit(stage,()=>{}),writes=[];
 for(const id of ['yaw','pitch','magnification']){
  for(const [target,key] of [[get(id),'value'],[get(id+'Out'),'textContent']]){
   let value=target[key];
   Object.defineProperty(target,key,{get:()=>value,set:v=>{writes.push(v);value=v}});
  }
 }
 Object.assign(stage,{yaw:stage.yaw+.07,pitch:15.01,magnification:1.001});
 view.sync();
 assert.deepEqual(writes,[]);
 stage.pitch=15.75;view.sync();view.sync();
 assert.deepEqual(writes,[16,'16°']);
 assert.equal(stage.pitch,15.75);
});

test('EX lighting redraws a paused preview and persists independently of the camera',t=>{
 const get=documentFixture(t),stage={canvas:get('canvas'),galaLights:false};
 let redraws=0;
 const changes=[],view=orbit(stage,()=>redraws++,defaultAngle,undefined,value=>changes.push(value));
 const row=get('galaLightsOption'),lights=get('galaLights');
 for(const mode of ['home','match','practice','badge']){
  view.start(mode);
  assert.equal(row.hidden,true);
 }
 view.start('plan',{format:'EX'});
 assert.equal(row.hidden,false);
 assert.equal(lights.checked,false);
 const before=redraws,auto=get('autoView').checked;
 lights.checked=true;lights.onchange();
 assert.equal(redraws,before+1);
 assert.equal(get('autoView').checked,auto);
 assert.equal(stage.galaLights,true);
 view.reset();
 for(const format of ['SP','FS']){
  view.start('plan',{format});
  assert.equal(row.hidden,true);
  lights.checked=false;lights.onchange();
 }
 view.start('plan',{format:'EX'});
 assert.equal(lights.checked,true);
 assert.deepEqual(changes,[true]);
});

test('scrubbing ignores secondary releases and cannot leak to a new replay',t=>{
 const get=documentFixture(t),range=get('scrub'),log=[];
 const view=transport({scrub:active=>{log.push(active);return true},seek:(n,playing)=>log.push([n,playing])});
 view.configure(true);
 range.onpointerdown({button:0,pointerId:3});
 range.onpointerup({pointerId:8});
 range.value='40';range.oninput();
 view.configure(false);
 range.onlostpointercapture({pointerId:3});range.oninput();
 view.configure(true);
 range.onpointerdown({button:0,pointerId:4});
 range.onpointercancel({pointerId:4});
 range.onpointerdown({button:0,pointerId:5});
 view.release(); // The window lost focus mid-drag.
 range.onlostpointercapture({pointerId:5});
 assert.deepEqual(log,[true,[40,true],false,true,false,true,false]);
});

test('a fractional last tick shows the full timeline and no unplayable next frame',t=>{
 const get=documentFixture(t),range=get('scrub'),rows=[{start:0}];
 range.style={setProperty(key,value){this[key]=value}};
 get('timelinePlay').querySelector=()=>get('icon');
 const view=transport({});
 view.configure(true);
 view.update(60,60.4,rows,false);
 const mark=get('pins').children[0];
 assert.equal(get('nextTick').disabled,false);
 view.update(60.4,60.4,rows,true);
 assert.equal(get('pins').children[0],mark);
 assert.equal(get('nextTick').disabled,true);
 assert.equal(range.style['--elapsed'],'100%');
 assert.equal(range.value,range.max);
 assert.equal(get('timeNow').textContent,get('duration').textContent);
});

test('one order list preserves playing or paused state on selection, dismissal and reset',t=>{
 const get=documentFixture(t),toggle=get('mobileList'),list=get('moves');
 let playing=true;
 const jumps=[],panel=orderPanel(toggle,list,{
  playing:()=>playing,pause:on=>playing=!on,seek:index=>jumps.push([index,playing])
 });
 const row={target:{closest:()=>({dataset:{seek:'5'}})}};
 list.onclick(row);
 toggle.onclick();
 assert.equal(panel.expanded,true);
 assert.equal(playing,false);
 list.onclick(row);
 assert.equal(panel.expanded,false);
 assert.equal(playing,true);
 playing=false;toggle.onclick();list.onclick(row);
 assert.deepEqual(jumps,[[5,true],[5,true],[5,false]]);
 toggle.onclick();panel.close();assert.equal(playing,false);
 playing=true;toggle.onclick();panel.reset();assert.equal(panel.expanded,false);
 assert.equal(playing,false);
});

test('camera starts, resets and double clicks to the default film angle',t=>{
 const get=documentFixture(t);
 const stage={canvas:get('canvas')};
 const camera=orbit(stage,()=>{},defaultAngle);
 const view=()=>[stage.yaw,stage.pitch,stage.magnification];
 assert.deepEqual(view(),[62,15,1]);
 for(const reset of [get('camReset').onclick,stage.canvas.ondblclick]){
  get('yaw').value=78;
  get('yaw').oninput();
  assert.deepEqual(view(),[78,15,1]);
  get('magnification').value=.7;get('magnification').oninput();
  assert.deepEqual(view(),[78,15,1]);
  camera.toggleZoom();
  assert.deepEqual(view(),[78,15,1.35]);
  get('magnification').value=2;
  get('magnification').oninput();
  assert.deepEqual(view(),[78,15,1.8]);
  reset();
  assert.deepEqual(view(),[62,15,1]);
 }
});
test('touch scrubbing takes one capture, keeps the playback state and resets new program pins',t=>{
 const get=documentFixture(t),log=[];
 const range=get('scrub'),pins=get('pins');
 range.setPointerCapture=id=>log.push(id);
 range.style={setProperty(){}};
 get('timelinePlay').querySelector=()=>get('symbol');
 const deck=transport({
  scrub:start=>{log.push(start);return false},
  seek:(tick,resume)=>log.push([tick,resume])
 });
 deck.configure(false);
 const pointer={button:0,pointerId:7};
 range.onpointerdown(pointer);
 assert.deepEqual(log,[]);
 deck.configure(true);
 document.createElement=()=>({style:{}});
 deck.update(0,120,[{start:0}],false);
 assert.ok(get('prevTick').disabled);
 range.onpointerdown(pointer);
 range.onpointerdown(pointer);
 range.value='54';range.oninput();
 range.onpointercancel();range.onlostpointercapture();
 assert.deepEqual(log,[7,true,[54,false],false]);
 deck.update(54,120,[{start:60,issue:'late'}],true);
 assert.equal(pins.children[0].style.left,'50%');
 assert.equal(pins.children[0].className,'fault');
 assert.equal(get('prevTick').disabled,false);
 assert.equal(get('symbol').getAttribute('href'),'#play');
});

test('a deliberate touch pauses the live match, never a drag, pinch, mouse or badge demo',t=>{
 const get=documentFixture(t),canvas=get('canvas');
 let pauses=0;
 const camera=orbit({canvas},()=>{},defaultAngle,()=>pauses++);
 const tap={isPrimary:true,pointerType:'touch',pointerId:1,button:0,clientX:32,clientY:50,detail:1};
 const click=e=>{canvas.onpointerup(e);canvas.onlostpointercapture(e);canvas.onclick(e)};
 camera.start('match');
 canvas.onpointerdown(tap);click(tap);
 assert.equal(pauses,1);
 canvas.onpointerdown(tap);canvas.onpointermove({...tap,clientY:86});click(tap);
 canvas.onpointerdown(tap);canvas.onpointercancel(tap);click(tap);
 canvas.onpointerdown(tap);canvas.onpointerdown({...tap,isPrimary:false,pointerId:2});click(tap);
 canvas.onpointerdown({...tap,pointerType:'mouse'});click(tap);
 canvas.onpointerdown(tap);camera.start('badge');click(tap);
 for(const layout of ['badge','home','practice','plan']){
  camera.start(layout);
  canvas.onpointerdown(tap);click(tap);
 }
 assert.equal(pauses,1);
 camera.start('match');
 canvas.onpointerdown({...tap,pointerType:'pen'});
 click({detail:1,clientX:33,clientY:49});
 assert.equal(pauses,2);
});
