import {canonicalKeys,directionRoles} from './keymap.mjs';
import {badgeRules,badgeTiming,jumpDemo} from './generated/badges.mjs';
import {wizard} from './catalog.mjs';
import {jumpFor,bladeCommand,jumpCommand} from './badge-goals.mjs';
import {backflip} from './backflip.mjs';
import {Game,PRE} from './game.mjs';

const {tapTicks,directionTicks,demoTail}=badgeTiming;

// Blade, takeoff and spin cues do not depend on the live stance. Build
// these once, then give the coach a private array to tailor on each visit.
const routes=new Map();
const jumpKeys=new Map();
for(const [id,r] of Object.entries(badgeRules)){
 if(r.demo){routes.set(id,r.demo.map(([,cmd])=>cmd));continue}
 const t=jumpFor(r.jump);
 const blade=bladeCommand(t),command=jumpCommand(t);
 const single=[...(t.back?['Turn']:[]),blade,command];
 jumpKeys.set(r.jump,{t,blade,command,single,multi:[...single,'Arm Hold','Arm Release']});
}

export function badgeRoute(id,turns){
 const keys=jumpKeys.get(badgeRules[id]?.jump);
 if(routes.has(id))return routes.get(id).slice();
 if(turns&&keys)return (turns===1?keys.single:keys.multi).slice();
 return demoTape(id).cues.map(c=>c.cmd);
}

// Solve the Arm window at each actual takeoff. The next jump follows the
// previous landing, including speed loss and real strokes.
function jumpLesson(r,skater,add,only){
 const {t,blade,command}=jumpKeys.get(r.jump);
 const first=t.back?jumpDemo.backward:jumpDemo.forward;
 const {settle,stride,approach}=jumpDemo.repeat;
 let at=first.takeoffInput;
 for(const [i,turns] of (only?[only]:r.rotations).entries()){
  skater.goal=turns;
  if(!i){
   if(t.back)add(first.turn,'Turn');
   add(first.edge,blade);
   // A triple played as a standalone drill lacks the two previous
   // approaches. Show a push on each blade before the final setup.
   if(turns>=3){
    add(first.edge+stride,t.foot==='R'?'LK':'RK');
    add(first.edge+2*stride,blade);
    at+=2*stride;
   }
  }else{
   // The preceding jump always finishes on RBO. For an Axel, turn
   // forwards on two feet before pushing onto the left outside edge.
   at+=settle;
   if(!t.back){
    add(at,'LK+RK');add(at+=stride,'Turn');
    add(at+=stride,'RK');at+=stride;
   }else if(t.foot==='R'){
    add(at,'LK');at+=stride;
   }
   add(at,blade);
   at+=approach;
  }
  add(at,command);
  skater.advance(at+PRE-skater.now);
  const timing=skater.air?.target;
  if(!timing||skater.air.trick.code!==r.jump||skater.air.combo)
   throw new RangeError('Unreachable jump demonstration: '+turns+r.jump);
  if(turns>1){
   add(at+PRE+timing.close,'Arm Hold');
   add(at+PRE+timing.open,'Arm Release');
  }
 }
}

// The gallery and the card loop the same deterministic input tape.
// Cache only authored full demonstrations, never games or player inputs.
const gallery=new Map();
export function demoTape(id,turns){
 if(!Object.hasOwn(badgeRules,id))throw new RangeError('Unknown badge exercise');
 if(turns!=null)return buildTape(badgeRules[id],turns);
 if(!gallery.has(id)){
  const tape=buildTape(badgeRules[id]);
  for(const series of [tape.events,tape.cues]){
   for(const row of series)Object.freeze(row);
   Object.freeze(series);
  }
  gallery.set(id,Object.freeze(tape));
 }
 return gallery.get(id);
}
function buildTape(rule,turns){
 const events=[],cues=[],held=new Set();
 const skater=rule.rotations?Object.assign(new Game('practice'),rule.start):null;
 function input(at,role,down){
  if(held.has(role)===down)return;
  if(down)held.add(role);else held.delete(role);
  const code=canonicalKeys[role];
  events.push([at,code,+down]);
  if(skater){
   skater.advance(at-skater.now);
   skater.input(code,down);
  }
 }
 function aim(at,arrow){
  const next=directionRoles[arrow]||[];
  for(const key of ['Up','Down','Left','Right'])if(!next.includes(key))input(at,key,false);
  for(const key of next)input(at,key,true);
 }
 function add(at,cmd){
  const hold=cmd.endsWith(' Hold'),release=cmd.endsWith(' Release');
  const keys=cmd.replace(/ (Hold|Release)$/,'').split('+');
  const path=directionRoles[keys[0][0]]?keys.shift():'';
  const start=at-directionTicks*path.length;
  cues.push(skater?{at:start,cmd,turns:skater.goal}:{at:start,cmd});
  if(release){input(at,keys[0],false);return}
  for(let i=0;i<path.length;i++)aim(start+directionTicks*i,path[i]);
  for(const role of keys)input(at,role,true);
  if(!hold)for(const role of keys.reverse())input(at+tapTicks,role,false);
  aim(at+tapTicks,'');
 }
 if(skater)jumpLesson(rule,skater,add,turns);
 else for(const [at,cmd] of rule.demo)add(at,cmd);
 // Leave a complete landing and check on screen before looping the backflip.
 const tail=rule.kind==='alternate'?rule.coastTicks+badgeTiming.coastExtraTicks:
  rule.kind==='recovery'?demoTail+backflip.prep+backflip.flight:demoTail;
 const end=rule.kind==='free'?wizard.durationFrames:events.at(-1)[0]+tail;
 return {events,cues,end};
}

// Playback state belongs to a single showing, separate from the cached
// tape and from saved challenge progress. A free skate ends at the bench.
export function demoPlayback(id,game){
 const tape=demoTape(id),match=game.mode==='match';
 let index=0;
 function advance(frames){
  const to=match?game.now+frames:Math.min(game.now+frames,tape.end);
  while(index<tape.events.length&&tape.events[index][0]<=to){
   const [at,code,value]=tape.events[index++];
   game.advance(at-game.now);
   game.input(code,!!value);
  }
  game.advance(to-game.now);
  return match?game.ended:game.now>=tape.end-1e-6;
 }
 return {tape,advance};
}
