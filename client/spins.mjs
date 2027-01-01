// The same Pose directions, grip chains and variation motions are available
// at the keyboard and to the author. No editor-only pose or rotation speed.
import {choreography,sections} from './generated/elements.mjs';
import {patternOf} from './patterns.mjs';

const recipes=sections['Spins'],config=choreography.spinEditor;
export const {maxStages,maxTurns,defaultTurns,timing:spinTiming}=config;
export const poseDirections=Object.fromEntries(Object.entries(config.poses).map(([pose,d])=>[d,pose]));
export const gripPoses={};
export const spinPoses=Object.fromEntries(Object.entries(config.poses).map(([pose,entry])=>[pose,{entry}]));
for(const [pose,{from,grip,finish}] of Object.entries(config.grips)){
 if(!finish)gripPoses[from]=pose;
 spinPoses[pose]={entry:config.poses[from],grip,finish};
}
for(const {change} of Object.values(recipes)){
 if(change)spinPoses[change.pose]={entry:config.poses[change.from],variation:change};
}
export const canFly=pose=>config.flying.includes(poseDirections[spinPoses[pose]?.entry]);
export const canTighten=pose=>pose!=='scratch'&&!spinPoses[pose]?.grip;
export const isSpin=k=>Object.hasOwn(recipes,k);
// The palette separates laybacks from upright spins. For the actual call,
// both belong to the same basic position, even after a change of foot.
const families=new Map(Object.entries(choreography.spinFamilies).flatMap(([family,list])=>list.map(k=>[k,family])));
export const spinFamily=pose=>families.get(pose)??'upright';
export const hasSpinCombo=poses=>new Set(poses.map(spinFamily)).size>1;
export const isSpinCombo=k=>patternOf(k)?.base==='comb';
export function spinIssue(k,spin,format){
 if(format!=='EX'&&spin&&isSpinCombo(k)&&!hasSpinCombo(spin.stages.map(s=>s.pose)))
  return 'Combine at least two basic spin positions (upright, sit or camel). A layback counts as upright.';
 return '';
}

export const spinGroups=config.groups;
const all=Object.values(spinGroups).flat();
export const poseOptions=k=>config.groups[patternOf(k)?.base]??all;

// Changes of foot and hops describe the transition INTO this stage. They
// never move ahead of the entry when rows are deleted or reordered.
export function customSpin(k,raw){
 if(!isSpin(k)||!Array.isArray(raw?.stages)||!raw.stages.length)return null;
 const choices=poseOptions(k);
 const stages=raw.stages.slice(0,maxStages).map((input,index)=>{
  const pose=choices.includes(input?.pose)?input.pose:choices[0];
  const turns=Math.round(Number(input?.turns));
  return {pose,turns:Number.isFinite(turns)?Math.max(1,Math.min(maxTurns,turns)):defaultTurns,
   change:index>0&&input?.change===true,hop:index>0&&input?.hop===true,
   tight:canTighten(pose)&&input?.tight===true};
 });
 return {reverse:raw.reverse===true,flying:raw.flying===true&&canFly(stages[0].pose),stages};
}

// Turn the timed preset into an editable starting point only on request.
// Keep the clocked recipe untouched until an edit is committed. A catch or
// the entry of a solo variation belongs to its setup, not another stage.
function heldSegments(k,segments){
 return isSpinCombo(k)||segments.some(s=>s.foot!==segments[0].foot)?segments:segments.slice(-1);
}

// A preset's rounded targets are suggestions, not a second simulation.
// While it remains automatic show the actual held times and input cues.
export function timedSpinParts(row,cues){
 let index=0;
 const held=heldSegments(row.item.k,row.spinSegments);
 return held.map((segment,i)=>{
  const cmd=[];
  while(index<cues.length&&(!held[i+1]||cues[index].at<held[i+1].start))cmd.push(cues[index++].key);
  return {...segment,poseStart:segment.start,start:i?segment.start:row.start,cmd};
 });
}
export function spinFromRun(k,row){
 const recipe=recipes[k],held=heldSegments(k,row.spinSegments);
 const span=row.spinEnd-row.spinStart;
 let tight=false,index=0;
 const stages=held.map(({pose,turns,foot,end},i)=>{
  while(index<recipe.actions.length){
   const cue=recipe.actions[index];
   if((cue.tick??Math.round(cue.part*span))>=end-row.spinStart-1e-6)break;
   if(cue.action==='hold')tight=cue.direction===2;
   if(cue.action==='release')tight=false;
   index++;
  }
  return {pose,turns,tight,change:i>0&&held[i-1].foot!==foot};
 });
 return customSpin(k,{flying:recipe.flying,stages});
}
export function changeSpin(k,source,index,action,value){
 const spin=customSpin(k,source);
 const {stages}=spin,stage=stages[index];
 switch(action){
  case 'add':{
   if(stages.length>=maxStages)break;
   const choices=poseOptions(k);
   const next=isSpinCombo(k)?choices.find(p=>spinFamily(p)!==spinFamily(stage.pose)):
    choices[(choices.indexOf(stage.pose)+1)%choices.length];
   stages.splice(++index,0,{pose:next,turns:defaultTurns});
   break;
  }
  case 'move':
   if(stages[value]){stages.splice(value,0,stages.splice(index,1)[0]);index=value}
   break;
  case 'delete':
   if(stages.length>1)stages.splice(index,1);
   index=Math.min(index,stages.length-1);break;
  case 'reverse':case 'flying':spin[action]=value;break;
  case 'pose':if(poseOptions(k).includes(value))stage.pose=value;break;
  case 'tight':case 'turns':case 'hop':case 'change':stage[action]=value;break;
 }
 return {index,spin:customSpin(k,spin)};
}
