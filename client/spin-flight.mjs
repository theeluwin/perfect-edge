import {spin} from './generated/balance.mjs';

// The rig, blade contact and the skater's travel share one clock in ticks.
// Hops within an established spin use the same contacts but stay centred.
export const liftTick=7,touchTick=21,SPIN_HOP_TICKS=24;

// Lose momentum on the entry edge, keep the horizontal velocity in flight,
// then check it on the landing blade. Use the integral of each linear ramp
// so a fractional frame straddling a contact gives the same displacement.
const fraction=spin.flightFraction,brake=SPIN_HOP_TICKS-touchTick;
function travel(t){
 const load=Math.min(t,liftTick),land=Math.max(0,t-touchTick);
 return fraction*t+(1-fraction)*load*(1-.5*load/liftTick)-.5*fraction*land*land/brake;
}
export function advanceFlyingEntry(g,dt){
 const {start,entrySpeed}=g.spin;
 const from=g.now-start,to=Math.min(SPIN_HOP_TICKS,from+dt);
 g.distance+=entrySpeed*(travel(to)-travel(from))/100;
 g.speed=entrySpeed*(to<liftTick?1-(1-fraction)*to/liftTick:
  to<=touchTick?fraction:fraction*(SPIN_HOP_TICKS-to)/brake);
}
