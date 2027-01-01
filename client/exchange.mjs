import {workspace} from './generated/session.mjs';
// The editable format is independent of the replay rules. Only replay files
// carry a simulation version. Files omit the archive ID and refer to music by ID only.
import {load,dump,JSON_SCHEMA} from 'js-yaml';
import {authored,byCode,motions,paths,durationValue,gapItem,simulate} from './plan.mjs';
import {isSpin,customSpin,maxStages,spinIssue} from './spins.mjs';
import {MAX_STEPS,stepSpec} from './steps.mjs';
import {maxMoves,movement} from './choreography.mjs';
import {musicLimit,trackOf} from './catalog.mjs';
import {maxElements,programFormat,defaultProgramKey} from './draft.mjs';
import {programWireName} from './legacy-wire.mjs';
import {LIMITS} from './game.mjs';
import {supported,supportedRecord,coachRecord,rejudge,stream} from './replay.mjs';
import {TICKS} from './time.mjs';

export const MAX_BYTES=2*1024*1024;
const programVersion=1;
const has=Object.hasOwn;
const extraFields={gap:' smooth phrase gesture gaze lead accent join ending freeze',steps:' steps',choreo:' moves',connect:' path'};
const range=(n,a,b)=>Number.isFinite(n)&&n>=a&&n<=b;
const integer=(n,a,b)=>Number.isInteger(n)&&range(n,a,b);
const short=(s,max)=>typeof s==='string'&&s.length<=max&&!/[\u0000-\u001f\u007f]/.test(s);
const list=(a,lo,hi)=>Array.isArray(a)&&integer(a.length,lo,hi);
function check(ok){
 if(!ok)throw new Error('Invalid Perfect Edge YAML');
}
function fields(value,allowed){
 check(value&&Object.getPrototypeOf(value)===Object.prototype);
 const names=allowed.split(' ');
 check(Object.keys(value).every(key=>names.includes(key)));
}
function bounded(text){
 check(typeof text==='string'&&text.length<=MAX_BYTES&&new TextEncoder().encode(text).length<=MAX_BYTES);
 return text;
}
function parse(text){
 // JSON scalar types avoid timestamps, merges and executable tags. Anchors
 // are unnecessary for these data trees, including nested step sequences.
 let nodes=0;
 return load(bounded(text),{schema:JSON_SCHEMA,maxDepth:16,listener(event,state){
  if(event==='close')check(state.anchor==null&&++nodes<=400000);
 }});
}
function encode(value){
 return bounded(dump(value,{schema:JSON_SCHEMA,noRefs:true,lineWidth:-1,
  flowLevel:value.kind==='match'?2:4,noCompatMode:true}));
}

// Editor helpers supply defaults for hand-written items. Reject corrections
// to explicit values before those helpers can truncate or clamp a recipe.
function unchanged(raw,canonical){
 check(raw&&raw.k===canonical.k);
 check(Object.entries(raw).every(([k,v])=>typeof v!=='object'&&has(canonical,k)&&canonical[k]===v));
}
function element(raw,format){
 const k=raw?.k;
 check(typeof k==='string'&&(has(motions,k)||has(byCode,k)));
 if(has(byCode,k)){
  fields(raw,'k n link variant');
  if(has(raw,'n'))check(integer(raw.n,1,k==='Eu'?1:4));
  if(has(raw,'link'))check(typeof raw.link==='boolean');
  if(has(raw,'variant'))check(['normal','tanoL','tanoR','rippon'].includes(raw.variant));
 }else{
  fields(raw,'k n'+(isSpin(k)?' spin':extraFields[k]||''));
  if(has(raw,'spin')){
   const spin=raw.spin;
   fields(spin,'reverse flying stages');
   check(list(spin.stages,1,maxStages));
   const canonical=customSpin(k,spin);
   check(!spinIssue(k,canonical,format));
   for(const flag of ['reverse','flying'])if(has(spin,flag))check(spin[flag]===canonical[flag]);
   spin.stages.forEach((stage,i)=>{
    fields(stage,'pose turns change tight hop');
    check(has(stage,'pose')&&has(stage,'turns'));
    for(const [field,value] of Object.entries(stage))check(value===canonical.stages[i][field]);
   });
  }
  if(has(raw,'n')){
   check(Number.isFinite(raw.n)&&durationValue(k,raw.n)===raw.n);
  }
  if(has(raw,'path'))check(typeof raw.path==='string'&&has(paths,raw.path));
  if(has(raw,'steps')){
   check(list(raw.steps,1,MAX_STEPS));
   for(const step of raw.steps)unchanged(step,stepSpec(step));
  }
  if(has(raw,'moves')){
   check(list(raw.moves,2,maxMoves));
   for(const move of raw.moves)unchanged(move,movement(move));
  }
 }
 const item=authored(raw);
 if(k==='gap'){
  const gap=gapItem(item);
  unchanged(raw,gap);
  return gap;
 }
 return item;
}
function sequence(items,format){
 check(list(items,1,maxElements(format)));
 return items.map(raw=>element(raw,format));
}
function metadata(data){
 check(programFormat(data.format));
 const {music='',name=''}=data;
 check(short(name,workspace.titleLength)&&short(music,96));
 check(!music||/^local:[\w.-]+$/.test(music)||/^(SP|FS|EX)\d{2}$/.test(music));
 if(data.format!=='EX'&&trackOf(music))check(trackOf(music).program===data.format);
 return {format:data.format,name,music};
}
function draft(data){
 fields(data,'kind v format name music defaultName index items');
 check(data.kind==='program'&&data.v===programVersion);
 const meta=metadata(data),items=sequence(data.items,meta.format);
 const {index=0,defaultName:rawName=trackOf(meta.music)?.id||'My Program'}=data;
 const defaultName=defaultProgramKey(rawName);
 check(integer(index,0,items.length-1));
 check(defaultName!==undefined);
 return {...meta,defaultName,index,items};
}

export function writeProgram(snapshot){
 // Changing a final hold's length in the editor can shorten its freeze.
 const items=snapshot.items.map(e=>e.k==='gap'?gapItem(e):e);
 const data=draft({...snapshot,items,kind:'program',v:programVersion});
 return encode({kind:'program',v:programVersion,...data,defaultName:programWireName(data.defaultName)});
}
export class MatchFileError extends TypeError {}
export class ReplayVersionError extends TypeError {}
function checkReplayVersion(v){
 check(Number.isInteger(v));
 if(!supported(v))throw new ReplayVersionError('unsupported replay version');
}
// A replay contains exactly one playable source. Do not infer key presses
// from the score sheet, or trust which tab was open when the file was picked.
function readSource(text,fallbackFormat){
 const data=parse(text);
 if(Array.isArray(data))return draft({kind:'program',v:programVersion,format:fallbackFormat,items:data});
 check(data&&Object.getPrototypeOf(data)===Object.prototype);
 if(data.kind==='program'||(!has(data,'kind')&&data.v===programVersion))
  return draft({...data,kind:'program'});
 check(!has(data,'kind')||data.kind==='match'||data.kind==='plan');
 checkReplayVersion(data.v);
 const plan=has(data,'items');
 check(plan!==has(data,'events'));
 fields(data,'kind v date format name music limit end score '+(plan?'items':'events rows stoppedAt'));
 const {v,date=Date.now(),end,score}=data,meta=metadata(data);
 const cap=LIMITS[meta.format];
 const limit=data.limit===undefined?Math.min(cap,musicLimit(meta.music,meta.format)??cap):data.limit;
 check(integer(date,0,8640000000000000)&&integer(limit,1,cap));
 check(score===undefined||range(score,0,meta.format==='EX'?0:100000));
 // Only an input recording needs the end clock. The player can stop before
 // the music limit, and a final landing can run beyond the cut.
 check(plan&&end===undefined||range(end,0,limit+(plan?0:10*TICKS)));
 const base={v,kind:plan?'plan':'match',date,...meta,limit,end,score};
 if(!has(data,'music'))delete base.music;
 const judged=plan?rejudge({...base,items:sequence(data.items,meta.format)}):match({...base,
  events:data.events,rows:data.rows,stoppedAt:data.stoppedAt});
 // Derived fields can be omitted in shared files. Verify them whenever
 // supplied and always use the local simulation's score and timeline.
 if(end!==undefined)check(judged.end===end);
 verifyPoints(judged,score,data.rows);
 return {...judged,id:crypto.randomUUID()};
}

// Earlier v21 exports pinned the flat repeat scale. On a mismatch, verify
// the entire old set of pins against the same landings and bonus slots.
// Never import those points or combine pins from two different results.
function verifyPoints(judged,score,rows){
 if((score===undefined||score===judged.score)&&
    (!rows||rows.every((row,i)=>row.score===judged.rows[i].score)))return;
 check(judged.v===21);
 const run=stream(judged),g=run.play(run.end);
 const counts=new Map(),jumps=new Map(),cents=x=>Math.round(x*100);
 let total=cents(judged.score);
 for(const call of g.log.slice().reverse()){
  if(call.kind!=='jump')continue;
  const n=counts.get(call.label)??0;
  counts.set(call.label,n+1);
  const factor=n===0?1:n===1?.65:.2;
  const old=cents(call.raw*factor)+(call.bonus?cents(.1*call.base*factor):0);
  total+=old-cents(call.score);
  jumps.set(call.at,{label:call.label,score:old/100});
 }
 if(score!==undefined)check(score===total/100);
 if(rows)check(rows.every((row,i)=>{
  const jump=jumps.get(row.at);
  return row.score===(jump?.label===row.label?jump.score:judged.rows[i].score);
 }));
}

function match(data){
 const {rows,end,stoppedAt}=data;
 if(rows!==undefined){
  check(list(rows,0,2048));
  let points=0,last=0;
  for(const row of rows){
   fields(row,'start at score issue label');
   check(range(row.at,last,end)&&integer(row.start,0,row.at)&&typeof row.issue==='boolean');
   check(short(row.label,160)&&row.label.length>0&&!/[<>]/.test(row.label));
   check(range(row.score,0,10000));
   last=row.at;points+=row.score;
  }
  if(data.score!==undefined)check(Math.abs(points-data.score)<.00001);
 }
 const judged=rejudge(data);
 if(stoppedAt!==undefined)check(judged.stoppedAt===stoppedAt);
 if(rows!==undefined)check(rows.length===judged.rows.length&&judged.rows.every((pin,i)=>
  Object.keys(pin).every(key=>key==='score'||pin[key]===rows[i][key])));
 return judged;
}

export function readProgram(text,fallbackFormat='SP',{routeMatch=false}={}){
 const data=readSource(text,fallbackFormat);
 if(data.kind==='match'){
  if(!routeMatch)throw new MatchFileError('match replay');
  return data;
 }
 if(data.kind==='plan'){
  const {format,name,music,items}=data;
  return draft({kind:'program',v:programVersion,format,name,music,items});
 }
 return data;
}

export function writeReplay(record){
 const {id,...data}=record;
 checkReplayVersion(data.v);
 check(supportedRecord(data));
 return encode(data);
}
export function readReplay(text,fallbackFormat='SP'){
 const data=readSource(text,fallbackFormat);
 if(data.kind)return data;
 const {items,format,name,music}=data;
 const run=simulate(items,{format,limit:musicLimit(music,format)});
 return {...coachRecord(run,name),music};
}
