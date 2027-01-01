import test from 'node:test';
import assert from 'node:assert/strict';
import {Game} from '../../client/game.mjs';
import {entry,simulate} from '../../client/plan.mjs';
import {motionRig} from '../support/rig.mjs';
import {armClearance} from '../support/clearance.mjs';

const {draw,at,bones}=motionRig({snapshotHair:false});
const clearance=armClearance(bones);
const other=s=>s==='L'?'R':'L';
function arm(side){
 const a=at('UpperArm.'+side),b=at('Forearm.'+side),c=at('Hand.'+side);
 const bend=c.clone().sub(b).angleTo(b.sub(a))*180/Math.PI;
 return {bend,reach:c.sub(a)};
}
function phraseGame(phrase,foot,manual=false){
 const choreo={start:0,duration:180,index:0,phrase};
 if(manual)Object.assign(choreo,{manual,route:[{phrase,end:1}]});
 return Object.assign(new Game('plan'),{speed:76,foot,choreo});
}

test('a side bend keeps the lower arm open and the upper one curved in both controls and directed phrases',()=>{
 for(const foot of ['L','R'])for(const phrase of ['lean','side','moon'])for(const manual of [false,true]){
  if(phrase==='lean'&&manual)continue;
  const g=phrase==='lean'?Object.assign(new Game(),{foot,pose:'lean'}):phraseGame(phrase,foot,manual);
  for(g.now=86;g.now<=112;g.now+=2){
   draw(g);
   const low=arm(foot),high=arm(other(foot)),label=foot+' '+phrase+' '+g.now;
   assert.ok(low.bend>3&&low.bend<12,label+' | soft extension');
   assert.ok(low.reach.x*(foot==='L'?1:-1)>.24,label+' | hand folded under the ribs');
   assert.ok(high.bend>17&&high.bend<50&&high.reach.y>.22,label+' | raised elbow arc');
   assert.ok(clearance().gap>0,label+' | arm clearance');
  }
 }
});

test('a wing sustains two long arms and late gestures finish opening before release',()=>{
 for(const foot of ['L','R'])for(const phrase of ['wing','bloom','salute']){
  const g=phraseGame(phrase,foot);
  let longest=0,run=0;
  for(g.now=30;g.now<166;g.now++){
   draw(g);
   const lead=arm(other(foot)),follow=arm(foot);
   if(phrase==='bloom'&&g.now===72)assert.ok(lead.bend>55&&follow.bend>55);
   const extended=a=>a.bend>3&&a.bend<11;
   run=extended(lead)&&(phrase==='salute'||extended(follow))?run+1:0;
   longest=Math.max(longest,run);
   assert.ok(clearance().gap>0);
  }
  assert.ok(longest>=(phrase==='wing'?44:16),foot+' '+phrase+' extension ticks '+longest);
 }
});

test('directed and natural arms cross a deep change of torso angle without a wrist reversal',()=>{
 for(const [first,last] of [['fall','bow'],['bow','fall'],['dive','sky'],['sky','dive']]){
  const plan=simulate([first,last].map(phrase=>({...entry('gap',3),phrase})));
  const boundary=plan.rows[1].start;
  for(const foot of ['L','R'])for(const edge of ['Inside','Outside']){
   const g=Object.assign(plan.play(boundary-30),{foot,edge});
   const prior={};
   for(let i=-30;i<=30;i++,g.advance(1)){
    draw(g);
    for(const side of ['L','R']){
     const p=at('Hand.'+side),prev=prior[side];
     const delta=prev&&p.clone().sub(prev.p);
     const label=[first,last,foot,edge,side,i].join(' ');
     if(delta)assert.ok(delta.length()<.06,label+' | wrist displacement');
     if(prev?.delta)assert.ok(delta.distanceTo(prev.delta)<.01,label+' | wrist reversal');
     prior[side]={p,delta};
    }
   }
  }
 }
});

test('choosing either arm to draw the crescent keeps the forearm clear of the tilted head',()=>{
 for(const foot of ['L','R'])for(const lead of ['L','R']){
  const g=phraseGame('side',foot);
  Object.assign(g.choreo,{lead,gesture:'crescent'});
  for(g.now=0;g.now<=180;g.now+=2){
   draw(g);
   assert.ok(clearance().gap>.025,foot+' '+lead+' | elbow clearance at '+g.now);
   if(g.now===108)assert.ok(arm(lead).reach.y>arm(other(lead)).reach.y+.2);
  }
 }
});
