import {steps as stepBalance} from './generated/balance.mjs';
import {liftTick,touchTick} from './spin-flight.mjs';
import {travelFraction} from './stroking.mjs';
import {finishWeight} from './finish.mjs';
// Shared by the ice renderer, live audio and the movie mixer. A sample
// covers (from, now]. At the exact launch and landing ticks a blade touches.
// The optional prior sample retains the true phase of an accelerating spin.
export function pressure(g,from=g.now-1,previous){
 const now=g.now,a=g.air,s=g.spin,m=g.motion,last=g.last;
 const hop=s?.hop??(s&&previous?.turn===s?previous.hop:null);
 const air=!!((a&&now>a.lift&&now<a.lift+a.jump.frames)||(hop!=null&&now>hop+liftTick&&now<hop+touchTick));
 const approach=s?.flying&&now<=s.start+liftTick;
 const speed=g.speed/100*travelFraction(m,now);
 const turn=g.twizzle||s,spin=turn?Math.abs(turn.turns):0;
 const events=[];
 function event(type,at,level=1,side=g.foot){
  if(at>from&&at<=now)events.push({type,at,level,side});
 }
 function launch(j){
  if(!j)return;
  const {pick,foot,code}=j.trick;
  const take=pick?(foot==='L'?'R':'L'):foot;
  if(pick)event('pick',j.lift-6,1,take);
  event('lift',j.lift,pick?.6:code==='Eu'?.51:.83,take);
 }
 launch(a);
 if(last&&last.at>from){
  launch(last);
  event('land',last.at,last.fall?1:Math.min(1,.39+last.jump.frames/60),last.trick.exitFoot);
 }
 if(m?.kind==='stroke')event('stroke',m.start+6,.68+.27*speed,m.fromFoot);
 if(m?.stepKey){
  const pivot=m.start+m.duration*.5;
  if(m.stepKey==='toeStep'){
   event('pick',m.start+Math.round(.36*m.duration),.42,m.fromFoot);
   event('pick',pivot,.69,m.toFoot);
  }else if(m.kind==='step')event('stroke',pivot,m.stepKey==='crossRoll'?.73:.49,m.toFoot);
  else if(m.kind==='turn'&&m.fromFoot!==m.toFoot)event('stroke',pivot,.61,m.toFoot);
  else event('turn',pivot,m.kind==='set'?.39:m.reverse?.85:.67);
 }
 if(s){
  event('turn',s.start,.52);
  if(s.changeAt!=null)event('stroke',s.changeAt,.54);
 }
 if(hop!=null){event('lift',hop+liftTick,.48);event('land',hop+touchTick,.58)}
 if(!air&&!approach&&turn&&from<now){
  const hz=s?s.rpm:60/stepBalance.twizzle.ticksPerTurn;
  const before=previous?.turn===turn?previous.turns:Math.max(0,spin-hz*(now-from)/60);
  // A short accent at 0.18 rev, then one per complete sweep of the edge.
  if(Math.floor(spin+.82)>Math.floor(before+.82))
   event(s?'spin':'turn',now,s?.59:.42);
 }
 if(!air&&!turn&&!previous?.turn&&previous?.speed>=6&&g.speed<6)event('stop',now,.51);
 const loops={glide:0,air:0,carve:0,spin:0,twizzle:0};
 if(air)loops.air=.56+.29*speed;
 else if(s&&!approach)loops.spin=.86+.055*s.rpm;
 else if(g.twizzle)loops.twizzle=.92;
 else{
  const blade=Math.min(1,speed/.8)*(1-finishWeight(g));
  loops.glide=.13*blade+.69*Math.sqrt(blade);
  loops.carve=blade*(m?.kind==='turn'?.94:m?.kind==='step'?.74:m?.kind==='stroke'?.64:m?.kind==='set'?.58:g.foot?.29:.08);
 }
 return {events,loops,air,spin:s?s.rpm:g.twizzle?60/stepBalance.twizzle.ticksPerTurn:0};
}
