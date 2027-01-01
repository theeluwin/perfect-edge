import test from 'node:test';
import assert from 'node:assert/strict';
import {Vector3} from 'three';
import {Game,LINK,PRE} from '../../client/game.mjs';
import {tricks,jumpsByCode} from '../../client/physics.mjs';
import {jump} from '../../client/generated/balance.mjs';
import {METRES} from '../../client/rig/model.mjs';
import {motionRig} from '../support/rig.mjs';
import {chord,down,up,roll,tap} from '../support/input.mjs';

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

function enterLoop(g){
 down(g,'ArrowRight');down(g,'ArrowDown');up(g,'ArrowRight');
 tap(g,'Space');up(g,'ArrowDown');
}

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
    if(trick.code==='Lo')enterLoop(g);
    else roll(g,{side:trick.seq==='214'?'ArrowLeft':'ArrowRight'});
    checkEntry(rig,g,trick);
    g.advance(Math.ceil(g.air.jump.frames)+15);
    assert.equal(g.last?.label,trick.code==='Eu'?'Eu':'1'+trick.code,route);
    assert.equal(g.last.combo,n);
   }
  }
 }
});

test('a solo or linked loop draws the left skate forward once and closes directly into the axis',()=>{
 const {draw,at,onIce,gap}=motionRig(),vertical=new Vector3(0,1,0);
 for(const delay of [0,14,LINK]){
  const g=Object.assign(new Game('match'),{speed:96,goal:3});
  const seek=t=>g.advance(t-g.now);
  if(delay){
   roll(g);
   const axel=g.air;
   seek(axel.lift+axel.target.close);down(g,'KeyS');
   if(delay===14)enterLoop(g);
   seek(axel.lift+axel.target.open);up(g,'KeyS');
   seek(axel.lift+axel.jump.frames+delay);
   assert.equal(g.last.label,'3A');
  }else Object.assign(g,{foot:'R',edge:'Outside',back:true});
  if(delay!==14)enterLoop(g);
  assert.equal(g.air.trick.code,'Lo');
  const {lift}=g.air;
  assert.equal(lift,g.now+PRE);
  let previous;
  for(let i=-PRE;i<=11;i++){
   seek(lift+i);
   const {angle}=draw(g),hip=at('Thigh.L');
   // Remove the jump's height and rotation before measuring the leg swing.
   const relative=name=>at(name).sub(hip).applyAxisAngle(vertical,-angle);
   const knee=relative('Shin.L'),foot=relative('Foot.L'),right=relative('Foot.R');
   if(i<=0){
    onIce('R');
    assert.ok(gap('L')>.01);
    if(previous)assert.ok(foot.z>=previous.foot.z-.001);
   }else assert.ok(foot.z<=previous.foot.z+.001);
   if(i===0){
    assert.ok(foot.z>.09&&foot.z<.18);
    assert.ok(Math.abs(foot.x-right.x)<.08,'left boot is still flared out');
   }
   // The left heel has to clear the right boot as the ankles cross.
   if(i>=0)assert.ok(foot.z-right.z>.15,'fore-aft clearance at '+i);
   if(i>=6)assert.ok(foot.x<right.x,'air position should be crossed');
   if(previous){
    const limit=i<=0?.10:.04;
    assert.ok(knee.distanceTo(previous.knee)<limit,'knee displacement at '+i);
    assert.ok(foot.distanceTo(previous.foot)<limit,'boot displacement at '+i);
   }
   previous={knee,foot};
  }
 }
});

test('loop and Euler trace a backward right outside entry and check on the correct backward edge',()=>{
 const {draw,contact}=motionRig();
 for(const code of ['Lo','Eu']){
  const g=Object.assign(new Game('match'),{speed:75,foot:'R',edge:'Outside',back:true});
  if(code==='Lo')enterLoop(g);else roll(g,{side:'ArrowLeft'});
  const {lift,jump,trick}=g.air;
  assert.equal(trick.code,code);
  for(const [time,side] of [[lift,'R'],[lift+jump.frames,code==='Eu'?'L':'R']]){
   g.advance(time-g.now);
   assert.equal(draw(g).support,side);
   const row=contact(g);
   const [,,bank,yaw]=row[side];
   // Both edges lean to the skater's right: outside on R, inside on L.
   assert.ok(bank>.04&&Math.cos(yaw)<-.98);
   assert.equal(row[side==='L'?'R':'L'],undefined);
  }
 }
});

test('a buffered or late Euler keeps the free knee low until takeoff, before the Flip is entered',()=>{
 const {draw,at,gap,onIce}=motionRig();
 for(const delay of [14,LINK]){
  const g=Object.assign(new Game('match'),{speed:96,goal:3});
  const seek=t=>g.advance(t-g.now);
  roll(g);
  const axel=g.air;
  seek(axel.lift+axel.target.close);down(g,'KeyS');
  if(delay===14)roll(g,{side:'ArrowLeft'});
  seek(axel.lift+axel.target.open);up(g,'KeyS');
  seek(axel.lift+axel.jump.frames+delay);
  if(delay===LINK)roll(g,{side:'ArrowLeft'});
  const eu=g.air;
  assert.equal(g.last.label,'3A');
  assert.equal(eu.trick.code,'Eu');
  assert.equal(eu.lift,g.now+PRE);
  let previous;
  for(let i=0;i<=PRE;i++){
   seek(eu.lift-PRE+i);draw(g);
   onIce('R');
   assert.ok(gap('L')>.02,'free blade at '+i);
   // Measure the knee relative to its hip, excluding the rise of the skater.
   const knee=at('Shin.L').sub(at('Thigh.L'));
   if(previous){
    assert.ok(knee.distanceTo(previous)<.07,'knee sweep at '+i);
    assert.ok(knee.y-previous.y<.015,'knee rise at '+i);
   }
   previous=knee;
  }
  roll(g);seek(eu.lift+eu.jump.frames);draw(g);
  onIce('L');
  assert.equal(g.edge,'Inside');
  g.advance(14);
  assert.equal(g.air?.trick.code,'F');
 }
});
