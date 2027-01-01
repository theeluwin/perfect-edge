import test from 'node:test';
import assert from 'node:assert/strict';
import {sections} from '../../client/generated/elements.mjs';
import {entry,simulate} from '../../client/plan.mjs';
import {motionRig,samePose} from '../support/rig.mjs';

test('a new glide replaces the previous step exit even after the transfer clears',()=>{
 const joints=['Foot.L','Foot.R','Shin.L','Shin.R','Head','Hand.L','Hand.R'];
 const {bones,draw,at,rotation,snapshot}=motionRig({joints});
 for(const key of Object.keys(sections['Steps'])){
  const program=simulate([entry(key),entry('glide'),entry('glide',1)],{speed:100});
  const g=program.play();
  g.advance(program.rows[1].start);
  assert.equal(g.motion?.kind,'set',key);
  g.advance(g.motion.duration-1);
  draw(g);
  const before=joints.map(name=>[at(name),rotation(name),bones[name].quaternion.clone()]);
  g.advance(1);
  assert.ok(!g.motion,key);
  draw(g);
  for(const [i,name] of joints.entries()){
   const [pos,dir,local]=before[i],label=key+' → glide '+name;
   assert.ok(pos.distanceTo(at(name))<.08,label+' position');
   assert.ok(dir.angleTo(rotation(name))<Math.PI/12,label+' angle');
   assert.ok(local.angleTo(bones[name].quaternion)<Math.PI/12,label+' joint angle');
  }
  const expected=snapshot();
  draw(program.play(g.now));
  samePose(expected,snapshot(),key+' seek');
 }
});
