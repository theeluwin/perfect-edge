import assert from 'node:assert/strict';
import {keys,dirs} from '../../client/game.mjs';
import {TICKS} from '../../client/time.mjs';

// Feed the same physical edges to a bare engine, a persisted session or
// the actual task controller. Offsets are relative to the current attempt.
export function drive(target,game,{events,end},{chunk=Infinity,paint=()=>{}}={}){
 const start=game.now;
 function seek(at){
  const to=start+at;
  assert.ok(game.now<=to+1e-6,'out of order at '+at);
  while(!game.ended&&game.now<to-1e-6){
   const before=game.now;
   target.advance(Math.min(chunk,to-before));
   assert.ok(game.now>before,'clock stalled at '+before);
   paint();
  }
 }
 for(const [at,code,down] of events){
  if(at>end)break;
  assert.ok(Object.hasOwn(keys,code)||Object.hasOwn(dirs,code),code);
  seek(at);target.input(code,!!down);
 }
 seek(end);
 if(game.outro)finishSkate(target,game,chunk);
 paint();
}

export function finishSkate(target,game=target.game,chunk=Infinity){
 assert.ok(game.outro);
 const by=game.limit+10*TICKS;
 while(!game.ended){
  const before=game.now;
  target.advance(Math.min(by-before,chunk));
  assert.ok(game.now>before&&game.now<=by,'unsettled ending at '+before);
 }
 assert.equal(game.held.size,0);
}
