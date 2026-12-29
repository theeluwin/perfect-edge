// Score reveal, in the same units, skeleton, material and renderer as the rink.
import {Vector3,Quaternion,Matrix4,OrthographicCamera} from 'three';
import {grip} from './rig/poses.mjs';
import {HairPhysics} from './rig/physics.mjs';
import {updateSkirt} from './rig/skirt.mjs';

const {sin,cos,PI,min,max,sqrt}=Math;
const mix=(a,b,t)=>a+(b-a)*t;
const ramp=x=>{x=min(1,max(0,x));return x*x*(3-2*x)};
const vec=(...p)=>new Vector3(...p);
const quat=()=>new Quaternion();
const scenes=new WeakMap();
const localDown=vec(0,-1,0);
const setWorld=(joint,q)=>joint.quaternion.copy(joint.parent.getWorldQuaternion(quat()).invert().multiply(q));
// Each limb is built slightly off vertical in the bind pose.
function segment(joint,child,aim){
 const q=quat().setFromUnitVectors(child.position.clone().normalize(),localDown);
 setWorld(joint,aim.multiply(q));
}

function arm(b,s,hand,relax,wave,curl){
 const id=s>0?'L':'R',upper=b['UpperArm.'+id],elbow=b['Forearm.'+id],wrist=b['Hand.'+id];
 // Position the centre of the palm, including 35 units past the wrist.
 const A=elbow.position.length(),B=wrist.position.length()+35;
 const axis=hand.sub(upper.getWorldPosition(vec()));
 const reach=min(A+B-.01,max(B-A+.01,axis.length()));axis.normalize();
 const pole=vec(s*(.18+.7*wave+.5*relax),-1,-.42);
 pole.addScaledVector(axis,-axis.dot(pole)).normalize();
 const x=(reach*reach+A*A-B*B)/(2*reach),y=sqrt(max(0,A*A-x*x));
 const u=axis.clone().multiplyScalar(x).addScaledVector(pole,y).normalize();
 const v=axis.multiplyScalar(reach-x).addScaledVector(pole,-y).normalize();
 const frame=(aim,palm)=>{
  const up=aim.clone().negate(),z=palm.clone().cross(up).normalize();
  return quat().setFromRotationMatrix(new Matrix4().makeBasis(up.clone().cross(z),up,z));
 };
 const across=vec(1,0,0),palm=vec((1-wave)*(1-relax),s*relax,-s*wave*(1-relax));
 segment(upper,elbow,frame(u,across));
 const distal=frame(v,palm);
 segment(elbow,wrist,distal.clone());
 setWorld(wrist,distal);
 grip(b,id,curl);
}

function leg(b,s,kick){
 const id=s>0?'L':'R',hip=b['Thigh.'+id],knee=b['Shin.'+id],boot=b['Foot.'+id];
 const heading=quat().setFromAxisAngle(vec(0,1,0),s*.055);
 const pitch=a=>heading.clone().multiply(quat().setFromAxisAngle(vec(1,0,0),a));
 segment(hip,knee,pitch(-PI/2+.017));
 segment(knee,boot,pitch(-.11*kick));
 setWorld(boot,quat().setFromAxisAngle(vec(0,1,0),s*.027));
}

// Start with hands gathered. Look up as the score appears at 730 ms, give
// a short wave and rest the hands on the thighs. Keep the seat anchored.
export function sit(model,t){
 const b=model.bones;
 const rise=ramp((t-.75)/.46),stretch=sin(PI*ramp((t-.74)/.69));
 const wave=ramp((t-1.41)/.66)*(1-ramp((t-3.13)/.85));
 const look=ramp((t-1.16)/.59),breath=sin(t*2.1);
 const fallIn=ramp((t-3.21)/1.05);
 const lean=.185-.118*rise-.094*stretch+.018*breath;
 for(const k in b)if(!k.startsWith('Tail'))b[k].quaternion.identity();
 b.Root.position.set(0,0,0);
 b.Spine.rotation.x=.56*lean;
 b.Chest.rotation.set(.44*lean,-.015-.13*look,.032*wave);
 b.Neck.rotation.set(-.055-.055*rise,.086-.13*look,.04*wave);
 b.Head.rotation.set(-.157-.13*rise-.037*stretch+.03*cos(t*2.35),.044-.24*look+.054*sin(t*1.64),-.046+.18*wave+.032*sin(t*1.82));
 for(const s of [-1,1]){
  const hello=s>0?wave:0;
  const rest=s>0?fallIn:ramp((t-1.17)/.74);
  const reach=sin((t-2.05)*10.6);
  const x=mix(mix(30,227+32*reach,hello),64,rest);
  const y=mix(mix(829+24*stretch-40*rise+3*breath,982+5*reach,hello),677,rest);
  const z=mix(mix(172-26*rise,113,hello),202,rest);
  const shoulder=b[s>0?'Shoulder.L':'Shoulder.R'];
  shoulder.rotation.set(0,-s*.08,s*(.131*hello+.06*stretch));
  arm(b,s,vec(s*x,y,z),rest,hello,mix(.61,.11,rest)*(1-.95*hello));
  leg(b,s,s>0?stretch:0);
 }
 b.Root.rotation.y=.29;
 b.Root.updateWorldMatrix(true,true);
 updateSkirt(model);
 const blink=max(ramp((t-.76)/.1)*(1-ramp((t-1.04)/.14)),ramp(1-Math.abs(t%4.25-3.68)/.10));
 for(const part of model.parts)part.morphTargetInfluences?.fill(blink);
}

export function seated(stage,ctx,t,w,h,x,y,scale){
 const {model,scene,layer,renderer,center}=stage;
 let setup=scenes.get(stage);
 if(setup?.model!==model){
  const camera=new OrthographicCamera(-1,1,1,-1,1,15000);
  camera.position.set(0,627+1227,4000);
  camera.lookAt(0,627,0);camera.updateMatrixWorld();
  setup={model,camera,hair:new HairPhysics(model.bones),last:-1};
  scenes.set(stage,setup);
 }
 const {camera,hair,last}=setup;
 sit(model,t);
 if(last<0||t<last||t-last>.15)hair.reset();
 else hair.update(t-last);
 setup.last=t;
 camera.left=-x/scale;camera.right=(w-x)/scale;
 camera.top=y/scale;camera.bottom=(y-h)/scale;
 camera.updateProjectionMatrix();
 center.value=vec().setFromMatrixPosition(model.bones.Hips.matrixWorld).applyMatrix4(camera.matrixWorldInverse).z;
 renderer.render(scene,camera);
 ctx?.drawImage(layer,0,0,w,h);
}
