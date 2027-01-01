import {workspace} from './generated/session.mjs';
import {evaluatePCS} from './pcs.mjs';
import {recordInputs,applyEvent,matchPlayer,replayGame} from './match-input.mjs';
import {Game,LIMITS,PRE,keys,dirs} from './game.mjs';
import {tricks} from './physics.mjs';
import {simulate} from './plan.mjs';
import {matchFormat,programFormat} from './draft.mjs';
import {TICKS} from './time.mjs';
import {replayVersion} from './rules.mjs';
import {wireLabel} from './legacy-wire.mjs';
export {replayVersion};
// v21–24 keep their recorded timings, Loop rules and spin entry windows.
export const lastRetiredVersion=20;
export const supported=v=>Number.isInteger(v)&&v>lastRetiredVersion&&v<=replayVersion;
export const supportedRecord=r=>supported(r?.v)&&(r.kind==='plan'?programFormat(r.format):r.kind==='match'&&matchFormat(r.format));
export const hasFormatPrefix=({kind,name,format})=>kind==='match'&&typeof name==='string'&&name.startsWith(format+' · ');

export const stamp=t=>{
 const n=Math.max(0,Math.floor(t+1e-7)),two=v=>String(v).padStart(2,'0');
 return Math.floor(n/3600)+':'+two(Math.floor(n/60)%60)+':'+two(n%TICKS);
};
function envelope(kind,format,end,score,name=''){
 return {v:replayVersion,id:crypto.randomUUID(),date:Date.now(),kind,format,end,score,name:name.trim().slice(0,workspace.titleLength)};
}
export function coachRecord(analysis,name){
 return {...envelope('plan',analysis.format,analysis.end,analysis.score,name),limit:analysis.limit,items:structuredClone(analysis.items)};
}
// Some actions score on entry, others on exit. Capture their clocks while
// the transient motion still exists. A later jump can displace a half bonus.
function observeScores(game){
 const rows=[],add=game.add.bind(game),setPose=game.setPose.bind(game);
 // A pose earns its points after a second but can be held much longer.
 // A spin can also start on the same pose without a change of position.
 let hold;
 const release=at=>{
  if(hold){hold.end=Math.max(hold.end,at);hold=null}
 };
 game.setPose=pose=>{
  if(game.pose!==pose)release(game.spin?.start??game.now);
  setPose(pose);
 };
 game.add=r=>{
  add(r);
  const {kind,label,at,combo=0}=r;
  let start=at,end=at;
  if(r.aborted||kind==='acro')start=r.start;
  else if(kind==='jump')start=r.lift-PRE;
  if(kind==='spin')start=game.spin?.start;
  if(kind==='step'){
   if(game.twizzle)start=game.twizzle.start;
   else if(game.motion){
    start=game.motion.start;end=start+game.motion.duration;
   }
  }
  if(kind==='glide'){
   // The hold is awarded during integration, before the clock advances.
   start=game.poseAt;end=Math.max(at,start+TICKS);
  }
  const row={kind,label,combo,start:Math.max(0,start??at),end,at,
   issue:['bad','warn'].includes(r.quality),get score(){return r.score}};
  if(kind==='jump'&&r.trick){
   row.item={k:r.trick.code,n:r.turns,link:combo>0,variant:r.variant};
   if(r.arm)row.arm=r.arm;
  }
  release(row.start);
  if(kind==='glide')hold=row;
  rows.push(row);
 };
 return rows;
}
// A save only needs compact score pins. Rebuild all UI metadata from the
// input tape, including localized-name keys and individual combination jumps.
const pin=({start,at,label,issue,score})=>({start:Math.floor(start),at,label:wireLabel(label),issue,score});
export function recordGame(format){
 if(!matchFormat(format))throw Error('Unknown match format');
 const game=new Game('match',format),rows=observeScores(game),events=recordInputs(game);
 return {game,rows,
  stopEarly(){
   if(game.stopEarly())events.push([game.now,'stop']);
  },
  pin(index){game.pinned=tricks[index];game.noteEnd=0;events.push([game.now,'pin',index])},
  snapshot(){
   return {...envelope('match',format,game.now,game.score),limit:game.limit,stoppedAt:game.stoppedAt??null,events:events.slice(),rows:rows.map(pin)};
  }
 };
}

function validEvent(event,last,limit){
 if(!Array.isArray(event))return false;
 const [at,code,val]=event;
 if(!Number.isFinite(at)||at<last||at>limit||typeof code!=='string')return false;
 if(code==='clear'||code==='stop')return event.length===2;
 if(event.length!==3)return false;
 if(code==='pin')return Number.isInteger(val)&&val>=0&&val<tricks.length;
 return (Object.hasOwn(keys,code)||Object.hasOwn(dirs,code))&&(val===0||val===1);
}
function matchTimeline(record,project=row=>({...row})){
 const {format,limit,end,events}=record;
 if(!Number.isInteger(limit)||limit<1||limit>LIMITS[format]||
  !Number.isFinite(end)||end<0||end>limit+10*TICKS||
  !Array.isArray(events)||events.length>65536)throw Error('Invalid match recording');
 const g=replayGame(record,true),rows=observeScores(g);
 let last=0;
 for(const event of events){
  if(!validEvent(event,last,Math.min(limit,end)))throw Error('Invalid replay event');
  last=event[0];
  g.advance(last-g.now);
  if(g.outro)throw Error('Replay event after music cut');
  applyEvent(g,event);
 }
 g.advance(end-g.now);
 const tail=rows.at(-1);
 if(tail?.kind==='glide'&&tail.start===g.poseAt)tail.end=g.spin?.start??g.now;
 if(tail)tail.end=Math.min(tail.end,g.now);
 return {rows:rows.map(project),score:g.score,end:g.now,stoppedAt:g.stoppedAt??null};
}
// Derive scores and pins from the source, without modifying the recording.
export function rejudge(record,{components=false}={}){
 const run=stream(record);
 const judged={...record,end:run.end,score:run.score};
 if(record.kind==='match'){
  judged.stoppedAt=run.stoppedAt;
  judged.rows=run.rows.map(pin);
 }
 // The archive needs the breakdown as well as the new technical pins.
 // Evaluate on this timeline once, then release the player and checkpoints.
 if(components)componentCache.set(judged,evaluatePCS(run));
 return judged;
}
export function stream(record){
 if(!supportedRecord(record))throw Error('Unknown replay format');
 if(record.kind==='plan')return simulate(record.items,{format:record.format,limit:record.limit});
 const {format,limit}=record;
 const {rows,end,score,stoppedAt}=matchTimeline(record);
 const play=matchPlayer({...record,end},{
  after(g){g.current=rows.findLastIndex(r=>r.start<=g.now)}
 });
 return {format,limit,end,rows,play,stoppedAt,musicEnd:Math.min(stoppedAt??limit,end),score};
}

// Only canonical inputs and technical pins are serialized. A stored number
// cannot override the result reconstructed by the local engine.
const componentCache=new WeakMap();
export function recordComponents(record){
 if(!componentCache.has(record))componentCache.set(record,evaluatePCS(stream(record)));
 return componentCache.get(record);
}
export const recordTotal=record=>recordComponents(record).total;

// One local key per performance. A failed write cannot discard older records.
// Browsers that block storage can still review the current session.
export function archive(storage){
 const prefix='if.replay.',memory=new Map(),rejudged=new Map();
 // Only discard this game's superseded match and coach recordings. Music,
 // program drafts and preferences live in separate stores.
 try{
  const obsolete=[];
  for(let i=0;i<storage.length;i++){
   const key=storage.key(i);if(!key?.startsWith(prefix))continue;
   try{
    const r=JSON.parse(storage.getItem(key));
    if(typeof r?.id!=='string'||!r.id||key!==prefix+r.id||!['match','plan'].includes(r.kind))continue;
    if(Number.isInteger(r.v)&&r.v>=1&&r.v<=lastRetiredVersion)obsolete.push(key);
   }catch{}
  }
  for(const key of obsolete)storage.removeItem(key);
 }catch{}
 function list({programsOnly=false,kind}={}){
  const map=new Map();
  try{
   for(let i=0;i<storage.length;i++){
    const key=storage.key(i);if(!key?.startsWith(prefix))continue;
    try{
     const raw=storage.getItem(key),cached=rejudged.get(key);
     const r=cached?.raw===raw?cached.record:JSON.parse(raw);
     if(!supportedRecord(r)||key!==prefix+r.id||kind&&r.kind!==kind)continue;
     // The competition picker only needs editable items and metadata.
     // Never simulate the entire archive just to select a program.
     if(programsOnly){
      if(r.kind==='plan')map.set(r.id,r);
      continue;
     }
     // Cache by the original bytes so opening the archive or renaming one
     // entry never has to simulate the rest of the list a second time.
     if(cached?.raw!==raw)rejudged.set(key,{raw,record:rejudge(r,{components:r.format!=='EX'})});
     map.set(r.id,rejudged.get(key).record);
    }catch{}
   }
  }catch{}
  for(const [k,r] of memory)if((!kind||r.kind===kind)&&(!programsOnly||r.kind==='plan'))map.set(k,r);
  return [...map.values()].sort((a,b)=>b.date-a.date);
 }
 function save(record){
  if(!supportedRecord(record))return false;
  try{storage.setItem(prefix+record.id,JSON.stringify(record));memory.delete(record.id);return true}
  catch{memory.set(record.id,record);return false}
 }
 function remove(id){
  try{storage?.removeItem(prefix+id)}catch{if(!memory.has(id))return false}
  rejudged.delete(prefix+id);memory.delete(id);return true;
 }
 function rename(record,name){
  const fresh=name.trim().slice(0,workspace.titleLength);if(!fresh)return false;
  return save({...record,name:fresh});
 }
 return {list,save,remove,rename};
}

