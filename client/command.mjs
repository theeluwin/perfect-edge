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
const acceptable=(a,b)=>b.at-a.at<=input.directionTicks+1e-6;
// Sharing the command table lets a new jump or spin variant use a new
// motion. Preserve the rolling shortcut for the down-right finish.
const motions=new Set(['236','214',...Object.values(jumps).map(t=>t.seq),
 ...Object.values(sections).flatMap(group=>Object.values(group).flatMap(t=>t.change?[t.change.seq]:[]))]);
const paths=[...motions].map(seq=>[seq,seq]);
if(motions.has('623'))paths.push(['6323','623']);
// Acrobatic input is scoped to Jump. It must not consume an edge
// toggle, turn or posture following rapid changes of direction.
const jumpPaths=[...paths,[backflip.seq,backflip.seq]];
export function recognize(moves,time,action=''){
  const candidates=action==='Jump'?jumpPaths:paths;
  const recent=moves.filter(m=>time-m.at<=input.historyTicks+1e-6);
  if(!recent.length)return null;
  const all=[];
  for(const m of recent){
    const prev=all.at(-1);
    const between=prev&&diagonals[prev.key+m.key];
    if(between&&prev.up!=null&&m.at-prev.up<=GRACE+1e-6&&acceptable(prev,m)){
      all.push({key:String(between),at:m.at,synthetic:true});
    }
    all.push(m);
  }
  const seq=all.map(m=>m.key).join('');
  let best=null;
  for(let end=all.length;end>0;end--){
    const last=all[end-1],age=time-last.at;
    if(age>input.buttonTicks+1e-5)break;
    if(end<all.length&&age>input.trailingTicks+1e-5&&!last.synthetic)continue;
    if(last.synthetic&&end!==all.length-1)continue;
    for(const [pattern,motion] of candidates){
      if(!seq.endsWith(pattern,end))continue;
      if(motion===backflip.seq&&end!==all.length)continue;
      const m=all.slice(end-pattern.length,end);
      if(m[0].synthetic||!m.every((x,i)=>!i||acceptable(m[i-1],x)))continue;
      if(end<all.length && all.slice(end).some(x=>x.down&&!last.synthetic))continue;
      const rank=motion.length>3?motion.length-2:motion==='623'?2:1;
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
  slots.unshift(...group.map(raw=>({at,raw,key:raw==='Arm 해제'?'Arm':raw,released:raw==='Arm 해제'})));
 }
 return slots.slice(-n);
}
