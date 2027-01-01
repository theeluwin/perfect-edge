import {TICKS} from './time.mjs';

import {phraseDefinitions as definitions,choreography,jumps} from './generated/elements.mjs';
const entries=Object.values(definitions);
const indices=new Map(Object.keys(definitions).map((id,i)=>[id,i]));
export const phrases=Object.fromEntries(Object.entries(definitions).map(([id,line])=>[id,line.name]));
export const lines=entries.map(line=>line.rig);
export const gestures={auto:'Automatic',natural:'Original Arms',...choreography.gestures};
export const {gazes,leads,accents,joins,endings,heldPose}=choreography;
const options={gesture:gestures,gaze:gazes,lead:leads,accent:accents,join:joins,ending:endings};
// Hold the resolved finish on the last chord. The lead-in always needs
// 52 frames for the full check, leaving at most duration - 0.9s to hold.
export const maxFreeze=n=>Math.max(0,Math.min(50,Math.round(n*10)-9));
export function freezeSeconds(line){
 const available=maxFreeze(line.n);
 if(available<3)return 0;
 return Math.min(available,Math.max(3,Math.round((Number(line.freeze)||.7)*10)))/10;
}
export function directions(source){
 const result={};
 for(const [k,choices] of Object.entries(options)){
  const x=source[k];
  if(typeof x==='string'&&x!=='auto'&&Object.hasOwn(choices,x))result[k]=x;
 }
 if(result.ending==='beat'){
  result.freeze=freezeSeconds(source);
  if(!result.freeze){delete result.ending;delete result.freeze}
 }
 return result;
}
function expressionAt(i,clip){
 const {gesture,gaze,accent}=entries[i];
 return {gesture:clip.gesture||gesture,gaze:clip.gaze||gaze,accent:clip.accent||accent};
}

const jumpKinds=new Set(Object.keys(jumps));
function firstLine(g,span,clip=g.choreo){
 const {phrase,prev,next}=clip;
 const requested=indices.get(phrase)??-1;
 if(requested>=0)return requested;
 if(jumpKinds.has(prev))return indices.get(choreography.autoPhrases.afterJump);
 if(jumpKinds.has(next))return indices.get(choreography.autoPhrases.beforeJump);
 if(next==='steps')return indices.get(choreography.autoPhrases.beforeSteps);
 return ((clip.index??g.current??0)+Math.floor(span/76)+Number(!!g.back)+Number(g.edge==='Inside'))%entries.length;
}

// Store only immediate neighbours. A seek into a crossfade must sample
// the same two poses as forward playback, without walking a linked list.
export function passage(items,index,start){
 const at=(i,t)=>{
  const e=items[i];
  if(e?.k!=='gap'||!e.smooth)return null;
  return {...e,start:t,duration:Math.round(e.n*TICKS),index:i,
   endHold:i===items.length-1&&e.ending==='hold',prev:items[i-1]?.k,next:items[i+1]?.k};
 };
 const line=at(index,start);
 if(!line)return null;
 if(index&&items[index-1].k==='gap'&&items[index-1].join!=='separate')
  line.before=at(index-1,start-Math.round(items[index-1].n*60));
 if(line.join!=='separate')line.after=at(index+1,start+line.duration);
 return line;
}

const clamp=x=>Math.min(1,Math.max(0,x));
const ease=x=>{x=clamp(x);return x*x*(3-2*x)};
const fade=(a,b)=>Math.min(a.clip.join==='soft'?42:a.clip.join==='snap'?12:26,
 .38*a.span,.38*b.span);

// The input clock selects an authored three-part sequence once. Its timeline
// is immutable, so scrubbing and sampling a release mark see the same dance.
const {motifs,openings,quietBelow,fastFrom}=heldPose;
const shape=id=>definitions[id].rig;
const gesture=id=>definitions[id].held?.gesture??definitions[id].gesture;
function pickMotif(pool,recent,used,seed){
 let best,penalty=Infinity;
 for(let i=0;i<pool.length;i++){
  const id=pool[(seed+i)%pool.length];
  const line=motifs[id].line;
  if(line.some(phrase=>used.has(phrase)))continue;
  // Never open by echoing the last shape or repeating a recent opener.
  // On two feet even different leg positions can have identical arms.
  let cost=0;
  for(const [j,p] of line.entries()){
   for(const q of recent){
    if(p===q)cost+=j?5:100;
    else if(gesture(p)===gesture(q)||shape(p)===shape(q))cost+=j?1:12;
   }
  }
  if(cost<penalty){best=id;penalty=cost}
 }
 return best;
}
export function startPassage(g,duration,pressedAt){
 const start=g.now,history=g.passageHistory??[];
 const tier=!g.foot||g.speed<quietBelow?'quiet':g.speed>=fastFrom?'fast':'glide';
 const age=Math.floor(pressedAt+1e-6);
 let seed=age*13+Math.floor(age/17)+(g.passageCount??0)*7+Number(g.back)*5+Number(g.foot==='R')*3+Number(g.edge==='Inside');
 const route=[],used=new Set(),recent=history.slice();
 let pool=openings[tier],total=0;
 for(let part=0;part<3;part++){
  const id=pickMotif(pool,recent,used,seed);
  const {line,beats,next}=motifs[id];
  for(const [j,phrase] of line.entries()){
   total+=beats[j];
   route.push({phrase,end:total});
   used.add(phrase);
   recent.push(phrase);
  }
  pool=next;
  seed=Math.floor(seed/3)+age+part+1;
 }
 g.passageCount=(g.passageCount??0)+1;
 for(const step of route)step.end/=total;
 return {start,duration,manual:true,phrase:route[0].phrase,route};
}

function activeStep(c,progress){
 const i=c.route.findIndex(s=>progress<s.end);
 return i<0?c.route.length-1:i;
}
const visibleStart=(g,c)=>Math.max(c.start,(g.last?.at??-Infinity)+(g.last?.fall?60:20),(g.poseAt??-Infinity)+15);
function activeIndex(g){
 const c=g.choreo,start=visibleStart(g,c);
 return activeStep(c,(g.now-start)/Math.max(1,c.start+c.duration-start));
}
export const currentPhrase=g=>g.choreo.route[activeIndex(g)].phrase;
export function rememberPassage(g){
 // Ignore anything that was never shown after an early key-up.
 const seen=g.choreo.route.slice(0,activeIndex(g)+1).map(s=>s.phrase);
 g.passageHistory=[...(g.passageHistory??[]),...seen].slice(-6);
}

// Use a cubic clock with matching tangent on both sides of each beat.
// The skating knee arrives after the hands. A release can cut any beat.
function heldPassage(g,a){
 const {reachTicks,riseTicks,lowRiseTicks,releaseTicks}=heldPose;
 const elapsed=g.now-a.start,left=a.end-g.now;
 const {route}=a.clip,count=route.length,progress=elapsed/a.span;
 const pos=activeStep(a.clip,progress);
 const bound=j=>j<0?0:route[j].end;
 const width=j=>bound(j)-bound(j-1);
 const span=width(pos),u=(progress-bound(pos-1))/span;
 const slope=j=>j<0||j>=count?0:(span-width(j))/(span+width(j));
 const t=pos+u+u*(1-u)*((1-u)*slope(pos-1)-u*slope(pos+1));
 const at=j=>indices.get(route[j].phrase);
 const rise=j=>lines[at(j)]==='shootduck'?lowRiseTicks:riseTicks;
 const weight=ease(elapsed/rise(0))*ease(left/rise(count-1))*(.65+.35*ease(g.speed/20));
 const upper=ease(elapsed/reachTicks)*ease(left/releaseTicks);
 function step(j){
  const i=at(j),held=entries[i].held||{};
  const {gesture,gaze,accent}=expressionAt(i,held);
  const lead=held.support?(g.foot||'L'):(g.foot==='R'?'L':'R');
  const f=clamp((t-j+.12)/1.24);
  const phase=accent==='early'?f*(2-f):accent==='late'?f*f:f;
  return {i,gesture,gaze,lead,weight,upper,phase,
   drift:Math.sin(2*Math.PI*phase),arc:Math.sin((phase-.5)*Math.PI)};
 }
 const j=Math.max(0,Math.floor(t-.5));
 return [step(j),j+1<count?step(j+1):null,ease((t-j-.6)/.8)];
}

// Each row carries its own time, even if it starts under the tail of
// a jump. Widen a transition symmetrically around the cut. A short
// row can never consume both neighbours' transition windows.
export function samplePassage(g){
 const c=g.choreo,now=g.now;
 function bounds(clip){
  const start=visibleStart(g,clip);
  const end=Math.min(clip.endHold?Infinity:g.finishFrom??Infinity,clip.start+clip.duration);
  return {clip,start,end,span:end-start};
 }
 function sample(a,linkedIn,linkedOut,i,phase,total){
  const {clip,span}=a,loop=total>1,local=span/total;
  const {gesture,gaze,accent}=expressionAt(i,clip);
  const enter=accent==='early'?.28:accent==='late'?.56:accent==='held'?.32:.46;
  const exit=accent==='late'?.24:accent==='held'?.31:.38;
  const origin=clamp((now-a.start)/span);
  const open=linkedIn?1:ease(origin*total/enter);
  const close=linkedOut||clip.endHold?1:ease((1-origin)*total/exit);
  const f=clamp(phase);
  const strength=accent==='pulse'?1-.38*Math.sin(Math.PI*f)**12*ease((local-48)/48):accent==='gentle'?.72:1;
  const speed=.65+.35*ease(g.speed/20);
  const scale=open*close*strength;
  const size=ease((span-18)/(lines[i]==='shootduck'?91:78))*speed;
  const lean=clip.lead||(g.foot==='L'?'R':'L');
  // In brief musical pickups the arms can accent a beat without
  // requiring the blade to finish a full free-leg swing.
  const upper=scale*ease((span-6)/48);
  const beat=accent==='early'?f*(2-f):accent==='late'?f*f:f;
  return {i,gesture,gaze,lead:lean,weight:scale*size,upper,phase:beat,
   drift:Math.sin(2*Math.PI*origin),arc:Math.sin((origin*(loop?total:1)-.52)*Math.PI)};
 }
 const a=bounds(c);
 if(a.span<7||now<a.start||now>a.end)return null;
 if(c.manual)return heldPassage(g,a);
 const prev=c.before&&bounds(c.before),next=c.after&&bounds(c.after);
 const linkedIn=prev?.span>=18&&a.span>=18,linkedOut=next?.span>=18&&a.span>=18;
 const line=(v,left,right)=>sample(v,left,right,firstLine(g,v.span,v.clip),(now-v.start)/v.span,1);
 function connect(x,y,w){
  return [line(x,x===a&&linkedIn,true),line(y,true,y===a&&linkedOut),ease(.5+(now-y.start)/(2*w))];
 }
 if(linkedIn&&now<a.start+fade(prev,a))return connect(prev,a,fade(prev,a));
 if(linkedOut&&now>=a.end-fade(a,next))return connect(a,next,fade(a,next));
 // A single explicitly selected row holds its intended gesture. Automatic
 // phrases can travel through several shapes.
 const fixed=c.index!=null&&(c.phrase||c.gesture||c.endHold||linkedIn||linkedOut);
 const count=fixed?1:Math.max(1,Math.round(a.span/148));
 const first=firstLine(g,a.span),t=count*(now-a.start)/a.span;
 if(count===1)return [line(a,linkedIn,linkedOut),null,0];
 const i=Math.min(count-1,Math.max(0,Math.floor(t-.46)));
 const step=j=>sample(a,false,false,(first+j)%lines.length,t-j,count);
 return [step(i),i+1<count?step(i+1):null,ease((t-i-.65)/.81)];
}
