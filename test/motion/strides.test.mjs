import test from 'node:test';
import assert from 'node:assert/strict';
import {Vector3} from 'three';
import {motionRig,samePose} from '../support/rig.mjs';
import {METRES} from '../../client/rig/model.mjs';
import {Game} from '../../client/game.mjs';

const rig=motionRig({snapshotHair:false});
const {draw,at,gap,contact,bones,snapshot}=rig;
const up=new Vector3(0,1,0);

// Follow the same material point on the steel for each interval. A new
// part of the rocker may touch down without the previous one sliding.
function measureSlip(){
 const previous={};
 return g=>{
  const path=g.track??{x:0,z:g.distance*.1,heading:0};
  const rink=p=>p.applyAxisAngle(up,path.heading).add(new Vector3(path.x,0,path.z));
  const row=contact();
  let peak=0;
  for(const side of ['L','R']){
   const blade=row[side],old=previous[side],boot=bones['Foot.'+side];
   if(!blade){delete previous[side];continue}
   const [x,z,,a]=blade,angle=a+path.heading;
   if(old){
    const delta=rink(boot.localToWorld(old.local).multiplyScalar(METRES)).sub(old.world);
    const half=old.angle+.5*Math.atan2(Math.sin(angle-old.angle),Math.cos(angle-old.angle));
    peak=Math.max(peak,Math.abs(delta.x*Math.cos(half)-delta.z*Math.sin(half)));
   }
   const p=new Vector3(x,0,z);
   const local=boot.worldToLocal(p.clone().divideScalar(METRES));
   previous[side]={angle,local,world:rink(p)};
  }
  return peak;
 };
}

test('standing pushes lengthen with travel and settle onto the new skate in either direction',()=>{
 for(const back of [false,true])for(const foot of ['L','R']){
  const g=Object.assign(new Game(),{speed:0,back,foot});
  const slip=measureSlip();
  let reach=0;
  for(let i=0;i<3;i++){
   draw(g);
   const before=snapshot(),old=g.foot;
   g.act(old==='L'?'RK':'LK');draw(g);
   samePose(before,snapshot(),'entry '+i);
   const duration=g.motion.duration;
   assert.equal(duration,18);
   for(let j=0;j<=duration;j++){
    if(j)g.advance(1);
    const state=draw(g);
    rig.onIce(state.support);
    if(j===duration/2){rig.onIce('L');rig.onIce('R')}
    assert.ok(slip(g)<.003,'sideways drift in push '+i+' @'+j);
    assert.ok(at('Shin.L').distanceTo(at('Shin.R'))>.11,'knees crossed');
   }
   const next=Math.abs(at('Foot.'+old).z);
   assert.ok(next>reach+.04,'stride failed to lengthen');
   reach=next;
  }
 }
});

test('a turn can interrupt slow skating without a discontinuity or a dependency on earlier draws',()=>{
 for(const back of [false,true])for(const speed of [0,14,25,36,45,58]){
  const g=Object.assign(new Game(),{speed,back});
  g.act('RK');g.advance(19);draw(g);
  const before=snapshot();
  g.act('Turn');draw(g);
  samePose(before,snapshot(),'turn '+speed);
  g.advance(9);
  const state=draw(g);
  rig.onIce(state.support);
  const middle=snapshot();
  const seek=Object.assign(new Game(),{speed,back});
  seek.act('RK');seek.advance(19);seek.act('Turn');seek.advance(9);
  draw(seek);samePose(middle,snapshot(),'seek '+speed);
 }
});

function bend(id){
 const knee=at('Shin.'+id);
 return knee.clone().sub(at('Thigh.'+id)).angleTo(at('Foot.'+id).sub(knee))*180/Math.PI;
}

test('alternating pushes extend while loaded and track the blade from rest to full speed',()=>{
 for(const back of [false,true])for(const foot of ['L','R'])for(const edge of ['Inside','Outside']){
  const g=Object.assign(new Game(),{speed:0,back,foot,edge});
  const slip=measureSlip();
  draw(g);slip(g);
  for(let i=0;i<9;i++){
   const old=g.foot,next=old==='L'?'R':'L',d=g.distance,v=g.speed;
   const label=[back?'backward':'forward',foot,edge,i].join(' ');
   g.act(next+'K',(next==='L')===(edge==='Inside')?6:4);
   assert.equal(g.motion.duration,18);
   let loaded;
   for(let j=1;j<=18;j++){
    g.advance(1);
    const state=draw(g);
    rig.onIce(state.support,1e-6,label);
    assert.ok(slip(g)<.0015,label+' | sideways skid at '+j);
    if(j===6)loaded=bend(old);
    if(j===10){
     rig.onIce(old,1e-6,label);
     assert.ok(bend(old)<loaded-6,label+' | no extension before release');
    }
   }
   // The 18-tick speed ramp is symmetric, including a capped last push.
   const travel=(g.distance-d)*100;
   assert.ok(Math.abs(travel-9*(v+g.speed))<1e-6,label+' | travel');
   if(!i)assert.ok(Math.abs(at('Foot.'+old).z)*1000<travel,label+' | overlong first push');
   assert.ok(gap(old)>.01&&bend(old)>4&&bend(old)<13,label+' | free leg');
  }
  g.advance(48);draw(g);
  const free=g.foot==='L'?'R':'L';
  assert.ok(gap(free)>.01&&bend(free)>4&&bend(free)<13,'free leg folded on the glide');
 }
});

test('an immediate push after a three turn completes its extension without waiting for the step recovery',()=>{
 for(const back of [false,true])for(const foot of ['L','R']){
  const g=Object.assign(new Game(),{speed:63,foot,back});
  g.act('Turn');
  assert.equal(g.motion.stepKey,'three');
  g.advance(g.motion.duration);draw(g);
  const before=snapshot();
  g.act(foot==='L'?'RK':'LK');draw(g);
  samePose(before,snapshot(),'turn to push');
  g.advance(18);draw(g);
  rig.onIce(g.foot);
  assert.ok(gap(foot)>.01&&bend(foot)>4&&bend(foot)<13,'free leg on the first push');
 }
});

test('a low-speed Bauer or eagle settles onto both skates without snapping the knees at unlock',()=>{
 for(const speed of [0,15])for(const foot of ['L','R'])for(const back of [false,true])
 for(const edge of ['Inside','Outside'])for(const dir of [2,4,6,8]){
  const g=Object.assign(new Game(),{speed,foot,back,edge}),slip=measureSlip();
  g.act('AK',dir);
  assert.equal(g.shortage?.reason,'speed');
  assert.equal(g.pose,'neutral');
  const end=g.motion.duration;
  draw(g);slip(g);
  for(let tick=1;tick<=end+2;tick++){
   const left=bend('L'),right=bend('R');
   g.advance(1);draw(g);
   const label=[speed,foot,back,edge,dir,tick].join(' ');
   assert.ok(slip(g)<.0015,label+' | sideways skid');
   assert.ok(Math.max(Math.abs(bend('L')-left),Math.abs(bend('R')-right))<8,label);
   rig.onIce(foot,1e-6,label);
   if(tick>=end)rig.onIce(foot==='L'?'R':'L',1e-6,label);
  }
 }
});

test('a checked two-foot spin keeps both runners planted and can flow straight into a new edge',()=>{
 for(const dir of [5,2,8,4,6,1,3])for(const seq of ['236','214']){
  const g=Object.assign(new Game(),{speed:90});
  g.startPractice();g.act('AK',dir);g.advance(40);
  draw(g);
  const before=snapshot(),height=at('Hips').y,hand=at('Hand.L');
  const feet=['L','R'].map(side=>at('Foot.'+side));
  g.act('AK',5,seq);draw(g);
  samePose(before,snapshot(),'spin check onset');
  const label=dir+' '+seq;
  for(let i=1;i<=30;i++){
   g.advance(1);draw(g);
   assert.ok(contact().L&&contact().R,label);
   // Compare in the moving frame, including turned-out two-foot poses.
   for(const [j,side] of ['L','R'].entries())
    assert.ok(at('Foot.'+side).distanceTo(feet[j])<.00005,label+' | shifted skate');
   if(i===10){
    assert.ok(at('Hand.L').distanceTo(hand)>.05,label);
    if(dir===5)assert.ok(height-at('Hips').y>.05,label);
   }
  }
 }
 for(const foot of ['L','R'])for(const cut of [3,10,18,28]){
  const g=Object.assign(new Game(),{speed:100});
  g.startPractice();g.act('AK');g.advance(40);
  g.act('Fly',6,'236');g.advance(cut);draw(g);
  const before=snapshot(),slip=measureSlip();
  slip(g);g.act(foot+'K');draw(g);samePose(before,snapshot(),'spin retry');
  for(let i=0;i<10;i++){
   const knee=bend(foot);
   g.advance(1);draw(g);
   rig.onIce(foot);
   assert.ok(slip(g)<.0015);
   assert.ok(Math.abs(bend(foot)-knee)<8);
  }
 }
});
