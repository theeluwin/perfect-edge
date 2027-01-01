import test from 'node:test';
import assert from 'node:assert/strict';
import {createPadInput,directionAt,trackContacts,phoneHelp,padGuide} from '../../client/touch-pad.mjs';
import {recordGame,stream} from '../../client/replay.mjs';

test('phone help follows screen size even in a narrow tablet window',()=>{
 for(const [width,height,phone] of [[320,568,true],[390,844,true],[599,960,true],[600,960,false],[768,1024,false]]){
  assert.equal(phoneHelp({screen:{width,height}}),phone);
  assert.equal(phoneHelp({screen:{width:height,height:width}}),phone);
 }
 const view={screen:{width:1024,height:768},innerWidth:390,innerHeight:720};
 assert.equal(phoneHelp(view),false);
 assert.equal(phoneHelp({innerWidth:844,innerHeight:390}),true);
});

test('the phone legend mirrors the pad without adding keys or interactive controls',()=>{
 const roles=['LK','RK','AK','Turn','Jump','Pose','Arm'];
 const html=padGuide(roles);
 assert.deepEqual([...html.matchAll(/aria-label="(.)"/g)].map(m=>m[1]),[...'→↘↓↙←↖↑↗']);
 assert.deepEqual([...html.matchAll(/class="moveToken \w+">([A-Za-z]+)</g)].map(m=>m[1]),roles);
 assert.doesNotMatch(html,/<kbd|<button|tabindex|data-pad/);
});

test('the pad has a neutral centre and eight independent directions in screen coordinates',()=>{
 assert.equal(directionAt(0,0),null);
 for(const [x,y,name] of [
  [-.6,-.6,'UpLeft'],[0,-1,'Up'],[.6,-.6,'UpRight'],
  [-1,0,'Left'],[1,0,'Right'],
  [-.6,.6,'DownLeft'],[0,1,'Down'],[.6,.6,'DownRight']
 ])assert.equal(directionAt(x,y),'Arrow'+name);
});

test('rolling a thumb through →↘↓ while tapping Jump records and replays an unassisted Loop',()=>{
 const live=recordGame('SP'),g=live.game;
 const pad=createPadInput((code,down,tick)=>{
  g.advance(tick-g.now);
  g.input(code,down);
 });
 // Set up the backward outside edge through normal controls.
 pad.set(1,directionAt(-1,0),0);pad.set(2,'KeyF',0);
 pad.set(2,null,0);pad.set(1,null,0);
 pad.set(2,'ShiftLeft',24);pad.set(2,null,24);
 pad.set(1,directionAt(1,0),50);
 pad.set(1,directionAt(.6,.6),52);
 pad.set(1,directionAt(0,1),54);
 pad.set(2,'Space',56);pad.set(2,null,57);
 pad.set(1,directionAt(0,0),58);
 assert.equal(g.air?.trick.code,'Lo');
 assert.equal(g.air.assisted,false);
 assert.equal(g.held.size,0);
 g.advance(80);
 const tape=live.snapshot();
 assert.deepEqual(tape.events.slice(6),[
  [50,'ArrowRight',1],[52,'ArrowRight',0],[52,'ArrowDownRight',1],
  [54,'ArrowDownRight',0],[54,'ArrowDown',1],[56,'Space',1],[57,'Space',0],[58,'ArrowDown',0]
 ]);
 const replay=stream(tape);
 assert.equal(replay.play(52).dir,3);
 assert.equal(replay.play(56).air?.trick.code,'Lo');
 assert.equal(replay.rows.at(-1).label,'1Lo');
});

test('repeated taps survive in a single frame, while duplicate moves and releases do not repeat',()=>{
 const events=[],pad=createPadInput((...args)=>events.push(args));
 for(let i=0;i<3;i++){
  pad.set(0,'KeyD',12);pad.set(0,'KeyD',12);
  pad.set(0,null,12);pad.set(0,null,12);
 }
 assert.deepEqual(events,Array(3).fill([['KeyD',true,12],['KeyD',false,12]]).flat());
});

test('a two-foot chord does not interrupt a held Arm, and cancelling clears every remaining hold once',()=>{
 const live=recordGame('SP'),g=live.game;
 const pad=createPadInput((code,down)=>g.input(code,down));
 pad.set(1,'KeyS',0);pad.set(2,'KeyD',0);pad.set(3,'KeyF',0);
 pad.set(3,null,0);pad.set(2,null,0);
 assert.deepEqual(g.events.map(e=>e.key),['Arm','AK']);
 assert.deepEqual([...g.held],['KeyS']);
 pad.set(4,'ArrowUpLeft',0);
 pad.clear(1);pad.clear(2);pad.set(4,null,3);
 assert.equal(g.held.size,0);
 assert.equal(g.dir,5);
 assert.deepEqual(g.events.map(e=>e.key),['Arm','AK','↖','Arm Release']);
});

test('a shared key stays pressed until the last keyboard or touch owner releases it',()=>{
 for(const [first,last] of [['keyboard',1],[1,'keyboard']]){
  const events=[],pad=createPadInput((...args)=>events.push(args));
  pad.set('keyboard','KeyS',0);pad.set(1,'KeyS',1);
  pad.set(first,null,2);pad.set(last,null,3);
  pad.set(2,'KeyS',4);pad.set(3,'KeyS',5);
  pad.clear(6);pad.set(2,null,7);
  assert.deepEqual(events,[['KeyS',true,0],['KeyS',false,3],['KeyS',true,4],['KeyS',false,6]]);
 }
});

function padFixture(){
 const events=[],captured=[];
 const root={setPointerCapture:id=>captured.push(id)};
 const input=createPadInput((...event)=>events.push(event));
 const pad=trackContacts(root,input.set);
 const disc={getBoundingClientRect:()=>({left:10,top:20,width:140,height:140})};
 function down(pointerId,key,x=80,y=90){
  const btn={dataset:{pad:key}};
  const target={closest:selector=>selector==='.padDisc'?(key?null:disc):btn};
  const event={pointerId,target,button:0,clientX:x,clientY:y,timeStamp:1,preventDefault(){}};
  root.onpointerdown(event);
  return event;
 }
 return {root,pad,events,captured,down};
}

test('independent captures preserve a fast direction roll and a held Arm through a simultaneous Jump',()=>{
 const {root,events,captured,down}=padFixture();
 down(1,null,140,90);down(2,'KeyS');
 root.onpointermove({pointerId:2,clientX:-200,clientY:-200,timeStamp:2});
 root.onpointermove({pointerId:1,clientX:80,clientY:174,timeStamp:4,
  getCoalescedEvents:()=>[{clientX:130,clientY:141,timeStamp:3},{clientX:80,clientY:174,timeStamp:4}]});
 down(3,'Space');
 root.onpointerup({pointerId:3,timeStamp:6});
 root.onlostpointercapture({pointerId:3,timeStamp:6});
 root.onpointercancel({pointerId:1,timeStamp:7});
 root.onlostpointercapture({pointerId:2,timeStamp:8});
 assert.deepEqual(captured,[1,2,3]);
 assert.deepEqual(events.map(([k,v])=>(v?'+':'-')+k),[
  '+ArrowRight','+KeyS','-ArrowRight','+ArrowDownRight','-ArrowDownRight','+ArrowDown',
  '+Space','-Space','-ArrowDown','-KeyS'
 ]);
});

test('a captured action is released on interruption exactly once and a follow-up click cannot double-tap it',()=>{
 const {root,pad,events,down}=padFixture();
 const key=down(2,'KeyD');
 pad.release();pad.release();
 root.onpointerup(key);root.onclick({...key,detail:1});
 root.onlostpointercapture(key);
 assert.deepEqual(events.map(([k,v])=>[k,v]),[['KeyD',true],['KeyD',false]]);
 root.onclick({...key,detail:0});
 assert.equal(events.length,4);
});

test('the centre is neutral and jitter near a sector boundary does not pollute a directional sequence',()=>{
 const {root,events,down}=padFixture();
 down(1,null);
 down(2,null,80,150);
 assert.equal(events.length,0);
 const move=(x,y)=>root.onpointermove({pointerId:1,clientX:x,clientY:y,timeStamp:5});
 move(140,90);move(140,114);move(140,116);move(140,113);
 move(80,90);move(20,90);
 root.onlostpointercapture({pointerId:1});
 move(80,150);
 assert.deepEqual(events.map(([k,v])=>[k,v]),[
  ['ArrowRight',true],['ArrowRight',false],['ArrowLeft',true],['ArrowLeft',false]
 ]);
});
