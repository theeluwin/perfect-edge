import * as T from 'three';
import {X,Y,Z} from './rig/axes.mjs';
import {ease,mix,TAU} from './rig/motion.mjs';
import {grip} from './rig/poses.mjs';
import {updateSkirt} from './rig/skirt.mjs';

const {sin,cos,PI}=Math;
const down=new T.Vector3(0,-1,0);

// Work in the upper chest's frame. Each sleeve segment is slightly tilted
// in the bind pose. Remove that tilt before composing the joint rotations.
function arm(b,s,shoulder,upper,lower,palm,curl){
 const side=s>0?'L':'R',suffix='.'+side;
 const elbow=b['Forearm'+suffix],wrist=b['Hand'+suffix];
 const align=(frame,child)=>frame.multiply(new T.Quaternion().setFromUnitVectors(child.position.clone().normalize(),down));
 align(upper,elbow);
 align(lower,wrist);
 b['Shoulder'+suffix].quaternion.copy(shoulder);
 b['UpperArm'+suffix].quaternion.copy(shoulder.invert().multiply(upper));
 elbow.quaternion.copy(upper.invert().multiply(lower));
 wrist.quaternion.copy(lower.invert().multiply(palm));
 grip(b,side,curl);
}

function victory(b,s,t,bow){
 const up=ease((t-.61-.026*s)/.76),settle=ease((t-1.37)/.53);
 const stretch=sin(PI*up),breath=sin((t-1.37)*3)*settle;
 const lift=mix(15.5-bow,137,up)-7*settle+breath;
 const shoulder=Z(s*14*up);
 const upper=Y(-s*(14*stretch+3*up)).multiply(Z(s*lift));
 const lower=upper.clone().multiply(X(-12-16*stretch+4*up));
 const palm=lower.clone().multiply(Z(s*(4*up-6))).multiply(Y(s*77*up));
 arm(b,s,shoulder,upper,lower,palm,.22-.2*up);
}

// Close the hands in front of the chest. The opening changes the elbows
// as well as the wrists. Stagger the two skaters' claps, then lower both
// arms in time for the photograph.
function applause(b,s,t){
 const raise=ease((t-.14)/.62)*(1-ease((t-3.05)/.87));
 const open=.5+.5*cos(TAU*Math.min(5,Math.max(0,2.25*(t-.76))));
 const shoulder=Y(-s*10*raise);
 const upper=Z(s*(13+raise*(-6+7*open))).multiply(X(5-12*raise));
 const lower=Y(-s*mix(35.35,23,open)*raise).multiply(X(-9-102*raise)).multiply(Z(s*15*(1-raise)));
 const palm=X(-12-125*raise).multiply(Z(s*(9-15*raise)));
 arm(b,s,shoulder,upper,lower,palm,.24*(1-raise));
 b[s>0?'Thumb1.L':'Thumb1.R'].rotateZ(s*.75*raise);
}

export function podiumPose(model,slot,t){
 const b=model.bones,side=slot===1?1:slot===2?-1:0;
 t=Math.max(0,Math.min(4.2,t));
 for(const k in b)if(!k.startsWith('Tail'))b[k].quaternion.identity();
 b.Root.position.set(0,0,0);
 b.Root.rotation.y=side*.24;
 const clock=t-(slot===2 ? .13 : 0);
 const bow=ease(t/.4)*(1-ease((t-.49)/.55));
 const watch=ease(clock/.68)*(1-ease((clock-2.77)/.78));
 const lift=sin(PI*ease((t-.77)/1.17));
 const lean=(side ? .07*bow : .43*bow-.044*lift)+.012*sin(3*clock);
 b.Spine.rotation.x=.64*lean;
 b.Chest.rotation.set(.36*lean,side*.08*watch,0);
 b.Neck.rotation.x=.12*bow;
 b.Head.rotation.set(-.055+.09*bow-.092*(side?watch:lift),side*(.36*watch-.24),side ? .045*side*watch : -.06*lift);
 for(const s of [-1,1]){
  if(side)applause(b,s,clock);
  else victory(b,s,t,bow);
 }
 const blink=side ? ease(1-Math.abs(clock-2.61)/.11)
  : Math.max(ease((bow-.67)/.31),ease((t-1.22)/.11)*(1-ease((t-1.54)/.14)));
 for(const part of model.parts)part.morphTargetInfluences?.fill(blink);
 b.Root.updateWorldMatrix(true,true);
 updateSkirt(model);
}

// The camera can see the ribbon turn over the shoulders during the bow.
// Both renderers use the same vertex colours, including the bevel highlights.
const ribbon=[
 [0,916,-28],[26,914,-26],[37,912,-10],[41,909,15],[39,902,36],
 [34,894,48],[25,872,54],[15,846,60],[5,824,63],[0,814,63]
];
const metals=[
 ['#a46012','#ffd043','#fff3aa'],
 ['#627393','#d4e4f8','#ffffff'],
 ['#934222','#ef924d','#ffdbad']
];
export function addMedal(model,rank){
 const [shadow,face,shine]=metals[rank-1];
 const positions=[],colors=[],indices=[],joints=[],weights=[];
 const chest=model.skeleton.bones.indexOf(model.bones.Chest),unit=model.bones.Head.position.length()/45;
 function vertex(x,y,z,c){
  positions.push(x*unit,y*unit,z*unit);
  colors.push(...new T.Color(c).toArray());
  joints.push(chest,0,0,0);
  weights.push(1,0,0,0);
  return positions.length/3-1;
 }
 const quad=(a,b,c,d)=>indices.push(a,b,c,a,c,d);
 for(const s of [-1,1]){
  const bands=['#173e90','#2566d2','#a4e1ff','#2566d2','#173e90'];
  const edge=[-9,-7,-2,2,7,9];
  for(const [j,tint] of bands.entries()){
   for(const [i,[x,y,z]] of ribbon.entries()){
    const turn=ease((z+34)/50);
    const point=w=>vertex(s*(x+w*turn),y,z-w*(1-turn),tint);
    const a=point(edge[j]),b=point(edge[j+1]);
    if(i)quad(a-2,b-2,b,a);
   }
  }
 }
 const n=32,cy=790;
 let previous;
 for(const [r,z,c] of [[35,61,shadow],[36,67,shadow],[32,71,shine],[28,71,shine],[26,69,shadow],[25,69,face]]){
  const ring=Array.from({length:n},(_,i)=>{
   const a=TAU*i/n,light=(1+sin(a-.55))/2;
   const tint=new T.Color(c).lerp(new T.Color(shadow),.4*(1-light)).lerp(new T.Color(shine),.3*light);
   return vertex(r*cos(a),cy+r*sin(a),z,tint);
  });
  if(previous)for(let i=0;i<n;i++){
   const j=(i+1)%n;
   quad(previous[i],previous[j],ring[j],ring[i]);
  }
  previous=ring;
 }
 const center=vertex(0,cy,69,face);
 for(let i=0;i<n;i++)indices.push(center,previous[i],previous[(i+1)%n]);
 const star=vertex(0,cy,72,shine);
 for(const s of [-1,1])for(const t of [-1,1]){
  quad(star,vertex(16*s,cy,70,shine),vertex(5*s,cy+5*t,70,shine),vertex(0,cy+20*t,70,shine));
 }
 const g=new T.BufferGeometry();
 g.setAttribute('position',new T.Float32BufferAttribute(positions,3));
 g.setAttribute('color',new T.Float32BufferAttribute(colors,3));
 g.setAttribute('skinIndex',new T.Uint16BufferAttribute(joints,4));
 g.setAttribute('skinWeight',new T.Float32BufferAttribute(weights,4));
 g.setIndex(indices);
 g.computeVertexNormals();
 const m=new T.SkinnedMesh(g,new T.MeshBasicMaterial({vertexColors:true,side:T.DoubleSide}));
 m.name='Medal';
 m.frustumCulled=false;
 m.bind(model.skeleton,new T.Matrix4());
 model.root.add(m);
 model.parts.push(m);
}
