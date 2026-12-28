// Opt in after generating content. Write the full per-case report with
// node scripts/audit-motion.mjs --json > motion.json
// For a focused rerun use --from rocker --to glide --route direct.
// Set --speed and/or --stamina for alternate pair entry conditions.
import {availableParallelism} from 'node:os';
import {parseArgs} from 'node:util';
import {Worker,workerData,parentPort} from 'node:worker_threads';
import {entry,groups,byCode,simulate} from '../client/plan.mjs';
import {initial,jump} from '../client/generated/balance.mjs';
import {motionRig} from '../test/support/rig.mjs';
import {armClearance} from '../test/support/clearance.mjs';
import {floorContact} from '../client/rig/rig-poses.mjs';
import {METRES} from '../client/rig/model.mjs';

const {values:opts}=parseArgs({options:{
 from:{type:'string'},to:{type:'string'},route:{type:'string'},json:{type:'boolean'},
 speed:{type:'string'},stamina:{type:'string'},sweep:{type:'boolean'}
}});
const keys=[...Object.values(groups).flat(),'gap'];
const resources=[[0,100],[15,100],[initial.matchSpeed,100],[100,100],[100,15],[100,0]];
const entryConditions={};
for(const key of ['speed','stamina'])if(opts[key]!==undefined){
 const n=Number(opts[key]);
 if(!(n>=0&&n<=100))throw Error(key+' must be within 0–100');
 entryConditions[key]=n;
}
if(opts.sweep&&Object.keys(entryConditions).length)throw Error('Use either --sweep or custom resources');
const extra=opts.sweep?[
 {speed:0},{speed:15},{speed:jump.minimumSpeed},{speed:initial.matchSpeed},{stamina:10}
]:[];
function* cases(){
 for(const from of keys){
  for(const to of keys){
   yield {route:'direct',from,to,...entryConditions};
   for(const condition of extra)yield {route:'direct',from,to,...condition};
   yield {route:'stroke',from,to,...entryConditions};
   if(byCode[from]&&byCode[to])yield {route:'linked',from,to,...entryConditions};
  }
  for(const [speed,stamina] of resources)yield {route:'single',from,speed,stamina};
 }
}

if(parentPort){
 const audit=createAudit();
 parentPort.postMessage(workerData.map(audit));
}else{
 const queue=Array.from(cases()).filter(test=>['route','from','to'].every(k=>!opts[k]||test[k]===opts[k]));
 if(!queue.length)throw Error('No matching cases');
 // Spread the longer stroke cases across workers even if the route
 // count happens to be divisible by the number of workers.
 const workers=Math.min(queue.length,availableParallelism(),7);
 const owner=i=>(i+Math.floor(i/workers))%workers;
 const batchesByOwner=Array.from({length:workers},()=>[]);
 queue.forEach((test,i)=>batchesByOwner[owner(i)].push(test));
 const batches=await Promise.all(Array.from({length:workers},(_,i)=>new Promise((resolve,reject)=>{
  new Worker(new URL(import.meta.url),{
   workerData:batchesByOwner[i],resourceLimits:{maxOldGenerationSizeMb:320}
  })
   .once('message',resolve).once('error',reject);
 })));
 const results=queue.map((_,i)=>batches[owner(i)][Math.floor(i/workers)]);
 const failed=results.filter(r=>r.result==='fail');
 const summary={};
 for(const r of results){
  const s=summary[r.route]??={cases:0,frames:0,withIssues:0,withCuts:0,armOverlap:0,belowIce:0};
  s.cases++;s.frames+=r.frames;
  if(r.issues.length)s.withIssues++;
  if(r.cuts.length)s.withCuts++;
  if(r.clearance.gap<0)s.armOverlap++;
  if(r.iceError>1e-6)s.belowIce++;
 }
 if(opts.json)console.log(JSON.stringify({summary,results}));
 else{
  console.table(summary);
  const overlaps=failed.filter(r=>r.clearance.gap<0||r.iceError>1e-6);
  if(overlaps.length)console.table(overlaps.slice(0,20).map(({route,from,to,speed,stamina,clearance,iceError})=>
   ({route,from,to,speed,stamina,...clearance,iceError})));
  console.table(failed.flatMap(({route,from,to,speed,stamina,cuts})=>cuts.map(c=>({route,from,to,speed,stamina,...c})))
   .sort((a,b)=>b.metres-a.metres).slice(0,20));
 }
 if(failed.length)process.exitCode=1;
}

// Metres in the skater's local rink frame and local rotations in degrees.
// The centre, head, arms and both leg chains include the boot tips.
function createAudit(){
 const {bones,draw}=motionRig({snapshotHair:false});
 const check=armClearance(bones);
 const names=Object.keys(bones).filter(k=>!/^Tail|^Eye|\d/.test(k));
 const joints=names.map(k=>bones[k]),size=joints.length*7;
 const buffer=()=>new Float64Array(size);
 let a=buffer(),b=buffer();
 const mid=buffer(),left=buffer(),right=buffer();
 function sample(game,out){
  draw(game);
  let i=0;
  for(const joint of joints){
   const m=joint.matrixWorld.elements,q=joint.quaternion;
   out[i++]=m[12]*METRES;out[i++]=m[13]*METRES;out[i++]=m[14]*METRES;
   out[i++]=q.x;out[i++]=q.y;out[i++]=q.z;out[i++]=q.w;
  }
 }
 function distance(a,b,tick){
  let d=0,q=1,point,rotation;
  for(let i=0;i<size;i+=7){
   const dp=(a[i]-b[i])**2+(a[i+1]-b[i+1])**2+(a[i+2]-b[i+2])**2;
   const dot=Math.abs(a[i+3]*b[i+3]+a[i+4]*b[i+4]+a[i+5]*b[i+5]+a[i+6]*b[i+6]);
   if(!Number.isFinite(dp+dot))throw Error('Non-finite rig transform at '+tick);
   if(dp>d){d=dp;point=names[i/7]}
   if(dot<q){q=dot;rotation=names[i/7]}
  }
  return {tick,point,metres:Math.sqrt(d),rotation,degrees:Math.acos(q)*360/Math.PI};
 }
 const severity=d=>Math.max(d.metres/.15,d.degrees/25);
 // Re-seek independently at each midpoint. Fast, smooth spin travel shrinks
 // with the interval. A cut remains large even at 1/1024 of a 60 Hz tick.
 function refine(plan,lo,hi){
  left.set(a);right.set(b);
  for(let i=0;i<10;i++){
   const t=(lo+hi)/2;
   sample(plan.play(t),mid);
   const l=severity(distance(left,mid,t)),r=severity(distance(mid,right,hi));
   if(Math.max(l,r)<.15)return;
   if(l>r){hi=t;right.set(mid)}else{lo=t;left.set(mid)}
  }
  const jump=distance(left,right,hi);
  // A linear playback endpoint can disagree with a seek. Keep that
  // diagnostic separate from an abrupt change in the underlying motion.
  sample(plan.play(lo),left);
  sample(plan.play(hi),right);
  const seek=distance(left,right,hi);
  return severity(seek)<.15?{...jump,kind:'seek'}:{...seek,kind:'motion'};
 }
 return ({route,from,to,speed=100,stamina=100})=>{
  const items=[entry(from)];
  if(route==='stroke')items.push(entry('connect',3));
  if(to)items.push(entry(to,undefined,route==='linked'));
  const plan=simulate([...items,entry('glide',1)],{speed,stamina});
  const rows=plan.rows.slice(0,items.length);
  const issues=[];
  for(const [i,item] of items.entries()){
   const row=rows[i];
   const reason=!row?'missing':row.issue||(row.end<=row.start?'no duration':
    item.link&&!row.link?'not linked':'');
   if(reason)issues.push({index:i,key:item.k,reason});
  }
  // Keep rejected attempts and fallbacks in the audit. Singles include
  // the final gesture, pairs scan the transition and any intervening stroke.
  const start=to?Math.max(0,(rows[0]?.end??0)-45):0;
  const stop=to?Math.min(plan.end,(rows.at(-1)?.start??0)+100):plan.end;
  const game=plan.play(start),cuts=[];
  let peak,frames=1;
  let clearance={gap:Infinity},iceError=0;
  function geometry(){
   const arm=check();
   if(arm.gap<clearance.gap)clearance={...arm,tick:game.now};
   iceError=Math.max(iceError,-floorContact(bones)*METRES);
  }
  sample(game,a);
  geometry();
  for(let prev=start;prev<stop;){
   const t=Math.min(stop,prev+1);
   game.advance(t-prev);
   sample(game,b);
   geometry();
   const delta=distance(a,b,t);
   if(!peak||severity(delta)>severity(peak))peak=delta;
   if(severity(delta)>=1){
    const cut=refine(plan,prev,t);
    if(cut)cuts.push(cut);
   }
   [a,b]=[b,a];frames++;prev=t;
  }
  const result=cuts.length||clearance.gap<0||iceError>1e-6?'fail':issues.length?'fallback':'pass';
  return {route,from,to,speed,stamina,result,start,stop,joins:rows.slice(1).map(r=>r.start),frames,issues,peak,cuts,clearance,iceError};
 };
}
