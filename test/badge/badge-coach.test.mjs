import test from 'node:test';
import assert from 'node:assert/strict';
import {badgeSession,tasks} from '../../client/badge-session.mjs';
import {spin} from '../../client/generated/balance.mjs';
import {coach} from '../../client/badge-coach.mjs';
import {demoTape} from '../../client/badge-demo.mjs';
import {badgeTiming,badgeRules} from '../../client/generated/badges.mjs';
import {drive} from '../support/badge.mjs';
import {canonicalKeys} from '../../client/keymap.mjs';
import {TICKS} from '../../client/time.mjs';

// Follow the highlighted instructions like a player. Do not replay the
// gallery tape or reset the support foot between attempts.
const arrows={
 '←':['Left'],'↙':['Down','Left'],'↓':['Down'],'↘':['Down','Right'],
 '→':['Right'],'↗':['Up','Right'],'↑':['Up'],'↖':['Up','Left']
};
function enter(run,word){
 const [chord,action]=word.split(' ');
 const buttons=chord.split('+');
 const path=arrows[buttons[0][0]]?buttons.shift():'';
 const input=(key,down)=>{
  assert.ok(canonicalKeys[key],word);
  run.input(canonicalKeys[key],down);
 };
 let held=[];
 function aim(next){
  for(const key of held)if(!next.includes(key))input(key,false);
  for(const key of next)if(!held.includes(key))input(key,true);
  held=next;
 }
 for(const dir of path){aim(arrows[dir]);run.advance(badgeTiming.directionTicks)}
 for(const key of buttons)input(key,action!=='Release');
 run.advance(badgeTiming.tapTicks);
 if(!action)for(const key of buttons.reverse())input(key,false);
 aim([]);
}

// Arm timing has its own live timeline. Only act when the highlighted
// instruction agrees with it, including the single with no Arm input.
function jump(run){
 const g=run.game,a=g.air;
 const {close,open}=a.target;
 if(close==null)return;
 for(const [tick,key] of [[close,'Arm Hold'],[open,'Arm Release']]){
  run.advance(a.lift+tick-g.now);
  const {words,stage}=coach(run);
  assert.equal(words[stage],key,run.id);
  enter(run,key);
 }
}

test('glide goals specify a destination and recover from a wrong skate or direction',()=>{
 const session=badgeSession({saved:()=>null,save:()=>true});
 function attempt(id){session.select(id);return session.attempt()}
 function next(run,word,ticks){enter(run,word);run.advance(ticks);return coach(run)}
 const flat=attempt('glide2');
 assert.equal(coach(flat).entry.foot,'L');
 assert.equal(next(flat,'LK+RK',74).entry.foot,'L');
 assert.deepEqual(next(flat,'RK',30).fix,['LK+RK']);
 assert.deepEqual(next(flat,'LK+RK',30).fix,[]);
 for(const [i,foot] of ['L','R','L','R'].entries()){
  assert.deepEqual(coach(flat).words,[foot+'K','LK+RK']);
  const chosen=next(flat,foot+'K',30);
  assert.equal(chosen.entry.foot,null);
  assert.ok(!chosen.hold);
  assert.equal(next(flat,'LK+RK',30).hold,true);
  flat.advance(43);
  assert.equal(flat.successes,i+1);
 }
 const turn=attempt('glide3');
 assert.deepEqual(coach(turn).entry,{foot:null,edge:'Flat',back:true});
 assert.equal(next(turn,'Turn',19).hold,true);
 turn.advance(36);
 assert.equal(coach(turn).entry.back,false);
 const blade=attempt('glide4');
 assert.equal(coach(blade).entry.edge,'Inside');
 assert.equal(next(blade,'LK',60).entry.edge,'Outside');
 const entries=attempt('glide6');
 const target=()=>{
  const {entry:{foot,edge,back},code}=coach(entries);
  return [code,back,foot,edge];
 };
 assert.deepEqual(target(),['A',false,'L','Outside']);
 next(entries,'LK',80);
 assert.deepEqual(target(),['A',false,'L','Outside']);
 next(entries,'LK',80);
 assert.deepEqual(target(),['T',true,'R','Outside']);
 assert.deepEqual(next(entries,'LK',24).fix,['LK+RK','Turn','→+RK']);
 next(entries,'LK+RK',24);
 next(entries,'Turn',24);
 next(entries,'RK',93);
 assert.deepEqual(target(),['T',true,'R','Outside']);
 next(entries,'Turn',24);
 next(entries,'RK',93);
 assert.deepEqual(target(),['F',true,'L','Inside']);
 assert.equal(entries.game.foot,null);
 assert.equal(entries.game.back,false);
 assert.equal(coach(entries).words[0],'Turn');
 next(entries,'Turn',24);
 next(entries,'→+LK',93);
 assert.deepEqual(target(),['F',true,'L','Inside']);
 next(entries,'Turn',24);
 next(entries,'→+LK',93);
 assert.equal(entries.successes,1);
});

test('the combination cue leaves the new support visible without rejecting a quicker rise',()=>{
 const shelf=badgeSession({saved:()=>null,save:()=>true});
 shelf.select('spin6');
 const tape=demoTape('spin6');
 const at=word=>tape.cues.find(c=>c.cmd===word).at;
 const run=shelf.attempt();
 drive(run,run.game,{...tape,end:at('RK')+10});
 assert.equal(run.game.pose,'low');
 assert.equal(run.game.foot,'R');
 assert.ok(coach(run).wait&&coach(run).hold);
 while(run.game.now<at('↑+Pose')&&coach(run).wait)run.advance(1);
 assert.ok(run.state.value>=badgeTiming.changeFootCueTurns);
 const {words,stage,hold}=coach(run);
 assert.equal(hold,false);
 assert.equal(words[stage],'↑+Pose');
 const fast=shelf.attempt();
 const earlier=at('↑+Pose')-at('RK')-12;
 const events=tape.events.map(([f,k,d])=>[f>=at('↑+Pose')?f-earlier:f,k,d]);
 drive(fast,fast.game,{events,end:tape.end-earlier});
 assert.equal(fast.successes,1);
});

test('flying sit teaches approach speed without requiring the demonstration pushes',()=>{
 const session=badgeSession({saved:()=>null,save:()=>true});
 session.select('link4');
 const run=session.attempt();
 const first=coach(run);
 assert.equal(first.minimum,spin.minimumFlyingSpeed);
 assert.deepEqual(first.fix,['RK']);
 assert.equal(first.words[0],'↓+Pose');
 assert.deepEqual(first.words,demoTape('link4').cues.slice(2).map(c=>c.cmd));
 run.game.speed=65;
 assert.deepEqual(coach(run).fix,[]);
 enter(run,'↓+Pose');run.advance(24);
 assert.equal(coach(run).stage,1);
 enter(run,'↓↘→+LK+RK+Jump');run.advance(130);
 assert.ok(run.game.spin.flying);
 enter(run,'↓↙←+Pose');run.advance(130);enter(run,'Turn');
 assert.equal(run.successes,1);
 run.advance(90);
 assert.ok(coach(run).low);
 assert.deepEqual(coach(run).fix,['RK']);
});

test('spin-to-jump cues show one element at a time without prescribing the approach',()=>{
 const session=badgeSession({saved:()=>null,save:()=>true});
 session.select('link5');
 const run=session.attempt(),g=run.game;
 enter(run,'LK');run.advance(40);
 let guide=coach(run);
 assert.equal(guide.entry,null);
 assert.deepEqual(guide.fix,[]);
 assert.deepEqual(guide.words,['↓↘→+LK+RK','Turn']);
 enter(run,'↓↘→+LK+RK');run.advance(80);
 enter(run,'Turn');run.advance(24);
 guide=coach(run);
 assert.equal(guide.code,'2T');
 assert.deepEqual(guide.fix,['→+RK']);
 assert.deepEqual(guide.words,['↓↘→+Jump','Arm Hold','Arm Release']);
 enter(run,'→+RK');run.advance(45);
 assert.deepEqual(coach(run).fix,[]);
 assert.equal(coach(run).minimum,0);
 assert.equal(g.trial.progress,1);
 enter(run,'↓↘→+Jump');jump(run);run.advance(100);
 assert.equal(run.successes,1);
});

test('the live guide leads through all 35 drills and repeats at two input cadences',()=>{
 const ids=tasks.filter(id=>badgeRules[id].kind!=='free');
 assert.equal(ids.length,35);
 for(const delay of [20,40]){
  const session=badgeSession({saved:()=>null,save:()=>true});
  for(const id of ids){
   session.select(id);
   const run=session.attempt(),g=run.game,commands=[];
   while(run.successes<run.required&&g.now<35*TICKS){
    const {words,stage,fix,hold}=coach(run);
    // The sequence teaches the game's air buffer. Follow the next cue
    // while the toe loop is in flight or the step is transferring.
    const buffer=g.rule.kind==='axelSequence'&&stage>0&&stage<3;
    if((!buffer&&(g.busy||g.air))||hold||g.pending){run.advance(4);continue}
    const key=fix[0]??words[stage];
    assert.ok(key,id+' after '+commands.join(' '));
    commands.push(key);
    enter(run,key);
    if(g.air?.target&&g.air.trick.family!=='acro')jump(run);
    run.advance(delay);
   }
   assert.equal(run.successes,run.required,id+' at '+delay+' ticks: '+commands.join(' '));
   assert.equal(g.falls,0,id);
  }
 }
});
