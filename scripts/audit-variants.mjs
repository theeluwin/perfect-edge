// Exhaust editable variants independently of the main palette-pair sweep.
import {entry,simulate,byCode} from '../client/plan.mjs';
import {movementNames,transitions} from '../client/choreography.mjs';
import {stepKeys,edgeCodes} from '../client/steps.mjs';
import {poseOptions,spinGroups,hasSpinCombo} from '../client/spins.mjs';
import {motionRig} from '../test/support/rig.mjs';
import {armClearance} from '../test/support/clearance.mjs';

const {draw,bones,gap}=motionRig();
const checkArms=armClearance(bones),summary={},failures=[];
function check(kind,item){
 const row=summary[kind]??={cases:0,frames:0,blocked:0,contacts:0,belowIce:0};
 const plan=simulate([item,entry('glide',1)],{speed:100});
 const g=plan.play();
 row.cases++;
 let minGap=Infinity,minIce=Infinity,contact;
 for(let i=0;i<plan.end;i++,g.advance(1)){
  draw(g);
  const report=checkArms();
  if(report.gap<minGap){minGap=report.gap;contact={tick:i,...report}}
  minIce=Math.min(minIce,gap('L'),gap('R'));
  row.frames++;
 }
 const blocked=plan.rows.some(r=>r.issue);
 if(blocked)row.blocked++;
 if(minGap<0)row.contacts++;
 if(minIce< -1e-6)row.belowIce++;
 if(blocked||!(minGap>=0&&minIce>=-1e-6))failures.push({item,contact,minIce,blocked});
}
for(const k of Object.keys(byCode)){
 const euler=k==='Eu';
 for(const n of euler?[1]:[1,2,3,4]){
  for(const variant of euler?['normal']:['normal','tanoL','tanoR','rippon'])
   check('jump',{...entry(k,n),variant});
 }
}
const moves=Object.keys(movementNames);
for(const a of moves)for(const b of moves)for(const join of Object.keys(transitions)){
 check('choreo',{...entry('choreo'),moves:[{k:a,hold:60},{k:b,hold:60,join}]});
}
for(const a of stepKeys)for(const b of stepKeys)for(const edge of edgeCodes){
 check('steps',{...entry('steps'),steps:[{k:a,entry:edge},{k:b}]});
}
const poses=poseOptions('comb');
for(const a of poses)for(const b of poses){
 const type=hasSpinCombo([a,b])?'comb':Object.keys(spinGroups).find(k=>spinGroups[k].includes(a)&&spinGroups[k].includes(b));
 if(!type)continue;
 for(const change of [false,true]){
  check('spin',{...entry(type),spin:{stages:[{pose:a,turns:3},{pose:b,turns:3,change}]}});
 }
}
console.log(JSON.stringify({summary,failures},null,2));
if(failures.length)process.exitCode=1;
