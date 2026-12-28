import test from 'node:test';
import assert from 'node:assert/strict';
import {Game} from '../client/game.mjs';
import {entry,phrases,simulate} from '../client/plan.mjs';
import {stream,coachRecord,recordGame} from '../client/replay.mjs';
import {gazes,gestures,samplePassage} from '../client/phrases.mjs';
import {motionRig,samePose} from './support/rig.mjs';

const {draw,at,gap,rotation,snapshot}=motionRig();

test('the free blade clears the ice throughout a low extension and a back-to-front swing',()=>{
 for(const foot of ['L','R'])for(const edge of ['인','아웃'])for(const [phrase,duration] of [['extend',138],['attitude',320]]){
  const free=foot==='L'?'R':'L';
  const g=Object.assign(new Game('plan'),{foot,edge,speed:83,choreo:{start:0,duration,phrase}});
  let previous,velocity,low=Infinity;
  for(let t=0;t<=duration;t++){
   g.now=t;draw(g);
   assert.ok(Math.abs(gap(foot))<1e-6);
   assert.ok(gap(free)>.027);
   const p=at('Foot.'+free);
   low=Math.min(low,at('Hips').y);
   if(previous){
    const delta=p.clone().sub(previous);
    assert.ok(delta.length()<.05);
    if(velocity)assert.ok(delta.distanceTo(velocity)<.006);
    velocity=delta;
   }
   previous=p;
  }
  assert.ok(low<.48);
 }
});

test('every added phrase has a distinct silhouette and survives replay and scrubbing',()=>{
 const poses=new Set();
 for(const phrase of Object.keys(phrases)){
  const plan=simulate([{...entry('gap',3),phrase},entry('push',2)]);
  const snap=g=>{
   draw(g);
   return ['Foot.R','Head','Hand.L','Hand.R'].flatMap(key=>at(key).toArray().map(v=>+v.toFixed(4)));
  };
  const live=plan.play();live.advance(90);
  const result=snap(live),saved=stream(coachRecord(plan,'Line')).play(90);
  assert.equal(saved.choreo.phrase,phrase);
  assert.deepEqual(snap(saved),result);
  poses.add(result.join(','));
 }
 assert.ok(poses.size>=25);
 assert.equal(poses.size,Object.keys(phrases).length);
});

test('alternating strokes move through a knee bend on the ice and draw a different path in reverse',()=>{
 const tracks=[];
 for(const back of [false,true]){
  const g=new Game();g.back=back;
  const ankles=[];
  for(let i=0;i<8;i++){
   const old=g.foot,now=old==='R'?'L':'R';
   draw(g);const position=at('Foot.'+old),head=at('Head');
   g.act(now+'K');draw(g);
   assert.ok(position.distanceTo(at('Foot.'+old))<1e-6);
   for(let j=1;j<=18;j++){
    g.advance(1);const pose=draw(g);
    assert.ok(Math.abs(gap(pose.support))<1e-6);
    if(j===9){
     assert.ok(Math.abs(gap(old))<.0025&&Math.abs(gap(now))<.0025);
     if(i)assert.ok(head.y>at('Head').y+.02);
    }
   }
   ankles.push(at('Foot.'+old));
  }
  tracks.push(ankles);
 }
 for(let i=0;i<tracks[0].length;i++)assert.ok(Math.abs(tracks[0][i].z)-Math.abs(tracks[1][i].z)>.2);
});

test('the choreographic sequence lowers into hydroblading without a forward kick',()=>{
 const plan=simulate([entry('connect',7),entry('choreo',11),entry('connect',3)]);
 const row=plan.rows[1],g=plan.play(row.start);
 while(g.pose!=='lowback'&&g.now<row.end)g.advance(1);
 assert.equal(g.pose,'lowback');
 const free=g.foot==='L'?'R':'L';
 for(let i=0;i<=36;i++){
  draw(g);
  assert.ok(Math.abs(gap(g.foot))<1e-6);
  assert.ok(gap(free)>.02);
  assert.ok(at('Foot.'+free).z<-.30);
  g.advance(1);
 }
 assert.equal(g.pose,'hydro');
 assert.ok(at('Head').y<.7);
});

test('a late hydroblading command retracts only the part of the free leg swing already played',()=>{
 for(const foot of ['L','R'])for(const delay of [21,29,39,50]){
  const g=new Game();g.foot=foot;
  const free=foot==='L'?'R':'L';
  g.body(1);g.advance(delay-1);
  draw(g);
  const before=at('Foot.'+free);
  g.advance(1);draw(g);
  let prev=at('Foot.'+free);
  const incoming=prev.clone().sub(before);
  g.body(7);
  for(let t=0;t<=48;t++){
   draw(g);
   const p=at('Foot.'+free);
   assert.ok(p.distanceTo(prev)<(t?.1:1e-6));
   if(t===1)assert.ok(p.clone().sub(prev).distanceTo(incoming)<.06,'brake before reversing');
   assert.ok(gap(free)>.02);
   prev=p;
   g.advance(1);
  }
 }
});

const readBody=g=>{
 const state=draw(g);
 const samples=['Head','Foot.L','Foot.R','Hand.L','Hand.R'].map(at);
 return {state,samples};
};
const freeLine=(phrase,direct={})=>({...entry('gap',2.1),phrase,...direct});

test('a directed passage joins on both sides of each marker without resetting the skater or travel',()=>{
 for(const join of ['soft','snap','separate',undefined]){
  const items=[freeLine('moon',{join,gesture:'wings',lead:'R',gaze:'lead'}),
   freeLine('passe',{join,gesture:'unfurl',accent:'early',gaze:'low'}),
   freeLine('sky',{ending:'hold',gesture:'diagonal',lead:'L',gaze:'high'})];
  const run=simulate(items),live=run.play(),record=stream(coachRecord(run,'Test'));
  const plain=simulate(items.map(x=>entry('gap',x.n)));
  assert.deepEqual(run.items,record.items);
  assert.equal(run.score,plain.score);
  assert.equal(run.stamina,plain.stamina);
  assert.equal(run.speed,plain.speed);
  let last;
  for(let frame=0;frame<=run.end;frame++){
   if(frame)live.advance(1);
   const {samples}=readBody(live);
   if(last){
    const d=Math.max(...samples.map((v,i)=>v.distanceTo(last[i])));
    assert.ok(d<.17,'sudden change '+join+' at '+frame+' ('+d+'m)');
   }
   if(frame%21===0)assert.deepEqual(readBody(record.play(frame)).samples,samples);
   assert.ok(Math.abs(gap(live.foot))<1e-5);
   last=samples;
  }
  assert.deepEqual(live.track,run.play(run.end-8).track);
  assert.deepEqual(readBody(record.play(run.end-8)).samples,last);
  assert.notDeepEqual(readBody(plain.play(plain.end)).samples,last);
 }
});

test('only recognized movement controls survive saving and remapping',()=>{
 const src=freeLine('current',{accent:'wrong',gaze:'sweep',lead:'L',gesture:'__proto__',ending:'auto'});
 assert.deepEqual(simulate([src]).items[0],freeLine('current',{gaze:'sweep',lead:'L'}));
});

test('held Pose adds a moving gaze and arms without changing the authored gesture',()=>{
 const g=new Game('match');
 g.input('KeyA',true);g.advance(35);
 for(const phrase of Object.keys(phrases)){
  g.choreo.route[0].phrase=phrase;
  const [line]=samplePassage(g);
  assert.equal(g.stateName,phrases[phrase]);
  assert.ok(Object.hasOwn(gestures,line.gesture)&&Object.hasOwn(gazes,line.gaze),phrase);
  assert.ok(line.upper>line.weight,phrase);
 }
 g.choreo={index:0,start:0,duration:180,phrase:'arabesque'};
 const [authored]=samplePassage(g);
 assert.equal(authored.gesture,undefined);
 assert.equal(authored.gaze,undefined);
});

test('held Pose flows into a low extension and releases clear of the ice even when seeking',()=>{
 const take=recordGame('SP'),g=take.game,frames=new Map();
 g.input('KeyA',true);
 draw(g);
 const hand=at('Hand.R'),head=rotation('Head');
 let previous;
 for(let t=1;t<=300;t++){
  g.advance(1);
  if(t===255){
   draw(g);
   const before=snapshot();
   g.input('KeyA',false);
   draw(g);
   samePose(before,snapshot(),'release');
  }
  const {samples}=readBody(g);
  if(t===30){
   assert.ok(hand.distanceTo(at('Hand.R'))>.35);
   assert.ok(head.angleTo(rotation('Head'))>.2);
  }
  if(t===255)assert.ok(at('Hips').y<.5);
  if(previous)assert.ok(samples.every((v,i)=>v.distanceTo(previous[i])<.09),'frame '+t);
  assert.ok(Math.abs(gap('L'))<1e-6&&gap('R')>.02,'blade clearance at '+t);
  previous=samples;
  if([30,103,195,255,269,296].includes(t))frames.set(t,snapshot());
 }
 const replay=stream(take.snapshot());
 for(const [t,pose] of [...frames].reverse()){
  draw(replay.play(t));
  samePose(pose,snapshot(),'seek to '+t);
 }
});

test('on two feet the knees move through each accent without lifting either blade',()=>{
 const g=Object.assign(new Game('practice'),{foot:null,edge:'플랫'});
 const heights=[];
 g.input('KeyA',true);
 for(let t=0;t<190;t++){
  g.advance(1);draw(g);
  heights.push(at('Hips').y);
  assert.ok(Math.abs(gap('L'))<1e-6&&Math.abs(gap('R'))<1e-6);
 }
 assert.ok(Math.max(...heights)-Math.min(...heights)>.05);
});

test('repeated holds and interrupted releases give identical poses through replay checkpoints',()=>{
 const take=recordGame('SP'),g=take.game,frames=new Map();
 for(const length of [61,212,109,286,70,203]){
  g.input('KeyA',true);
  for(let t=0;t<length;t++){
   g.advance(1);
   if(t%33===0){draw(g);frames.set(g.now,snapshot())}
  }
  draw(g);const held=snapshot();
  g.input('KeyA',false);
  draw(g);samePose(held,snapshot(),'cut '+g.now);
  g.advance(7);draw(g);frames.set(g.now,snapshot());
 }
 const replay=stream(take.snapshot());
 for(const [tick,pose] of [...frames].reverse()){
  draw(replay.play(tick));
  samePose(pose,snapshot(),'cut or re-entry at '+tick);
 }
});

test('a checked push keeps contact and carries the hands into the next command',()=>{
 for(const command of ['KeyA','KeyD','KeyG','KeyK',null]){
  const dips=[];
  for(const [speed,stamina] of [[4,95],[52,1]]){
   const g=Object.assign(new Game('match'),{speed,stamina});
   const normal=Object.assign(new Game('match'),{speed,stamina});
   g.startSpin();
   let prev;
   for(let t=0;t<=38;t++){
    if(command&&t===2)g.input(command,true);
    const {samples}=readBody(g);
    if(prev)assert.ok(samples.every((v,i)=>v.distanceTo(prev[i])<.10),command+' tick '+t);
    assert.ok(Math.min(Math.abs(gap('L')),Math.abs(gap('R')))<1e-5);
    if(t===15)dips.push([at('Head').y,at('Hand.L').y+at('Hand.R').y]);
    if(!command&&[0,30,38].includes(t)){
     const pose=snapshot();
     draw(normal);samePose(pose,snapshot(),'release '+t);
    }
    prev=samples;g.advance(1);normal.advance(1);
   }
  }
  if(!command)assert.ok(dips[1][1]<dips[0][1]-.18);
 }
});
