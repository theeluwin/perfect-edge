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

const duration=ticks=>Number((ticks/TICKS).toFixed(2))+suffix('초');
// Automatic or imported timings may lie between tenths. Snap only the
// duration being edited, keeping other movements exactly as authored.
const seconds=ticks=>Math.round(ticks*10/TICKS)/10;
const labels={curve:'곡선 스텝',reverseCurve:'역곡선 스텝',mohawk:'모호크 · C 스텝',choctaw:'촉토 · S 스텝'};
const name=spec=>t(spec.reverse?'역방향 트위즐':labels[spec.k]||movementNames[spec.k]||motions[spec.k]);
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
const editLabels={steps:['스텝 편집',families.step],choreo:['안무 편집',families.pose],spin:['스핀 편집',families.spin]};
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
 return '<span class="stepCount" title="'+(list||'')+'">'+t(choreo?'동작':'스텝')+' ×'+count+'</span>';
}

// Shared modal, layout, drag targets and keyboard dismissal for all
// nested element editors. Each owns its draft and one-step undo boundary.
export function sequenceDialog(title,order,addition){
 const dialog=document.createElement('dialog');
 dialog.id='stepEditor';dialog.setAttribute('aria-labelledby','stepTitle');
 dialog.innerHTML='<section>'+
  '<h2 id="stepTitle">'+title+'<span id="stepDuration"></span>'+
  '<button type="button" class="close" aria-label="'+t('닫기')+'" data-step-op="cancel">'+icon('x')+'</button></h2>'+
  '<div class="stepGrid"><div class="stepOrder">'+
  '<div id="stepList" role="group" aria-label="'+t(order)+'"></div>'+
  '<div class="stepActions">'+button('add',addition)+
  '<button type="button" data-step-op="delete"><svg aria-hidden="true"><use href="#trash"/></svg>'+t('삭제')+'</button></div>'+
  '</div><div id="stepPanel"></div></div>'+
  '<div class="stepBottom">'+button('cancel','취소')+button('apply','적용',false,'accent')+'</div>'+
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
 const {dialog,el,list,panel,view,numberField,backdrop}=sequenceDialog(sequenceLabel(draft.k),choreo?'동작 순서':'스텝 순서',choreo?'동작 추가':'스텝 추가');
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
   const label=choreo?t(transitions[spec.join])+' · '+seconds(spec.hold).toFixed(1)+suffix('초'):p?p.inCode+' → '+p.outCode:'—';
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
  const sides=[['',t('자동')],['L',t(eagle?'아웃':both?'왼쪽':'왼발')],['R',t(eagle?'인':both?'오른쪽':'오른발')]];
  const choices=obj=>Object.entries(obj).map(([k,label])=>[k,t(label)]);
  panel.innerHTML=dropdown('type','동작 종류',spec.k,choices(movementNames))+
   dropdown('join','연결 동작',spec.join,choices(transitions))+
   dropdown('side',eagle?'진입 엣지':both?'방향':'지지발',spec.side,sides)+timing(spec);
 }
 function timing(spec){
  const label=choreo?t('유지 시간 (초)'):t('스텝 후 활주')+' ('+t('초')+')';
  return '<div class="stepEdges"></div>'+
   numberStepper({id:'stepGlide',label,min:minimum,max:maximum(spec),value:time().toFixed(1)})+
   (choreo?'<div class="scaleField">'+valueScale('poseScale',label,minimum,maximum(spec),time())+'</div>':'');
 }
 function details(){
  const spec=specs[active];
  if(choreo)return movements(spec);
  const kinds=stepKeys.flatMap(k=>k==='twizzle'?[[k,name({k})],['reverse',t('역방향 트위즐')]]:[[k,name({k})]]);
  const edges=[['',t('이전 동작에서 연결')],...edgeCodes.map(k=>[k,edgeLabel(k)])];
  panel.innerHTML=dropdown('type','스텝 종류',spec.reverse?'reverse':spec.k,kinds)+
   (spec.k==='twizzle'?dropdown('revs','회전 수',spec.revs,Array.from({length:8},(_,i)=>[i+1,i+1+suffix('회전')])):'')+
   dropdown('entry','진입 엣지',spec.entry,edges)+timing(spec);
 }
 function updateStats(){
  const p=parts[active],before=parts[active-1],spec=specs[active];
  const prep=!p?0:choreo?p.poseStart-p.start:p.start-(before?before.exit+before.spec.glide:row.start);
  const stance=p&&(choreo?positionText(p.at):positionText(p.from)+' → '+positionText(p.to));
  const issue=parts.some(part=>part.issue===row.issue)?p?.issue:row.issue;
  const warning=tooLong()?t('시퀀스는 {n}초까지 편집할 수 있습니다.',{n:maxSequence[draft.k]}):msg(issue);
  el('.stepEdges').innerHTML=(stance?'<b>'+stance+'</b>':'')+
   (prep>0?'<span>'+t('진입 준비')+' +'+duration(prep)+'</span>':'')+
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
