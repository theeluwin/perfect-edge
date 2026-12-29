import test from 'node:test';
import assert from 'node:assert/strict';
import {steps} from '../client/generated/balance.mjs';
import {down,up,tap,roll} from './support/input.mjs';
import {recordGame,stream} from '../client/replay.mjs';
import {windowFor} from '../client/physics.mjs';
import {Color,Scene,Vector3} from 'three';
import {createCharacter} from '../client/rig/model.mjs';
import {gold} from '../client/rig/simple-palette.mjs';
import {assemble} from '../client/rig/assemble.mjs';
import {applyPose} from '../client/rig/poses.mjs';
import {sit} from '../client/seated.mjs';
import {toys,bench,giftsFor} from '../client/ceremony.mjs';
import {finishWeight} from '../client/finish.mjs';

const run=(limit,format='SP')=>{
 const take=recordGame(format);
 take.game.setMusicLimit(limit);
 return take;
};
const snapshot=g=>structuredClone({
 now:g.now,limit:g.limit,outro:g.outro,ended:g.ended,speed:g.speed,stamina:g.stamina,
 distance:g.distance,track:g.track,finishing:g.finishing,weight:finishWeight(g),
 log:g.log,score:g.score,falls:g.falls,position:[g.foot,g.edge,g.back,g.pose],
 arms:g.arms,grip:g.grip,spin:g.spin,spinExit:g.spinExit,twizzle:g.twizzle,
 air:g.air,held:g.held,motion:g.motion,queue:g.queue,pending:g.pending,autoRelease:g.autoRelease
});
function finish(take){
 const g=take.game;
 assert.equal(g.now,g.limit);
 assert.ok(g.outro&&!g.ended);
 assert.equal(g.remaining,0);
 const atCut=snapshot(g),events=take.snapshot().events;
 // Mashing every action or losing keyboard focus cannot promote any
 // pending chord or cancel an automatic check once the music stops.
 for(const code of ['KeyA','KeyS','KeyD','KeyF','KeyG','ArrowRight','Space','ShiftLeft'])tap(g,code);
 g.clearKeys();
 assert.deepEqual(take.snapshot().events,events);
 assert.deepEqual(snapshot(g),atCut);
 const samples=[atCut];
 for(let n=0;!g.ended&&n<350;n++){
  g.advance(1);
  if(n%11===0)samples.push(snapshot(g));
 }
 assert.ok(g.ended);
 assert.equal(g.now,g.finishing.end);
 assert.equal(g.speed,0);
 assert.equal(finishWeight(g),1);
 assert.equal(g.pose,'neutral');
 assert.deepEqual(g.arms,{L:'free',R:'free'});
 assert.ok(!g.air&&!g.spin&&!g.twizzle&&!g.motion&&!g.pending&&!g.grip);
 assert.equal(g.held.size,0);
 assert.equal(g.queue.length,0);
 const final=snapshot(g),record=JSON.parse(JSON.stringify(take.snapshot()));
 assert.ok(record.end>g.limit);
 assert.deepEqual(record.events,events);
 const saved=stream(record),play=saved.play();
 assert.equal(saved.end,g.now);
 // Playback in large chunks and direct jumps into each part of the
 // extended ending must give the same state as the live 60 Hz run.
 for(const sample of samples){
  play.advance(sample.now-play.now);
  assert.deepEqual(snapshot(play),sample);
  assert.deepEqual(snapshot(saved.play(sample.now)),sample);
 }
 play.advance(900);
 assert.deepEqual(snapshot(play),final);
 assert.deepEqual(snapshot(saved.play(record.end)),final);
 g.advance(500);
 assert.deepEqual(snapshot(g),final);
 assert.equal(record.rows.length,g.log.length);
 assert.equal(record.score,g.score);
}

test('music cuts during a locked Axel release only at an attainable check and discard the queued jump',()=>{
 for(const cut of [20,25,35,38,39,43]){
  const take=run(cut),g=take.game;
  roll(g);
  g.advance(g.air.lift+g.air.target.close);
  down(g,'KeyS');
  roll(g,{side:'ArrowLeft'});
  assert.equal(g.queue.length,1);
  const {jump,close,lift}=g.air;
  g.advance(cut-g.now);
  assert.equal(g.queue.length,0);
  const window=[2,3,4].map(n=>windowFor(jump,n,close)).find(w=>w&&w.maxOpen+lift>=cut);
  finish(take);
  assert.equal(g.log.length,1);
  assert.equal(g.last.close,close);
  assert.ok(g.last.open+lift>=cut);
  assert.ok(g.finishing.start>g.last.at);
  if(window){
   assert.ok(g.last.open>=window.minOpen&&g.last.open<=window.maxOpen);
   assert.equal(g.last.verdict,'클린');
  }else{
   assert.equal(g.last.open+lift,cut);
   assert.ok(g.last.fall);
  }
 }
});

test('the finish cannot invent a missing axis lock, redo a missed release or alter a manual release',()=>{
 for(const cut of [1,15,38,46]){
  const take=run(cut,'FS'),g=take.game;
  roll(g);
  if(cut>16){g.advance(16);down(g,'KeyS')}
  if(cut===38){g.advance(19);up(g,'KeyS')}
  g.advance(cut-g.now);
  finish(take);
  assert.equal(g.last.close,cut>16?2:null);
  assert.equal(g.last.open,cut===38?21:null);
  assert.equal(g.last.fall,cut===46);
  assert.ok(g.finishing.start>=g.last.at+(g.last.fall?60:32));
 }
});

test('a held spin finishes the current revolution, including reverse, flying and hopping variations',()=>{
 for(const side of ['ArrowRight','ArrowLeft'])for(const variant of ['normal','flying','hop']){
  const take=run(67),g=take.game;
  down(g,'ArrowRight');tap(g,'KeyA');up(g,'ArrowRight');
  g.advance(16);
  roll(g,{code:'KeyG',side,hold:variant==='flying'});
  if(variant==='flying'){tap(g,'Space');up(g,'KeyG');assert.ok(g.spin.flying)}
  g.advance(38);down(g,'KeyS');
  if(variant==='hop')tap(g,'Space');
  g.advance(g.limit-g.now);
  const atCut=Math.abs(g.spin.turns),hop=g.spin.hop;
  assert.equal(Math.sign(g.spin.turns),side==='ArrowRight'?1:-1);
  finish(take);
  assert.equal(g.log.length,1);
  assert.equal(g.log[0].kind,'spin');
  assert.ok(Math.abs(g.spinExit.turns)>=Math.ceil(atCut));
  if(hop!=null)assert.ok(g.spinExit.at>=hop+24);
  assert.ok(g.finishing.start>=g.spinExit.at+16);
 }
});

test('held twizzles stop on the first full turn at or after the music cut',()=>{
 for(const side of ['ArrowRight','ArrowLeft'])for(const limit of [5,30,31,32,54,58,89]){
  const take=run(limit),g=take.game;
  roll(g,{code:'ShiftLeft',side,hold:true});g.advance(4);
  const {start}=g.twizzle;
  const turns=Math.ceil((limit-start)/27);
  g.advance(limit-g.now);
  finish(take);
  assert.equal(g.log.length,1);
  assert.equal(g.log[0].label,'트위즐');
  assert.equal(g.log[0].at,start+27*turns);
  assert.equal(g.log[0].score,steps.twizzle.scorePerTurn*turns);
 }
});

test('a short music cut cancels an unfinished chord but lets a started stroke complete',()=>{
 for(const duration of [.2,3.2,4.2,7.7]){
  const take=run(duration),g=take.game;
  down(g,'KeyF');
  assert.equal(g.limit,Math.ceil(duration));
  g.advance(g.limit);
  assert.equal(g.motion?.kind,duration>4?'stroke':undefined);
  finish(take);
  assert.equal(g.foot,duration>4?'R':'L');
  assert.equal(g.finishing.start,duration>4?22:Math.ceil(duration));
 }
});

test('a held catch-foot spiral releases into a neutral stance before the finish',()=>{
 const take=run(45),g=take.game;
 down(g,'ArrowRight');tap(g,'KeyA');up(g,'ArrowRight');
 g.advance(20);down(g,'KeyS');assert.equal(g.pose,'catch');
 g.advance(25);
 finish(take);
 assert.ok(g.finishing.start>=g.limit+15);
});

test('gifts stay out of the replay and film, and each score reveal renders without invalid coordinates',t=>{
 const prior=globalThis.devicePixelRatio;
 globalThis.devicePixelRatio=2;
 t.after(()=>{if(prior==null)delete globalThis.devicePixelRatio;else globalThis.devicePixelRatio=prior});
 let draws=0,depth=0,faces=0,composites=0;
 const ctx=new Proxy({},{
  get(_,fn){return (...args)=>{
    if(fn==='drawImage'){assert.equal(args.shift(),stage.layer);composites++}
    if(fn==='save')depth++;
    if(fn==='restore')depth--;
    if(fn==='fill')draws++;
    assert.ok(depth>=0);
    assert.ok(args.every(x=>typeof x==='boolean'||Number.isFinite(x)),String(fn));
  }},
  set(_,prop,value){assert.notEqual(value,undefined,String(prop));return true}
 });
 const model=assemble(createCharacter()),scene=new Scene();
 scene.add(model.root);
 const renderer={render(current,camera){
  assert.equal(scene,current);
  assert.deepEqual(scene.children,[model.root]);
  assert.ok(camera.isOrthographicCamera&&camera.projectionMatrix.elements.every(Number.isFinite));
  assert.ok(Number.isFinite(stage.center.value));
  for(const name of ['Eye.L','Eye.R','Foot.L','Foot.R']){
   const v=model.bones[name].getWorldPosition(new Vector3()).project(camera);
   assert.ok(Math.abs(v.x)<1&&Math.abs(v.y)<1);
  }
  faces++;
 }};
 const stage={renderer,model,scene,layer:{},center:{value:0},frame:{x:540,y:350,scale:1.4,C:{depth:.48}},w:1080,h:700,c:ctx};
 toys(stage,{},'behind');toys({...stage,film:true},{ceremony:130},'front');
 assert.equal(draws,0);
 for(let ceremony=0;ceremony<220;ceremony+=8){
  for(const layer of ['behind','front'])toys(stage,{ceremony},layer);
 }
 assert.ok(draws>100);
 for(const width of [440,1280])for(const age of [0,840,1040,2400,3900]){
  const before=draws;
  const canvas={clientWidth:width,clientHeight:820,getContext:()=>ctx};
  bench(canvas,age,false,stage);
  assert.ok(draws>before+30);assert.equal(canvas.width,width*2);
  assert.equal(depth,0);
 }
 assert.equal(faces,10);assert.equal(composites,faces);
 const still={clientWidth:1080,clientHeight:800,getContext:()=>ctx};
 bench(still,0,true,stage);
 bench(still,670,true);
 assert.equal(faces,11);
 still.clientWidth=800;
 bench(still,1610,true);
 assert.equal(faces,12);assert.equal(composites,faces);
 // On the live screen the original renderer is a sibling of the sofa.
 // Only a resize or a new performance needs to repaint the upholstery.
 const layered={...still,nextElementSibling:stage.layer};
 bench(layered,0,false,stage);
 const first=draws;
 for(const age of [150,900,2800])bench(layered,age,false,stage);
 assert.equal(draws,first);
 assert.equal(faces,16);assert.equal(composites,12);
 layered.clientWidth-=50;
 bench(layered,3000,false,stage);
 assert.ok(draws>first);
});

test('the hair ties, left trouser hem and right bracelet share gold on the ice and on the bench',()=>{
 const model=assemble(createCharacter()),{parts,names}=model,swatch=new Color(),metal=new Color(gold);
 function goldBones(name){
  const {color,skinIndex,skinWeight}=parts.find(p=>p.name===name).geometry.attributes;
  const bones=new Set();
  for(let i=0;i<color.count;i++){
   if(swatch.fromBufferAttribute(color,i).getHex()!==metal.getHex())continue;
   for(let j=i*4;j<i*4+4;j++)if(skinWeight.array[j])bones.add(names[skinIndex.array[j]]);
  }
  return [...bones].sort();
 }
 assert.deepEqual(goldBones('Shirt'),['Forearm.R']);
 assert.deepEqual(goldBones('Trousers'),['Shin.L']);
 assert.deepEqual(goldBones('Skates'),[]);
 assert.deepEqual(goldBones('Twintails'),['Head']);
 const shirt=parts.find(p=>p.name==='Shirt'),{color,position}=shirt.geometry.attributes;
 const band=[];
 for(let i=0;i<color.count;i++){
  swatch.fromBufferAttribute(color,i);
  // Remove the bracelet's baked lighting to include the rim and underside.
  if(swatch.r>0&&swatch.multiplyScalar(metal.r/swatch.r).getHex()===metal.getHex())band.push(i);
 }
 const joint=key=>model.bones[key+'.R'].getWorldPosition(new Vector3());
 for(const pose of ['salute','jump','camel',0,1.5,3]){
  if(typeof pose==='string')applyPose(model.bones,pose);
  else sit(model,pose);
  model.root.updateWorldMatrix(true,true);
  const hand=joint('Hand'),axis=joint('Forearm').sub(hand).normalize();
  // The strip stays clear of the palm and has no projecting ornament.
  let outer=0;
  for(const i of band){
   const p=shirt.applyBoneTransform(i,new Vector3().fromBufferAttribute(position,i)).sub(hand);
   const along=p.dot(axis);
   assert.ok(along>22&&along<36);
   outer=Math.max(outer,p.addScaledVector(axis,-along).length());
  }
  assert.ok(outer>18&&outer<19);
 }
});

test('a simple sofa has flush armrests and a pair of feet above one shared shadow',()=>{
 const panels=[],ovals=[];
 const ctx=new Proxy({
  roundRect:(x,y,w,h)=>panels.push({x:x+w/2,top:y,bottom:y+h}),
  ellipse:(x,y)=>ovals.push({x,y})
 },{get:(target,key)=>target[key]??(()=>{})});
 bench({clientWidth:1080,clientHeight:700,getContext:()=>ctx},0,true,null,{stoppedAt:1});
 for(const side of [-1,1]){
  const sidePanels=panels.filter(p=>Math.sign(p.x)===side);
  const arm=sidePanels.find(p=>p.top<0&&p.bottom>65);
  const foot=sidePanels.find(p=>p.top>arm.bottom);
  assert.ok(ovals.some(o=>o.x===0&&Math.abs(o.y-foot.bottom)<6));
  assert.equal(sidePanels.length,2);
  const rail=panels.find(p=>!p.x&&p.top<arm.bottom&&p.bottom>foot.top);
  assert.ok(rail&&arm.bottom<foot.top);
  assert.ok(Math.abs(foot.x)<Math.abs(arm.x));

 }
});

test('score reveal keeps a fixed seat and planted boot through the blink, wave and rest',()=>{
 const model=createCharacter({rigOnly:true}),b=model.bones;
 const blink=[0,0];model.parts.push({morphTargetInfluences:blink});
 const at=name=>b[name].getWorldPosition(new Vector3());
 const previous={};
 let planted,seat;
 for(let frame=0;frame<=300;frame++){
  sit(model,frame/60);
  planted??=at('Foot.R');seat??=at('Hips');
  assert.ok(at('Hips').distanceTo(seat)<1e-6);
  assert.ok(at('Foot.R').distanceTo(planted)<1e-6);
  for(const side of ['L','R']){
   const hip=at('Thigh.'+side),knee=at('Shin.'+side),ankle=at('Foot.'+side);
   assert.ok(Math.abs(hip.y-knee.y)<6&&knee.z-hip.z>232);
   assert.ok(knee.y-ankle.y>290);
  }
  for(const [name,joint] of Object.entries(b)){
   if(previous[name])assert.ok(joint.quaternion.angleTo(previous[name])<.115,name);
   (previous[name]??=joint.quaternion.clone()).copy(joint.quaternion);
  }
  if(frame===56)assert.deepEqual(blink,[1,1]);
  if(frame===140){
   assert.deepEqual(blink,[0,0]);
   assert.ok(at('Middle3.L').y>at('Head').y);
  }
  if(frame===300)for(const side of ['L','R']){
    const tip=at('Middle3.'+side);
    assert.ok(tip.y>654&&tip.y<680);
  }
 }
});

test('ending a competition mid-element checks the active movement and reproduces the finish on seek',()=>{
 for(const element of ['axel','spin','twizzle']){
  const take=recordGame('FS'),g=take.game;
  if(element==='axel'){
   roll(g);g.advance(g.air.lift+g.air.target.close);down(g,'KeyS');g.advance(6);
   assert.ok(g.air.close!=null&&g.air.open==null);
  }else if(element==='spin'){
   down(g,'ArrowRight');tap(g,'KeyA');up(g,'ArrowRight');g.advance(16);
   roll(g,{code:'KeyG'});g.advance(42);assert.ok(g.spin);
  }else{
   roll(g,{code:'ShiftLeft',hold:true});g.advance(20);assert.ok(g.twizzle);
  }
  const cut=g.now;
  take.stopEarly();g.advance(600);
  assert.ok(g.ended&&g.finishing&&g.finishing.start>cut,element);
  assert.equal(g.log.length,1,element);
  assert.equal(g.stoppedAt,cut);
  const plan=stream(JSON.parse(JSON.stringify(take.snapshot())));
  const fromBefore=plan.play(cut-1);
  assert.ok(!fromBefore.outro);
  fromBefore.advance(600);
  assert.deepEqual(snapshot(fromBefore),snapshot(g));
  assert.deepEqual(snapshot(plan.play(plan.end)),snapshot(g));
 }
});

test('each completed competition gets its own stable tiger and varied gifts even at zero points',()=>{
 const zero={score:0,falls:9};
 const first=giftsFor(zero,()=>0),another=giftsFor({score:190},()=>.99999);
 assert.equal(giftsFor(zero,()=>assert.fail('redrew gifts')),first);
 assert.equal(first.throws.length,10);
 assert.equal(another.throws.length,12);
 assert.notDeepEqual(first.bench,another.bench);
 assert.equal(giftsFor({stoppedAt:0}),null);
 for(const {throws,bench} of [first,another]){
  const types=new Set(throws.map(t=>t.kind));
  assert.ok(types.size>=6);
  assert.equal(new Set(bench).size,4);
  assert.ok(bench.every(t=>types.has(t)));
  assert.equal(bench[0],'tiger');
  const tiger=throws.find(t=>t.kind==='tiger');
  assert.ok(tiger.z>0&&Math.abs(tiger.x)<75);
  assert.ok(throws.every(t=>t.start+t.flight+20<220));
 }
});
