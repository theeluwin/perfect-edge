import test from 'node:test';
import assert from 'node:assert/strict';
import {Game} from '../../client/game.mjs';
import {entry,simulate} from '../../client/plan.mjs';
import {liveShot,replayShot} from '../../client/shot.mjs';
import {framing} from '../../client/rink.mjs';
import {orbit} from '../../client/orbit.mjs';
import {sprayPlan} from '../../client/rig/spray.mjs';
import {LiveIce} from '../../client/live-ice.mjs';
import {Vector3} from 'three';
import {motionRig} from '../support/rig.mjs';

const up=new Vector3(0,1,0);
const {at,draw,bones,contact,onIce}=motionRig();
const screens=[[1366,640],[390,740],[740,340]];
const limits=[20,11,.096,.058];

test('on a sustained edge the hip follows the loaded blade and the free skate leaves no mark',()=>{
 for(const foot of ['L','R'])for(const back of [false,true]){
  const free=foot==='L'?'R':'L';
  for(const direction of [4,6]){
   const g=Object.assign(new Game(),{foot:free,back,speed:75});
   g.act(foot+'K',direction);
   g.advance(g.motion.duration);
   const side=direction===4?1:-1;
   for(let t=0;t<=240;t+=4,g.advance(4)){
    draw(g);onIce(foot);
    const marks=contact();
    assert.ok(!marks[free]);
    if(t<45)continue; // allow the push to settle
    const [x,,bank]=marks[foot],hip=at('Hips');
    const lean=Math.atan2(side*(back?-1:1)*(hip.x-x),hip.y);
    const roll=-side*Math.asin(bank);
    assert.ok(roll>11*Math.PI/180&&roll<16*Math.PI/180);
    assert.ok(Math.abs(lean-roll)<3*Math.PI/180);
   }
  }
  draw(Object.assign(new Game(),{foot,back,edge:'Flat',speed:100}));
  assert.ok(Math.abs(contact()[foot][2])<1e-6);
 }
});

test('one steady camera side through alternating steps leaves room for head and boots',()=>{
 const plan=simulate([entry('push',5),entry('steps',18),entry('gap',4)]);
 const {start,end}=plan.rows[1],g=plan.play();
 const rail=replayShot(plan),follow=liveShot();
 let prior=[rail(0),follow(g)];
 for(let i=1;i<=end;i++){
  g.advance(1);
  const views=[rail(i),follow(g)];
  for(let j=0;j<views.length;j++){
   const v=views[j];
   for(let k=0;k<4;k++)assert.ok(Math.abs(v[k]-prior[j][k])*60<=limits[k]+1e-6);
   if(i>start+180&&i<end-180){
    assert.ok(Math.abs(v[0])>=15&&Math.sign(v[0])===Math.sign(prior[j][0]));
    assert.ok(v[1]>25&&v[1]<45);
   }
  }
  prior=views;
  if(i<start)continue;
  draw(g);
  const centers=['Head','Foot.L','Foot.R'].map(k=>at(k).applyAxisAngle(up,g.track.heading));
  for(const [j,[yaw,pitch,zoom,lift]] of views.entries()){
   const camera=orbit(yaw,zoom,pitch);
   for(const [w,h] of screens){
    const frame=framing(g,w,h,false,camera,j?'match':'plan',lift);
    for(const [n,p] of centers.entries()){
     // Local spheres in centimetres enclose the head and each skate.
     const [u,v]=camera.point(p.z,p.y,-p.x);
     const x=frame.x+100*frame.scale*u,y=frame.y+100*frame.scale*v;
     assert.ok(Math.min(x,y,w-x,h-y)>(n===0?24:18)*frame.scale);
    }
   }
  }
 }
});

function surface(g,ice){
 draw(g);
 const root=bones.Root,angle=g.track?.heading??0;
 root.position.applyAxisAngle(up,angle);
 root.rotateY(angle);root.updateWorldMatrix(true,true);
 return ice.update(g,bones).plan;
}
test('one-foot runner marks retain the exact cusp without drawing across the change of foot',()=>{
 for(const d of [5,4,2,1]){
  const g=new Game(),ice=new LiveIce();
  g.act('Turn',d);
  for(let i=0;i<18;i++){
   surface(g,ice);g.advance(1);
  }
  const {cuts,rows}=surface(g,ice);
  assert.equal(rows[9].cusp,'L');
  assert.equal(cuts[0].line[9],rows[9].L);
  assert.ok(cuts[0].joins.slice(1).every(Boolean));
  assert.ok(!cuts[1].joins.some(Boolean));
 }
});

test('half-rate rendering preserves the separate toe-pick impact ticks',()=>{
 const g=new Game(),ice=new LiveIce();
 g.act('Turn',4,'','R');
 for(let i=0;i<22;i+=2){
  surface(g,ice);g.advance(2);
 }
 const {score,rows}=surface(g,ice);
 assert.deepEqual(score.events.map(e=>[e.type,e.frame,e.side]),[['pick',8,'L'],['pick',11,'R']]);
 assert.ok(rows.every(r=>!r.cusp));
});

test('toe-pick fragments survive history eviction and match a direct seek to their birth tick',()=>{
 const g=new Game(),ice=new LiveIce();
 for(let t=0;t<212;t+=2){
  if(t===204)g.act('Turn',4,'','R');
  surface(g,ice);g.advance(2);
 }
 const birth=surface(g,ice);
 const burst=birth.bursts.at(-1);
 assert.equal(birth.score.events.at(-1).type,'pick');
 assert.ok(burst.length>1&&burst.some(q=>q.delay>0));
 assert.deepEqual(surface(g,new LiveIce()).bursts.at(-1),burst);
 g.advance(8);
 const later=surface(g,ice);
 assert.ok(later.score.offset>0);
 const first=later.score.events[0];
 assert.equal(first.frame+later.score.offset,212);
 assert.equal(later.bursts[first.frame],burst);
});

test('sliding cuts match fresh blade geometry at all delivery rates and after seeks',()=>{
 const ice=new LiveIce();
 for(const stride of [1,2,4,12,13]){
  const g=new Game();
  for(let i=0;i<350;i+=stride){
   if(i%84<stride)g.act('Turn',4,'','R');
   const plan=surface(g,ice);
   if(i%17<stride||Math.abs(i-216)<=2*stride)assert.deepEqual(plan,sprayPlan(ice.samples));
   g.advance(stride);
  }
 }
});
