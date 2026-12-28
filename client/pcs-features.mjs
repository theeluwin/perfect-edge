// Convert a private playback cursor into format-independent skating metrics.
// This layer measures motion only. Component weights live in balance.yml.
import {samplePassage,lines} from './phrases.mjs';
import {edgeCode} from './steps.mjs';
import {edgeCue} from './stroking.mjs';
import {PRE} from './game.mjs';
import {pcs} from './generated/balance.mjs';
import {TICKS} from './time.mjs';

const u=x=>Math.max(0,Math.min(1,x));
const sum=a=>a.reduce((s,x)=>s+x,0);
const {detection}=pcs;
const add=(m,k,w)=>m.set(k,(m.get(k)??0)+w);
function diversity(m){
 let mass=0,squared=0;
 for(const x of m.values()){mass+=x;squared+=x*x}
 return mass?mass*mass/squared:0;
}
const breadth=(m,cap)=>sum([...m.values()].map(t=>u(t/cap)));
export function features(run,stride=3){
 const g=run.play(0),limit=run.limit??g.limit,end=Math.min(limit,run.musicEnd??run.end,run.end);
 g.analysisOnly=true; // no rendering, track geometry or HUD history for this private player
 if(!Number.isInteger(stride)||stride<1||stride>6||!Number.isFinite(limit)||limit<=0)
  throw Error('Need a timed plan or match and a sampling stride of 1–6 ticks');
 // Measure quality over the skated segment. Apply completion exactly once
 // at the end, so a short excerpt is not also penalized for low density.
 const T=Math.max(1,end)/TICKS,edges=new Map(),turns=new Map(),shapes=new Map(),groups=new Map();
 const balance={L:0,R:0,F:0,B:0,I:0,O:0};
 let skating=0,flow=0,expressive=0,active=0,empty=0,largeGap=0,stress=0,quiet=0;
 let first=Infinity,last=-Infinity,paceChanges=0,previous='none',lastChange=-100;
 let bridges=0,linked=0,bridge=0,lastBig=-100,prevKind='',lastShape='';
 let switches=0;
 // Reward a recognisable line reappearing with a different arm gesture.
 // Require visible exposure per variant and count at most one return per line.
 const motifs=new Map();
 let anchorGap=0,anchor=0;
 const events=[],lineMass=new Map();
 let prev='',runLength=0,heldSeconds=0;
 // A cross-fade contains at most two terms. No transient sample/weight
 // arrays are needed in the inner loop of a full-program evaluation.
 function sampleLine(part,weight,dt){
  if(!part||weight<=0)return 0;
  const strength=Math.max(part.weight,part.upper)*weight;
  const rig=lines[part.i],mass=strength*dt;
  let gestures=motifs.get(rig);
  if(!gestures)motifs.set(rig,gestures=new Map());
  add(gestures,part.gesture||'natural',mass);
  add(lineMass,rig,mass);
  add(shapes,rig,mass);
  return strength;
 }
 function commit(){
  if(!prev||runLength<detection.minEventSeconds-1e-8)return;
  // Credit deliberate sustained lines and controlled spins without rewarding
  // one indefinite hold. Steps can be quick and earn credit elsewhere.
  if(!prev.startsWith('s:'))heldSeconds+=Math.min(3,runLength)*u((runLength-.85)/.70);
  if(events.at(-1)!==prev)events.push(prev);
 }
 for(let t=0;t<end;t+=stride){
  const size=Math.min(stride,end-t),at=t+Math.floor(size/2),now=at/TICKS,dt=size/TICKS;
  g.advance(at-g.now);
  // Neither direction changes nor ordinary threes count as performed
  // steps. They can earn one mixed-run credit, never an anti-spam penalty.
  const m=g.motion,key=m?.stepKey;
  const step=g.twizzle&&!g.twizzle.single?'twizzle':
   key==='three'||key==='turn'?null:key==='reverseCurve'?'curve':key;
  const big=g.air?(g.air.trick.family==='acro'?'acro':'jump'):g.spin?'spin':'';
  let kind=big,shape='',amp=0;
  if(!big){
   const cue=edgeCue(g),code=cue.edge?edgeCode(cue):null;
   if(code&&g.speed>detection.minSpeed){
    add(edges,code,dt);
    for(const x of code)balance[x]+=dt;
   }
   skating+=dt;
   flow+=dt*u((g.speed-5)/32);
   if(step){
    kind='step';add(turns,step,dt);
   }else if(g.choreo&&g.speed>detection.minSpeed){
    const mix=samplePassage(g);
    if(mix){
     const [p,q,w]=mix;
     amp=sampleLine(p,1-w,dt)+sampleLine(q,w,dt);
     shape=lines[q&&w>=.5?q.i:p.i];
     if(amp>.15)kind='phrase';
    }
   }else if(g.pose!=='neutral'&&g.pose!=='up'&&g.speed>detection.minSpeed&&g.now-g.poseAt>=detection.poseTicks){
    kind='pose';shape=g.pose;amp=1;add(shapes,shape,dt);
   }
  }
  expressive+=amp*dt;
  if(kind){
   add(groups,kind,dt);first=Math.min(first,now);last=now;
   active+=dt;empty=0;
   if(kind!==previous&&now-lastChange>=detection.paceSeconds){
    if(previous!=='none')paceChanges++;
    lastChange=now;previous=kind;
   }
   if(shape&&shape!==lastShape&&amp>.4){lastShape=shape;switches++}
   if(big){
    if(!prevKind&&now-lastBig>detection.bridgeGapSeconds){
     if(lastBig>=0){bridges++;linked+=u(bridge/detection.fullBridgeSeconds)}
     bridge=0;
    }
    anchorGap=Math.max(anchorGap,now-anchor);anchor=now;lastBig=now;stress+=dt;
   }else{
    bridge+=dt*(step?1:amp);
    if(step)stress+=dt;else quiet+=dt;
   }
  }else{
   empty+=dt;largeGap=Math.max(largeGap,empty);
  }
  const token=big||(step?'s:'+step:shape&&amp>.4?'p:'+shape:'');
  if(token!==prev){commit();prev=token;runLength=0}
  runLength+=dt;
  prevKind=big;
 }
 commit();
 const patterns=new Set();
 for(let i=3;i<events.length;i++)patterns.add(events.slice(i-3,i+1).join('/'));
 const novelty=patterns.size/Math.max(1,events.length-3);
 g.advance(run.end-g.now);
 // Count only calls started before the cut. A linked jump, a post-cut
 // landing, and a three-turn family can each contribute at most once.
 let landings=0,falls=0,breaks=0,mixed=0;
 for(const r of g.log){
  const flight=r.kind==='jump'||r.kind==='acro';
  if(r.at>end+1e-6&&!(r.kind==='jump'&&r.lift-PRE<end||r.kind==='acro'&&r.start<end))continue;
  if(flight&&!r.combo)landings++;
  if(r.stepBonus>0)mixed=1;
  if(r.fall)falls++;
  else if((flight||r.kind==='spin')&&(r.quality==='warn'||r.quality==='bad'))breaks++;
 }
 const sustainedControl=u((heldSeconds+landings*1.25)/(.12*T));
 anchorGap=Math.max(anchorGap,end/TICKS-anchor);
 const reprises=sum([...motifs.values()].map(gestures=>{
  const [a,b]=[...gestures.values()].sort((a,b)=>b-a);
  return b?u(b/detection.motifSeconds):0;
 }));
 const sym=(l,r)=>u(4*Math.min(balance[l],balance[r])/Math.max(.001,balance[l]+balance[r]));
 return {T,completion:u(end/limit),active:active/T,largeGap,first:first===Infinity?T:first,
   tail:last===-Infinity?T:end/TICKS-last,bridges,link:linked/Math.max(1,bridges),
   sustainedControl,mixed,reprises,anchorGap,novelty,phrases:diversity(lineMass),families:breadth(groups,2),shapes:diversity(shapes),shapeSeconds:expressive,changes:paceChanges,switches,
   attack:stress/T,quiet:quiet/T,edgeD:diversity(edges),turnD:diversity(turns),edges:breadth(edges,detection.edgeSeconds),turns:breadth(turns,detection.turnSeconds),
   feet:sym('L','R'),directions:sym('F','B'),sides:sym('I','O'),flow:flow/Math.max(1,skating),
   skating:skating/T,falls,breaks};
}
