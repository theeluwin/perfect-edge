import test from 'node:test';
import assert from 'node:assert/strict';
import {entry,simulate} from '../client/plan.mjs';
import {motionRig} from './support/rig.mjs';

test('the free leg folds below the skater on pancake entry and an aborted spin',()=>{
 const {draw,at,gap}=motionRig({snapshotHair:false});
 const cases=[
  ['spiral',100,100,''],['spiral',15,100,'속도 부족'],
  ['Lz',100,100,''],...['S','Lo','F','Lz'].map(k=>[k,100,10,'체력 부족'])
 ];
 for(const [key,speed,stamina,issue] of cases){
  const run=simulate([entry(key),entry('pancake'),entry('glide',1)],{speed,stamina});
  const row=run.rows[1],g=run.play(row.start);
  assert.equal(row.issue,issue);
  const toe=g.foot==='L'?'Toe.R':'Toe.L';
  draw(g);
  let previous=at(toe);
  const ceiling=previous.y+.05;
  for(let i=0;i<120;i++){
   g.advance(.25);
   draw(g);
   const current=at(toe),label=key+' → pancake, tick '+g.now;
   assert.ok(current.distanceTo(previous)<.06,label+' toe jumped');
   assert.ok(current.y<ceiling,label+' leg lifted behind the back');
   assert.ok(Math.abs(gap(g.foot))<1e-6,label+' lost contact');
   previous=current;
  }
 }
});
