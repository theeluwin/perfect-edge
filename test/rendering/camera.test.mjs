import test from 'node:test';
import assert from 'node:assert/strict';
import {near} from '../support/assertions.mjs';
import {documentFixture,memoryStorage} from '../support/browser.mjs';
import {SkaterPresets} from '../../client/appearance.mjs';
import {archive,recordGame,coachRecord,stream} from '../../client/replay.mjs';
import {readReplay,writeReplay,readProgram,writeProgram} from '../../client/exchange.mjs';
import {orbit} from '../../client/orbit.mjs';
import {framing} from '../../client/rink.mjs';
import {Game} from '../../client/game.mjs';
import {liveShot,replayShot} from '../../client/shot.mjs';
import {filmView} from '../../client/film.mjs';
import {Stage} from '../../client/stage.mjs';
import {simulate,entry} from '../../client/plan.mjs';
import {orbit as controls} from '../../client/viewer.mjs';

test('camera defaults to a 15° elevation and magnifies the same projected posture',()=>{
 const g=new Game(),tilt=15*Math.PI/180;
 assert.equal(orbit().point(20,100,30)[1],30*Math.sin(tilt)-100*Math.cos(tilt));
 const side=framing(g,1366,640,false),front=framing(g,1366,640,false,orbit(90,1.2));
 assert.ok(front.y>side.y&&front.scale>side.scale);
});

test('portrait competitions reclaim headroom without moving the desktop or movie baseline',()=>{
 const g=new Game('match'),C=orbit(62);
 for(const [w,h] of [[320,568],[390,790],[768,1024],[768,768],[844,390],[1366,768],[1920,1080]]){
  const frame=framing(g,w,h,false,C,'match');
  const view=framing(g,w,h,false,C,'plan');
  assert.equal(frame.x,w/2);
  assert.equal(frame.scale,view.scale);
  if(h>w){
   assert.ok((view.y-frame.y)/h>.035&&(view.y-frame.y)/h<.09);
   assert.ok(frame.y-220*frame.scale>0);
  }else assert.equal(frame.y,view.y);
 }
});

test('the mobile badge target leaves the face clear and the standalone preview remains centred',()=>{
 const g=new Game();
 g.exercise='spin6';
 for(const width of [320,390,560,760]){
  const trial=framing(g,width,450,false,orbit(),'practice');
  const demo=framing(g,width,450,false,orbit(),'badge');
  assert.ok(trial.x+trial.scale*56<width-Math.min(224,width*.45)-12);
  assert.equal(demo.x,width/2);
  assert.ok(demo.scale*210<width);
  assert.ok(Math.abs(demo.y-demo.scale*84-225)<24);
 }
});

test('portrait practice and trials leave room for both the extended blade and the goal card',()=>{
 const g=new Game();
 // Rink heights exclude the header, input history and touch controls.
 for(const [w,h] of [[320,266],[320,294],[375,392],[390,529],[390,546],[430,625]])for(const exercise of [null,'spin6']){
  g.exercise=exercise;
  const {x,scale}=framing(g,w,h,false,orbit(62),'practice',0,true);
  const right=w-12-(exercise?Math.min(224,w*.45):Math.min(175,w*.39));
  assert.ok(x-100*scale>0);
  assert.ok(x+56*scale+14<right);
  assert.ok(x<w*(exercise?.31:.35));
  const replay=framing(g,w,h,false,orbit(62),'plan',0,true);
  assert.ok(scale>=replay.scale*(exercise?.93:1));
  assert.equal(replay.x,w*.52);
 }
});

test('training stays between landscape controls without moving playback or the lesson preview',()=>{
 const g=new Game();
 for(const [w,h] of [[568,275],[600,278],[740,326],[844,345],[1366,480]]){
  const compact=w<=760,touch=w<1000;
  const view=layout=>framing(g,w,h,false,orbit(62),layout,0,touch);
  for(const exercise of [null,'spin6']){
   g.exercise=exercise;
   const {x,scale}=view('practice');
   assert.ok(x<w*(compact?.45:.42));
   assert.ok(x-100*scale>(touch?Math.min(186,w*.23)+20:0));
   assert.ok(x+100*scale<w-(touch?Math.min(240,w*.30)+20:360));
   assert.equal(view('match').x,w/2);
   assert.equal(view('badge').x,w/2);
   assert.equal(view('plan').x,w*(compact?.52:.421));
  }
 }
});

test('5° and true overhead orthographic views are reachable',()=>{
 for(const yaw of [0,-45,90,179]){
  const top=orbit(yaw,1,90);
  near(top.point(0,145,0)[1],0,1e-8);
  near(Math.hypot(...top.point(6,0,-8).slice(0,2)),10,1e-8);
  assert.equal(orbit(yaw,1,110).elevation,Math.PI/2);
  assert.equal(orbit(yaw,1,0).elevation,5*Math.PI/180);
  near(orbit(yaw,1,12).elevation,12*Math.PI/180,1e-12);
 }
});

test('replay view is independent of seek order and uses slow rises during long glides',()=>{
 const plan=simulate([entry('push',5),entry('spiral',6),entry('connect',8),
  entry('bauer',6),entry('connect',8),entry('gap',5)],{format:'FS'});
 const shot=replayShot(plan),before=shot(2000);
 let prev=shot(0);
 assert.deepEqual(prev.slice(0,2),[62,15]);
 for(let now=1;now<=plan.end;now++){
  const camera=shot(now);
  assert.ok(camera[1]>=10&&camera[1]<=60&&camera[2]>=1&&camera[2]<=1.24+1e-9);
  for(const [i,rate] of [20,11,.096,.058].entries()){
   assert.ok(Math.abs(camera[i]-prev[i])*60<=rate+1e-6);
  }
  prev=camera;
 }
 assert.ok(Math.abs(prev[0]+45)<1);
 assert.deepEqual(shot(2000),before);
 const bauer=plan.rows.find(r=>r.item.k==='bauer');
 const spiral=plan.rows.find(r=>r.item.k==='spiral');
 assert.ok(shot((bauer.start+bauer.end)/2)[1]>30);
 assert.ok(shot((spiral.start+spiral.end)/2)[2]>1.1);
 assert.ok(Math.abs(shot(spiral.end)[0]-shot(spiral.start)[0])>9);
});

test('competition respects pauses, holds through jumps and settles toward the closing pose',()=>{
 const g=new Game('match');
 const track=liveShot();let prev=track(g);
 assert.deepEqual(prev,[62,15,1,0]);
 for(let i=1;i<=g.limit;i++){
  g.now=i;g.back=(i%1500)<760;
  g.air=i%250<40?{}:null;
  const view=track(g);
  if(i%60===0)assert.deepEqual(track(g),view);
  for(const [j,max] of [17.1,9.4,.082,.050].entries())assert.ok(Math.abs(prev[j]-view[j])*60<=max);
  prev=view;
 }
 assert.ok(Math.abs(prev[0]+45)<5);
});

test('the badge rink stays fixed through pointer, zoom, slider and automatic camera input',t=>{
 const get=documentFixture(t),canvas=get('canvas'),stage={canvas};
 const control=controls(stage,()=>{}),toggle=get('autoView');
 control.start('badge');
 toggle.checked=true;toggle.onchange();
 canvas.onpointerdown({pointerId:5,button:0,clientX:0,clientY:0});
 canvas.onpointermove({pointerId:5,clientX:90,clientY:45});
 control.toggleZoom();get('yaw').value=115;get('yaw').oninput();
 stage.updateView({now:240});
 assert.equal(toggle.checked,false);
 assert.deepEqual([stage.yaw,stage.pitch,stage.magnification,stage.lift],[62,15,1,0]);
 control.start('practice');control.toggleZoom();
 assert.equal(stage.magnification,1.35);
});

test('manual inputs take control immediately and a seek rejoins the automatic shot',t=>{
 const get=documentFixture(t);
 const canvas=get('canvas'),stage={canvas};
 const control=controls(stage,()=>{}),toggle=get('autoView');
 control.start('practice');assert.equal(toggle.checked,false);
 control.start('home');stage.updateView({now:0});
 assert.equal(stage.yaw,122);
 stage.updateView({now:240});
 assert.ok(stage.yaw>124&&stage.yaw<127&&stage.pitch<17&&stage.magnification<1.03);
 control.start('match');assert.equal(toggle.checked,true);
 toggle.checked=false;toggle.onchange();
 canvas.onpointerdown({pointerId:1,button:0,clientX:0,clientY:0});
 canvas.onpointermove({pointerId:1,clientX:30,clientY:80});
 control.toggleZoom();get('yaw').value=20;get('yaw').oninput();
 assert.equal(toggle.checked,true);
 assert.deepEqual([stage.yaw,stage.pitch,stage.magnification],[62,15,1]);
 const plan=simulate([entry('push',5),entry('bauer',5)]);
 control.start('plan',plan);assert.equal(toggle.checked,true);
 const g=plan.play(50);stage.updateView(g);
 const yaw=get('yaw');yaw.value=157;yaw.oninput();
 g.advance(90);stage.updateView(g);
 assert.equal(toggle.checked,false);
 assert.equal(stage.yaw,157);
 toggle.checked=true;toggle.onchange();g.advance(1);stage.updateView(g);
 assert.ok(Math.abs(157-stage.yaw)<.4);
 const rewound=plan.play(25);stage.updateView(rewound);
 near(stage.yaw,replayShot(plan)(25)[0]);
});

test('auto film view follows the replay clock through jumps, frame skips and encoder restarts',()=>{
 const plan=simulate([entry('push',5),entry('A',3),entry('spiral',4),entry('steps',5),entry('bauer',4)]);
 const monitor={yaw:130,pitch:80,magnification:1.7};
 const rink={};
 filmView(rink,plan,'auto',monitor);
 const rail=replayShot(plan);
 const through=now=>{
  rink.updateView({now});
  const v=[rink.yaw,rink.pitch,rink.magnification,rink.lift];
  assert.deepEqual(v,rail(now));
  return v;
 };
 const first=through(0);
 let peak=0,dist=0,prior=first;
 for(let tick=2;tick<=plan.end;tick+=2){
  const next=through(tick);
  peak=Math.max(peak,next[2]);
  dist+=Math.abs(next[0]-prior[0]);
  prior=next;
 }
 assert.ok(dist>30&&peak>1.12);
 assert.deepEqual(first,through(0));
 assert.deepEqual(monitor,{yaw:130,pitch:80,magnification:1.7});
 for(const [angle,yaw,pitch] of [['current',130,80],['default',62,15],['0',0,15],['30',30,15]]){
  filmView(rink,plan,angle,monitor);
  assert.equal(rink.updateView,null);
  assert.deepEqual([rink.yaw,rink.pitch,rink.magnification,rink.lift],[yaw,pitch,1,0]);
 }
});

test('vertical drag can override auto and hold a 5° view while the replay advances',t=>{
 const get=documentFixture(t);
 const canvas=get('canvas'),stage={canvas};
 const ctl=controls(stage,()=>{}),plan=simulate([entry('push',5),entry('spiral',4)]);
 const g=plan.play(30);ctl.start('plan',plan);stage.updateView(g);
 const drag=(clientY)=>({button:0,pointerId:1,clientX:70,clientY});
 canvas.onpointerdown(drag(0));
 canvas.onpointermove(drag(-600));
 assert.equal(stage.pitch,5);
 assert.equal(get('autoView').checked,false);
 g.advance(30);stage.updateView(g);
 assert.equal(stage.pitch,5);
 canvas.onpointermove(drag(-200));canvas.onpointerup(drag(-200));
 assert.equal(stage.pitch,90);
 get('pitch').value=12;get('pitch').oninput();
 assert.equal(get('pitchOut').textContent,'12°');
});

test('resize requests a same-paint redraw only for a new visible projection',()=>{
 const canvas={clientWidth:980,clientHeight:510,width:980,height:730};
 const sizes=[];
 const s={canvas,renderer:{setPixelRatio(){},setSize(w,h){sizes.push([w,h])}}};
 const resized=()=>Stage.prototype.resize.call(s);
 assert.equal(resized(),true);
 assert.equal(resized(),false);
 assert.deepEqual(sizes,[[980,510]]);
 assert.deepEqual([canvas.width,canvas.height],[980,730]);
 canvas.clientWidth=0;
 assert.equal(resized(),false);
 assert.equal(s.w,0);assert.equal(canvas.width,980);
 canvas.clientWidth=960;
 assert.equal(resized(),true);
 assert.deepEqual(sizes.at(-1),[960,510]);
 assert.equal(canvas.width,980);
});

test('ice detail fades without an infinite inverse projection or an artificial horizon',async()=>{
 const {surface}=await import('../../client/ice.mjs');
 for(const pitch of [0,.00001,.1,1,4,15,90]){
  let calls=0;
  const ctx=new Proxy({createLinearGradient:()=>({addColorStop(){}})},{
   get:(obj,k)=>obj[k]??((...args)=>{
    assert.ok(++calls<15000);
    assert.ok(args.every(Number.isFinite));
   })
  });
  surface(ctx,1400,700,610,560,2.1,11,orbit(-45,1,pitch));
  assert.ok(calls>1);
 }
});

function stageFixture(t){
 const get=documentFixture(t);
 const build=()=>{
  const node={width:320,height:180,clientWidth:320,clientHeight:180,hidden:false,
   setAttribute(k,v){this[k]=v},copies:0,pixels:0};
  const ctx=new Proxy({
   canvas:node,
   createImageData:(w,h)=>({data:new Uint8ClampedArray(w*h*4)}),
   createLinearGradient:()=>({addColorStop(){}}),createRadialGradient:()=>({addColorStop(){}}),
   drawImage(){node.copies++},
   putImageData(img,x,y,left,top,width,height){
    assert.ok(width>0&&height>0&&left>=0&&top>=0);
    assert.ok(left+width<=node.width&&top+height<=node.height);
    if(img.data.some(byte=>byte))node.pixels++;
   }
  },{get:(target,key)=>target[key]??(()=>{})});
  node.getContext=kind=>kind==='2d'?ctx:null;
  return node;
 };
 document.createElement=build;
 return {build,get};
}

test('replays and programs use the selected skater, even after import and seeking',t=>{
 const {build}=stageFixture(t),skaters=new SkaterPresets();
 skaters.look={...skaters.look,hair:'short'};
 const stage=new Stage(build(),{look:skaters.look});
 t.after(()=>stage.dispose());
 const match=recordGame('SP');
 match.game.input('KeyF',true);match.game.advance(30);match.game.clearKeys();
 const items=[entry('push',3),entry('T',2)],program=simulate(items,{format:'SP'});
 const storage=memoryStorage(),library=archive(storage);
 for(const record of [match.snapshot(),coachRecord(program,'Test')]){
  assert.equal(library.save(record),true);
  assert.doesNotMatch(storage.getItem('if.replay.'+record.id),/"(?:appearance|look|skater|hair|topColor)"/);
 }
 const draft=writeProgram({format:'SP',items});
 const saved=archive(storage).list();
 assert.equal(saved.length,2);
 const sources=[program,simulate(readProgram(draft).items,{format:'SP'}),stream(readReplay(draft))];
 for(const record of saved)sources.push(stream(record),stream(readReplay(writeReplay(record))));
 for(const slot of [1,0]){
  skaters.active=slot;
  stage.setLook(skaters.look);
  const model=stage.model;
  assert.equal(model.parts.some(p=>p.name==='Skirt'),slot===1);
  for(const source of sources){
   for(const at of [source.end/2,0]){
    stage.draw(source.play(at));
    assert.equal(stage.model,model);
    assert.equal(stage.look,skaters.look);
   }
  }
 }
});

test('the live skater shares the rink but only ceremonies and movies need a composite',t=>{
 const {build,get}=stageFixture(t);
 const rink=get('rink');
 rink.append=node=>{node.parentElement=rink};
 const g=new Game(),live=new Stage(build());
 live.mount(rink);
 live.draw(g);
 assert.equal(live.layer.parentElement,rink);
 assert.equal(live.layer['aria-hidden'],'true');
 assert.equal(live.layer.hidden,false);
 assert.equal(live.canvas.copies,0);
 assert.ok(live.layer.pixels>0);
 g.ceremony=0;live.draw(g);
 assert.equal(live.layer.hidden,true);
 assert.equal(live.canvas.copies,1);
 live.layer.parentElement=get('kiss');
 live.mount(rink);
 assert.equal(live.layer.parentElement,rink);
 assert.equal(live.layer.hidden,false);
 live.dispose();
 const movie=new Stage(build(),{film:true});
 movie.draw(new Game());
 assert.equal(movie.canvas.copies,1);
 movie.dispose();
});
