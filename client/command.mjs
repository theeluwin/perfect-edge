// Direction states use numpad notation. Physical edges stay in the HUD,
// only the motion matcher can fill missing diagonals.
import {input} from './generated/balance.mjs';
import {jumps,sections,backflip} from './generated/elements.mjs';

export const dirs={
 ArrowUp:8,ArrowLeft:4,ArrowDown:2,ArrowRight:6,
 ArrowUpLeft:7,ArrowUpRight:9,ArrowDownLeft:1,ArrowDownRight:3
};
export const keys={KeyD:'LK',KeyF:'RK',KeyG:'AK',KeyS:'Arm',KeyA:'Pose',ShiftLeft:'Turn',ShiftRight:'Turn',Space:'Jump'};
export const arrows='·↙↓↘←·→↖↑↗';
// A dedicated diagonal is one held key and one replay event. Combine its
// axes with other holds before cancelling opposites, never as two presses.
export function heldDirection(held){
 if(!held.size)return 5;
 const ul=held.has('ArrowUpLeft'),ur=held.has('ArrowUpRight');
 const dl=held.has('ArrowDownLeft'),dr=held.has('ArrowDownRight');
 const x=(held.has('ArrowRight')||ur||dr)-(held.has('ArrowLeft')||ul||dl);
 const y=(held.has('ArrowUp')||ul||ur)-(held.has('ArrowDown')||dl||dr);
 return 5+x+3*y;
}
export const GRACE=input.diagonalTicks;
const diagonals={26:3,62:3,24:1,42:1};
// Jump and spin variations share one motion table.
const motions=new Set(['236','214',...Object.values(jumps).map(t=>t.seq),
 ...Object.values(sections).flatMap(group=>Object.values(group).flatMap(t=>t.change?[t.change.seq]:[]))]);
const paths=[...motions,backflip.seq].map(seq=>[seq,seq]);
const spinPaths=paths.filter(([seq])=>seq==='236'||seq==='214');
export const spinGrace=version=>version==null||version>=25;
// Replays store raw transitions. v21 preferred the old Loop over 236 and
// did not accept 632. v22 used the published paths alone. Through v23
// the shorter windows also determined which actions actually fired.
const legacyTiming={diagonalTicks:6,directionTicks:19,historyTicks:48,buttonTicks:14,trailingTicks:5};
const oldLoop=['623','6323'];
const recorded21=paths.filter(([seq])=>seq!=='632').concat(oldLoop.map(seq=>[seq,'632',2]));
const compatible=paths.concat(oldLoop.map(seq=>[seq,'632',0]));
export function recognize(moves,time,action='',version,spinning=false){
  const timing=version!=null&&version<24?legacyTiming:input;
  // Only a completed spin entry can use the longer button window.
  const spinEntry=action==='AK'&&!spinning&&spinGrace(version);
  const buttonTicks=spinEntry?input.spinButtonTicks:timing.buttonTicks;
  const acceptable=(a,b)=>b.at-a.at<=timing.directionTicks+1e-6;
  const standard=spinEntry?spinPaths:version===21?recorded21:paths;
  const allowOld=(version==null||version>=23)&&(action==='Jump'||spinning&&action==='Pose');
  const recent=moves.filter(m=>time-m.at<=timing.historyTicks+1e-6);
  if(!recent.length)return null;
  const all=[];
  for(const m of recent){
    const prev=all.at(-1);
    const between=prev&&diagonals[prev.key+m.key];
    if(between&&prev.up!=null&&m.at-prev.up<=timing.diagonalTicks+1e-6&&acceptable(prev,m)){
      all.push({key:String(between),at:m.at,synthetic:true});
    }
    all.push(m);
  }
  const seq=all.map(m=>m.key).join('');
  let best=null;
  for(let end=all.length;end>0;end--){
    const last=all[end-1],age=time-last.at;
    if(age>buttonTicks+1e-5)break;
    if(end<all.length&&age>timing.trailingTicks+1e-5&&!last.synthetic)continue;
    if(last.synthetic&&end!==all.length-1)continue;
    // An alias must end on an actual ↘. Never truncate 63236 to 6323,
    // or use the diagonal interpolated in a quick 626. Standard paths win.
    const candidates=allowOld&&end===all.length&&!last.synthetic?compatible:standard;
    for(const [pattern,motion,priority] of candidates){
      if(!seq.endsWith(pattern,end))continue;
      // Backflip must be the final input and cannot consume other actions.
      if(motion===backflip.seq&&(action!=='Jump'||end!==all.length))continue;
      const m=all.slice(end-pattern.length,end);
      if(m[0].synthetic||!m.every((x,i)=>!i||acceptable(m[i-1],x)))continue;
      if(end<all.length && all.slice(end).some(x=>x.down&&!last.synthetic))continue;
      const rank=priority??Math.max(1,motion.length-2);
      if(!best||rank>best.rank)best={seq:motion,rank,assisted:m.some(x=>x.synthetic)};
    }
  }
  return best;
}

// The HUD needs one extra timestamp. Full replay tapes are recorded separately.
export const maxInputSlots=10;
// Split chords at the same tick, retaining repeated directions and releases.
export function inputSlots(events,n){
 const slots=[];
 for(let i=events.length-1;i>=0&&slots.length<n;i--){
  const {key,at}=events[i];
  const group=key.split('+').flatMap(k=>[...k].every(c=>arrows.includes(c))?[...k]:[k]);
  slots.unshift(...group.map(raw=>({at,raw,key:raw==='Arm Release'?'Arm':raw,released:raw==='Arm Release'})));
 }
 return slots.slice(-n);
}
