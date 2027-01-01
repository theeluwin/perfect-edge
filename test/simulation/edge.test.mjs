import test from 'node:test';
import {isolateLocale} from '../support/locale.mjs';
import assert from 'node:assert/strict';
import {tap} from '../support/input.mjs';
import {Game,position} from '../../client/game.mjs';
import {edgeCue,edgeSignal} from '../../client/stroking.mjs';
import {setLocale,positionText} from '../../client/i18n.mjs';

test.beforeEach(isolateLocale);

const signal=g=>edgeSignal(edgeCue(g));

test('one-foot strokes default to outside in either direction, including queued alternation',()=>{
 for(const back of [true,false]){
  for(const foot of ['L','R'])for(let d=1;d<=9;d++){
   const g=new Game();g.back=back;g.act(foot+'K',d);g.advance(18);
   const inside=(foot==='L'?[3,6,9]:[1,4,7]).includes(d);
   assert.equal(g.edge,inside?'Inside':'Outside');
   assert.equal(signal(g),inside?'IN':'OUT');
  }
  const g=new Game();g.back=back;
  tap(g,'KeyF');tap(g,'KeyD');tap(g,'KeyF');
  for(let i=1;i<=54;i++){
   g.advance(1);assert.equal(signal(g),'OUT');
  }
  assert.equal(g.foot,'R');
 }
});

test('the cue crosses flat at mid-roll and vanishes on two feet',()=>{
 for(const foot of ['L','R']){
  const g=new Game();g.foot=foot;
  g.act(foot+'K',foot==='L'?6:4);
  assert.equal(signal(g),'OUT');g.advance(5);
  assert.equal(signal(g),'');
  assert.equal(g.edge,'Inside');
  for(const locale of ['en','ko','ja']){
   setLocale(locale);
   const label=positionText(position(edgeCue(g)),false,true);
   assert.ok(label);
   assert.doesNotMatch(label,/flat|플랫|フラット|平刃|undefined/i);
  }
  g.advance(5);assert.equal(signal(g),'IN');
  g.act(foot+'K');g.advance(5);assert.equal(signal(g),'');
  g.advance(5);assert.equal(signal(g),'OUT');
  g.act('AK');g.advance(12);assert.equal(g.foot,null);assert.equal(signal(g),'');
 }
});
