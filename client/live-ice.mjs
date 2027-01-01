import {trackSample} from './rig/ice-contact.mjs';
import {emitSpray,sprayPlan} from './rig/spray.mjs';
import {pressure} from './contact.mjs';
import {edgeCue,edgeSignal,travelFraction} from './stroking.mjs';
import {Color,DynamicDrawUsage,MathUtils} from 'three';

export class LiveIce{
 constructor(){this.reset()}
 reset(){
  this.game=null;this.prev=-1;this.samples=[];this.current=null;
 }
 update(g,bones,finish=0){
  const now=Math.floor(g.now+1e-6),delta=now-this.prev;
  if(this.game!==g||delta<0||delta>12){this.reset();this.game=g;this.prev=now-1}
  const {x,z,tangent:heading=g.track?.heading??0}=g.track??{x:0,z:g.distance*.1};
  const speed=g.speed*.06*(1-finish)*travelFraction(g.motion,g.now);
  const path={x,z,yaw:0,speed,vx:speed*Math.sin(heading),vz:speed*Math.cos(heading)};
  const point=trackSample(bones,path);
  const p=pressure(g,this.prev);
  if(p.air){delete point.L;delete point.R}
  // The match clock freezes during the bow. The skates still move, so
  // resample their contact without emitting tracks or spray a second time.
  if(delta===0&&this.current)return this.current={...this.current,path,point};
  const side=point[g.foot]?g.foot:point.L?'L':point.R?'R':'';
  const frame={side,speed:path.speed,spin:p.spin,glide:p.loops.glide*(1-finish),air:p.air?1:0,
    carve:(1-finish)*Math.max(p.loops.carve,p.loops.spin*.63,p.loops.twizzle*.65)};
  const prior=this.samples.at(-1);
  const m=g.motion;
  const pivot=m?.kind==='turn'&&m.fromFoot&&m.fromFoot===m.toFoot?
    Math.round(m.start+m.duration*.5):-1;
  // Fill intervals between presentation ticks. Preserve the original clock for
  // the lifetime of sparks when exporting at 30 fps or watching at 4x.
  for(let i=this.prev+1;i<=now;i++){
   const q=(i-this.prev)/(now-this.prev);
   let row=point;
   if(i<now&&prior){
    row={...point,x:prior.point.x*(1-q)+x*q,z:prior.point.z*(1-q)+z*q};
    for(const k of ['L','R'])if(row[k]&&prior.point[k])row[k]=row[k].map((n,j)=>n*q+(1-q)*prior.point[k][j]);
   }
   if(i===pivot)row.cusp=m.fromFoot;
   const events=[];
   for(const e of p.events){
    if(i!==Math.min(now,Math.ceil(e.at)))continue;
    const track=row[e.side]||prior?.point[e.side]||row[side]||[row.x,row.z,0,0];
    events.push({type:e.type,power:e.level,side:e.side,x:track[0],z:track[1],direction:path.speed>.45?heading:track[3]});
   }
   this.samples.push({point:row,frame,events,tick:i,pieces:emitSpray(row,frame,events,i)});
  }
  this.prev=now;
  if(this.samples.length>216)this.samples.splice(0,this.samples.length-216);
  const plan=sprayPlan(this.samples,this.current?.plan);
  return this.current={plan,clock:(this.samples.length-1)/60,path,point};
 }
}

// The runner profile is shaded in bind space. Its upper bevel stays silver
// even on a loaded edge. Profiles are built only once per skater. Updating
// the live material copies a single small array shared by both renderers.
export function steelReflections(model){
 const {color,position}=model.parts.find(m=>m.name==='Runners').geometry.attributes;
 color.setUsage(DynamicDrawUsage);
 const palettes={};
 const themes={
  silver:['#899fb7','#faffff','#bdcde0'],
  OUT:['#0958cc','#53afff','#5392e6'],
  IN:['#e52f4b','#ff9384','#f06b73']
 };
 for(const state of ['','LOUT','LIN','ROUT','RIN']){
  const a=new Float32Array(position.count*3);
  const bright=new Color('#faffff');
  for(let i=0;i<position.count;i++){
   const side=position.getX(i)>0?'L':'R';
   const y=position.getY(i),z=position.getZ(i);
   const theme=state[0]===side?state.slice(1):'silver';
   const base=themes[theme];
   const c=new Color(base[y<3?0:y<10?1:2]);
   // Heel, stanchions and toe pick catch the same cool light. Reserve the
   // strong tint for the long contact strip, not the whole boot or the ice.
   if(y>=10)c.lerp(bright,Math.min(1,(y-10)/9));
   if(z>46&&z<59&&y>4)c.lerp(bright,.74);
   c.toArray(a,i*3);
  }
  palettes[state]=a;
 }
 // Sample the colour from the motion clock, never the previous draw.
 // A rolling blade still carries weight as it passes through flat. Mix
 // the two linear-light tints directly, reserving silver for a real flat.
 let lastSide,lastMix;
 return (g,sample,enabled=true)=>{
  let side='',inside=0;
  if(enabled&&!g.spin&&!g.twizzle){
   const m=g.motion,contact=sample.point;
   const from=m&&edgeSignal({foot:m.fromFoot,edge:m.fromEdge});
   const to=m&&edgeSignal({foot:m.toFoot,edge:m.toEdge});
   if(from&&to&&from!==to&&m.stepKey!=='toeStep'){
    const phase=(g.now-m.start)/m.duration;
    // Cross rolls set the outside edge on the departing runner early.
    const u=MathUtils.smoothstep(phase,0,m.stepKey==='crossRoll' ? .3 : 1);
    const first=phase<.5?m.fromFoot:m.toFoot;
    const other=phase<.5?m.toFoot:m.fromFoot;
    side=contact[first]?first:contact[other]?other:'';
    inside=to==='IN'?u:1-u;
   }else{
    const cue=edgeCue(g),signal=edgeSignal(cue);
    if(signal&&contact[cue.foot]){
     side=cue.foot;
     inside=signal==='IN'?1:0;
    }
   }
  }
  if(!side)inside=0;
  if(side===lastSide&&inside===lastMix)return;
  lastSide=side;lastMix=inside;
  const dst=color.array;
  if(!side)dst.set(palettes['']);
  else if(inside===0||inside===1)dst.set(palettes[side+(inside?'IN':'OUT')]);
  else{
   const out=palettes[side+'OUT'],into=palettes[side+'IN'];
   for(let i=0;i<dst.length;i++)dst[i]=out[i]+inside*(into[i]-out[i]);
  }
  color.needsUpdate=true;
 };
}
