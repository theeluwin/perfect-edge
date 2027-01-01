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

test('camera velocity stays continuous between a jump and spin, even on seeks',()=>{
 const p=simulate([entry('push',5),entry('A',2),entry('connect',3),entry('camel',5),entry('gap',4)],{format:'EX'});
 assert.ok(p.rows[1].lift<p.rows[3].spinStart);
 const shot=replayShot(p),dt=.001;
 for(let t=p.end-p.end%10;t>0;t-=10){
  if(t===p.end)continue;
  const before=shot(t-dt),after=shot(t+dt);
  for(const [i,x] of shot(t).entries())assert.ok(Math.abs(before[i]+after[i]-2*x)<1e-7);
 }
 const end=replayShot({...p,end:Math.floor(p.end/10)*10});
 const t=Math.floor(p.end/10)*10;
 for(const [i,x] of end(t).entries())assert.ok(Math.abs(x-end(t-dt)[i])<.001);
});

test('a linked jump keeps the previous landing in frame during preparation',()=>{
 const g={now:110,distance:55,last:{at:100,lift:60,jump:{frames:40,speed:90,apex:53}}};
 const frame=()=>framing(g,1280,720,true,orbit(32,1.6));
 const before=frame();
 g.air={lift:124,jump:{frames:38,speed:80,apex:48}};
 assert.deepEqual(frame(),before);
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

test('training stays between landscape controls without moving playback or the test card preview',()=>{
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

test('gala ice keeps partially visible inlays across wraps and culls distant ones',async()=>{
 const {iceDetail}=await import('../../client/ice.mjs');
 const shots=[[0,90],[-45,15],[80,35],[171,18],[-45,6,393,852],[67,8,844,390,1.8],[140,90,393,852,1.8]];
 for(const [yaw,pitch,w=1280,h=720,zoom=1] of shots){
  const C=orbit(yaw,zoom,pitch),x=w*.5,y=h*.7,k=Math.min(w*.00314,h*.0031)*C.mag;
  const reach=2+Math.ceil(Math.hypot(x,y/C.depth)/(400*k));
  for(const d of [-64.01,-63.99,-4.4,0,11.95,12.01,15.99,16.01,63.99,64.01]){
   const path={x:-d,z:d},offset=d*100%6400;
   const rings=new Set(),ribbons=new Set(),noop=()=>{};
   const ctx=new Proxy({
    createLinearGradient:()=>({addColorStop:noop}),
    arc(u,v){rings.add(u+','+v)},
    quadraticCurveTo(a,b,u,v){ribbons.add(u+','+v)}
   },{get:(obj,key)=>obj[key]??noop});
   iceDetail(ctx,w,h,x,y,k,0,C,path,true);
   // Forward-project candidate landmarks independently of the culling bounds.
   function visible(u,v,r=0){
    const [dx,dy]=C.point(u-offset,0,v-offset);
    const X=x+dx*k,Y=y+dy*k;
    return Math.hypot(Math.max(-X,X-w,0),Math.max(-Y,Y-h,0)/C.depth)<=k*r;
   }
   for(const coords of rings)assert.ok(visible(...coords.split(',').map(Number),150),'distant compass');
   const origin=Math.floor(offset/400);
   for(let i=origin-reach;i<=origin+reach;i++)for(let j=origin-reach;j<=origin+reach;j++){
    const odd=(i+j)&1,u=i*400,v=j*400;
    const cx=u+(odd?112:280),cy=v+193;
    if(visible(cx,cy,odd?80:53))assert.ok(rings.has(cx+','+cy),'missing compass');
    for(const inset of [0,11])for(const t of [0,.25,.5,.75,1]){
     if(visible(u+400*t,v+inset+t*(1-t)*(odd?314:-314)))
      assert.ok(ribbons.has((u+400)+','+(v+inset)),'missing ribbon');
    }
   }
  }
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

test('a live score reserves jump headroom without shifting the preview or exported film',t=>{
 const {build}=stageFixture(t),live=new Stage(build()),movie=new Stage(build(),{film:true});
 t.after(()=>{live.dispose();movie.dispose()});
 const run=simulate([entry('push',5),entry('A',2),entry('gap',4)],{format:'SP'});
 const jump=run.rows[1],g=run.play((jump.lift+jump.landing)/2);
 assert.ok(g.air);
 for(const [w,h,inset] of [[320,398,116],[390,626,116],[844,390,66],[1366,768,86]]){
  Object.assign(live.canvas,{clientWidth:w,clientHeight:h});
  live.resize();live.layout='match';live.hudInset=inset;
  live.draw(g);
  const expected=framing(g,w,h-inset,false,live.frame.C,'match');
  near(live.frame.y,inset+expected.y);
  near(live.frame.scale,expected.scale);
  live.layout='plan';
  live.draw(g);
  const full=framing(g,w,h,false,live.frame.C,'plan');
  near(live.frame.y,full.y);
  near(live.frame.scale,full.scale);
 }
 filmView(movie,run,'auto');
 movie.draw(g);
 const {x,y,scale}=movie.frame;
 movie.hudInset=60;movie.draw(g);
 assert.deepEqual([movie.frame.x,movie.frame.y,movie.frame.scale],[x,y,scale]);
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

test('contact shadows follow the bow while the match clock and skate tracks stay frozen',t=>{
 const {build}=stageFixture(t),stage=new Stage(build());
 t.after(()=>stage.dispose());
 stage.layout='match';
 let center;
 const shadows=[];
 stage.c.translate=(x,y)=>{center=[x,y]};
 stage.c.createRadialGradient=()=>{
  shadows.push(center);
  return {addColorStop(){}};
 };
 const paint=(g,tick)=>{
  shadows.length=0;
  g.ceremony=tick;stage.draw(g);
  return shadows.slice();
 };
 for(const key of ['KeyD','KeyF','KeyG']){
  const {game:g}=recordGame('SP');
  g.setMusicLimit(90);g.input(key,true);g.input(key,false);g.advance(200);
  const now=g.now,end=paint(g,0),{plan,clock}=stage.ice.current;
  assert.equal(end.length,3); // body, blade, toe pick
  const toe=plan.rows.at(-1).L[4]>=85?'L':'R';
  assert.ok(plan.rows.at(-1)[toe][4]>=85);
  assert.equal(paint(g,75).length,2); // the free toe has lifted
  assert.equal(stage.ice.current.point[toe],undefined);
  const bow=paint(g,120);
  assert.equal(bow.length,3);
  assert.ok(stage.ice.current.point[toe][4]<75);
  const i=toe==='L'?1:2;
  assert.ok(Math.hypot(bow[i][0]-end[i][0],bow[i][1]-end[i][1])>2);
  assert.deepEqual(paint(g,120),bow);
  assert.equal(stage.ice.current.plan,plan);
  assert.equal(stage.ice.current.clock,clock);
  assert.ok(plan.rows.at(-1)[toe][4]>=85);
  assert.equal(g.now,now);
 }
});

function shadowGradients(stage){
 let center,axes;
 const circles=[];
 stage.c.translate=(x,y)=>{center=[x,y]};
 stage.c.scale=(x,y)=>{axes=[x,0,0,y]};
 stage.c.transform=(a,b,d,e)=>{axes=[a,b,d,e]};
 stage.c.createRadialGradient=(_x,_y,start)=>{
  circles.push({center,axes,start});
  return {addColorStop(){}};
 };
 return circles;
}

test('arena shadows recover a round disc and fixed blade widths from every camera',t=>{
 const {build}=stageFixture(t),stage=new Stage(build()),circles=shadowGradients(stage);
 t.after(()=>stage.dispose());
 const practice=new Game(),ex=simulate([entry('push',5)],{format:'EX'}).play(0);
 stage.galaLights=false;
 let width;
 for(const layout of ['practice','badge','match','home','plan']){
  stage.layout=layout;
  for(const [yaw,pitch] of [[45,90],[-108,42],[-45,15],[0,5]]){
   stage.yaw=yaw;stage.pitch=pitch;
   circles.length=0;stage.draw(layout==='plan'?ex:practice);
   const [disc,...blades]=circles.filter(d=>d.start===.05);
   const depth=Math.sin(pitch*Math.PI/180);
   near(disc.axes[3]/disc.axes[0],depth);
   assert.ok(blades.length);
   const scale=stage.canvas.height/(stage.camera.top-stage.camera.bottom);
   for(const {axes:[a,b,d,e]} of blades){
    near(a*d+b*e/(depth*depth),0);
    const recovered=Math.hypot(d,e/depth)/scale;
    width??=recovered;
    near(recovered,width);
   }
  }
 }
});

test('gala shadows share the pool projection and follow the key during flight',t=>{
 const {build}=stageFixture(t),stage=new Stage(build(),{film:true});
 t.after(()=>stage.dispose());
 const run=simulate([entry('push',5),entry('A',2),entry('gap',4)],{format:'EX'});
 const {lift,landing}=run.rows[1],circles=shadowGradients(stage);
 for(const [yaw,pitch] of [[0,5],[48,15],[-108,45],[135,90]]){
  stage.yaw=yaw;stage.pitch=pitch;
  for(const tick of [0,(lift+landing)/2]){
   circles.length=0;stage.draw(run.play(tick));
   const {C}=stage.frame;
   const i=circles.findIndex(d=>d.start===.05);
   const pool=circles[i-2],cast=circles[i-1],disc=circles[i];
   near(pool.axes[3]/pool.axes[0],C.depth);
   near(disc.axes[3]/disc.axes[0],C.depth);
   const camera=stage.camera,scale=stage.canvas.height/(camera.top-camera.bottom);
   const light=stage.lights.key.value.clone().transformDirection(camera.matrixWorld);
   const height=stage.model.bones.Hips.matrixWorld.elements[13];
   const delta=light.multiplyScalar(-height/light.y).setY(0);
   const [dx,dy]=C.point(delta.z,0,-delta.x);
   near(cast.center[0]-disc.center[0],dx*scale);
   near(cast.center[1]-disc.center[1],dy*scale);
   const blades=circles.slice(i+1);
   if(tick){assert.equal(blades.length,0);continue}
   assert.ok(blades.length);
   for(const {axes:[a,b,d,e]} of blades){
    // Inverse projection must recover perpendicular length/width axes.
    near(a*d+b*e/(C.depth*C.depth),0);
   }
  }
 }
});

test('exhibition spotlights follow replay time across pauses, seeks and film export',t=>{
 const {build,get}=stageFixture(t),live=new Stage(build()),movie=new Stage(build(),{film:true});
 t.after(()=>{live.dispose();movie.dispose()});
 const rink=get('rink');
 rink.append=node=>{node.parentElement=rink};
 live.mount(rink);
 const items=[entry('push',4),entry('spiral',3),entry('gap',6)];
 const gala=simulate(items,{format:'EX'});
 const paint=(stage,g)=>{
  const washes=[];
  stage.c.createLinearGradient=(...line)=>{
   const stops=[];washes.push({line,stops});
   return {addColorStop:(at,color)=>stops.push([at,color])};
  };
  stage.draw(g);
  return washes;
 };
 filmView(live,gala,'auto');filmView(movie,gala,'auto');
 live.layout='match';
 const rig=({lights})=>[lights.key.value,...lights.colors.value].map(v=>v.toArray());
 const opening=gala.play(0),lights=paint(live,opening);
 const first=rig(live);
 assert.equal(live.lights.enabled.value,1);
 assert.ok(first.every(rgb=>rgb.some(channel=>channel>.45)));
 assert.deepEqual(paint(live,opening),lights);
 assert.notDeepEqual(paint(live,gala.play(gala.end)),lights);
 assert.notDeepEqual(rig(live),first);
 assert.deepEqual(paint(live,gala.play(0)),lights);
 assert.deepEqual(rig(live),first);
 assert.deepEqual(paint(movie,gala.play(0)),lights);
 assert.deepEqual(rig(movie),first);
 gala.accents=[0];
 const accented=paint(live,gala.play(0));
 assert.notDeepEqual(accented,lights);
 assert.deepEqual(paint(movie,gala.play(0)),accented);
 const regular=format=>paint(live,simulate(items,{format}).play(0));
 assert.deepEqual(regular('SP'),regular('FS'));
 const ordinary=regular('SP');
 assert.equal(live.lights.enabled.value,0);
 assert.equal(lights.length,ordinary.length+5);
 live.galaLights=false;
 assert.deepEqual(paint(live,gala.play(0)),ordinary);
 assert.equal(live.lights.enabled.value,0);
 assert.equal(movie.lights.enabled.value,1);
 assert.equal(live.canvas.copies,0);
 assert.equal(movie.canvas.copies,2);
});

test('four equal moving fills surround the skater while the key follows the feet',t=>{
 const {build}=stageFixture(t),stage=new Stage(build(),{film:true});
 t.after(()=>stage.dispose());
 const show=simulate([entry('push',4),entry('gap',10)],{format:'EX'});
 const beams=[],previous=[];
 let origin;
 stage.c.transform=(_a,_b,_c,_d,x,y)=>{origin={x,y}};
 stage.c.createLinearGradient=(a,b,c,d)=>{
  if(c>a&&b===d)beams.push({...origin,width:c-a});
  return {addColorStop(){}};
 };
 for(const tick of [0,420]){
  beams.length=0;
  stage.draw(show.play(tick));
  const {x,y}=stage.frame;
  assert.equal(beams.length,5);
  const [left,nearLeft,right,nearRight,key]=beams;
  assert.ok(left.x<x&&right.x>x&&left.y<y&&right.y<y);
  assert.ok(nearLeft.x<x&&nearRight.x>x);
  assert.ok([nearLeft,nearRight].every(b=>b.y>y&&b.y<stage.h));
  assert.equal(new Set(beams.slice(0,4).map(b=>b.width)).size,1);
  assert.equal(key.x,x);assert.equal(key.y,y);
  if(tick)for(const [i,b] of previous.entries())assert.notEqual(b.x,beams[i].x);
  else previous.push(...beams.slice(0,4));
 }
});

test('the same gala cue recovers the same targets and lights in rink space after orbit, zoom or resize',t=>{
 const {build}=stageFixture(t),stage=new Stage(build());
 t.after(()=>stage.dispose());
 stage.layout='plan';
 const g=simulate([entry('push',4),entry('gap',10)],{format:'EX'}).play(147);
 const pools=[],beams=[];
 let point,axes,shaft;
 stage.c.translate=(x,y)=>{point=[x,y]};
 stage.c.scale=(x,y)=>{axes=[x,y]};
 stage.c.transform=(a,b,m,n,x,y)=>{shaft={x,y,dx:-m,dy:-n}};
 stage.c.createLinearGradient=(a,b,c,d)=>{
  if(a<c&&b===d)beams.push(shaft);
  return {addColorStop(){}};
 };
 stage.c.createRadialGradient=(_x,_y,r0,_u,_v,r)=>{
  if(r0===0&&r===1&&pools.length<5)pools.push({point,axes});
  return {addColorStop(){}};
 };
 function paint(yaw,pitch,mag=1){
  stage.yaw=yaw;stage.pitch=pitch;stage.magnification=mag;
  pools.length=beams.length=0;
  stage.draw(g);
  assert.equal(pools.length,5);
  return beams.slice();
 }
 // Two orthogonal views recover all three coordinates of every shaft.
 const along=paint(0,15),across=paint(90,15),reference=stage.frame.C;
 assert.equal(along.length,5);assert.equal(across.length,5);
 let original;
 for(const [yaw,pitch,mag,w,h] of [[62,15,1,320,180],[-75,30,1.3,180,320],
   [170,45,1.8,400,240],[0,90,1,320,180]]){
  Object.assign(stage.canvas,{clientWidth:w,clientHeight:h});stage.resize();
  paint(yaw,pitch,mag);
  const {x,y,scale,C}=stage.frame;
  const rays=[stage.lights.key.value,...stage.lights.directions.value];
  const rig=rays.flatMap(ray=>ray.clone().transformDirection(stage.camera.matrixWorld).toArray());
  for(const {point:[px,py],axes:[r,b]} of pools){
   const u=(px-x)/scale,v=(py-y)/(scale*C.depth);
   near(b/r,C.depth);
   rig.push(u*C.c+v*C.s,v*C.c-u*C.s,r/scale);
  }
  original??=rig;
  rig.forEach((v,i)=>near(v,original[i]));
  assert.equal(beams.length,pitch===90?0:5);
  for(const [i,beam] of beams.entries()){
   const height=(-across[i].dx*reference.depth-along[i].dy)/reference.up;
   const [u,v]=C.point(along[i].dx,height,-across[i].dx);
   near(beam.dx,u);near(beam.dy,v);
   near(beam.x,pools[i].point[0]);near(beam.y,pools[i].point[1]);
  }
  if(beams.length){
   near(beams.at(-1).dx,rays[0].x);near(beams.at(-1).dy,-rays[0].y);
  }
 }
 // The follow spot stays centred but its direction changes during travel.
 const initial=stage.lights.key.value.clone();
 g.track.z+=5;
 paint(0,90);
 assert.ok(initial.distanceTo(stage.lights.key.value)>.01);
 near(pools.at(-1).point[0],stage.frame.x);
 near(pools.at(-1).point[1],stage.frame.y);
});

test('gala ice follows physical travel through flight, then restores its position on seek',t=>{
 const {build}=stageFixture(t),stage=new Stage(build(),{film:true});
 t.after(()=>stage.dispose());
 const run=simulate([entry('push',5),entry('A',2),entry('gap',4)],{format:'EX'});
 const {lift,landing}=run.rows[1];
 assert.ok(landing>lift+10);
 const paint=tick=>{
  const g=run.play(tick);
  assert.ok(g.air);
  let shift,projected=false;
  stage.c.rotate=angle=>{projected=angle===stage.frame.C.angle};
  stage.c.translate=(u,v)=>{
   if(projected&&!shift)shift=[u,v];
   projected=false;
  };
  stage.draw(g);
  assert.ok(shift);
  near(shift[0],-(100*g.track.z%6400));
  near(shift[1],100*g.track.x%6400);
  return shift;
 };
 const start=paint(lift+3);
 assert.notDeepEqual(paint(landing-3),start);
 assert.deepEqual(paint(lift+3),start);
});
