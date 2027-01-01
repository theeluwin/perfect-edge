// A custom StSq is an ordered set of skating commands, not a list of
// keyframes. Each entry is either an edge code or the previous exit.
// Glide lengths are in simulation ticks to preserve preset timings exactly.
import {choreography,sections} from './generated/elements.mjs';
const steps=sections['Steps'];
const turns=Object.keys(steps).filter(key=>steps[key].entry);
export const stepKeys=[...turns,'twizzle','curve','reverseCurve'];
export const edgeCodes=['LFO','LFI','RFO','RFI','LBO','LBI','RBO','RBI'];
export const MAX_STEPS=choreography.maxSteps;
export const MAX_GLIDE=choreography.maxGlide;
const bounded=(n,max)=>Math.min(max,Math.max(0,Math.round(+n)||0));

// The same table supplies live turns, automatic program input and drill cues.
// Entry eligibility is checked separately by the caller.
export const opposite=edge=>edge==='Inside'?'Outside':edge==='Outside'?'Inside':'Flat';
export function edgeFor(foot,direction){
 const lateral=(direction-1)%3-1;
 return lateral===(foot==='L'?1:-1)?'Inside':'Outside';
}
export function stepExit(key,{foot,back,edge}){
 if(key==='twizzle')return {foot,back,edge};
 if(key==='curve'||key==='reverseCurve')
  return {foot,back,edge:edgeFor(foot,key==='curve'?6:4)};
 const spec=steps[key];
 return {
  foot:spec?.switchFoot?(foot==='L'?'R':'L'):foot,
  back:spec?.transfer?back:!back,
  edge:spec?.exitEdge==='outside'?'Outside':spec?.exitEdge==='opposite'?opposite(edge):edge,
 };
}
const transfers=new Map(),turnsByDirection=new Map();
for(const key of turns){
 const {switchFoot,entry}=steps[key];
 (switchFoot?transfers:turnsByDirection).set(entry,key);
}
export const stepFor=(direction,swap)=>swap?
 (transfers.get(direction)??'choctaw'):(turnsByDirection.get(direction)??'three');

export function stepSpec(raw={}){
 const k=stepKeys.includes(raw?.k)?raw.k:'three';
 const step={k,entry:edgeCodes.includes(raw?.entry)?raw.entry:'',glide:bounded(raw?.glide,MAX_GLIDE)};
 if(k==='twizzle'){
  step.revs=bounded(raw.revs,8)||2;
  step.reverse=!!raw.reverse;
 }
 return step;
}

export function customSteps(data){
 return Array.isArray(data)&&data.length?data.slice(0,MAX_STEPS).map(stepSpec):null;
}

export function edgeCode(g){
 return g.foot?g.foot+(g.back?'B':'F')+(g.edge==='Inside'?'I':'O'):'';
}

export function edgeView(code){
 return {foot:code[0],back:code[1]==='B',edge:code[2]==='I'?'Inside':'Outside'};
}

// A manual sequence starts from a copy of the current automatic turns.
// Explicit entry changes survive reordering. Unspecified entries follow
// the preceding exit and are recalculated on every edit.
export function changeSteps(parts,index,action,value){
 const steps=customSteps(parts)||[stepSpec()];
 const step=steps[index];
 if(!step)return {steps,index:0};
 switch(action){
  case 'earlier':case 'later':{
   const next=index+(action==='earlier'?-1:1);
   if(steps[next]){
    steps.splice(next,0,steps.splice(index,1)[0]);index=next;
   }
   break;
  }
  case 'add':
   if(steps.length<MAX_STEPS)steps.splice(++index,0,stepSpec());
   break;
  case 'delete':
   if(steps.length>1){steps.splice(index,1);index=Math.min(index,steps.length-1)}
   break;
  case 'type':
   step.k=value==='reverse'?'twizzle':value;step.reverse=value==='reverse';
   break;
  case 'entry':case 'glide':case 'revs':step[action]=value;break;
 }
 steps[index]=stepSpec(steps[index]);
 return {steps,index};
}
