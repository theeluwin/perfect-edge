import test from 'node:test';
import assert from 'node:assert/strict';
import {Vector3} from 'three';
import {Game} from '../../client/game.mjs';
import {tricks,jumpsByCode} from '../../client/physics.mjs';
import {jump} from '../../client/generated/balance.mjs';
import {METRES} from '../../client/rig/model.mjs';
import {motionRig} from '../support/rig.mjs';
import {chord,roll,tap} from '../support/input.mjs';

// Track the same bit of steel over each interval. The lowest point of a
// rolling blade can change by several centimetres without the boot sliding.
function runner(rig,side){
 const boot=rig.bones['Foot.'+side];
 let previous,point,slip=0;
 return (row,distance,label)=>{
  const next=row[side];
  if(next&&point){
   const z=boot.localToWorld(point).z*METRES+distance;
   slip=Math.max(0,slip+previous-z);
   assert.ok(slip<.005,label+' runner reversed by '+slip+' m');
  }
  point=next&&boot.worldToLocal(new Vector3(next[0],0,next[1]-distance).divideScalar(METRES));
  previous=next?.[1];
 };
}

function checkEntry(rig,g,t){
 const {draw,at,contact}=rig;
 const label=t.code+' at '+g.speed;
 assert.equal(g.air?.trick,t,label);
 const lift=g.air.lift,blade=runner(rig,t.foot);
 let previous,anchor;
 for(;;g.advance(.25)){
  const state=draw(g),row=contact(g);
  // The character is drawn relative to a moving origin. Sample in
  // rink coordinates, including the distance travelled during loading.
  const z=at('Hips').z+g.distance*.1;
  if(previous!=null)assert.ok(z>=previous-.0001,label+' reversed at '+g.now);
  previous=z;
  if(g.speed<40)blade(row,g.distance*.1,label);
  assert.ok(at('Shin.L').distanceTo(at('Shin.R'))>.11,label+' crossed knees at '+g.now);
  if(state.kind==='pick'){
   const p=row[state.support];
   assert.equal(p[4],94,label);
   if(!anchor)anchor=p;
   assert.ok(Math.hypot(p[0]-anchor[0],p[1]-anchor[1])<.0001,label+' slid at '+g.now);
  }
  if(g.now>=lift)break;
 }
 assert.equal(!!anchor,t.pick,label);
}

test('all jump entries keep moving and only toe jumps plant the free pick',()=>{
 const rig=motionRig();
 for(const t of tricks)for(const speed of [jump.minimumSpeed,24,30,36,42,48,55,63,70,96,100]){
  const g=Object.assign(new Game('match'),{speed,foot:t.foot,edge:t.edge,back:t.back});
  g.act('Jump',5,t.seq);
  checkEntry(rig,g,t);
  if(speed>=40)continue;
  g.advance(g.air.jump.frames);
  const blade=runner(rig,t.exitFoot);
  for(let tick=0;tick<=10;tick+=.25){
   rig.draw(g);
   blade(rig.contact(g),g.distance*.1,t.code+' landing at '+speed);
   g.advance(.25);
  }
 }
});

test('linked jumps retain their forward travel from the previous landing pose',()=>{
 const rig=motionRig();
 for(const route of ['T T T','Lo Lo Lo','A A A','A Eu F','T Eu S']){
  const steps=route.split(' ').map(k=>jumpsByCode[k]),first=steps[0];
  for(const fixed of [true,false]){
   const g=Object.assign(new Game('practice'),{fixed,started:true,speed:fixed?jump.minimumSpeed:route==='T T T'?23:30,
    foot:first.foot,back:first.back,edge:first.edge});
   for(const [n,trick] of steps.entries()){
    if(n&&trick.code==='A'){
     chord(g,['ArrowDown','ShiftLeft','KeyD']);
     g.advance(18);
    }
    if(trick.code==='Lo'){
     tap(g,'ArrowRight');
     chord(g,['ArrowDown','ArrowRight','Space']);
    }else roll(g,{side:trick.seq==='214'?'ArrowLeft':'ArrowRight'});
    checkEntry(rig,g,trick);
    g.advance(Math.ceil(g.air.jump.frames)+15);
    assert.equal(g.last?.label,trick.code==='Eu'?'Eu':'1'+trick.code,route);
    assert.equal(g.last.combo,n);
   }
  }
 }
});
