// Measure the two soles in the skater's frame, solve any penetration, then
// move the complete skeleton once. Hands, expression and hair play no role here.
import {axisOf,bladeHeight,plant,pickPoint} from './rig-poses.mjs';
import {updateLegs} from './ice-contact.mjs';
import {METRES} from './model.mjs';
import {vec} from './motion.mjs';

const {min,max}=Math;
const up=vec(0,1,0);
export function placeSkater(b,unit,state){
  b.Root.quaternion.identity();
  updateLegs(b);
  const side=state.support==='R'?'R':'L';
  const free=side==='L'?'R':'L';
  const sole=bladeHeight(b['Foot.'+side].matrixWorld,side,unit);
  let other=bladeHeight(b['Foot.'+free].matrixWorld,free,unit);
  // A free blade can pass below the loaded blade when two extended
  // silhouettes are interpolated (particularly camel to sit and the
  // hydro exit). Fold only that knee, leaving the pivot pinned to the ice.
  if(state.support&&!state.airborne&&state.kind!=='pick'&&state.kind!=='takeoff'){
   const gap=(other-sole)/unit;
   const cushion=state.cushion??0;
   if(gap<cushion){
    const clearance=gap<-cushion?min(1,(-gap-cushion)/16)*3:(gap+cushion)**2/(4*cushion);
    const lift=(clearance-gap)*(state.edgeLoad??1);
    plant(b,free,unit,-other/unit-lift);
    b['Thigh.'+free].updateWorldMatrix(false,true);
    other=bladeHeight(b['Foot.'+free].matrixWorld,free,unit);
   }
  }
  const floor=min(sole,other);
  if(state.hopRise){
   state.kind='hop';state.airborne=true;
   state.altitude=state.hopRise-floor/unit;
  }
  const dy=state.airborne?max(-floor+.001*unit,state.altitude*unit):-floor;
  state.height=state.airborne?(dy+floor)*METRES/unit:0;
  const position=state.pin&&state.support?axisOf(b,side,unit):vec();
  if(state.pin&&state.support){
   if(state.otherBladeWeight)position.lerp(axisOf(b,free,unit),state.otherBladeWeight);
   position.multiplyScalar(-state.pin);
  }
  if(state.pick){
   position.copy(state.pick).sub(pickPoint(b,side,unit));
  }
  if(state.approach)position.add(state.approach);
  state.position=position.setY(dy).applyAxisAngle(up,state.angle);
  if(state.pivotStart){
   state.position.x+=state.pivotStart.x*state.pivotFade;
   state.position.z+=state.pivotStart.z*state.pivotFade;
  }
  if(state.weightShift)state.position.x+=state.weightShift*(1-(state.finish??0));
  if(!state.airborne&&state.support&&sole>floor+unit*1.6){
   state.support=free;
  }
  return state;
}
