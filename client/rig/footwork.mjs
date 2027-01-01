// Step targets are blade placements, in millimetres in the skater's frame.
// +X is anatomical left, +Z is forward. The simulation owns all timing,
// support changes and yaw signs. No state is integrated by this sampler.
import {Matrix4,Quaternion,Vector3} from 'three';
import {METRES} from './model.mjs';
import {radians as degree, X, Y, Z} from './axes.mjs';
import {bladeHeight} from './rig-poses.mjs';
import {applyGesture} from '../gestures.mjs';

const {sin,cos,PI,min,max,sqrt}=Math;
export const stepRecovery=47;
const xyz=(x,y,z)=>new Vector3(x,y,z);
const side=s=>s>0?'L':'R';
const sign=id=>id==='L'?1:-1;
const roll=(s,edge)=>s*(edge==='Inside'?1:-1);
const flat=x=>min(1,max(0,x));
const ease=x=>{x=flat(x);return x*x*(3-2*x)};
const skate=(s,yaw,pitch,edge)=>Y(yaw).multiply(Z(edge)).multiply(X(pitch)).multiply(Y(-s*.177/degree));
const rocker=(s,shoe,unit)=>xyz(s*2.28,-72,12.8).applyQuaternion(shoe).multiplyScalar(unit);

// Prescribe the airborne ankle in the skater’s travel frame. A small
// knee angle gives the line its length. If the toe would drag, reach
// farther sideways instead of forcing the foot back through the ice.
export function freeRunner(b,unit,hips,height,shift,id,x,z,yaw,pitch,flex,minGap){
 const s=sign(id),mm=unit/(1000*METRES);
 const shoe=skate(s,yaw,pitch,0),centre=rocker(s,shoe,unit);
 const sole=bladeHeight(new Matrix4().makeRotationFromQuaternion(shoe),id,unit);
 const hip=b['Thigh.'+id].position.clone().applyQuaternion(hips).divideScalar(mm);
 const a=b['Shin.'+id].position.length()/mm,c=b['Foot.'+id].position.length()/mm;
 const r2=a*a+c*c+2*a*c*cos(flex*degree)-(z-hip.z)**2;
 const h=height+hip.y+sole/mm;
 // Round the transition from a clearance-limited reach to a free
 // swing. A hard switch here gives the ankle a sideways kick.
 const aim=max(0,s*(x-hip.x-shift)),required=sqrt(max(0,r2-(h-minGap)**2));
 const blend=72,dx=max(aim,required)+max(0,blend-Math.abs(aim-required))**2/(4*blend);
 const gap=h-sqrt(max(0,r2-dx*dx));
 return [hip.x+shift+s*dx+centre.x/mm,z+centre.z/mm,gap,yaw,pitch,0];
}

// Solve each pivot and check once at this rig scale. The knee plane follows
// the open hip. Include the pick and rocker profile in the height so
// both blades plant at an exchange.
export function legs(b,unit,pelvis,left,right,hips=null){
 const q={Hips:new Quaternion()},mm=unit/(1000*METRES);
 for(const s of [1,-1]){
  const id='.'+side(s),thigh='Thigh'+id,shin='Shin'+id,boot='Foot'+id;
  const [x,z,gap,yaw,pitch,edge=0,flex]=s===1?left:right;
  const shoe=skate(s,yaw,pitch,edge);
  const sole=bladeHeight(new Matrix4().makeRotationFromQuaternion(shoe),side(s),unit);
  const foot=xyz(x*mm,(gap-pelvis)*mm-sole,z*mm);
  if(hips){
   // A moving push specifies the centre of the runner in the travel
   // frame. Account for the boot's roll about that point and an open hip.
   const centre=rocker(s,shoe,unit);
   foot.sub(centre.setY(0)).sub(b[thigh].position.clone().applyQuaternion(hips));
  }else foot.sub(b[thigh].position);
  const a=b[shin].position.length(),c=b[boot].position.length();
  // Once the skate is unloaded, let it rise along the arc of the leg.
  // Clamping an overlong reach to a straight chain snaps the knee shut.
  if(flex!=null){
   const length2=a*a+c*c+2*a*c*cos(flex*degree);
   foot.y=max(foot.y,-sqrt(max(0,length2-foot.x**2-foot.z**2)));
  }
  const distance=min(a+c,foot.length()),axis=foot.normalize();
  // A backward push points the toe inward but keeps the bent knees apart.
  const heading=hips&&s*yaw<0?max(s*yaw,-4)*s:yaw;
  const outside=xyz(sin(heading*degree),0,cos(heading*degree)).cross(axis).normalize();
  const pole=axis.clone().cross(outside);
  const projected=(distance*distance+a*a-c*c)/(2*distance);
  const knee=axis.clone().multiplyScalar(projected).addScaledVector(pole,sqrt(max(0,a*a-projected*projected)));
  const segment=(v,end)=>{
   const up=v.normalize().negate(),front=outside.clone().cross(up);
   const rest=new Quaternion().setFromUnitVectors(b[end].position.clone().normalize(),xyz(0,-1,0));
   return new Quaternion().setFromRotationMatrix(new Matrix4().makeBasis(outside,up,front)).multiply(rest);
  };
  const lower=segment(axis.multiplyScalar(distance).sub(knee),boot);
  q[thigh]=segment(knee,shin);
  q[shin]=q[thigh].clone().invert().multiply(lower);
  q[boot]=lower.invert().multiply(shoe);
  if(hips)q[thigh].premultiply(hips.clone().invert());
 }
 return q;
}

// [lateral, forward, blade clearance, heading, toe pitch, edge].
// Each pair is the loaded blade and the moving blade. A three and a
// bracket run on one lobe, a rocker and a counter change lobes. Only the
// former pair passes through a flat. The pivot moves from the front of
// the runner to the heel when entering backwards.
function makeKeys(b,unit,m){
 const k=m.stepKey,s=sign(m.fromFoot),e=sign(m.toFoot),f=m.fromBack?-1:1;
 const a=roll(s,m.fromEdge),z=roll(e,m.toEdge);
 const pose=(support,height,load,free)=>support>0?legs(b,unit,height,load,free):legs(b,unit,height,free,load);
 const one=(height,free,edge=0)=>pose(s,height,[s*12,0,0,0,f*3,edge],free);
 const exchange=(height,old,next)=>pose(s,height,old,next);
 const check=(height,free,depth=14)=>({
  q:pose(e,height,[e*4+z*89,22,0,0,0,z*depth],free),
  forward:free[1]>0
 });
 // Give the solver a minimum clearance, a toe point and a soft knee.
 // With each change of edge depth the unloaded skate adjusts its height
 // to keep that line instead of pulling the heel up under the hip.
 const reach=(width,forward,turn,pitch,bend)=>[-e*width,forward,30,-e*turn,pitch,0,bend];
 switch(k){
  case 'three':
   return {pivot:one(895,[-s*90,-92,59,-s*17,35]),
    exit:check(817,reach(226,-562,14,80,11))};
  case 'bracket':
   return {pivot:one(865,[-s*106,105,118,-s*27,37]),
    exit:check(762,reach(533,-297,29,32,13))};
  case 'rocker':
   // A swing passes close to the ankle. The free leg then reaches out
   // low on the exit curve, in front on the forward-to-backward turn.
   return {pivot:one(889,[-s*128,115*f,168,-s*15,41],10*a),
    exit:check(844,reach(256,574*f,17,f>0?-15:81,11),17)};
  case 'counter':
   return {pivot:one(873,[-s*131,-110*f,70,-s*24,32],11*a),
    exit:check(790,reach(381,-468*f,17,f>0?68:-9,12),18)};
  case 'mohawk':
   // Heels meet, toes apart. Both soles carry the same edge type.
   return {pivot:exchange(830,[s*108,18*f,0,s*84,0,a*10],[-s*108,-18*f,0,-s*84,0,z*10]),
    exit:check(835,reach(205,-529,22,73,12))};
  case 'choctaw':
   // Offset the heels across the tracing, sink at the exchange and
   // rise from the opposite edge with a wider checking leg.
   return {pivot:exchange(743,[s*82,-98*f,0,s*78,0,a*12],[-s*82,98*f,0,-s*78,0,z*12]),
    exit:check(808,reach(518,-304,26,37,13),18)};
  case 'chasse':
   return {pivot:exchange(806,[s*57,0,0,0,0,a*8],[-s*57,0,0,0,0,z*8]),
    exit:check(885,[-e*143,-37,191,-e*6,35],9),extend:check(885,reach(202,-445,15,67,12),9)};
  case 'crossRoll':
   // Forward rolls cross over the skate. Backward rolls place the
   // incoming blade behind it. Stagger the runners by over one length.
   return {pivot:exchange(793,[-s*67,-169*f,0,-s*5,0,-s*9],[s*67,169*f,0,s*5,0,z*9]),
    exit:check(817,reach(348,-500*f,18,f>0?71:-10,11),18)};
  case 'toeStep':
   return {pivot:exchange(916,[s*92,-66*f,0,0,43],[-s*92,54*f,0,-s*10,43]),
    exit:check(887,[-e*163,78,331,-e*28,67],10),extend:check(887,reach(269,486*f,18,f>0?-5:69,12),10)};
  case 'curve':case 'reverseCurve':
   return {exit:check(771,reach(351,-509,18,72,12),20)};
  default:return null;
 }
}

// The shoulders oppose the stepping leg, then the leading arm unfurls
// into the following edge. Link long passages by changing the port de
// bras on every second pair, never by restarting on render frames.
const incline={choctaw:.38,bracket:.22,crossRoll:.27,rocker:-.16,counter:.14,toeStep:-.18};
const camber={crossRoll:.28,choctaw:-.21,rocker:.16,counter:-.20,mohawk:.08};
const accents={
 three:['wings','fan'],bracket:['arrow','frame'],rocker:['crescent','star'],
 counter:['diagonal','sweep'],mohawk:['fan','wings'],choctaw:['sweep','arrow'],
 chasse:['frame','offering'],crossRoll:['trail','diagonal'],toeStep:['crown','star'],
 curve:['ripple','trail'],reverseCurve:['diagonal','ripple'],twizzle:['crown','crescent']
};

export function createFootwork({b,unit,bank,arms,stance,blendTo}){
 const poses=new Map(),parent=new Quaternion(),pivotYaw=new Quaternion(),up=xyz(0,1,0);
 function resolved(m){
  if(!m.fromFoot||!m.toFoot)return null;
  const id=m.stepKey+m.fromFoot+m.toFoot+m.fromEdge+m.toEdge+Number(m.fromBack);
  if(!poses.has(id))poses.set(id,makeKeys(b,unit,m));
  return poses.get(id);
 }
 function gather(foot,flex,open=0){
  b['Thigh.'+foot].rotateX(-.54*flex);
  if(open)b['Thigh.'+foot].rotateZ(sign(foot)*open);
  b['Shin.'+foot].rotateX(flex);
  b['Foot.'+foot].rotateX(-.46*flex);
 }
 function line(g,previous,state){
  const r=g.stepRun;
  // Scoring retains the step after another transfer takes over. Keep the
  // old exit suppressed when that transfer clears on its final tick.
  if(!r||!g.foot||g.spin||g.pose!=='neutral'||g.grip||g.last?.at>=r.start||
     g.strokeEnd>r.start||g.poseAt>r.start||g.motion&&g.motion.start!==r.start||
     previous?.transferTicks&&previous.now>r.start||
     r.toFoot&&r.toFoot!==g.foot||r.toEdge&&r.toEdge!==g.edge)return;
  const k=r.kind==='twizzle'?'twizzle':r.stepKey,armsPath=accents[k];
  if(!armsPath)return;
  const age=g.now-r.start,twirl=k==='twizzle';
  const release=twirl?r.exit??Infinity:r.start+r.duration;
  if(age<0||g.now>=release+stepRecovery)return;
  const lead=r.turnSign||g.twizzle?.sign||sign(g.foot);
  const u=flat(age/(twirl?49:28));
  const weight=1-ease((g.now-release)/stepRecovery);
  const pose=twirl?null:resolved(r);
  if(pose){
   // A chassé or a toe step shows the lifted knee for one beat. Open
   // it on the following edge instead of holding it under the body.
   const since=g.now-release,hold=16;
   const target=pose.extend??pose.exit;
   const strength=1-ease((since-hold)/(stepRecovery-hold));
   if(state&&k==='rocker'&&target.forward)state.rockerReach=strength;
   blendTo(target.q,strength,stance);
   if(pose.extend)blendTo(pose.exit.q,1-ease(since/hold),stance);
   // An immediate curve can carry a front extension straight past
   // the skating ankle. Route the toe around it before the two stances
   // blend. The incoming stance contributes the other half of the arc.
   const slow=1-ease(g.speed/30);
   if(r.kind==='curve'&&since<0&&r.fromFoot===r.toFoot){
    const prior=previous?.stepRun,last=prior&&resolved(prior);
    const front=(last?.extend??last?.exit)?.forward;
    const opening=front?1-ease((previous.now-prior.start-prior.duration-hold)/24):0;
    const swing=max(.62*slow,opening)*(1-ease(age/r.duration));
    if(swing)gather(side(-sign(g.foot)),.72*swing,.88*swing);
   }
   const carry=ease((since-hold)/11)*ease((stepRecovery-since)/6);
   if(carry){
    // Fan the swing past the skating ankle. Most exits already trail
    // the hip and only need a small softening on the return.
    const bend=(target.forward?.17:.07)+.28*slow;
    const open=(target.forward?.42:.06)+.115*slow;
    gather(side(-sign(g.foot)),carry*bend,carry*open);
   }
  }else if(twirl&&g.twizzle&&!g.twizzle.single){
   // Gather a knee on the first revolution and open into a different
   // position for the next. The second leg does not touch the ice.
   const turn=sign(g.foot)*r.turnSign<0?'ankleGlide':'passeGlide';
   const rise=ease((age-9)/33);
   const mirrored=turn+(g.foot==='R'?'~':'');
   blendTo(bank[mirrored],.89*rise,stance);
  }
  // Releasing a catch can put the elbow half a turn from a moving
  // gesture. Open through a fixed, ungripped line so shortest-arc
  // interpolation cannot reverse on successive frames.
  const releaseHold=previous?.now===r.start&&previous.pose!=='neutral';
  const open=releaseHold?ease((age-(r.duration??15)-5)/14):1;
  if(open<1)blendTo(bank[g.foot==='L'?'glide':'glide~'],1-open,arms);
  applyGesture({b,bank,arms,gesture:armsPath[Math.floor(r.index/4)%2],phase:u,
   lead:side(lead),weight:open*weight*(twirl?.72:.95)});
  b.Spine.rotateZ(-lead*weight*(k==='crossRoll'?.18:.063));
  b.Head.rotateX(-weight*(twirl?.11:.058));
  b.Head.rotateY(lead*weight*.091);
 }

 function pivot(m,t,from,dest,long){
  const pose=resolved(m);
  if(!pose?.pivot)return;
  // No invented airtime. Only the skate changing its load clears the
  // ice. Gather the incoming leg before passing the outgoing blade.
  const prev=t<.5,swap=m.fromFoot!==m.toFoot;
  const half=prev?2*t:2*(1-t),w=ease(half);
  const origin=prev?from.q:dest;
  if(long&&!swap){
   // Unwind a vertical split over the entire transfer. Forcing the ankle
   // into the compact pivot by halfway would double its peak speed.
   blendTo(pose.pivot,.18*sin(PI*t)**2,stance);
  }else{
   for(const name of stance)b[name].quaternion.slerpQuaternions(origin[name],pose.pivot[name],w);
   const free=prev?m.toFoot:m.fromFoot,crest=4*w*(1-w);
   if(swap){
    const cross=m.stepKey==='crossRoll';
    const lift=prev?(cross?.65:.47):(pose.extend?.13:.36);
    gather(free,crest*lift,crest*(cross?.30:.094));
    if(cross){
     const ahead=crest*(prev!==m.fromBack?.235:-.235);
     b['Thigh.'+free].rotateX(-ahead);
     b['Foot.'+free].rotateX(ahead);
    }
    if(cross&&m.fromEdge==='Inside'&&prev){
     // From an inside approach, roll to the outside before crossing.
     b['Foot.'+m.fromFoot].rotateZ(-sign(m.fromFoot)*.158*ease(t/.16)*ease((.5-t)/.32));
    }
   }else{
    gather(side(-sign(m.fromFoot)),crest*(prev?.28:.07),.096*crest);
    // Delay the blade a little behind the shoulders. Release it quickly
    // through the cusp without disturbing its edge or heel pressure.
    const leg='.'+m.fromFoot;
    const offset=-m.turnSign*.50*sin(PI*t)**2*sin(2*PI*t);
    parent.copy(b.Hips.quaternion).multiply(b['Thigh'+leg].quaternion).multiply(b['Shin'+leg].quaternion);
    pivotYaw.setFromAxisAngle(up,offset).multiply(parent).premultiply(parent.invert());
    b['Foot'+leg].quaternion.premultiply(pivotYaw);
   }
  }
  const accent=sin(PI*t)**2,direction=m.turnSign||sign(m.toFoot);
  const swivel=accent*(m.reverse?-.24:.17)*direction;
  b.Spine.rotateY(swivel*.45);
  b.Chest.rotateY(swivel*.55);
  b.Spine.rotateX(accent*(incline[m.stepKey]??.044));
  b.Chest.rotateZ(accent*direction*(camber[m.stepKey]??0));
  b.Neck.rotateX(-.52*accent*(incline[m.stepKey]??0));
  b.Head.rotateY(direction*.025*accent-.68*swivel);
  return true;
 }
 return {line,pivot,gather};
}
