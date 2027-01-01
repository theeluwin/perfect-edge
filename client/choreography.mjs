import {TICKS,durationTicks} from './time.mjs';

// Program holds are in seconds, sequence sub-moves in ticks. Keeping ticks
// here preserves the musical timing of an automatic ChSq after edits.
import {choreography,sections} from './generated/elements.mjs';
export const {transitions,maxMoves,maxSequence}=choreography;
const positions=Object.entries(sections['Choreo']).filter(([,spec])=>spec.feet);
export const movementNames=Object.fromEntries(positions.map(([k,spec])=>[k,spec.name]));
export const maxHold=Object.fromEntries(positions.map(([k,spec])=>[k,spec.max]));
export const twoFeet=k=>sections['Choreo'][k]?.feet===2;
export function movement(raw){
 const k=Object.hasOwn(maxHold,raw?.k)?raw.k:'spiral';
 const hold=Math.max(TICKS,Math.min(durationTicks(maxHold[k]),Math.round(Number(raw?.hold??2*TICKS))||TICKS));
 const join=Object.hasOwn(transitions,raw?.join)?raw.join:'flow';
 const side=['L','R'].includes(raw?.side)?raw.side:'';
 return {k,hold,join,side};
}
export function customMovements(raw){
 return Array.isArray(raw)&&raw.length>=2?raw.slice(0,maxMoves).map(movement):null;
}
export function automaticMovements(seconds,needsFoot=false){
 const spec=sections['Choreo'].choreo;
 const span=durationTicks(Math.max(spec.min,Math.min(spec.max,Number(seconds)||spec.default)));
 const first=Math.floor(span*.32),second=Math.floor(span*.23);
 // Account for blade transfers (19F), the Bauer entry (14F) and the
 // change from low-back to hydroblading (12F) in the duration budget.
 return [
  movement({k:'spiral',hold:first}),
  movement({k:'bauer',hold:second,join:'stroke'}),
  movement({k:'hydro',hold:span-first-second-19*(3+Number(needsFoot))-14-12,join:'push'})
 ];
}
export function changeMovements(parts,index,action,value){
 const moves=customMovements(parts)||automaticMovements(12);
 const current=moves[index];
 if(!current)return {moves,index:0};
 switch(action){
  case 'add':
   if(moves.length<maxMoves){
    const next=movement({k:current.k==='eagle'?'catch':'eagle',join:'stroke'});
    moves.splice(++index,0,next);
   }
   break;
  case 'delete':
   if(moves.length>2){moves.splice(index,1);index=Math.min(index,moves.length-1)}
   break;
  case 'type':current.k=value;break;
  case 'hold':case 'join':case 'side':current[action]=value;break;
 }
 moves[index]=movement(moves[index]);
 return {moves,index};
}
