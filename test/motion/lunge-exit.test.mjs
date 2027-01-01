import test from 'node:test';
import assert from 'node:assert/strict';
import {Game} from '../../client/game.mjs';
import {motionRig} from '../support/rig.mjs';

test('a new edge during lunge recovery transfers weight without snapping the trailing knee',()=>{
 const {draw,at,rotation,gap,onIce}=motionRig();
 for(const [direction,side] of [[1,'L'],[3,'R']]){
  const g=new Game('plan');
  g.speed=100;
  g.act('AK',direction);
  g.advance(194);
  assert.equal(g.pose,'lunge'+side);
  g.act('AK');
  g.advance(13);
  g.act(side+'K',4);
  assert.equal(g.motion.kind,'set');
  const knee=side==='L'?'Shin.R':'Shin.L';
  draw(g);
  const duration=g.motion.duration;
  for(let i=0;i<duration;i++){
   const start=at(knee),angle=rotation(knee);
   g.advance(1);
   draw(g);
   assert.ok(start.distanceTo(at(knee))<.08);
   assert.ok(angle.angleTo(rotation(knee))<Math.PI/12);
   assert.ok(Math.abs(Math.min(gap('L'),gap('R')))<1e-6);
  }
  onIce(side);
 }
});

test('a forward rocker gathers the free leg before it reaches back into a lunge',()=>{
 const {draw,bones,onIce,contact}=motionRig({snapshotHair:false});
 for(const [foot,dir] of [['L',1],['R',3]])for(const edge of ['Inside','Outside']){
  const g=Object.assign(new Game('plan'),{speed:100,foot,edge});
  const free=foot==='L'?'R':'L',knee=bones['Shin.'+free];
  g.act('Turn',2);
  assert.equal(g.motion.stepKey,'rocker');
  g.advance(g.motion.duration+4);
  g.act('AK',dir);
  assert.equal(g.motion.duration,12);
  const quarter=g.motion.duration*4;
  draw(g);
  let last=knee.quaternion.clone();
  for(let i=1;i<=quarter;i++){
   g.advance(.25);draw(g);
   const label=[foot,edge,i/4].join(' ');
   if(i<quarter)onIce(foot,1e-6,label);
   if(i<=quarter-4)assert.ok(!contact()[free],label+' | premature touch');
   if(i%4===0){
    assert.ok(last.angleTo(knee.quaternion)<26*Math.PI/180,label+' | abrupt knee bend');
    last.copy(knee.quaternion);
   }
  }
  assert.ok(contact().L&&contact().R);
 }
});
