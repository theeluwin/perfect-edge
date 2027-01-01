import test from 'node:test';
import assert from 'node:assert/strict';
import {Vector3} from 'three';
import {Game} from '../../client/game.mjs';
import {edgeView,edgeCodes} from '../../client/steps.mjs';
import {sections} from '../../client/generated/elements.mjs';
import {entry,simulate} from '../../client/plan.mjs';
import {coachRecord,stream} from '../../client/replay.mjs';
import {motionRig,samePose} from '../support/rig.mjs';

const joints=['Head','Hand.L','Hand.R','Shin.L','Shin.R','Foot.L','Foot.R'];
const {draw,at,gap,onIce,contact,rotation,snapshot}=motionRig({joints});
const up=new Vector3(0,1,0),other=id=>id==='L'?'R':'L';
const local=(state,id)=>at('Foot.'+id).applyAxisAngle(up,-state.angle);
const load=code=>Object.assign(new Game(),edgeView(code));
const kneeFlex=id=>{
 const knee=at('Shin.'+id),shin=at('Foot.'+id).sub(knee),thigh=knee.sub(at('Thigh.'+id));
 return shin.angleTo(thigh)*180/Math.PI;
};

function enter(g,key){
 const spec=sections['Steps'][key];
 g.act('Turn',spec.entry,'',spec.switchFoot?other(g.foot):null);
 assert.equal(g.motion?.stepKey,key);
 return g.motion;
}

test('single-blade pivots: correct runner end, edge change and independent free-leg swing on all eight entries',()=>{
 for(const code of edgeCodes)for(const key of ['three','bracket','rocker','counter']){
  const g=load(code),foot=g.foot,free=other(foot),m=enter(g,key),label=key+' '+code;
  const reverse=key==='bracket'||key==='counter',switchEdge=key==='three'||key==='bracket';
  const entryRoll=(foot==='L'?1:-1)*(m.fromEdge==='Inside'?1:-1);
  let rotation=0,prior=draw(g).angle;
  for(let t=1;t<=m.duration;t++){
   g.advance(1);
   const s=draw(g),blade=contact()[foot];
   assert.equal(s.support,foot,label);
   assert.ok(blade&&gap(free)>.012,label+' single-blade contact');
   rotation+=Math.atan2(Math.sin(s.angle-prior),Math.cos(s.angle-prior));prior=s.angle;
   if(t===m.duration/2){
    assert.ok(m.fromBack?blade[4]<0:blade[4]>0,label+' heel or forward rocker');
    assert.ok(switchEdge?Math.abs(blade[2])<.01:blade[2]*entryRoll>.12,label+' bank');
   }
   if(t===m.duration){
    assert.ok(blade[2]*entryRoll*(switchEdge?-1:1)>.15,label+' exit edge');
    const {x,z}=local(s,free),reach=z*(m.fromBack?-1:1);
    if(key==='rocker')assert.ok(reach>.48,label);
    if(key==='counter')assert.ok(reach<-.28,label);
    if(key==='bracket')assert.ok(Math.abs(x)>.35,label);
    if(key==='three')assert.ok(Math.abs(x)<.30&&z<-.42,label);
   }
  }
  const expected=entryRoll*(m.fromBack?1:-1)*(reverse?-1:1);
  assert.ok(Math.abs(rotation-expected*Math.PI)<1e-6,label+' yaw');
 }
});

test('both sole profiles touch at weight transfer, with different C/S, chassé, roll and toe geometry',()=>{
 for(const code of edgeCodes)for(const key of ['mohawk','choctaw','chasse','crossRoll','toeStep']){
  const g=load(code),m=enter(g,key),pivot=m.duration/2;
  for(let t=0;t<=m.duration;t++){
   const s=draw(g),blade=contact(),support=t<pivot?m.fromFoot:m.toFoot;
   const label=key+' '+code+' '+t;
   assert.ok(blade[support]&&s.support===support,label);
   if(key==='toeStep'&&t>=8&&t<=14)assert.equal(blade[support][4],94,label);
   if(t===pivot){
    assert.ok(blade.L&&blade.R,label+' both blades');
    const {x,z}=local(s,m.toFoot).sub(local(s,m.fromFoot));
    const dot=Math.cos(blade.L[3]-blade.R[3]);
    switch(key){
     case 'mohawk':assert.ok(dot<-.96&&Math.abs(z)<.06,label);break;
     case 'choctaw':assert.ok(dot<-.88&&Math.abs(z)>.16,label);break;
     case 'chasse':assert.ok(dot>.99&&Math.abs(x)<.14&&Math.abs(z)<.02,label);break;
     case 'crossRoll':assert.ok(x*(m.fromFoot==='L'?1:-1)>.10&&z*(m.fromBack?-1:1)>.28,label);break;
     case 'toeStep':assert.ok(blade.L[4]===94&&blade.R[4]===94,label);break;
    }
   }
   if(t===m.duration&&key==='chasse')assert.ok(gap(m.fromFoot)>.14,label);
   g.advance(1);
  }
 }
});

test('curve directions bank opposite ways and a travelling twizzle rolls on one runner',()=>{
 for(const foot of ['L','R'])for(const sign of [1,-1]){
  const g=Object.assign(new Game(),{foot});
  g.act(foot+'K',sign>0?6:4,sign>0?'236':'214');
  g.advance(g.motion.duration);draw(g);
  assert.ok(contact()[foot][2]*sign>.25);
  g.startTwizzle(sign);
  const rolls=[];
  for(let t=0;t<81;t++){
   const s=draw(g);
   assert.ok(s.support===foot&&gap(other(foot))>.01);
   if(t>=45)rolls.push(contact()[foot][2]);
   g.advance(1);
  }
  assert.ok(Math.min(...rolls)<-.10&&Math.max(...rolls)>.10);
 }
});

test('step exits open into a pointed, softly extended free leg without dragging the pick',()=>{
 const steps=['three','bracket','rocker','counter','mohawk','choctaw','crossRoll','chasse','toeStep','curve','reverseCurve'];
 for(const speed of [15,80])for(const code of edgeCodes)for(const key of steps){
  const g=load(code),label=key+' '+code+' at '+speed;
  g.speed=speed;
  if(key==='curve')g.act(g.foot+'K',6,'236');
  else if(key==='reverseCurve')g.act(g.foot+'K',4,'214');
  else enter(g,key);
  const {toFoot,duration}=g.motion,free=other(toFoot);
  const lift=key==='chasse'||key==='toeStep';
  g.advance(duration);
  for(let i=0;i<=47;i++,g.advance(1)){
   const {support}=draw(g);
   assert.equal(support,toFoot,label);
   onIce(toFoot,1e-6,label);
   assert.ok(gap(free)>.005,label+' | toe drag at '+i);
   const flex=kneeFlex(free);
   if(lift&&i===0)assert.ok(flex>75,label+' | missing lifted knee');
   if(i===(lift?16:0)){
    assert.ok(flex>3&&flex<16,label+' | bent or locked knee '+flex);
    const shin=at('Foot.'+free).sub(at('Shin.'+free));
    const toe=new Vector3(0,0,1).applyQuaternion(rotation('Foot.'+free));
    assert.ok(shin.angleTo(toe)<Math.PI*.47,label+' | flexed ankle');
   }
   if(!lift||i>=16)assert.ok(flex<39,label+' | knee folded on the exit at '+i);
  }
 }
});

test('an immediate curve carries the free leg around the support after a forward swing',()=>{
 for(const code of edgeCodes)for(const dir of [4,6]){
  const g=load(code),free=other(g.foot);
  const m=enter(g,g.back?'counter':'rocker');
  g.advance(m.duration);
  g.act(g.foot+'K',dir,dir===6?'236':'214');
  const duration=g.motion.duration;
  for(let i=0;i<=duration;i++,g.advance(1)){
   draw(g);onIce(g.foot);
   assert.ok(gap(free)>.01,code+' | pick dragging at '+i);
   assert.ok(kneeFlex(free)<24,code+' | knee collapse at '+i);
  }
 }
});

test('a linked step passage retains contact, musical follow-through and exact replay seeks',()=>{
 const steps=['rocker','crossRoll','crossRoll','toeStep','chasse','bracket','counter',
  'mohawk','choctaw','reverseCurve','twizzle','three'].map((k,i)=>({k,glide:i%3*4}));
 const program=simulate([{...entry('steps'),steps}]),stored=stream(coachRecord(program,'Footwork'));
 const frames=[],g=program.play();
 let head,wrists,velocity;
 for(let t=0;t<program.end;t++){
  const state=draw(g),q=rotation('Head'),hands=[at('Hand.L'),at('Hand.R')];
  onIce(state.support,.0025,'contact '+t);
  if(t%11===0)frames.push([t,snapshot()]);
  if(head){
   assert.ok(q.angleTo(head)<20*Math.PI/180,'head '+t);
   const v=hands.map((p,i)=>p.clone().sub(wrists[i]));
   if(velocity)for(let i=0;i<2;i++)assert.ok(v[i].distanceTo(velocity[i])<.08,'wrist '+t);
   velocity=v;
  }
  head=q;wrists=hands;g.advance(1);
 }
 for(const [t,expected] of frames.reverse()){
  draw(stored.play(t));samePose(expected,snapshot(),'seek '+t);
 }
});

test('a catch releases through one continuous elbow arc before a chassé',()=>{
 const g=Object.assign(new Game(),{pose:'catch'});
 g.advance(45);enter(g,'chasse');
 let hand;
 for(let t=0;t<48;t++){
  draw(g);
  const next=at('Hand.R');
  if(hand)assert.ok(hand.distanceTo(next)<.12,'wrist '+t);
  hand=next;g.advance(1);
 }
});
