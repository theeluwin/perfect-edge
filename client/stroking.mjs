import {input} from './generated/balance.mjs';
// Cues for both the procedural rig and future skating clips. Sample from
// simulation time so a seek and a continuous render yield the same pose.
const clamp=x=>Math.max(0,Math.min(1,x));
const smooth=x=>clamp(x)**2*(3-2*clamp(x));
const side=foot=>foot==='L'?-1:foot==='R'?1:0;
const edgeSide=(foot,edge)=>side(foot)*(edge==='Inside'?-1:edge==='Outside'?1:0);
// +Z is forward, +X is the left of a forward skater. Travelling
// backwards reverses the signed curvature of an otherwise identical edge.
export const curveSign=(foot,edge,back)=>edgeSide(foot,edge)*(back?1:-1);
export function turnSign(m){
  if(m.kind!=='turn')return 0;
  // A C or S step opens the entering hip to present the new blade.
  // On one foot a three or rocker turns into the entry lobe. A bracket
  // or counter turns against it. Neither alters how the blade banks.
  if(m.fromFoot!==m.toFoot)return side(m.fromFoot);
  const sign=curveSign(m.fromFoot,m.fromEdge,m.fromBack);
  return sign?(m.reverse?-sign:sign):-1;
}
// The speed gauge tracks momentum. A toe pick or blade pivot briefly
// shortens the path travelled, without making the next jump easier.
export function travelFraction(m,at){
  if(!m?.stepKey)return 1;
  const u=(at-m.start)/m.duration;
  if(m.stepKey==='toeStep')return .13+.87*smooth((Math.abs(u-.512)-.098)/.22);
  if(m.kind==='turn'&&m.fromFoot&&m.fromFoot===m.toFoot)
    return .45+.55*smooth(Math.abs(u-.5)/.22);
  return 1;
}
// Measure a check from the end of the last step: an eight-revolution
// twizzle must not split a phrase merely because the turn was long.
export const stepEnd=step=>step.exit??(step.kind==='twizzle'?Infinity:step.start+step.duration);
export const linkedStep=(step,now)=>!!step&&now-stepEnd(step)<=input.stepLinkTicks;
// How much of the tucked recovery to retain when another stroke starts.
const carry=(g,t=g.now)=>1-smooth((t-(g.strokeEnd??-Infinity))/18);

function strokeCues(g){
  const m=g.motion;
  const phase=m?clamp((g.now-m.start)/m.duration):1;
  const kind=m?.kind??'glide';
  const entry=m?m.fromFoot:g.foot,exit=m?m.toFoot:g.foot;
  const from=edgeSide(entry,m?m.fromEdge:g.edge),to=edgeSide(exit,m?.toEdge??g.edge);
  const edgeChange=kind==='set'&&entry&&entry===exit;
  // The new blade lands before the old one leaves. Weight moves during
  // this overlap, independently of the simulation's immediate foot switch.
  const plant=.405,pushOff=.65;
  const transfer=kind==='stroke'?smooth((phase-plant)/(pushOff-plant)):smooth(phase);
  const right=.5+.5*(side(entry)*(1-transfer)+side(exit)*transfer);
  return {kind:edgeChange&&from!==to?'edge':kind,phase,entry,exit,
    right,bank:from+(to-from)*smooth(phase),plant,pushOff,
    entryCarry:carry(g,m?.start),exitCarry:kind==='stroke'?1:carry(g),
    compression:Math.sin(phase*Math.PI)**2};
}

// Preserve the flat interval in the sampled edge used by PCS. The runner
// material blends through it separately. Buffered input uses the exit edge.
export function edgeCue(g){
  const m=g.motion;
  if(!m)return g;
  const {phase,plant,pushOff}=strokeCues(g);
  const from=m.fromFoot?m.fromEdge:null,to=m.toFoot?m.toEdge:null;
  const enter={foot:m.fromFoot,back:m.fromBack,edge:from};
  // A cross roll always pushes from an outside edge. If the preceding
  // element ends inside, roll off that edge before crossing the skates.
  if(m.stepKey==='crossRoll'&&from==='Inside'&&phase>=.08){
    if(phase<.18)return {...enter,edge:null};
    return phase<.5?{...enter,edge:'Outside'}:g;
  }
  if(m.stepKey==='toeStep'&&phase>=.36&&phase<=.67)return {foot:null,back:m.toBack,edge:null};
  const crossing=m.kind==='stroke'?[plant,pushOff]:[.4,.6];
  if(phase<crossing[0])return enter;
  if(phase>=crossing[1])return g;
  if(from!==to||!from){
    return {foot:m.fromFoot===m.toFoot?m.toFoot:null,back:phase<.5?m.fromBack:m.toBack,edge:null};
  }
  // A normal outside-to-outside push should not blink on every stride.
  return phase<.5?enter:g;
}
export function edgeSignal(cue){
  if(!cue.foot)return '';
  return cue.edge==='Inside'?'IN':cue.edge==='Outside'?'OUT':'';
}
