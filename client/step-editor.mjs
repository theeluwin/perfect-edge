import {families} from './generated/interface.mjs';
import {backdropClicks,icon,numberStepper,valueScale} from './ui.mjs';
import {bases,patternOf} from './patterns.mjs';
import {automaticMovements,changeMovements,maxHold,maxMoves,maxSequence,movementNames,transitions,twoFeet} from './choreography.mjs';
import {isSpin} from './spins.mjs';
import {arrange} from './arrange.mjs';
import {lineup} from './lineup.mjs';
import {t,positionText,msg,locales,language,suffix} from './i18n.mjs';
import {clockTenths,motions,simulate} from './plan.mjs';
import {position} from './game.mjs';
import {TICKS,durationTicks} from './time.mjs';
import {stepKeys,edgeCodes,edgeView,changeSteps,MAX_GLIDE,MAX_STEPS} from './steps.mjs';

const duration=ticks=>Number((ticks/TICKS).toFixed(2))+suffix('s');
// Automatic or imported timings may lie between tenths. Snap only the
// duration being edited, keeping other movements exactly as authored.
const seconds=ticks=>Math.round(ticks*10/TICKS)/10;
const labels={curve:'Curved Step',reverseCurve:'Reverse-Curve Step',mohawk:'Mohawk · C Step',choctaw:'Choctaw · S Step'};
const name=spec=>t(spec.reverse?'Reverse Twizzle':labels[spec.k]||movementNames[spec.k]||motions[spec.k]);
export {name as stepName};
const edgeLabel=code=>code+' · '+positionText(position(edgeView(code)));
const button=(id,label,disabled=false,css='')=>'<button type="button" data-step-op="'+id+'" class="'+css+'"'+(disabled?' disabled':'')+'>'+t(label)+'</button>';
// A sequence can contain any sub-move. Keep its native select grouped in
// the same order as the palette, without changing the sequence itself.
function dropdown(id,label,value,choices){
 const option=([k,v])=>'<option value="'+k+'"'+(k===value?' selected':'')+'>'+v+'</option>';
 let options;
 if(id==='type'){
  const titles=new Map(choices);
  options=bases(titles.keys()).map(k=>{
   const group=patternOf(k);
   if(!group)return option([k,titles.get(k)]);
   return '<optgroup label="'+t(group.label)+'">'+
    group.keys.filter(key=>titles.has(key)).map(key=>option([key,titles.get(key)])).join('')+'</optgroup>';
  }).join('');
 }else options=choices.map(option).join('');
 return '<label>'+t(label)+'<select data-step-field="'+id+'">'+options+'</select></label>';
}

// The palette and the editor share the short name. Help retains the full name.
export const sequenceLabel=k=>locales[language].palette[k];
const editLabels={steps:['Edit Steps',families.step],choreo:['Edit Choreo',families.pose],spin:['Edit Spin',families.spin]};
export function sequenceEditButton(k){
 const kind=isSpin(k)?'spin':k;
 if(!Object.hasOwn(editLabels,kind))return '';
 const [key,family]=editLabels[kind],label=t(key);
 return '<button class="accent" type="button" data-edit-steps="'+kind+'" style="--family:'+family.color+'" aria-label="'+label+'" title="'+label+'" aria-haspopup="dialog">'+
  '<svg aria-hidden="true"><use href="#edit"/></svg><span>'+label+'</span></button>';
}
export function stepSummary(r){
 const choreo=r.item.k==='choreo',count=r.item.moves?.length??r.item.steps?.length??r.parts?.length??0;
 const list=r.parts?.map(p=>name(p.spec)).join(' · ');
 return '<span class="stepCount" title="'+(list||'')+'">'+t(choreo?'Move':'Steps')+' ×'+count+'</span>';
}

// Shared modal, layout, drag targets and keyboard dismissal for all
// nested element editors. Each owns its draft and one-step undo boundary.
export function sequenceDialog(title,order,addition){
 const dialog=document.createElement('dialog');
 dialog.id='stepEditor';dialog.setAttribute('aria-labelledby','stepTitle');
 dialog.innerHTML='<section>'+
  '<h2 id="stepTitle">'+title+'<span id="stepDuration"></span>'+
  '<button type="button" class="close" aria-label="'+t('Close')+'" data-step-op="cancel">'+icon('x')+'</button></h2>'+
  '<div class="stepGrid"><div class="stepOrder">'+
  '<div id="stepList" role="group" aria-label="'+t(order)+'"></div>'+
  '<div class="stepActions">'+button('add',addition)+
  '<button type="button" data-step-op="delete"><svg aria-hidden="true"><use href="#trash"/></svg>'+t('Delete')+'</button></div>'+
  '</div><div id="stepPanel"></div></div>'+
  '<div class="stepBottom">'+button('cancel','Cancel')+button('apply','Apply',false,'accent')+'</div>'+
  '</section>';
 document.body.append(dialog);
 const el=selector=>dialog.querySelector(selector);
 const list=el('#stepList'),panel=el('#stepPanel');
 const view=lineup(list,{observe:false});
 // Keep the input and caret alive during simulation. Write the bounded
 // model value back on blur, including after an empty or partial edit.
 function numberField(selector,read,write){
  dialog.addEventListener('input',({target})=>{
   if(target===el(selector)&&target.value!=='')write(+target.value);
  });
  dialog.addEventListener('focusout',({target})=>{
   if(target===el(selector))target.value=read();
  });
 }
 const bounds=globalThis.ResizeObserver&&new ResizeObserver(view.reveal);
 bounds?.observe(list);
 dialog.onclose=()=>{bounds?.disconnect();dialog.remove()};
 return {dialog,el,list,panel,view,numberField,backdrop:backdropClicks(dialog)};
}

// Opening a sequence does not replace a timed automatic pattern. Only
// accepting actual changes stores an explicit recipe on this one element.
export function editSequence(items,index,settings,commit){
 let draft={...items[index]},active=0,parts,row,specs,dirty=false;
 const choreo=draft.k==='choreo',key=choreo?'moves':'steps',adjust=choreo?changeMovements:changeSteps;
 const timeKey=choreo?'hold':'glide',minimum=choreo?1:0;
 const maximum=spec=>choreo?maxHold[spec.k]:MAX_GLIDE/TICKS;
 const time=()=>seconds(specs[active][timeKey]);
 const cap=choreo?maxMoves:MAX_STEPS;
 const {dialog,el,list,panel,view,numberField,backdrop}=sequenceDialog(sequenceLabel(draft.k),choreo?'Move Order':'Step Order',choreo?'Add Move':'Add Step');
 function inspect(){
  // Re-run the actual commands up to the edited element. No partial
  // state is written into the running game, history or replay archive.
  row=simulate([...items.slice(0,index),draft],{...settings,previewSteps:true}).rows[index];
  parts=row.parts||[];
  specs=row.item[key]||parts.map(p=>p.spec);
  if(choreo&&specs.length<2)specs=automaticMovements(draft.n);
  if(!specs.length)specs=simulate([{k:'steps',n:draft.n||0}]).rows[0].parts?.map(p=>p.spec)||[];
  if(!specs.length)specs=[{k:'three',entry:'',glide:0}];
  active=Math.min(active,specs.length-1);
 }
 function rows(){
  view.update(specs.map((spec,i)=>{
   const p=parts[i];
   const label=choreo?t(transitions[spec.join])+' · '+seconds(spec.hold).toFixed(1)+suffix('s'):p?p.inCode+' → '+p.outCode:'—';
   const edges=!choreo&&p?' title="'+positionText(p.from)+' → '+positionText(p.to)+'"':'';
   const score=(p?.score?' <strong class="partScore">'+(p.score>0?'+':'')+p.score.toFixed(2)+'</strong>':'')+(p?.issue?'  <b class="warn">!</b>':'');
   const turns=spec.k==='twizzle'?' ×'+spec.revs:'';
   return '<button type="button" draggable="true" data-row="'+i+'" data-step-index="'+i+'" aria-pressed="'+(i===active)+'">'+
    '<span>'+(i+1)+'</span><b>'+name(spec)+turns+'</b><time>'+(p?clockTenths(p.start):'—')+'</time>'+
    '<small'+edges+'>'+label+score+'</small></button>';
  }),active);
  el('#stepDuration').textContent=specs.length+' · '+duration(row.end-row.start);
  el('[data-step-op="apply"]').disabled=tooLong();
  el('[data-step-op="add"]').disabled=specs.length>=cap;
  el('[data-step-op="delete"]').disabled=specs.length<=(choreo?2:1);
 }
 function tooLong(){return row.end-row.start>maxSequence[draft.k]*TICKS}
 function movements(spec){
  const both=twoFeet(spec.k),eagle=spec.k==='eagle';
  const sides=[['',t('Automatic')],['L',t(eagle?'Outside':both?'Left':'Left Foot')],['R',t(eagle?'Inside':both?'Right':'Right Foot')]];
  const choices=obj=>Object.entries(obj).map(([k,label])=>[k,t(label)]);
  panel.innerHTML=dropdown('type','Move Type',spec.k,choices(movementNames))+
   dropdown('join','Transition',spec.join,choices(transitions))+
   dropdown('side',eagle?'Entry Edge':both?'Direction':'Skating Foot',spec.side,sides)+timing(spec);
 }
 function timing(spec){
  const label=choreo?t('Hold (s)'):t('Glide after Step')+' ('+t('s')+')';
  return '<div class="stepEdges"></div>'+
   numberStepper({id:'stepGlide',label,min:minimum,max:maximum(spec),value:time().toFixed(1)})+
   (choreo?'<div class="scaleField">'+valueScale('poseScale',label,minimum,maximum(spec),time())+'</div>':'');
 }
 function details(){
  const spec=specs[active];
  if(choreo)return movements(spec);
  const kinds=stepKeys.flatMap(k=>k==='twizzle'?[[k,name({k})],['reverse',t('Reverse Twizzle')]]:[[k,name({k})]]);
  const edges=[['',t('Keep Previous Edge')],...edgeCodes.map(k=>[k,edgeLabel(k)])];
  panel.innerHTML=dropdown('type','Step Type',spec.reverse?'reverse':spec.k,kinds)+
   (spec.k==='twizzle'?dropdown('revs','Rotation Count',spec.revs,Array.from({length:8},(_,i)=>[i+1,i+1+suffix('rev')])):'')+
   dropdown('entry','Entry Edge',spec.entry,edges)+timing(spec);
 }
 function updateStats(){
  const p=parts[active],before=parts[active-1],spec=specs[active];
  const prep=!p?0:choreo?p.poseStart-p.start:p.start-(before?before.exit+before.spec.glide:row.start);
  const stance=p&&(choreo?positionText(p.at):positionText(p.from)+' → '+positionText(p.to));
  const issue=parts.some(part=>part.issue===row.issue)?p?.issue:row.issue;
  const warning=tooLong()?t('Sequences are limited to {n} seconds.',{n:maxSequence[draft.k]}):msg(issue);
  el('.stepEdges').innerHTML=(stance?'<b>'+stance+'</b>':'')+
   (prep>0?'<span>'+t('Entry Setup')+' +'+duration(prep)+'</span>':'')+
   (warning?'<span class="warn">'+warning+'</span>':'');
  const scale=el('#poseScale');
  if(scale)scale.value=time();
  el('[data-nudge="-1"]').disabled=time()<=minimum;
  el('[data-nudge="1"]').disabled=time()>=maximum(spec);
 }
 function draw(keepInput=false){
  inspect();rows();
  if(!keepInput)details();
  updateStats();
  // Keep scrolling local to the list, not the active input's container.
  if(dialog.open)view.reveal();
 }
 function change(action,value,keepInput=false){
  const next=adjust(specs,active,action,value);
  if(action===timeKey&&next[key][active][action]===specs[active][action])return;
  dirty=true;active=next.index;draft[key]=next[key];draw(keepInput);
 }
 arrange({list,move(from,to){
  const steps=specs.slice();
  steps.splice(to,0,steps.splice(from,1)[0]);
  dirty=true;active=to;draft[key]=steps;draw();
 }});
 numberField('#stepGlide',()=>time().toFixed(1),value=>change(timeKey,durationTicks(value),true));
 dialog.oninput=({target})=>{
  if(target.id==='poseScale')el('#stepGlide').value=Number(target.value).toFixed(1);
 };
 dialog.onchange=ev=>{
  if(ev.target.id==='poseScale'){
   change(timeKey,durationTicks(ev.target.value),true);
   return;
  }
  const id=ev.target.dataset.stepField;
  if(id){
   change(id,ev.target.value);
   el('[data-step-field="'+id+'"]')?.focus({preventScroll:true});
  }
 };
 dialog.onclick=ev=>{
  if(backdrop(ev)){if(!dirty)dialog.close();return}
  const target=ev.target.closest('button');
  if(!target)return;
  const {stepIndex,stepOp:op,nudge}=target.dataset;
  if(stepIndex!=null){
   if(active===+stepIndex)return;
   active=+stepIndex;
   view.select(active);details();updateStats();view.reveal();
   return;
  }
  if(op==='cancel'||op==='apply'){
   dialog.close();
   if(op==='apply'&&dirty)commit(draft);
   return;
  }
  if(nudge)change(timeKey,durationTicks(time()+Number(nudge)/10));
  else change(op);
  const next=el(nudge?'[data-nudge="'+nudge+'"]':'[data-step-op="'+op+'"]');
  (next&&!next.disabled?next:list.children[active]).focus({preventScroll:true});
 };
 draw();dialog.showModal();
 list.children[0]?.focus({preventScroll:true});
}
