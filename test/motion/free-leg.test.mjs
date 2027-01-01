import test from 'node:test';
import assert from 'node:assert/strict';
import {Game} from '../../client/game.mjs';
import {motionRig} from '../support/rig.mjs';

const {draw,at,gap,onIce}=motionRig({snapshotHair:false});

test('a fast backward stroke returns the extended leg smoothly past the skating hip',()=>{
 for(const foot of ['L','R'])for(const edge of ['Inside','Outside']){
  const next=foot==='L'?'R':'L';
  const g=Object.assign(new Game(),{foot,edge,speed:100,back:true});
  g.act(next+'K',(next==='L')===(edge==='Inside')?6:4);
  g.advance(g.motion.duration);
  let previous,velocity;
  for(let i=0;i<=44;i++,g.advance(1)){
   draw(g);onIce(next);
   const ankle=at('Foot.'+foot),label=foot+' '+edge+' at '+i;
   assert.ok(gap(foot)>.01,label+' | dragging toe');
   assert.ok(Math.abs(ankle.x-at('Foot.'+next).x)<.54,label+' | wide swing');
   if(previous){
    const delta=ankle.clone().sub(previous);
    if(velocity)assert.ok(delta.distanceTo(velocity)<.012,label+' | abrupt ankle reversal');
    velocity=delta;
   }
   previous=ankle;
  }
 }
});
