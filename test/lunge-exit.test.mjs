import test from 'node:test';
import assert from 'node:assert/strict';
import {Game} from '../client/game.mjs';
import {motionRig} from './support/rig.mjs';

test('a new edge during lunge recovery transfers weight without snapping the trailing knee',()=>{
 const {draw,at,rotation,gap}=motionRig();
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
  assert.ok(Math.abs(gap(side))<1e-6);
 }
});
