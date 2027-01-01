import {Quaternion,Vector3} from 'three';

import {choreography} from './generated/elements.mjs';
export const {gestures}=choreography;

// Each shape specifies shoulder elevation, sweep toward the front, elbow
// flexion, upper-arm rotation, wrist drape, and forearm roll in degrees.
// Angles are in the moving chest frame, including on a bent skating knee.
const low=[36,8,15,-6,8,-18],
      oval=[141,19,53,61,11,-18],fold=[44,32,116,22,-6,-14],
      side=[71,-24,8,9,5,-13],front=[96,62,6,15,2,-14];
const rad=Math.PI/180;
const unit=t=>Math.max(0,Math.min(1,t));
function ease(t){t=unit(t);return t*t*(3-2*t)}
const between=(a,b,t)=>a.map((v,i)=>v+(b[i]-v)*t);
const arc=(a,b,c,t)=>{
 const u=1-t;
 return a.map((v,i)=>u*u*v+2*t*u*b[i]+t*t*c[i]);
};

// In an opening gesture the upper arm leads. Ease through the elbow
// before finishing at the wrist, without changing the duration of a beat.
function openingArm(a,b,shoulder,elbow,wrist){
 return a.map((v,i)=>v+(b[i]-v)*(i===2?elbow:i===4?wrist:shoulder));
}

function path(id,t,first,line){
 // The second arm follows slightly later. Finish each extension
 // before even a late accent starts to fade.
 const offset=first ? 0 : .055;
 const shoulder=ease((t-offset)/(line ? .44 : .69));
 const reach=ease((t-offset-.045)/(line ? .46 : .71));
 const wrist=ease((t-offset-.10)/(line ? .44 : .68));
 const f=ease((t-(first ? .015 : .12))/.78);
 const rise=Math.sin(Math.PI*f);
 const late=Math.sin(Math.PI*unit(t-.1));
 switch(id){
  case 'wings':return [76+16*shoulder+4*rise,20-37*shoulder,21-15*reach,14,12-10*wrist,-16];
  case 'crown':return arc([93,37,33,42,14,-20],[156,16,35,40,12,-11],oval,f);
  case 'offering':return openingArm([55,48,61,11,9,-27],[95,72,6,12,-5,-31],shoulder,reach,wrist);
  case 'diagonal':return first?
   [111+33*shoulder,21-11*shoulder,17-11*reach,15,9-8*wrist,-11]:
   [62-17*shoulder,-8-13*shoulder,14-6*reach,5,9-5*wrist,-9];
  case 'embrace':return between([66,23,23,18,11,-12],first?fold:[56,34,115,9,8,-21],ease(f*1.65));
  case 'unfurl':{
   const arm=arc(fold,[74,46,39,29,16,-18],[105,-12,7,12,2,-19],shoulder);
   arm[2]=7+109*(1-reach)**1.6;
   arm[4]=2-8*(1-wrist)+16*wrist*(1-wrist);
   return arm;
  }
  case 'crescent':return first?between([109,26,20,25,7,-18],[143,15,40,60,10,-19],reach):
   [75-10*reach,23-15*reach,16-9*reach,12,11-7*wrist,-15];
  case 'ripple':{
   const a=(t-(first ? .15 : .43))*Math.PI*1.7;
   // A side bend has a quiet lower hand. Pass the wave through
   // the other elbow and wrist without lifting both shoulders.
   if(line==='sideGlide')return first?
    [67+6*Math.sin(a),11-12*f,12-5*reach,11,6-4*late,-14]:
    [113+13*Math.sin(a),14-9*f,21+10*Math.cos(a-.35),38,9*Math.sin(a-1.5),-17];
   return [85+16*Math.sin(a),10-15*f,19+11*Math.cos(a-.35),39,11*Math.sin(a-1.5),-21];
  }
  case 'arrow':return first?between([69,55,18,15,0,12],[98,28,5,12,-2,-10],f):
   between([66,69,78,22,1,-13],[83,-15,118,5,3,-27],f);
  case 'sweep':return first?arc([50,-11,15,-6,8,-18],[53,55,37,9,12,-12],[135,32,8,19,2,-17],reach):side;
  case 'flutter':return arc([71,39,52,41,13,-23],[136,16,32,35,19,-16],
   first?[108,-9,7,16,2,-11]:[82,-17,9,13,5,-13],reach);
  case 'reach':return first?openingArm([65,46,48,10,13,-3],front,shoulder,reach,wrist):
   openingArm(low,[49,-21,8,5,5,-10],shoulder,reach,wrist);
  case 'trail':return [49+16*rise,-28-29*reach,15-8*reach,8,10-5*wrist,-16];
  case 'frame':return first?[56+22*rise,33,95+18*f,55,11,-18]:[76,19-37*f,27,2,7,-16];
  case 'fan':return openingArm([104,60,21,21,6,-18],first?[125,-13,7,12,4,-12]:[61,-26,8,4,6,-10],
   shoulder,reach,wrist);
  case 'star':return between([93,19,14,2,14,-8],[137,6,6,9,1,-11],ease(1.32*reach));
  case 'circle':return arc([68,44,42,21,10,-15],[195,29,39,49,10,-12],[90,-14,8,9,5,-12],f);
  case 'hush':return between([61,14,39,15,7,-13],[51,15,45,0,13,-24],ease(1.45*f));
 }
}

const x=new Vector3(1,0,0),y=new Vector3(0,1,0),z=new Vector3(0,0,1);
const down=new Vector3(0,-1,0);
// Scratch rotations are consumed by the joints synchronously, including
// during replay seeks. No temporary quaternions escape the pose solve.
const identity=new Quaternion(),chest=new Quaternion(),delta=new Quaternion();
const clavicle=new Quaternion(),arm=new Quaternion(),lower=new Quaternion(),hand=new Quaternion();
const rotation=(axis,a)=>delta.setFromAxisAngle(axis,a*rad);
const correction=new WeakMap();
function rest(joint){
 if(!correction.has(joint)){
  correction.set(joint,new Quaternion().setFromUnitVectors(joint.position.clone().normalize(),down));
 }
 return correction.get(joint);
}

// Remove each segment's rest offset before converting to parent space.
// The hand inherits the lower-arm roll but keeps its own flexion.
function articulate(b,side,angles,w,frame){
 const [lift,sweep,bend,twist,drape,roll]=angles;
 const sign=side==='L'?1:-1,part=k=>b[k+'.'+side];
 clavicle.copy(rotation(y,-sign*sweep*.14)).multiply(rotation(z,sign*Math.max(0,lift-32)*.18));
 arm.copy(rotation(y,-sign*sweep)).multiply(rotation(z,sign*lift)).multiply(rotation(y,sign*twist));
 lower.copy(arm).multiply(rotation(x,-bend)).multiply(rotation(y,sign*roll));
 hand.copy(lower).multiply(rotation(z,-sign*drape));
 arm.multiply(rest(part('Forearm')));
 lower.multiply(rest(part('Hand')));
 part('Shoulder').quaternion.slerp(clavicle,w);
 clavicle.invert();
 if(frame)clavicle.multiply(frame);
 part('UpperArm').quaternion.slerp(clavicle.multiply(arm),w);
 part('Forearm').quaternion.slerp(arm.invert().multiply(lower),w);
 part('Hand').quaternion.slerp(lower.invert().multiply(hand),w);
}

// Share one arm line across weight transfers. The collarbones still move
// with the chest but the reach is mostly in the skating frame, so the blade
// can switch sides several times before the leading hand changes.
export function glideArms(b,g,drive){
 const phase=g.now*Math.PI/144;
 const frame=b.UpperChest.getWorldQuaternion(chest).invert().slerp(identity,.09);
 const open=Math.cos(2*phase-.55);
 for(const side of ['L','R']){
  const sign=side==='L'?1:-1;
  const lead=sign*Math.sin(phase);
  const trail=sign*Math.sin(phase-.21);
  const tilt=g.foot?(g.foot===side?1:-1)*(1-drive):0;
  // The leading elbow rounds inward before the wrist extends. The other
  // hand trails the hip, with both hands low as they pass through second.
  const lift=(g.foot?65:52)+drive*5+lead*11-open*3+tilt*4;
  const sweep=-9+lead*(g.back?-23:28)+tilt*13;
  const bend=10+9*(1-lead*lead)+2*trail+drive*1.5;
  articulate(b,side,[lift,sweep,bend,18+9*lead,5+4*(1-trail*trail),-19+6*trail],1,frame);
 }
}

// Denials have no motion lock. Check the push on a slow blade, or let
// the shoulders and head sink under fatigue. Release on the next action
// through its normal input mark, leaving the skating edge unchanged.
export function checkAttempt(b,g,duration,state){
 const {at,reason}=g.shortage;
 const t=(g.now-at)/duration;
 // A push on the refusal tick already shows the recovery. Do not fold
 // a check into that stroke only to drop it as its 18 ticks expire.
 if(g.motion?.kind==='stroke'&&g.motion.start===at)return;
 if(t<=0||t>=1||g.air||g.twizzle||g.choreo?.manual||g.motion?.start>at||
    g.spin?.start>at||g.poseAt>at||g.strokeEnd>at||g.spinExit?.at>at)return;
 const slow=reason==='speed',peak=reason==='stamina' ? .47 : .31;
 const dip=ease(t/peak)*ease((1-t)/(1-peak));
 const trailing=ease((t-.09)/peak)*ease((1-t)/(.9-peak));
 const free=!g.spin&&g.pose==='neutral';
 if(reason==='support'){
  if(!state||g.foot||g.spin||g.motion)return;
  // Wind up over two blades and stop short of rotation. A held eagle,
  // Bauer or lunge keeps its stance while the shoulders check the turn.
  if(free){
   state.spinDip=dip;
   b.Spine.rotateX(.15*dip);
   for(const side of ['L','R'])if(g.arms[side]==='free')
    articulate(b,side,[50,48,43,12,9,-9],trailing*.87);
  }
  b.Chest.rotateY(g.shortage.sign*.26*trailing);
  b.UpperChest.rotateX(.09*dip);
  b.Neck.rotateX(.1*trailing);
  return;
 }
 if(free){
  // Flex hip, knee and ankle together so the skate doesn't pitch.
  const flex=dip*(slow?.27:.18);
  for(const s of ['L','R']){
   b['Thigh.'+s].rotateX(-flex);
   b['Shin.'+s].rotateX(2*flex);
   b['Foot.'+s].rotateX(-flex);
   if(g.arms[s]==='free'){
    const reach=s===(g.foot||'L');
    const aim=slow?(reach?[86,47,18,12,10,0]:[52,-44,18,-8,9,0]):[26,15,24,12,11,0];
    articulate(b,s,aim,trailing*.87);
   }
  }
  b.Spine.rotateX(dip*(slow?.15:.23));
  if(slow)b.Chest.rotateY((g.foot==='R'?1:-1)*.22*trailing);
 }
 // A tucked or caught pose must keep its grip and loaded knee intact.
 b.UpperChest.rotateX((slow?.035:.12)*dip*(free?1:.45));
 b.Neck.rotateX((slow?-.14:.18)*trailing);
 b.Head.rotateX((slow?-.08:.18)*trailing);
}

const twists={arrow:-.39,reach:-.31,unfurl:-.25,fan:.22,ripple:.17,sweep:-.22};
const bends={crescent:.24,diagonal:.13,frame:-.09,ripple:.11};
const pitches={embrace:.14,hush:.16,trail:.1,star:-.12,crown:-.1,unfurl:-.15};

// A diagonal or a long wing can counterbalance the chest. Keep yaw
// with the torso so the skater can still turn into the reach.
const balance={wings:.68,diagonal:.35,reach:.64,offering:.52,fan:.37,crescent:.68,trail:.28,star:.35};
const vertical=new Vector3();
function armFrame(b,gesture,line,overSupport){
 let share=balance[gesture];
 if(line==='sideGlide'){
  if(gesture==='ripple')share=.57;
  // A selected arc on the low shoulder must clear the tilted head.
  if(gesture==='crescent'&&overSupport)share=.32;
 }
 if(!line||!share)return;
 vertical.copy(y).applyQuaternion(b.UpperChest.getWorldQuaternion(chest).invert());
 return chest.setFromUnitVectors(y,vertical).slerp(identity,1-share);
}

export function applyGesture({b,bank,arms,gesture,weight,phase,lead,line,support,manual}){
 if(!(weight>0)||!Object.hasOwn(gestures,gesture))return;
 // In an automatic crescent the free side curves over the head.
 // The editor's explicit choice of leading hand always takes precedence.
 const arcSide=manual&&line==='sideGlide'&&gesture==='crescent'&&support?
  (support==='L'?'R':'L'):lead;
 const t=unit(phase),w=unit(weight),s=arcSide==='L'?1:-1;
 const f=ease((t-.1)/.78),crest=Math.sin(f*Math.PI);
 const twist=twists[gesture]??-.11;
 // The side-glide pose already supplies the bend. A second full
 // roll here sends the low hand back underneath the skater.
 const bend=(bends[gesture]??.038)*(line==='sideGlide' ? .25 : 1);
 // Extend the chest when the skating knee is folded up to the hands.
 const pitch=line==='shootduck'&&gesture==='embrace'?-.21:pitches[gesture]??-.045;
 b.Chest.rotateY(s*w*twist*(f*1.42-.42));
 b.Chest.rotateZ(s*w*bend*crest);
 b.UpperChest.rotateX(w*pitch*(.45+.55*crest));
 const frame=armFrame(b,gesture,line,arcSide===support);
 articulate(b,'L',path(gesture,t,arcSide==='L',line),w,frame);
 articulate(b,'R',path(gesture,t,arcSide==='R',line),w,frame);
 // Relax the fingers as the arm opens. Only finger joints are sampled
 // from the pose bank, leaving the shoulder and wrist trajectories intact.
 const hands=gesture==='embrace'||gesture==='arrow'?bank.port:bank.lift;
 for(const k of arms)if(/^(Thumb|Index|Middle|Ring|Little)/.test(k))b[k].quaternion.slerp(hands[k],w);
}

