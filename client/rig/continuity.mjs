// Simulation decides when a spin is scored. The body needs a separate,
// continuous angular trajectory to round off the entry and check the exit.
import { TICKS } from '../time.mjs';

// Both skates meet at the midpoint of the low support transfer.
export const sitChangeTicks=26;
const tau=2*Math.PI;
const bounded=x=>Math.max(0,Math.min(1,x));

// Integrate the entry lag (1−u)²(1+u). Its initial slope offsets the
// game's fastest spin-down when entering at speed with the arms open,
// keeping the blade moving forwards even on the very first frame.
export function spinMotion(spin,now){
 const age=now-spin.start;
 const ramp=11;
 const u=bounded(age/ramp);
 const entry=spin.entryRate??spin.rpm;
 const lag=entry*ramp/TICKS*u*(1-u*(.5+u*(1/3-u/4)));
 return {
  angle:tau*(spin.turns-spin.sign*lag),
  speed:Math.max(0,spin.rpm-entry*(1-u)**2*(1+u))
 };
}

// Match the incoming angular velocity and wind down to the next available
// backwards exit. If this edge is too close for a controlled check, the
// blade traces the remaining arc through one further (unscored) revolution.
// For velocity w, distance D and duration T, 1.5 <= wT/D <= 3 guarantees
// a monotone, non-accelerating cubic Hermite trajectory.
export function spinCheck(sample,sign){
 const w=sample.spin*tau/TICKS;
 if(!(w>.11))return null;
 let distance=(sign*(Math.PI-sample.angle)%tau+tau)%tau;
 if(distance<6*w)distance+=tau;
 const coast=distance/w;
 const duration=Math.max(17,Math.min(2.15*coast,31),1.55*coast);
 return {duration,sign,distance,w};
}

export function residual(check,age){
 const {duration,sign,distance,w}=check;
 const u=bounded(age/duration);
 const offset=-sign*(1-u)**2*(distance+(2*distance-w*duration)*u);
 const velocity=sign*(1-u)*(w+u*(6*distance/duration-3*w));
 return {offset,velocity:velocity*TICKS/tau};
}
