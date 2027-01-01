import {gravity} from './physics.mjs';
import {TICKS} from './time.mjs';

// A choreography element, separate from the axial jump table. The rigid
// body turns about the transverse axis and does not use an Arm check.
import {backflip} from './generated/elements.mjs';
export {backflip};

export function backflipIssue(g){
 return g.back?'':'Start the backflip while skating backward.';
}

// Speed controls takeoff. Stamina is sampled before the jump cost is paid.
// A fractional simulation step can end a few ulps below the boundary.
export const canTakeOff=g=>g.speed+1e-9>=backflip.minimumSpeed;
export const backflipLandingIssue=jump=>jump.stamina+1e-9<backflip.minimumStamina?'Low Stamina':'';

export function launchBackflip(g){
 const {speed,stamina,now}=g;
 const {prep,flight}=backflip;
 const velocity=gravity*flight/(2*TICKS);
 const trick={code:'BF',family:'acro',name:'Backflip',back:true,foot:g.foot,edge:g.edge,exitFoot:'R',pick:false};
 const jump={code:trick.code,speed,stamina,velocity,frames:flight,apex:velocity**2/(2*gravity),half:0};
 return {trick,jump,start:now,lift:now+prep,distance:g.distance+prep*speed/100,combo:0,
  goal:1,close:null,open:null,variant:'normal'};
}
