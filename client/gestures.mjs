import {Quaternion,Vector3} from 'three';

import {choreography} from './generated/elements.mjs';
export const {gestures}=choreography;

// Each shape specifies shoulder elevation, sweep toward the front, elbow
// flexion, upper-arm rotation, wrist drape, and forearm roll in degrees.
// Angles are in the moving chest frame, including on a bent skating knee.
const low=[36,8,15,-6,8,-18],
      oval=[137,26,56,48,14,-16],fold=[44,32,116,22,-6,-14],
      side=[68,-28,11,4,6,-12],front=[92,76,9,17,4,-12];
const rad=Math.PI/180;
const unit=t=>Math.max(0,Math.min(1,t));
function ease(t){t=unit(t);return t*t*(3-2*t)}
const between=(a,b,t)=>a.map((v,i)=>v+(b[i]-v)*t);
const arc=(a,b,c,t)=>{
 const u=1-t;
 return a.map((v,i)=>u*u*v+2*t*u*b[i]+t*t*c[i]);
};

// Phase is supplied by the simulation. The leading arm sets the accent,
// with a slight delay in its partner and another delay at the wrist.
// Start the low arm above the free thigh. In a held Pose, the thigh
// swings up before the other arm takes over the lead.
function path(id,t,first){
 const f=ease((t-(first ? .015 : .12))/.78);
 const rise=Math.sin(Math.PI*f);
 const late=Math.sin(Math.PI*unit(t-.1));
 switch(id){
  case 'wings':return [71+20*rise,21-44*f,12+9*(1-rise),12,14-15*late,-16];
  case 'crown':return arc([93,37,33,42,14,-20],[156,16,35,40,12,-11],oval,f);
  case 'offering':return between([55,48,61,11,9,-27],[91,79,6,11,-7,-33],f);
  case 'diagonal':return first?[115+31*f,22-13*f,8,12,9-14*late,-9]:[53-21*f,-9-16*f,12,-12,11,12];
  case 'embrace':return between([66,23,23,18,11,-12],first?fold:[56,34,115,9,8,-21],ease(f*1.65));
  case 'unfurl':return arc(fold,[69,42,48,35,20,-19],[104,-13,12,8,-6,-21],f);
  case 'crescent':return first?between([115,23,16,20,3,-18],oval,f):[68-18*f,42-21*f,25,11,11,-17];
  case 'ripple':{
   const a=(t-(first ? .15 : .43))*Math.PI*1.7;
   return [84+18*Math.sin(a),10-15*f,19+10*Math.cos(a-.35),39,14*Math.sin(a-1.5),-21];
  }
  case 'arrow':return first?between([69,55,18,15,0,12],[98,28,5,12,-2,-10],f):
   between([66,69,78,22,1,-13],[83,-15,118,5,3,-27],f);
  case 'sweep':return first?arc([50,-11,15,-6,8,-18],[48,56,39,7,8,-9],[134,40,14,21,-8,-17],f):side;
  case 'flutter':return arc([71,39,52,41,13,-23],[136,16,32,35,19,-16],
   first?[108,-9,12,16,-6,-11]:[82,-17,16,13,10,-13],f);
  case 'reach':return first?between([65,46,60,7,16,11],front,f):between(low,[26,-25,12,-7,7,7],f);
  case 'trail':return [28+31*rise,-29-42*f,14-7*f,6,18*f,-16];
  case 'frame':return first?[56+22*rise,33,95+18*f,55,11,-18]:[76,19-37*f,27,2,7,-16];
  case 'fan':return between([104,60,21,21,6,-18],first?[126,-13,16,11,4,-8]:[57,-31,9,0,9,-3],f);
  case 'star':return between([93,19,14,2,14,-8],[137,5,8,2,-6,-10],ease(1.55*f));
  case 'circle':return arc([68,44,42,21,10,-15],[194,29,38,44,10,-12],[88,-14,18,8,6,-10],f);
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
  const bend=19+5*open+5*trail+drive*4;
  articulate(b,side,[lift,sweep,bend,18+9*lead,9-5*trail,-22+7*trail],1,frame);
 }
}

// Denials have no motion lock. Check the push on a slow blade, or let
// the shoulders and head sink under fatigue. Release on the next action
// through its normal input mark, leaving the skating edge unchanged.
export function checkAttempt(b,g,duration){
 const {at,reason}=g.shortage;
 const t=(g.now-at)/duration;
 // A push on the refusal tick already shows the recovery. Do not fold
 // a check into that stroke only to drop it as its 18 ticks expire.
 if(g.motion?.kind==='stroke'&&g.motion.start===at)return;
 if(t<=0||t>=1||g.air||g.twizzle||g.choreo?.manual||g.motion?.start>at||
    g.spin?.start>at||g.poseAt>at||g.strokeEnd>at||g.spinExit?.at>at)return;
 const slow=reason==='speed',peak=slow?.31:.47;
 const dip=ease(t/peak)*ease((1-t)/(1-peak));
 const trailing=ease((t-.09)/peak)*ease((1-t)/(.9-peak));
 const free=!g.spin&&g.pose==='neutral';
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

export function applyGesture({b,bank,arms,gesture,weight,phase,lead,overKnee=false}){
 if(!(weight>0)||!Object.hasOwn(gestures,gesture))return;
 const t=unit(phase),w=unit(weight),s=lead==='L'?1:-1;
 const f=ease((t-.1)/.78),crest=Math.sin(f*Math.PI);
 const twist=twists[gesture]??-.11;
 const bend=bends[gesture]??.038;
 // Extend the chest when the skating knee is folded up to the hands.
 const pitch=overKnee&&gesture==='embrace'?-.21:pitches[gesture]??-.045;
 b.Chest.rotateY(s*w*twist*(f*1.42-.42));
 b.Chest.rotateZ(s*w*bend*crest);
 b.UpperChest.rotateX(w*pitch*(.45+.55*crest));
 articulate(b,'L',path(gesture,t,lead==='L'),w);
 articulate(b,'R',path(gesture,t,lead==='R'),w);
 // Relax the fingers as the arm opens. Only finger joints are sampled
 // from the pose bank, leaving the shoulder and wrist trajectories intact.
 const hands=gesture==='embrace'||gesture==='arrow'?bank.port:bank.lift;
 for(const k of arms)if(/^(Thumb|Index|Middle|Ring|Little)/.test(k))b[k].quaternion.slerp(hands[k],w);
}

