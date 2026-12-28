// Layer authored glides, gestures and gaze over the travelling pose.
import {Quaternion} from 'three';
import {lines,samplePassage} from '../phrases.mjs';
import {applyGesture} from '../gestures.mjs';
import {applyGlideSwing} from './poses.mjs';
import {base} from './rig-poses.mjs';
import {TAU,mix,shortest,vec,sideKey,sideSign} from './motion.mjs';
const {PI,cos,min,max}=Math;

export function createPassage({b,bank,arms,current,blendTo,pair}){
 const rotationStep=new Quaternion();
 // A short passage keeps the knees soft. A longer one has time for a
 // sustained free-leg position before the next entry. On two feet only the
 // upper body moves, so a quiet edge never invents an additional stroke.
 const upperJoints=['Chest','UpperChest','Neck','Head',...arms];
 const expressive=upperJoints.map(()=>new Quaternion());
 function express(a){
  const {phase,upper,gesture,gaze,lead}=a;
  if(upper<=0)return;
  applyGesture({b,bank,arms,gesture,weight:upper,phase,lead,overKnee:lines[a.i]==='shootduck'});
  if(!gaze)return;
  // Work in the local skating frame, independent of the spectator camera.
  const dir=b.Head.getWorldDirection(vec());
  const sign=sideSign(lead);
  const yaw=({L:.63,R:-.63,lead:sign*.65,away:-sign*.89,sweep:sign*.78*cos(PI*phase)})[gaze]||0;
  const pitch=gaze==='low'?.37:gaze==='high'?-.34:gaze==='lead'?-.09:0;
  const y=upper*max(-.91,min(.91,shortest(yaw-Math.atan2(dir.x,dir.z))));
  const x=upper*max(-.58,min(.58,pitch+Math.asin(max(-1,min(1,dir.y)))));
  b.Neck.rotateY(y*.46);b.Neck.rotateX(x*.4);
  b.Head.rotateY(y*.54);b.Head.rotateX(x*.6);
 }
 // The blend back to a glide would drag a forward extension across the
 // ice. Fold only as far as the leg actually travelled before key-up.
 function recoverLine(prev,phase){
  const cue=samplePassage(prev);
  if(!cue)return;
  const [a,next,u]=cue;
  const amount={shootduck:1.43,tenduGlide:1,riseGlide:.56,developpeGlide:1.3};
  const reach=v=>v.weight*(amount[lines[v.i]]||0);
  const fold=4*phase*(1-phase)*mix(reach(a),reach(next||a),u);
  const low=v=>lines[v.i]==='shootduck'?v.weight:0;
  const lift=fold*(.53+.18*(1-phase)*mix(low(a),low(next||a),u));
  const leg=prev.foot==='L'?'.R':'.L';
  b['Thigh'+leg].rotateX(-lift);
  b['Shin'+leg].rotateX(fold);
  b['Foot'+leg].rotateX(lift-fold);
 }
 function choreograph(g){
  const cue=samplePassage(g);
  if(!cue)return;
  const [a,next,u]=cue,c=next||a,cross=next?u:0;
  const k=sideKey(lines[a.i],g.foot||'L'),k2=sideKey(lines[c.i],g.foot||'L');
  const gesture=mix(a.weight,c.weight,cross);
  const drift=mix(a.drift*a.weight,c.drift*c.weight,cross);
  const idle=current();
  if(!g.foot){
   // Blend from the same arm pair on each side of a phrase boundary.
   for(const joint of arms){
    const q=rotationStep.slerpQuaternions(bank[k][joint],bank[k2][joint],cross);
    b[joint].quaternion.slerp(q,gesture);
   }
   b.Spine.rotateX(.1*gesture);b.Chest.rotateY(.19*drift);
   b.Head.rotateY(.13*drift);
   if(g.choreo.manual){
    // Bend through the transitions, rising on the accent. Counter-rotate
    // both ankles to keep the blades level during a two-foot glide.
    const flex=gesture*(.11+.14*mix(cos(TAU*a.phase),cos(TAU*c.phase),cross));
    for(const side of ['L','R']){
     b['Thigh.'+side].rotateX(-flex);
     b['Shin.'+side].rotateX(2*flex);
     b['Foot.'+side].rotateX(-flex);
    }
   }
  }else{
   pair(bank[k],bank[k2],cross,k,k2);
   blendTo(idle,1-gesture);
   const share=name=>gesture*((base(k)===name?1-cross:0)+(base(k2)===name?cross:0));
   const duck=share('shootduck'),fan=share('fanGlide');
   const free=g.foot==='L'?'R':'L';
   // Advance the knee before the toe swings past the support. The old
   // straight-leg interpolation struck the ice on both entry and exit,
   // forcing the contact solver to hinge the knee in a single tick.
   const fold=4*duck*(1-duck),side=4*fan*(1-fan);
   const high=share('attitudeGlide')*duck**3*9;
   b['Thigh.'+free].rotateX(-(.69+.33*duck)*fold-.26*high);
   b['Shin.'+free].rotateX(1.43*fold+.22*side);
   b['Foot.'+free].rotateX(-.64*fold);
   b['Thigh.'+free].rotateZ((.10*fold+.07*side)*sideSign(free));
   applyGlideSwing(b,free,share);
   const arc=share('port')*mix(a.arc,c.arc,cross);
   b.Chest.rotateY(.06*drift+.15*arc);
   b['UpperArm.'+free].rotateZ(-sideSign(free)*(.11*drift+.27*arc));
   b['UpperArm.'+g.foot].rotateY(.16*arc);
  }
  // The full-body bank supplies its own arms for a natural line. With
  // directed arms, start the reach on the travelling edge itself. Passing
  // through both the bank pose and a gesture creates two competing arcs.
  const directed=p=>p.gesture&&p.gesture!=='natural'?1:0;
  blendTo(idle,mix(directed(a),directed(c),cross),arms);
  if(!cross)express(a);
  else if(cross===1)express(c);
  else if(a.gesture||a.gaze||c.gesture||c.gaze){
   // Both expressive layers start from the same body pose. Sequential
   // overlays would dip back to neutral at the centre of the transition.
   const neutral=current();
   express(a);
   for(let i=0;i<upperJoints.length;i++){
    const k=upperJoints[i];
    expressive[i].copy(b[k].quaternion);
    b[k].quaternion.copy(neutral[k]);
   }
   express(c);
   upperJoints.forEach((key,i)=>b[key].quaternion.slerp(expressive[i],1-cross));
  }
 }

 return {recoverLine,choreograph};
}
