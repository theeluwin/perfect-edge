import {workspace} from './generated/session.mjs';
import {editor as defaults} from './generated/interface.mjs';
import {trackOf} from './catalog.mjs';
import {entry,motions,durationValue,maxDuration,gapItem,paths,byCode} from './plan.mjs';
import {customMovements} from './choreography.mjs';
import {customSteps} from './steps.mjs';
import {isSpin,customSpin} from './spins.mjs';

export const matchFormat=format=>format==='SP'||format==='FS';
export const programFormat=format=>format==='EX'||matchFormat(format);
// Exhibitions have no row quota. Playback is bounded by the song and
// the file codec still bounds the total bytes, depth and nodes on import.
export const maxElements=format=>format==='EX'?Infinity:workspace.maxElements;

// These labels remain valid in saved v1 files even though the exercises
// are no longer included in the sample picker.
const retiredNames=['쿼드 연결','더블 연습','오일러 연결','쇼트 구성','변형 스핀'];
export const validDefaultName=name=>name==='내 구성'||!!trackOf(name)||retiredNames.includes(name);

// Restore local drafts tolerantly. Exchange files go through the strict file codec.
export function readSnapshot(data){
 if(!Array.isArray(data?.items))return null;
 const format=programFormat(data.format)?data.format:'SP';
 const items=[];
 for(const raw of data.items.slice(0,maxElements(format))){
  if(!raw||(!Object.hasOwn(motions,raw.k)&&!Object.hasOwn(byCode,raw.k)))return null;
  const e=entry(raw.k);
  if(maxDuration(e.k))e.n=durationValue(raw.k,raw.n??e.n);
  if(byCode[raw.k]){
   e.link=!!raw.link;
   e.n=durationValue(raw.k,Number(raw.n)||e.n);
   if(Object.hasOwn(defaults.arms,raw.variant))e.variant=raw.variant;
  }
  if(e.k==='connect'&&Object.hasOwn(paths,raw.path))e.path=raw.path;
  if(raw.k==='gap')Object.assign(e,gapItem({...raw,n:e.n}));
  if(isSpin(e.k)){
   const spin=customSpin(e.k,raw.spin);if(spin)e.spin=spin;
  }
  if(raw.k==='choreo'){
   const moves=customMovements(raw.moves);if(moves)e.moves=moves;
  }
  if(raw.k==='steps'){
   const steps=customSteps(raw.steps);if(steps)e.steps=steps;
  }
  items.push(e);
 }
 const defaultName=validDefaultName(data.defaultName)?data.defaultName:'내 구성';
 return {items,defaultName,index:Math.max(0,Math.min(items.length-1,Number.isInteger(data.index)?data.index:0)),music:typeof data.music==='string'?data.music:'',format,name:String(data.name||'').slice(0,workspace.titleLength)};
}
export const adjacentJumps=(items,i)=>!!(byCode[items[i]?.k]&&byCode[items[i-1]?.k]);

// Keep an authored link removable even if a later edit spoiled the landing.
// Attaching a group must also leave room for its existing follow-up jumps.
export function canEditLink(rows,i){
 const row=rows[i];
 if(row?.item.link)return true;
 if(!row?.linkSlots)return false;
 let size=1;
 while(rows[i+size]?.link)size++;
 return size<=row.linkSlots;
}
