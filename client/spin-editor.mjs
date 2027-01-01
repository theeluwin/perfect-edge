import {patternOf} from './patterns.mjs';
import {arrange} from './arrange.mjs';
import {choreography} from './generated/elements.mjs';
import {msg,t,points,suffix} from './i18n.mjs';
import {simulate,clockTenths} from './plan.mjs';
import {sequenceDialog} from './step-editor.mjs';
import {canFly,canTighten,changeSpin,isSpinCombo,maxStages,maxTurns,poseOptions,spinGroups,spinFromRun,spinIssue} from './spins.mjs';
import {TICKS} from './time.mjs';

const position=pose=>t(choreography.spinEditor.poseLabels[pose]??choreography.poseNames[pose]);
const seconds=ticks=>Number((ticks/TICKS).toFixed(2))+suffix('s');
const checkbox=(key,label,on,disabled=false)=>
 '<label><input type="checkbox" data-spin="'+key+'"'+(on?' checked':'')+(disabled?' disabled':'')+'>'+t(label)+'</label>';

function poseMenu(k,selected){
 const options=poses=>poses.map(id=>'<option value="'+id+'"'+(id===selected?' selected':'')+'>'+position(id)+'</option>').join('');
 if(!isSpinCombo(k))return options(poseOptions(k));
 return Object.entries(spinGroups).map(([base,poses])=>
  '<optgroup label="'+t(patternOf(base).label)+'">'+options(poses)+'</optgroup>').join('');
}
export function spinSummary(row){
 const {k,spin}=row.item;
 const family=t(patternOf(k)?.label??'Spins');
 return '<div class="spinSummary"><b>'+family+' · '+t('Custom')+'</b>'+
  spin.stages.map(({pose,turns})=>position(pose)+' ×'+turns).join(' → ')+'</div>';
}

// Draft timings always come from the selected program's entry state. An
// exhausted skater can still edit a later spin, with the failure visible.
export function editSpin(items,index,settings,commit){
 const draft={...items[index]},prefix=items.slice(0,index),{k}=draft;
 const family=t(patternOf(k)?.label??'Spins');
 const {dialog,el,list,panel,view,numberField,backdrop}=sequenceDialog(family,'Position Order','Add Position');
 dialog.classList.add('spinEditor');
 const warning=document.createElement('div');
 warning.className='spinWarning';warning.setAttribute('role','alert');
 el('.stepBottom').before(warning);
 const inspect=item=>simulate([...prefix,item],{...settings,previewSteps:true}).rows[index];
 const timed={...draft};delete timed.spin;
 const base=inspect(timed);
 let spin=draft.spin??spinFromRun(k,base.spinSegments?.length&&!base.issue?base:simulate([timed]).rows[0]);
 let active=0,row,dirty=false;
 const operation=key=>el('[data-step-op="'+key+'"]');

 function draw(keepInput=false){
  row=draft.spin?inspect(draft):base;
  const stages=spin.stages;
  view.update(stages.map((s,i)=>{
   const part=row.spinParts?.[i];
   const foot=part?.foot?t(part.foot==='L'?'Left Foot':'Right Foot'):'—';
   const flags=[foot,s.change?t('Change Foot'):'',s.hop?t('Hop'):'',s.tight?t('Arms In'):''].filter(Boolean);
   return '<button type="button" draggable="true" data-row="'+i+'" aria-pressed="'+(active===i)+'">'+
    '<span>'+(i+1)+'</span><b>'+position(s.pose)+' ×'+s.turns+'</b><time>'+(part?clockTenths(part.poseStart):'—')+'</time>'+
    '<small>'+flags.join(' · ')+(part?.issue?' <b class="warn">!</b>':'')+'</small></button>';
  }),active);
  const mode=t(draft.spin?'Custom':'Automatic');
  el('#stepDuration').textContent=mode+' · '+seconds(row.end-row.start);
  operation('add').disabled=stages.length>=maxStages;
  operation('delete').disabled=stages.length<=1;
  // Insufficient speed or stamina is a program issue and can also be
  // remedied by editing the approach. A hard duration limit cannot.
  const issue=spinIssue(k,draft.spin,settings.format)||(draft.spin&&row.issue==='Spin Time Limit Exceeded'?row.issue:'');
  warning.textContent=t(issue);
  operation('apply').disabled=!!issue;
  detail(keepInput);
  if(dialog.open)view.reveal();
 }
 function fields(s){
  const poses=poseMenu(k,s.pose);
  const choices=active===0?
   checkbox('reverse','Reverse Spin',spin.reverse)+checkbox('flying','Flying',spin.flying,!canFly(s.pose)):
   checkbox('change','Change Foot',s.change)+checkbox('hop','Hop',s.hop);
  return '<div class="spinFields">'+
   '<label>'+t('Spin Position')+'<select data-spin="pose">'+poses+'</select></label>'+
   '<label>'+t('Target Revolutions')+'<input type="number" data-spin="turns" inputmode="numeric" min="1" max="'+maxTurns+
    '" step="1" value="'+s.turns+'"></label></div>'+
   '<div class="spinOptions">'+choices+checkbox('tight','Arms In',s.tight,!canTighten(s.pose))+'</div>';
 }
 function detail(keepInput=false){
  if(!keepInput)panel.innerHTML=fields(spin.stages[active])+'<div class="spinFeedback"></div>';
  const p=row.spinParts?.[active];
  const result=row.rotations!=null?t('Total · {n} rev',{n:row.rotations.toFixed(2)})+(settings.format==='EX'?'':' · '+points(row.score)):'';
  const prep=p&&p.poseStart-p.start;
  const duration=p?seconds(p.end-p.poseStart)+(prep?' · '+t('Entry Setup')+' +'+seconds(prep):''):'—';
  const feedback=row.issue&&!warning.textContent?'<span class="warn">'+msg(row.issue)+'</span>':'';
  const tip=draft.spin?'Revolutions count once you reach the position. Setup time counts toward the total duration.':
   'After you edit a spin, target revolutions determine its duration instead of hold time.';
  el('.spinFeedback').innerHTML='<div class="spinDuration">'+duration+'</div>'+
   '<div class="stepEdges" role="status"><b>'+result+'</b>'+feedback+'</div>'+
   '<p>'+t(tip)+'</p>';
 }
 function change(key,value){
  const next=changeSpin(k,spin,active,key,value);
  const typing=key==='turns';
  if(typing&&next.spin.stages[active].turns===spin.stages[active].turns)return;
  active=next.index;
  spin=draft.spin=next.spin;dirty=true;draw(typing);
 }
 arrange({list,move(from,to){active=from;change('move',to)}});
 numberField('[data-spin="turns"]',()=>spin.stages[active].turns,value=>change('turns',value));
 dialog.onchange=e=>{
  const control=e.target,field=control.dataset.spin;
  if(!field||field==='turns')return;
  change(field,control.type==='checkbox'?control.checked:control.value);
  el('[data-spin="'+field+'"]').focus({preventScroll:true});
 };
 dialog.onclick=e=>{
  if(backdrop(e)){if(!dirty)dialog.close();return}
  const button=e.target.closest('button');
  if(!button)return;
  const {row:at,stepOp:op}=button.dataset;
  if(at!=null){
   active=+at;view.select(active);detail();view.reveal();return;
  }
  if(op==='apply'&&operation('apply').disabled)return;
  if(op==='cancel'||op==='apply'){
   dialog.close();
   if(op==='apply'&&dirty)commit(draft);
   return;
  }
  if(op==='add'||op==='delete')change(op);
  list.children[active]?.focus({preventScroll:true});
 };
 draw();dialog.showModal();list.children[0]?.focus({preventScroll:true});
}
