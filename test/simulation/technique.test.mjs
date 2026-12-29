import test from 'node:test';
import assert from 'node:assert/strict';
import {Game} from '../../client/game.mjs';
import {edgeCode} from '../../client/steps.mjs';
import {drills,demonstration} from '../../client/training.mjs';
import {spinGroups} from '../../client/spins.mjs';
import {motionRig} from '../support/rig.mjs';

// Independent of jumps.yml. The skater rotates counterclockwise.
// Column order is takeoff edge, assisting toe pick, landing edge.
const jumps={
 A:['LFO',null,'RBO'],T:['RBO','L','RBO'],S:['LBI',null,'RBO'],
 Lo:['RBO',null,'RBO'],F:['LBI','R','RBO'],Lz:['LBO','R','RBO'],Eu:['RBO',null,'LBI']
};

test('all jump commands use the intended skating edge, pick foot and landing edge',()=>{
 const rows=drills.filter(d=>d.code);
 assert.deepEqual(rows.map(d=>d.code).sort(),Object.keys(jumps).sort());
 for(const d of rows){
  const g=demonstration(d);
  while(!g.air&&g.now<g.demoEnd)g.advance(1);
  const [take,pick,land]=jumps[d.code],trick=g.air.trick;
  assert.equal(edgeCode(g),take,d.code);
  assert.equal(trick.pick?trick.foot==='L'?'R':'L':null,pick,d.code);
  assert.equal(g.air.jump.half,d.code==='A'?.5:0);
  g.advance(g.demoEnd);
  assert.equal(edgeCode(g),land,d.code);
 }
});

test('held shapes on both axes meet the height criteria for sit, camel, Biellmann and spiral',()=>{
 const {draw,at}=motionRig();
 for(const foot of ['L','R']){
  const free=foot==='L'?'R':'L';
  const h=(joint,side)=>at(joint+'.'+side).y;
  // A windmill is a continuous swing, not a stationary camel position.
  const shapes={sit:spinGroups.sit,camel:spinGroups.camel.filter(p=>p!=='illusion'),
   biellmann:['biellmann'],spiral:['camel','catch','side','Y','I','biellmann','charlotte']};
  for(const [kind,poses] of Object.entries(shapes))for(const pose of poses){
   const g=Object.assign(new Game(),{pose,foot,speed:80});
   if(kind!=='spiral')g.startSpin(foot==='L'?1:-1);
   g.advance(75);draw(g);
   const label=[kind,pose,foot].join(' ');
   if(kind==='sit')assert.ok(h('Shin',foot)>=h('Thigh',foot),label);
   if(kind==='camel'||kind==='spiral')assert.ok(h('Shin',free)>h('Thigh',free),label);
   if(kind==='spiral')assert.ok(h('Foot',free)>h('Thigh',free),label);
   if(pose==='biellmann')assert.ok(h('Foot',free)>at('Head').y,label);
  }
 }
});
