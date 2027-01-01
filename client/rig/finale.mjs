import {finishWeight} from '../finish.mjs';
import {mix,sat,ease,shortest,sideKey,sideSign,upperArmChain} from './motion.mjs';
const {PI,sin}=Math;

export function createFinale({b,bank,joints}){
 // Set the weight over one blade, rise through the knee and then open
 // the reaching arm. The heel check and the gaze lead the final hand.
 function finish(g,state){
  const w=finishWeight(g);
  if(!w)return;
  if(g.choreo?.endHold){
   state.finish=w;state.kind='finish';return;
  }
  const foot=state.support||'R',sign=sideSign(foot);
  const key=sideKey('reach',foot);
  const facing=PI*(-.75+.055*sign);
  const turn=ease(w*1.16),rise=ease((w-.07)/.91);
  const arm=ease((w-.17)/.83);
  state.finish=w;state.kind='finish';state.key=key;
  state.angle+=shortest(facing-state.angle)*turn;
  // The closing toe pick replaces the clearance of the travelling free skate.
  if(state.cushion)state.cushion*=1-rise;
  state.support=foot;
  state.pin=mix(state.pin,.53,turn);
  for(const k of joints){
   const timing=upperArmChain.test(k)?arm:/^(Head|Neck)/.test(k)?turn:rise;
   b[k].quaternion.slerp(bank[key][k],timing);
  }
  const dip=sin(PI*sat(w*1.35))**2*.34;
  const s='.'+foot;
  b['Thigh'+s].rotateX(-.48*dip);
  b['Shin'+s].rotateX(dip);
  b['Foot'+s].rotateX(-.52*dip);
  b.Chest.rotateX(.39*dip);
  b['UpperArm.'+(foot==='L'?'R':'L')].rotateZ(.69*sign*dip);
  if(g.mode==='match'&&g.ceremony>55)bow(state,g.ceremony);
 }

 // The live ceremony has its own clock. Close the free skate from the
 // toe-pick finish before inclining over two blades. The hand approaches
 // the chest a little ahead of the nod, then opens after the head rises.
 function bow(state,now){
  const foot=state.support,free=foot==='R'?'L':'R';
  const mirrored=foot==='L'?'~':'';
  const stand=bank['salute'+mirrored],bend=bank['bow'+mirrored];
  const progress=(start,end)=>ease((now-start)/(end-start));
  const gather=progress(55,94);
  const amount=lag=>progress(90+lag,129+lag)*(1-progress(150+lag,193+lag));
  const incline=amount(0),nod=amount(3),armsIn=amount(-6);
  state.kind='bow';state.key='bow'+mirrored;
  state.pin*=1-gather;
  state.angle+=shortest(-PI*.75-state.angle)*gather;
  for(const k of joints){
   const limb=upperArmChain.test(k),head=k==='Head'||k==='Neck';
   b[k].quaternion.slerp(stand[k],limb?progress(55,100):gather);
   b[k].quaternion.slerp(bend[k],limb?armsIn:head?nod:incline);
  }
  const knee=.42*4*gather*(1-gather);
  b['Thigh.'+free].rotateX(-.41*knee);
  b['Shin.'+free].rotateX(knee);
  b['Foot.'+free].rotateX(-.59*knee);
  b['UpperArm.'+free].rotateZ(sideSign(free)*.22*sin(PI*progress(152,203)));
 }
 return finish;
}
