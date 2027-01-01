import * as T from 'three';
import {createCharacter,METRES} from './rig/model.mjs';
import {assemble} from './rig/assemble.mjs';
import {flatSurface} from './rig/vertex.mjs';
import {SoftwareRenderer} from './rig/software.mjs';
import {graphicRink} from './rig/field.mjs';
import {createPerformance} from './performance.mjs';
import {LiveIce,steelReflections} from './live-ice.mjs';
import {surface,iceDetail} from './ice.mjs';
import {makeGalaLights,galaLighting} from './gala-lighting.mjs';
import {framing} from './rink.mjs';
import {defaultAngle,orbit} from './orbit.mjs';

const up=new T.Vector3(0,1,0);
export {defaultAngle};
export class Stage{
 constructor(canvas,{film=false,look}={}){
  this.canvas=canvas;this.c=canvas.getContext('2d',{alpha:false});
  this.film=film;this.ice=new LiveIce();
  [this.yaw,this.pitch]=defaultAngle;this.magnification=1;
  this.layout=film?'match':'practice';
  this.hudInset=0;
  this.camera=new T.OrthographicCamera(-1,1,1,-1,1,15000);
  this.hip=new T.Vector3();this.scene=new T.Scene();this.center={value:0};
  this.galaLights=true;
  this.lights=makeGalaLights();
  this.setLook(look);
  const layer=this.layer=document.createElement('canvas');
  // On systems with only emulated WebGL, use the same rig with the CPU rasterizer.
  const gl=layer.getContext('webgl2',{alpha:true,antialias:true,powerPreference:'high-performance',
   failIfMajorPerformanceCaveat:!film});
  this.renderer=gl?new T.WebGLRenderer({canvas:layer,context:gl,alpha:true,antialias:true}):new SoftwareRenderer(layer);
  this.renderer.lights=this.lights;
  this.renderer.setClearColor(0,0);
  this.resize();
 }
 setLook(look){
  const model=assemble(createCharacter({look}));
  // The same cut has the same vertex order. Copy only its new dyes into
  // the live buffers so the skeleton, hair velocities and blade cue survive.
  if(this.look&&look&&['hair','top','bottom','emblem','bracelet','legBand'].every(k=>this.look[k]===look[k])){
   for(const [i,part] of this.model.parts.entries()){
    if(part.name==='Runners')continue;
    const {color}=part.geometry.attributes;
    color.array.set(model.parts[i].geometry.attributes.color.array);
    color.needsUpdate=true;
   }
   this.look=look;
   this.renderer?.resetModel?.();
   return;
  }
  for(const m of model.parts)flatSurface(m,this.center,this.lights);
  this.sample=createPerformance(model);
  this.reflect=steelReflections(model);
  if(this.model)this.removeModel();
  this.look=look;
  this.model=model;
  this.scene.add(model.root);
  this.ice.reset();
  this.renderer?.resetModel?.();
 }
 mount(rink){
  this.layer.setAttribute('aria-hidden','true');
  if(this.layer.parentElement!==rink)rink.append(this.layer);
  this.layer.hidden=false;
  this.layered=true;
 }
 resize(){
  const W=this.canvas;
  const w=this.film?W.width:W.clientWidth,h=this.film?W.height:W.clientHeight;
  if(!w||!h){this.w=this.h=0;return false}
  const d=this.film?1:Math.min(1.8,globalThis.devicePixelRatio||1,2500/w,2160/h);
  if(this.w===w&&this.h===h&&this.d===d)return false;
  if(this.d!==d)this.renderer.setPixelRatio(d);
  this.w=w;this.h=h;this.d=d;
  this.renderer.setSize(w,h,false);
  return true;
 }
 removeModel(){
  this.scene.remove(this.model.root);
  this.model.skeleton.dispose();
  for(const part of this.model.parts){part.geometry.dispose();part.material.dispose()}
 }
 dispose(){
  this.removeModel();
  this.renderer.dispose?.();this.renderer.forceContextLoss?.();
 }
 draw(g){
  const {camera,model,c,w,h,d,canvas}=this;
  if(!w||!h)return;
  const home=this.layout==='home';
  const preview=home&&this.preview;
  if(preview)g=preview.frame(g);
  const state=this.sample(g);
  // Heading and lens rotation are independent transforms.
  const heading=g.track?.heading;
  if(heading){
   const root=model.bones.Root;
   root.position.applyAxisAngle(up,heading);
   root.rotateY(heading);
   root.updateWorldMatrix(true,true);
  }
  if(!preview)this.updateView?.(g);
  const C=preview?orbit(preview.yaw,1,preview.pitch):orbit(this.yaw,this.magnification,this.pitch);
  // Extend the ice behind the score, but compose the live performance
  // inside the unobstructed rectangle. Film and replays own their view.
  const inset=this.layout==='match'&&!this.film?Math.min(this.hudInset,h*.4):0;
  const frame=preview?preview.framing(w,h):framing(g,w,h-inset,false,C,this.layout,this.lift,this.touchControls);
  let {scale,x,y}=frame;
  y+=inset;
  if(home&&!preview){scale*=w<=760&&w<=h?.96:1.06}
  else if(this.film&&!this.updateView){
   // Manual exports use a fixed lens. Auto exports inherit the tracked
   // competition framing above, centred for the full 16:9 canvas.
   x=w*.5;y=h*(.5+.317*C.up/Math.cos(Math.PI/12));scale=Math.min(h*.00308,w*.00215);
  }
  this.frame={x,y,scale,C};
  const size=scale*METRES*100;
  camera.left=-x/size;camera.right=(w-x)/size;
  camera.bottom=(y-h)/size;camera.top=y/size;
  camera.position.set(-C.c*C.up,C.depth,C.s*C.up).multiplyScalar(4200);
  // Explicit screen-up keeps yaw well defined at 90° elevation.
  camera.up.set(C.c*C.depth,C.up,-C.s*C.depth);
  camera.lookAt(0,0,0);camera.updateProjectionMatrix();camera.updateMatrixWorld();
  const ice=this.ice.update(g,model.bones,state.finish);
  this.reflect(g,ice,!home&&this.layout!=='match'&&!this.film&&!state.finish);
  // A dimension write clears the bitmap. Always pair it with the new frame.
  if(canvas.width!==Math.round(w*d))canvas.width=Math.round(w*d);
  if(canvas.height!==Math.round(h*d))canvas.height=Math.round(h*d);
  c.setTransform(d,0,0,d,0,0);
  const show=g.format==='EX'&&this.galaLights;
  this.lights.enabled.value=show?1:0;
  if(show){
   galaLighting(c,w,h,this.frame,g,state,this.plan?.accents,this.lights);
   iceDetail(c,w,h,x,y,scale,g.distance,C,ice.path,true);
  }else surface(c,w,h,x,y,scale,g.distance,C,ice.path);
  c.setTransform(1,0,0,1,0,0);
  graphicRink(canvas,camera,model.bones,ice,show?this.lights.key.value:null);
  const decorate=layer=>{
   if(!this.decoration||this.film)return;
   c.save();
   c.setTransform(d,0,0,d,0,0);
   this.decoration(this,g,layer);
   c.restore();
  };
  decorate('behind');
  this.center.value=this.hip.setFromMatrixPosition(model.bones.Hips.matrixWorld).applyMatrix4(camera.matrixWorldInverse).z;
  this.renderer.render(this.scene,camera);
  // Let the compositor overlay the transparent skater. Reading GPU pixels
  // back into 2D on every tick forces a pipeline stall. Only movie frames
  // and the closing scene (gifts in front of the skater) need a flat bitmap.
  const flatten=!this.layered||g.ceremony!=null;
  if(this.layered&&this.layer.hidden!==flatten)this.layer.hidden=flatten;
  if(flatten)c.drawImage(this.layer,0,0,canvas.width,canvas.height);
  decorate('front');
 }
}
