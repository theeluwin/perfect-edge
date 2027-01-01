import test from 'node:test';
import assert from 'node:assert/strict';
import {Game,CHORD,PRE} from '../../client/game.mjs';
import {backflip} from '../../client/backflip.mjs';
import {entry,simulate} from '../../client/plan.mjs';
import {drills,monitor,demonstration} from '../../client/training.mjs';
import {down,up,tap,roll} from '../support/input.mjs';
import {sections} from '../../client/generated/elements.mjs';

function vertical(g,path,spacing=3){
 for(const arrow of path){
  tap(g,arrow==='↑'?'ArrowUp':'ArrowDown');
  g.advance(spacing);
 }
}

test('a backflip requires both reversals and a timely Jump',()=>{
 const drill=drills.find(x=>x.goal==='backflip');
 assert.equal(drill.cmd,'↓↑↓↑+Jump');
 for(const [path,spacing,delay,success] of [
   ['↑',2,0,false],['↓↑',3,0,false],['↑↓↑',3,0,false],['↓↑↓',2,0,false],
   ['↓↑↓↑',20,0,false],['↓↑↓↑',1,21,false],['↓↑↓↑',18,1,false],
   ['↓↑↓↑',18,0,true],['↓↑↓↑',1,20,true],['↓↑↓↑',16,0,true],
   ['↓↑↓↑',0,0,true],['↓↑↓↑',3,2,true],['↓↑↓↑',10,4,true]
  ]){
   const g=Object.assign(new Game(),{back:true,fixed:true,speed:backflip.minimumSpeed});
   vertical(g,path,spacing);g.advance(delay);tap(g,'Space');
   assert.equal(g.air?.trick.code==='BF',success,path+' '+spacing+' '+delay);
   if(success)assert.deepEqual(g.events.slice(-5).map(e=>e.key),[...backflip.motion,'Jump']);
 }
 const g=Object.assign(new Game(),{started:true,back:true});
 vertical(g,backflip.motion);tap(g,'KeyD');
 assert.equal(g.edge,'Inside');assert.equal(g.air,null);
 const queued=Object.assign(new Game(),{back:true,speed:80});
 tap(queued,'KeyF');vertical(queued,backflip.motion,1);tap(queued,'Space');
 assert.equal(queued.air,null);queued.advance(14);
 assert.equal(queued.air?.trick.code,'BF');
});

test('release during a stroke still ends a buffered twizzle after its first revolution',()=>{
 for(const side of ['ArrowLeft','ArrowRight']){
  const g=new Game();tap(g,'KeyF');g.advance(1);
  roll(g,{code:'ShiftLeft',side});
  assert.equal(g.twizzle,null);
  g.advance(17);assert.equal(g.twizzle.finish,true);
  g.advance(28);assert.equal(g.twizzle,null);assert.equal(g.lastAction.verdict,'Valid');
  assert.match(g.lastAction.tip,/^1 rev/);
 }
});

test('a prepared flying spin accepts either button order and the two-skate chord',()=>{
 for(const pose of ['camel','low'])for(const jumpFirst of [true,false])for(const ak of [['KeyG'],['KeyD','KeyF']]){
  const g=Object.assign(new Game(),{pose});
  const keys=jumpFirst?['Space',...ak]:[...ak,'Space'];
  roll(g,{code:keys[0],hold:true});
  g.advance(CHORD-1);
  for(const code of keys.slice(1))down(g,code);
  for(const code of keys)up(g,code);
  assert.equal(g.air,null);
  assert.ok(g.spin?.flying);assert.equal(g.pose,pose);
 }
 const normal=new Game();
 roll(normal,{hold:true});assert.equal(normal.air?.lift,PRE);
});

test('all published commands achieve their goals on live resources',()=>{
 for(const d of drills){
  for(const speed of [48,75,100]){
   const g=demonstration(d,2,{speed,fixed:false}),watcher=monitor(d,g);
   while(g.now<g.demoEnd){g.advance(1);watcher.update(g)}
   assert.equal(watcher.track.count,1,d.name+' '+speed);
   assert.equal(g.falls,0,d.name);
  }
 }
});

test('neutral entry is not a combination and the new spin sequences follow the advertised routes',()=>{
 for(const name of ['Camel','Sit Spin','Pancake','Catch-Foot Camel','Donut']){
  const d=drills.find(row=>row.name===name),g=demonstration(d);
  g.advance(g.demoEnd);
  assert.doesNotMatch(g.lastAction.label,/Combination/,name);
 }
 for(const [k,spec] of Object.entries(sections['Spins'])){
  if(!spec.actions.some(a=>a.target))continue;
  const d=drills.find(d=>d.name===spec.name);assert.ok(d);
  const run=simulate([entry(k)],{speed:90});
  assert.equal(run.rows[0].cmd.join(' › '),d.cmd);
  const g=run.play();const observed=monitor(d,g);
  for(let i=0;i<run.end;i++){g.advance(1);observed.update(g)}
  assert.equal(observed.track.count,1,d.name);
  assert.match(g.lastAction.label,/Combination/);
 }
});
