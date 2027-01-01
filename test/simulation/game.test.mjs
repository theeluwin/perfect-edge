import test from 'node:test';
import assert from 'node:assert/strict';
import {near} from '../support/assertions.mjs';
import {canonicalKeys} from '../../client/keymap.mjs';
import {recognize} from '../../client/command.mjs';
import {chord as inputChord} from '../support/input.mjs';
import {Game,position,LINK,LIMIT,LIMITS,PRE,GRACE,CHORD} from '../../client/game.mjs';
import {tricks,evaluate} from '../../client/physics.mjs';
import {entry,simulate,prepDir} from '../../client/plan.mjs';
import {FPS,TICKS,STEP,FrameClock,quantize,frameCount} from '../../client/time.mjs';

import {cue} from '../support/judging.mjs';

const stance=g=>[g.back,g.foot,g.edge];
const role={...canonicalKeys,u:canonicalKeys.Up,l:canonicalKeys.Left,d:canonicalKeys.Down,r:canonicalKeys.Right};
const press=(g,k)=>g.input(role[k],true);
const lift=(g,k)=>g.input(role[k],false);
const chord=(g,...keys)=>inputChord(g,keys.map(k=>role[k]));
const tap=(g,k)=>chord(g,k);
// A minus lifts a direction. The last direction remains held at action time.
function roll(g,path,action='Jump'){
  for(const token of path.split(' ')){
    if(token.startsWith('-'))lift(g,token.slice(1));else press(g,token);
    g.advance(STEP);
  }
  chord(g,...action.split('+'));
  for(const k of ['u','l','d','r'])lift(g,k);
}
const forward='d r -d',reverse='d l -d';
const paths={A:forward,T:forward,F:forward,S:reverse,Eu:reverse,Lo:'r d -r',Lz:'r d -r l -d'};
function aligned(t){
  const g=new Game();
  if(t.back){tap(g,'Turn');g.advance(20)}
  chord(g,prepDir(t)===4?'l':'r',t.foot+'K');g.advance(20);
  assert.equal(position(g),position(t));
  return g;
}
function land(g,turns=2,arm='Arm',raised=false){
  const a=g.air;
  assert.ok(a);
  if(turns>1){
    const c=cue(a.jump,turns);
    assert.ok(c);
    g.advance(a.lift+c.close-g.now);
    if(raised)press(g,'u');
    if(typeof raised==='string')press(g,raised);
    press(g,arm);
    if(typeof raised==='string')lift(g,raised);
    if(raised)lift(g,'u');
    const r=cue(a.jump,turns);
    g.advance(r.open-c.close);
    lift(g,arm);
  }
  g.advance(a.lift+a.jump.frames-g.now);
  assert.equal(g.air,null);
  assert.equal(g.last.verdict,'Clean');
  assert.equal(g.last.turns,turns);
  near(g.last.at,a.lift+a.jump.frames);
  return g.last;
}

test('all seven strict motions resolve by direction, foot and edge, independently of the pinned goal',()=>{
  for(const t of tricks){
    const g=aligned(t);
    g.pinned=tricks.find(q=>q!==t);g.goal=4;
    roll(g,paths[t.code]);
    assert.equal(g.air?.trick.code,t.code);
    assert.equal(g.air.assisted,false);
    const euler=t.code==='Eu',r=land(g,euler?1:2);
    assert.equal(r.label,euler?'Eu':'2'+t.code);
    assert.equal(r.score===0,euler);
    assert.deepEqual(stance(g),[true,euler?'L':'R',euler?'Inside':'Outside']);
  }
});
test('each dedicated diagonal enters and leaves in one change without extra cardinal inputs',()=>{
 for(const [key,direction,arrow] of [
  ['ArrowUpLeft',7,'↖'],['ArrowUpRight',9,'↗'],['ArrowDownLeft',1,'↙'],['ArrowDownRight',3,'↘']
 ]){
  const g=new Game();
  g.input(key,true);g.input(key,true);
  assert.equal(g.dir,direction);
  g.input(key,false);
  assert.equal(g.dir,5);
  assert.deepEqual(g.events.map(e=>e.key),[arrow]);
  assert.deepEqual(g.moves.map(m=>m.key),[String(direction)]);
 }
});
test('overlapping diagonals share axes and release only their own directions',()=>{
 const g=new Game();
 for(const [code,down,expected] of [
  ['ArrowDown',true,2],['ArrowDownRight',true,3],['ArrowDown',false,3],
  ['ArrowUpLeft',true,5],['ArrowUpLeft',false,3],['ArrowDownLeft',true,2],
  ['ArrowRight',true,2],['ArrowDownRight',false,2],['ArrowDownLeft',false,6]
 ]){
  g.input(code,down);assert.equal(g.dir,expected);
 }
 assert.deepEqual(g.events.map(e=>e.key),['↓','↘','↘','↓','→']);
 g.clearKeys();
 assert.equal(g.dir,5);
});
test('236 and 632 jumps accept a single diagonal key, even outside the assist window',()=>{
 for(const [jump,path,arrows] of [
  ['A',['ArrowDown','ArrowDownRight','ArrowRight'],'↓↘→'],
  ['Lo',['ArrowRight','ArrowDownRight','ArrowDown'],'→↘↓'],
  ['Lo',['ArrowRight','ArrowDown','ArrowDownRight'],'→↓↘']
 ])for(const gap of [STEP,GRACE+STEP]){
  const g=aligned(tricks.find(t=>t.code===jump));
  for(const [i,key] of path.entries()){
   g.input(key,true);
   if(i<path.length-1){g.input(key,false);g.advance(gap)}
  }
  tap(g,'Jump');g.input(path.at(-1),false);
  assert.deepEqual(g.events.slice(-4).map(e=>e.key),[...arrows,'Jump']);
  assert.equal(g.air?.trick.code,jump);
  if(gap>GRACE)assert.equal(g.air.assisted,false);
  assert.equal(land(g,1).label,'1'+jump);
 }
});
test('Loop finishes on Down and keeps its full button window even after release',()=>{
 const loop=tricks.find(t=>t.code==='Lo');
 for(const release of [false,true])for(const delay of [0,6,14,15,21,22]){
  const g=aligned(loop);
  press(g,'r');g.advance(2);press(g,'d');g.advance(2);lift(g,'r');
  if(release)lift(g,'d');
  g.advance(delay);tap(g,'Jump');
  assert.equal(g.air?.trick.code,delay<=21?'Lo':undefined);
  if(g.air)assert.equal(g.air.assisted,false);
 }
 for(const gap of [0,GRACE,GRACE+STEP]){
  const g=aligned(loop);
  tap(g,'r');g.advance(gap);tap(g,'d');tap(g,'Jump');
  assert.equal(g.air?.trick.code,gap<=GRACE?'Lo':undefined);
  if(g.air)assert.equal(g.air.assisted,true);
 }
});

test('old Loop needs a real final diagonal and never steals a completed 236',()=>{
 for(const [path,code] of [
  ['r d -r r','Lo'],['r -r d r','Lo'],
  ['r d -r r -d','T'],['r -r d -d r','T'],['r d -r r -d','F']
 ]){
  const g=aligned(tricks.find(t=>t.code===code));
  roll(g,path);
  assert.equal(g.air?.trick.code,code,path);
 }
 const g=aligned(tricks.find(t=>t.code==='Lo'));
 tap(g,'r');g.advance(GRACE+STEP);press(g,'d');press(g,'r');tap(g,'Jump');
 assert.equal(g.air?.trick.code,'Lo');
 assert.equal(g.air.assisted,false);
});

test('Loop variations accept both paths while preserving other spins and single poses',()=>{
 for(const [direction,path,pose] of [
  ['u',paths.Lo,'attitude'],['r',paths.Lo,'sidecamel'],['r',paths.Lz,'layover'],
  ['u','r d -r r','attitude'],['r','r d -r r','sidecamel'],
  ['u','r d -r r -d','scratch'],['r','r d -r r -d','illusion'],
  ['d','r d -r r','pancake'],['u','d r','pancake']
 ]){
  const g=new Game();
  chord(g,direction,'Pose');g.advance(12);roll(g,forward,'AK');g.advance(60);
  assert.ok(g.spin);
  roll(g,path,'Pose');
  assert.equal(g.pose,pose);
 }
 const g=new Game();
 roll(g,'r d -r r','Pose');
 assert.equal(g.pose,'pancake');
});

test('automatic diagonal assistance expires after nine frames',()=>{
  assert.equal(GRACE,9*STEP);
  for(const [gap,ok] of [[0,true],[GRACE,true],[GRACE+STEP,false]]){
    const g=new Game();
    tap(g,'d');g.advance(gap);tap(g,'r');tap(g,'Jump');g.advance(STEP);
    assert.equal(!!g.air,ok);
    if(ok)assert.equal(g.air.assisted,true);
  }
  const g=aligned(tricks.find(t=>t.code==='Lz'));
  for(const k of ['r','d','l','Jump'])tap(g,k);
  assert.equal(g.air.trick.code,'Lz');
  assert.equal(g.air.assisted,true);
});
test('direction, button and total windows are inclusive and independent',()=>{
 for(const [a,b,delay,ok] of [
  [29,22,21,true],[30,1,1,false],[1,30,1,false],[1,1,22,false],[29,23,21,false]
 ]){
  const g=new Game();
  press(g,'d');g.advance(a);press(g,'r');g.advance(b);lift(g,'d');g.advance(delay);tap(g,'Jump');
  assert.equal(!!g.air,ok);
  if(ok)assert.equal(g.air.assisted,false);
 }
});
test('only a brief release can trail a completed motion',()=>{
 const moves=[{key:'2',at:0},{key:'3',at:1},{key:'6',at:2},{key:'2',at:3,down:false}];
 assert.equal(recognize(moves,10,'Jump')?.seq,'236');
 assert.equal(recognize(moves,11,'Jump'),null);
 moves.at(-1).down=true;
 assert.equal(recognize(moves,4,'Jump'),null);
});
test('chords, preparation and combination windows retain their real durations at 60 Hz',()=>{
  assert.equal(CHORD,4);assert.equal(PRE,14);assert.equal(LINK,45);
  const g=new Game();
  press(g,'LK');g.advance(CHORD-1);press(g,'RK');lift(g,'RK');
  assert.equal(g.foot,null);
  const h=new Game();
  press(h,'LK');h.advance(CHORD);press(h,'RK');lift(h,'RK');h.advance(20);
  assert.equal(h.foot,'R');
});
test('jump requires complete motion and current stance, with no silent edge correction',()=>{
  for(const keys of [['r','LK'],['RK'],['AK'],['l','RK']]){
    const g=new Game();chord(g,...keys);g.advance(20);
    const before=stance(g);roll(g,forward);g.advance(24);
    assert.equal(g.air,null);assert.deepEqual(stance(g),before);
  }
  const g=new Game();
  tap(g,'Jump');assert.equal(g.air,null);
  press(g,'d');press(g,'r');lift(g,'d');g.advance(22);tap(g,'Jump');
  assert.equal(g.air,null);
});
test('a held input does not repeat and movement queues resolve before departure',()=>{
  const g=new Game();
  press(g,'Turn');g.advance(30);press(g,'Turn');g.advance(30);lift(g,'Turn');
  assert.equal(g.back,true);
  chord(g,'r','RK');roll(g,forward);g.advance(16);
  assert.equal(g.air?.trick.code,'T');
  assert.ok(g.air.jump.speed>75);
});
test('turns preserve or exchange edge and support as indicated in the guide',()=>{
  for(const [name,keys,foot,edge] of [
    ['Three-Turn',[],'L','Inside'],['Bracket',['l'],'L','Inside'],['Rocker',['d'],'L','Outside'],
    ['Counter',['d','l'],'L','Outside'],['Choctaw',['RK'],'R','Inside'],['Mohawk',['d','RK'],'R','Outside']
  ]){
    const g=new Game();
    chord(g,...keys,'Turn');g.advance(20);
    assert.equal(g.lastAction.label,name);
    assert.deepEqual(stance(g),[true,foot,edge]);
  }
});
test('a held twizzle exits at a whole revolution, keeping foot and edge',()=>{
  const g=new Game(),before=stance(g);
  press(g,'d');press(g,'r');lift(g,'d');press(g,'Turn');lift(g,'r');
  g.advance(40);assert.ok(g.twizzle);
  lift(g,'Turn');g.advance(8);assert.ok(g.twizzle);
  g.advance(16);assert.equal(g.twizzle,null);assert.deepEqual(stance(g),before);
  assert.equal(g.lastAction.label,'Twizzle');
});
test('two-foot chord, hydroblade, side catch and release preserve the intended pose',()=>{
  const g=new Game();
  chord(g,'l','LK','RK');g.advance(14);
  assert.equal(g.foot,null);assert.equal(g.pose,'bauerL');
  chord(g,'l','Pose');assert.equal(g.pose,'bauerLayL');
  tap(g,'Pose');assert.equal(g.pose,'bauerL');
  chord(g,'l','LK');g.advance(14);
  chord(g,'l','d','Pose');chord(g,'l','u','Pose');assert.equal(g.pose,'hydro');
  chord(g,'r','u','Pose');assert.equal(g.pose,'side');
  press(g,'Arm');assert.equal(g.pose,'Y');
  chord(g,'u','Pose');assert.equal(g.pose,'I');
  lift(g,'Arm');assert.equal(g.pose,'side');
});
test('spin entry, grip pose history, hops, foot change and exit use the active foot',()=>{
  for(const [path,edge] of [[forward,'Outside'],[reverse,'Inside']]){
    const g=new Game();
    chord(g,'r','Pose');roll(g,path,'AK+Jump');
    assert.equal(g.spin.flying,true);assert.equal(g.pose,'camel');
    g.advance(30);press(g,'l');press(g,'Arm');lift(g,'l');assert.equal(g.pose,'catch');
    chord(g,'l','Pose');assert.equal(g.pose,'donut');
    lift(g,'Arm');assert.equal(g.pose,'camel');
    tap(g,'Jump');tap(g,'RK');assert.equal(g.spin.hops,1);assert.equal(g.spin.changes,1);
    g.advance(80);tap(g,'Turn');
    assert.equal(g.spin,null);assert.equal(g.lastAction.kind,'spin');assert.ok(g.score>0);
    assert.deepEqual(stance(g),[true,'R',edge]);
  }
});
test('normal, Tano and Rippon axis variants share automatic contact and charge once',()=>{
  for(const [key,up,variant] of [['Arm',false,'normal'],['Arm','l','tanoL'],['Arm','r','tanoR'],['Arm',true,'rippon']]){
    const g=new Game();roll(g,forward);
    assert.equal(g.stamina,100);
    const r=land(g,2,key,up);
    assert.equal(r.variant,variant);near(g.stamina,100-r.cost);near(g.speed,r.exitSpeed);
    g.advance(LINK);assert.ok(g.link);near(g.stamina,100-r.cost);near(g.speed,r.exitSpeed);
    g.advance(STEP);assert.ok(!g.link);
  }
});
test('a Arm press releases once and a missed release clears a combination',()=>{
  const g=new Game();roll(g,forward);let a=g.air;
  g.advance(a.lift+a.target.close-g.now);press(g,'Arm');press(g,'Arm');
  g.advance(a.target.open-a.target.close);lift(g,'Arm');const first=a.open;
  g.advance(STEP);lift(g,'Arm');assert.equal(a.open,first);assert.equal(first,a.target.open);
  g.advance(a.lift+a.jump.frames-g.now+16);
  assert.ok(g.link);roll(g,forward);a=g.air;assert.equal(a.combo,1);
  g.advance(a.lift+STEP-g.now);press(g,'Arm');g.advance(a.jump.frames);
  assert.equal(g.last.fall,true);assert.equal(g.falls,1);assert.ok(!g.link);assert.deepEqual(g.chain,[]);
});
test('practice freeze holds resources and normal coasting trades speed for stamina',()=>{
  const g=new Game();g.fixed=true;
  roll(g,forward);land(g);assert.equal(g.stamina,100);assert.equal(g.speed,75);
  g.fixed=false;g.advance(20);tap(g,'AK');g.stamina=20;g.advance(180);
  assert.ok(g.speed<75&&g.stamina>20);
  assert.equal(g.remaining,Infinity);
});
test('fixed practice locks both resources through pushes, coasting and spin recovery',()=>{
  const g=new Game();
  Object.assign(g,{speed:58,stamina:35,fixed:true});
  for(const [key,ticks] of [['RK',18],['LK',18],['AK',170],['RK',170]]){
    tap(g,key);g.advance(ticks);
    assert.deepEqual([g.speed,g.stamina],[58,35]);
  }
  g.startSpin();g.advance(120);
  assert.deepEqual([g.speed,g.stamina],[0,35]);
  g.endSpin();
  assert.deepEqual([g.speed,g.stamina],[58,35]);
  g.fixed=false;
  tap(g,'LK');g.advance(18);
  assert.ok(g.speed>58);near(g.stamina,35);
});
test('SP and FS cut input on time and allow only a live match to complete its last jump',()=>{
  assert.equal(LIMIT,160*TICKS);
  assert.deepEqual(LIMITS,{SP:160*TICKS,FS:240*TICKS,EX:600*TICKS});
  assert.equal(new Game('match').format,'SP');
  assert.equal(new Game('plan','FS').limit,240*TICKS);
  assert.equal(new Game('practice','FS').limit,Infinity);
  for(const mode of ['match','plan'])for(const format of ['SP','FS']){
    const limit=LIMITS[format];
    const g=new Game(mode,format);
    assert.equal(g.format,format);
    assert.equal(g.limit,limit);
    assert.equal(g.speed,48);assert.equal(g.stamina,100);
    g.advance(limit-PRE-40);
    tap(g,'RK');g.advance(20);tap(g,'LK');g.advance(20);
    tap(g,'Jump');roll(g,forward);
    assert.ok(g.air);g.advance(1000);
    assert.ok(g.ended);assert.equal(g.remaining,0);
    if(mode==='match'){assert.ok(g.now>limit);assert.ok(g.score>0);assert.equal(g.air,null)}
    else{assert.equal(g.now,limit);assert.equal(g.score,0)}
    const score=g.score;
    tap(g,'Turn');g.advance(500);assert.equal(g.score,score);assert.equal(g.log.length,mode==='match'?1:0);
  }
});
test('practice and match apply different repeated-element scoring',()=>{
  for(const [mode,factors] of [['practice',[1,1,1]],['match',[1,.65,.2]]]){
    const g=new Game(mode);
    for(const f of factors){chord(g,'l','Turn');g.advance(20);assert.equal(g.lastAction.repeat,f)}
  }
});
test('a 4Lz + 3T has three release frames and a +2F change misses',()=>{
  const base=simulate([entry('push',5),entry('Lz',4),entry('T',3,true)]);
  const [,first,second]=base.rows;
  near(first.energy,100-.56);
  near(first.before,100);
  assert.equal(first.actual,'4Lz');assert.equal(second.actual,'3T');assert.ok(second.link);
  assert.equal(frameCount(second.window),3);
  assert.deepEqual([first.close,first.open,second.close,second.open],[2,41,2,30]);
  const jump=base.play(second.lift+second.close).air.jump;
  assert.equal(evaluate(jump,second.close,second.open).quality,'perfect');
  assert.equal(evaluate(jump,second.close,second.open+2*STEP).quality,'warn');
});
test('invalid links, insufficient energy and exceeding the program limit are surfaced',()=>{
  const sim=simulate([entry('A',1),entry('Lz',1,true)]);
  assert.ok(sim.rows[1].issue);assert.equal(sim.rows[1].link,false);
  const tired=simulate([entry('sit',2)],{stamina:0});
  assert.ok(tired.rows[0].issue);
  const long=simulate([...Array.from({length:30},()=>entry('rest',6)),entry('T',2)]);
  assert.equal(long.end,LIMIT);assert.ok(long.rows.at(-1).issue);
});
test('FrameClock emits 60 Hz decisions at equal real time regardless of refresh rate',()=>{
  assert.equal(FPS,60);assert.equal(STEP,1);
  for(const refresh of [24,30,60,90,120,144])for(const rate of [.25,.5,1,2]){
    const clock=new FrameClock();let total=0;
    for(let n=0;n<refresh*4;n++){
      const ticks=clock.add(1000/refresh,rate);
      assert.equal(ticks%STEP,0);total+=ticks;
    }
    assert.equal(total,4*TICKS*rate);
  }
  const clock=new FrameClock();
  assert.equal(clock.add(1000/120),0);
  assert.equal(clock.add(1000/120),1);
  assert.equal(clock.add(1000/60),1);
  assert.equal(clock.add(1000/60,4),4);
  assert.equal(clock.add(1000/60,0),0);
  for(const x of [0,.6,1.1,2,2.6,3,6.9,9.3])assert.equal(quantize(x),Math.round(x/STEP)*STEP);
});

test('manual 4Lz + 3T follows the physical landing edge and the previewed release window',()=>{
  const g=new Game();
  Object.assign(g,{back:true,foot:'L',edge:'Outside',speed:100,stamina:94.6,goal:4});
  roll(g,paths.Lz);
  const first=land(g,4);
  assert.equal(first.label,'4Lz');
  assert.deepEqual(stance(g),[true,'R','Outside']);
  g.advance(16);g.goal=3;
  roll(g,paths.T);
  assert.equal(g.air.combo,1);
  assert.equal(frameCount(g.air.target),3);
  near(g.air.jump.speed,first.exitSpeed);near(g.air.jump.stamina,94.6-first.cost);
  const second=land(g,3);
  assert.equal(second.chain,'4Lz + 3T');
  assert.equal(second.quality,'perfect');
  assert.equal(g.log.length,2);
});

test('valid Jump begins on the press edge, while a preceding AK can still chord into a flying spin',()=>{
  for(const flying of [false,true]){
    const g=new Game();
    press(g,'d');press(g,'r');lift(g,'d');
    if(flying)press(g,'AK');
    press(g,'Jump');
    if(flying){
      lift(g,'Jump');lift(g,'AK');assert.equal(g.air,null);assert.equal(g.spin?.flying,true);
    }else{
      assert.equal(g.air?.trick.code,'A');
      assert.equal(g.air.lift,g.now+PRE);
      g.advance(STEP);lift(g,'Jump');assert.equal(g.air.lift,PRE);
    }
  }
});

test('direction assist is retained for buffered Jump inputs',()=>{
 const g=new Game();
 tap(g,'d');press(g,'Jump');g.advance(STEP);press(g,'r');lift(g,'Jump');
 assert.equal(g.air.trick.code,'A');assert.equal(g.air.assisted,true);
});
test('a variation alone does not produce a spin combination',()=>{
 for(const [k,name] of [['biell','Biellmann Spin'],['donut','Donut Spin'],['comb','Spin Combination with Change of Foot']]){
  const p=simulate([entry('push',4),entry(k,4)]);
  const g=p.play();g.advance(p.end);
  assert.equal(g.lastAction.label,name);
 }
});

test('two buffered strokes preserve order and edge, and clearing inputs cancels both',()=>{
 const g=new Game();
 tap(g,'RK');g.advance(4);
 chord(g,'l','LK');g.advance(4);
 chord(g,'r','RK');g.advance(4);
 assert.equal(g.queue.length,2);assert.equal(g.foot,'R');
 g.advance(6);assert.equal(g.now,18);assert.deepEqual(stance(g),[false,'L','Outside']);
 g.advance(18);assert.deepEqual(stance(g),[false,'R','Outside']);
 assert.equal(g.queue.length,0);
 tap(g,'LK');tap(g,'RK');assert.equal(g.queue.length,2);
 g.clearKeys();g.advance(60);assert.equal(g.foot,'R');
 assert.equal(g.queue.length,0);
});
test('Arm can latch a catch behind a buffered pose',()=>{
 const g=new Game();tap(g,'RK');chord(g,'r','Pose');press(g,'Arm');g.advance(18);
 assert.equal(g.pose,'catch');assert.deepEqual(g.arms,{L:'grab',R:'grab'});
 chord(g,'u','Pose');assert.equal(g.pose,'biellmann');
 lift(g,'Arm');assert.equal(g.pose,'camel');
 press(g,'d');press(g,'Arm');lift(g,'d');
 assert.deepEqual(g.arms,{L:'tuck',R:'tuck'});lift(g,'Arm');
 for(const side of ['l','r']){
  press(g,side);press(g,'Arm');lift(g,side);
  assert.equal(g.pose,'catch');
  assert.equal(g.arms[side.toUpperCase()],'grab');
  assert.equal(Object.values(g.arms).filter(x=>x==='grab').length,1);
  lift(g,'Arm');
 }
});

test('Arm held after Jump waits until lift and latches its own direction',()=>{
 for(const [delay,side,variant] of [[0,'','normal'],[1,'u','rippon'],[PRE-1,'l','tanoL']]){
  const g=new Game();roll(g,forward);g.advance(delay);
  if(side)press(g,'u');
  if(side==='l')press(g,'l');
  press(g,'Arm');
  if(side==='l')lift(g,'l');
  if(side)lift(g,'u');
  g.advance(PRE-delay-.1);
  assert.equal(g.air.close,null);
  g.advance(.1);
  assert.equal(g.air.close,0);
  assert.equal(g.air.variant,variant);
  assert.equal(g.events.filter(event=>event.key==='Arm').length,1);
  const {jump,target}=g.air;
  g.advance(target.open);lift(g,'Arm');g.advance(jump.frames);
  assert.equal(g.last.quality,'perfect');
  near(g.last.rotations,evaluate(jump,2,target.open).rotations);
 }
});
test('Arm needs a fresh hold after Jump, cancellable before lift',()=>{
 for(const mode of ['stale','tap','clear','cut']){
  const g=new Game('match');
  if(mode==='stale')press(g,'Arm');
  roll(g,forward);
  if(mode!=='stale')press(g,'Arm');
  g.advance(PRE-1);
  if(mode==='tap')lift(g,'Arm');
  if(mode==='clear')g.clearKeys();
  if(mode==='cut')g.stopEarly();
  g.advance(5);
  assert.equal(g.air.close,null,mode);
  lift(g,'Arm');assert.equal(g.air.open,null,mode);
 }
});
test('Arm follows a pending Jump chord that resolves after the final direction',()=>{
 const g=new Game();
 tap(g,'d');press(g,'Jump');press(g,'Arm');g.advance(1);
 press(g,'r');lift(g,'Jump');lift(g,'r');
 assert.equal(g.air.trick.code,'A');
 g.advance(PRE+1);
 assert.equal(g.air.close,0);
});
test('only a direct step on the landing edge links the Axel in a jump sequence',()=>{
 for(const delay of [15,LINK+1]){
  const g=new Game();g.speed=100;roll(g,forward);land(g,2);g.advance(delay);
  chord(g,'d','Turn','LK');roll(g,forward);g.advance(18);
  assert.equal(g.air.trick.code,'A');assert.equal(g.air.combo,delay===15?1:0);
  const r=land(g,2);assert.equal(r.chain,delay===15?'2A + 2A + SEQ':'2A');
 }
});

test('spin variations accept either AK or both feet without combining Turn and Pose',()=>{
 for(const [direction,path,pose,name] of [
  ['r',reverse,'yuna','Yuna Spin'],['d',reverse,'broken','Broken Leg Spin'],
  ['u',reverse,'aframe','A-Frame Spin'],['r',forward,'illusion','Illusion Spin']
 ])for(const action of ['AK','LK+RK']){
  const g=new Game();
  chord(g,direction,'Pose');g.advance(15);roll(g,forward,action);
  assert.ok(g.spin);g.advance(20);
  roll(g,path,'Pose');assert.equal(g.pose,pose);
  g.advance(110);tap(g,'Turn');assert.equal(g.spin,null);
  assert.equal(g.lastAction.label,name);
 }
});

test('a step sequence exposes the actual entry and exit for each turn without altering the score',()=>{
 for(const duration of [0,20]){
  const p=simulate([entry('steps',duration)]),row=p.rows[0];
  assert.ok(row.parts.length>=6);
  assert.equal(row.parts.at(-1).k,'twizzle');
  for(const part of row.parts){
   assert.equal(position(p.play(part.start)),part.to);
   if(part.start)assert.equal(position(p.play(part.start-.01)),part.from);
  }
  near(p.play(p.end).score,p.score);
 }
});

test('neutral skate repeats toggle edges while explicit directions and chord input take precedence',()=>{
 for(const [foot,inside,outside] of [['LK','r','l'],['RK','l','r']]){
  const g=new Game();
  for(const edge of ['Outside','Inside','Outside']){
   tap(g,foot);g.advance(20);assert.equal(g.edge,edge);
  }
  for(const d of [inside,inside,outside,outside]){
   chord(g,d,foot);g.advance(20);assert.equal(g.edge,d===inside?'Inside':'Outside');
  }
  chord(g,'LK','RK');g.advance(20);assert.equal(g.foot,null);assert.equal(g.edge,'Flat');
 }
});
