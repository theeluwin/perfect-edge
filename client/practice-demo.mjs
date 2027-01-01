import {practice} from './generated/session.mjs';
import {Game} from './game.mjs';
import {tricks,targets,jumpsByCode as jumpByCode} from './physics.mjs';
import {canonicalKeys,directionRoles} from './keymap.mjs';

const {demo}=practice;
// Play a sample using the same physical input recognizer, action buffer,
// take-off, spin and landing rules as a human. No state is copied back.
export function demonstration(drill,goal=practice.defaultTurns,{speed=100,stamina=100,fixed=true}={}){
 const sim=new Game(),tape=[],prompts=[];
 const cue=cmd=>prompts.push({at:sim.now,cmd});
 const turns=drill.code==='Eu'?1:drill.code?goal:2;
 const start=g=>Object.assign(g,{speed,stamina,fixed,goal:turns,
  pinned:jumpByCode[drill.jumps?.[0]]||tricks[0]});
 start(sim);
 const wait=n=>sim.advance(n);
 function input(role,down){
  const code=canonicalKeys[role];
  if(sim.held.has(code)===down)return;
  tape.push({at:sim.now,code,down});sim.input(code,down);
 }
 function aim(arrow){
  const next=directionRoles[arrow]||[];
  for(const role of ['Left','Right','Up','Down'])if(!next.includes(role))input(role,false);
  for(const role of next)input(role,true);
 }
 function rotate(){
  const a=sim.air;
  const window=a.goal>1&&targets(a.jump).find(x=>x.turns===turns);
  if(window){
   const {close,open}=window;
   wait(a.lift+close-sim.now);
   const raised=drill.variant==='tano'?'↖':drill.variant==='rippon'?'↑':'';
   cue((raised?raised+'+':'')+'Arm Hold');
   aim(raised);
   input('Arm',true);aim('');
   wait(open-close);cue('Arm Release');input('Arm',false);
  }
  // A C-step followed by an Axel must fit in the same landing window.
  // Start buffering the step during the landing, just as in manual play.
  wait(Math.ceil(a.lift+a.jump.frames-sim.now)+(drill.sequence?4:15));
 }
 wait(demo.leadTicks);
 const route=drill.variant?drill.pre:drill.route;
 for(const step of route){
  const choices=step.split(' / ');
  const token=(choices[drill.demoChoice]??choices[0]).replace(' Hold','');
  cue(step.includes('Hold')?step:token);
  if(token==='Arm Release'){input('Arm',false);continue}
  const chord=token.split('+');
  const path=directionRoles[chord[0][0]]?chord.shift():'';
  for(const arrow of path){aim(arrow);wait(demo.directionTicks)}
  for(const role of chord)input(role,true);
  if(drill.demoHold&&step.includes('Hold'))wait(drill.demoHold);
  for(const role of [...chord].reverse())if(role!=='Arm')input(role,false);
  aim('');
  if(sim.air){rotate();continue}
  if(sim.spin){
   wait(token==='Jump'?8:drill.demoSpin??demo.spinTicks);
  }else if(token==='↓+Turn+LK'&&sim.link)wait(24);
  else wait(demo.actionTicks);
 }
 wait(demo.holdTicks);
 if(sim.spin){input('Arm',false);cue('Turn');input('Turn',true);input('Turn',false);wait(demo.exitTicks)}
 if(sim.held.has(canonicalKeys.Arm))input('Arm',false);
 const playback=start(new Game()),advance=playback.advance.bind(playback);
 let index=0;
 playback.demoEnd=sim.now+demo.tailTicks;playback.practiceCues=prompts;
 playback.advance=delta=>{
  const end=Math.min(playback.demoEnd,playback.now+Math.max(0,delta));
  while(index<tape.length&&tape[index].at<=end){
   const {at,code,down}=tape[index++];
   advance(at-playback.now);playback.input(code,down);
  }
  advance(end-playback.now);
 };
 return playback;
}
