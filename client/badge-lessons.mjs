// Lesson details come from the command guide and the same entry records
// used by the jump judge. Physical keys belong to the player's key map.
import {lessons,badgeTasks,badgeRules} from './generated/badges.mjs';
import {spin} from './generated/balance.mjs';
import {families} from './generated/interface.mjs';
import {jumps} from './generated/elements.mjs';
import {t,positionText,language,points,suffix} from './i18n.mjs';
import {bladeTag,icon} from './ui.mjs';
import {position} from './game.mjs';
import {resourceUnits} from './rules.mjs';
import {backflip} from './backflip.mjs';
import {inputText,commandLine,tokenClass} from './inputs.mjs';
import {directionOrder,directionRoles,skatingRoles} from './keymap.mjs';
import {entryJump,bladeCommand,jumpCommand} from './badge-goals.mjs';
import {sitChangeTicks} from './rig/continuity.mjs';

const $=id=>document.getElementById(id);
const line=(key,r)=>key?'<p>'+inputText(t(key,r),key)+'</p>':'';
// In a goal the arrows separate elements. Only the cue strip and the
// actual move commands use them as directional inputs.
export const goalText=note=>inputText(note,note.replaceAll('→',''));
const stance=g=>positionText(position(g));
const familyName=r=>t(families[r.field].label);
const two=back=>({foot:null,edge:'Flat',back});
const footName=f=>t(f==='L'?'Left Foot':f==='R'?'Right Foot':'Two Feet');
export const taskNumber=id=>String(badgeRules[id].ordinal);

export function blade(g){
 return bladeTag(g.foot?g.edge:'Flat',stance(g));
}
export const taskDetails=id=>badgeTasks[id][language];

function pair(a,b){
 return '<div class="lessonPair">'+a+'<span aria-hidden="true">›</span>'+b+'</div>';
}
function entries(r){
 return '<div class="lessonEntries">'+r.jumps.map(code=>{
  const j=jumps[code];
  return '<div><b>'+t(j.name)+'</b>'+blade(j)+'</div>';
 }).join('')+'</div>';
}
// Use the same metric colours in the static brief and the running demo.
function metric(kind,label,value){
 return '<span class="lessonMetric" data-value="'+kind+'">'+t(label)+' <b>'+value+'</b></span>';
}
const minimum=(kind,label,value)=>metric(kind,label,'≥ '+value);
const targets=(...items)=>'<div class="lessonTargets">'+items.join('')+'</div>';

function facts(r){
 switch(r.kind){
  case 'alternate':return targets(metric('speed','Speed',r.start.speed),minimum('speed','Target',r.minSpeed));
  case 'flat':return [...new Set(r.supports)].map(f=>pair(footName(f),t('Two Feet')+' · '+r.seconds+suffix('s'))).join('');
  case 'turn':return [false,true].map(back=>pair(blade(two(back)),commandLine('Turn')+' <span aria-hidden="true">›</span> '+blade(two(!back)))).join('');
  case 'edges':return '<div class="lessonEntries">'+r.edges.map(edge=>{
   const target={...r.start,edge};
   return '<div>'+commandLine(bladeCommand(target))+blade(target)+'</div>';
  }).join('')+'</div>'+'<p><strong>'+t('Edge colors are hidden in competition.')+'</strong></p>';
  case 'entries':case 'jumpChain':case 'axelSequence':return entries(r);
  case 'jump':return pair(blade(jumps[r.jump]),commandLine(jumpCommand(jumps[r.jump])));
  case 'flyingSpin':return targets(minimum('speed','Speed',spin.minimumFlyingSpeed));
  case 'recovery':return targets(minimum('stamina','Stamina',backflip.minimumStamina),minimum('speed','Speed',backflip.minimumSpeed));
  case 'free':return targets(minimum('score','Target',points(r.threshold)));
  default:return '';
 }
}
function controls(r,tape,binding){
 const roles=new Set();
 for(const {cmd} of tape.cues){
  for(const arrow of cmd)for(const role of directionRoles[arrow]??[])roles.add(role);
  for(const key of cmd.match(/Jump|Turn|Pose|Arm|[LR]K/g)??[])roles.add(key);
  if(cmd.includes('LK+RK'))roles.add('AK');
 }
 if(r.kind==='edges')roles.add(r.foot+'K');
 if(r.kind==='free'||!roles.size)return '';
 // Group the physical keys by the same action families as their labels.
 const groups=new Map();
 for(const key of [...directionOrder,...skatingRoles]){
  if(!roles.has(key))continue;
  const family=tokenClass(key);
  if(!groups.has(family))groups.set(family,[]);
  groups.get(family).push(binding(key));
 }
 return '<div class="lessonBindings">'+[...groups].map(([family,items])=>
  '<div class="lessonKeys '+family+'">'+items.join('')+'</div>').join('')+'</div>';
}
export function lessonPage(run,page,binding){
 const {id,game:{rule:r}}=run;
 const {concept,extra}=lessons[id],[,note]=taskDetails(id);
 const heading=key=>'<h3>'+t(key)+'</h3>';
 if(page===0){
  return heading('Target')+'<p class="lessonGoal">'+goalText(note)+'</p>'+controls(r,run.tape,binding);
 }
 return heading(lessons[id].heading)+line(concept,r)+facts(r)+(extra?'<p>'+goalText(t(extra,r))+'</p>':'');
}

// The last push and the following glide are visible even if the speed
// changes between key presses. The exact same clock drives the cue strip.
function readout(g){
 const r=g.rule;
 if(r.kind==='free')return '';
 if(r.kind==='entries'){
  const {progress,resetting,done}=g.trial;
  const i=done?g.progressTotal-1:progress;
  return (resetting?'':'<b>'+t(entryJump(r,i).name)+'</b> ')+blade(g);
 }
 if(r.kind==='alternate')return metric('speed','Speed',resourceUnits(g.trial.endSpeed??g.speed));
 if(r.kind==='recovery')return metric('stamina','Stamina',resourceUnits(g.stamina))+metric('speed','Speed',resourceUnits(g.speed));
 if(g.air)return '<b>'+t(g.air.trick.name)+'</b>';
 if(g.spin||g.twizzle){
  const turns=t('{n} rev',{n:Math.abs((g.spin||g.twizzle).turns).toFixed(1)});
  if(!g.spin||!(r.kind==='changeFoot'||r.sequence?.includes('changeFoot')))return turns;
  // The key press chooses the next foot. Wait for weight transfer
  // before changing the caption to match the skate on the ice.
  const swapping=g.spin.changeAt!=null&&g.now-g.spin.changeAt<sitChangeTicks/2;
  const support=swapping?(g.foot==='L'?'R':'L'):g.foot;
  return '<b>'+footName(support)+'</b> '+turns;
 }
 return blade(g);
}

export function lessonCards({canvas,binding,openDialog,closeDialog,emblem,progress,begin,back,choose,chime}){
 const lesson=$('badgeLesson'),result=$('badgeComplete');
 let awardPage=null,page=0,demo=null,last='',anchor=null;
 // Keep one renderer, one camera and one demo. Moving the original canvas
 // also preserves its orbit listeners and avoids a second animation clock.
 function restoreRink(){
  if(anchor){anchor.replaceWith(canvas);anchor=null}
  demo=null;last='';
 }
 function renderPage(n){
  page=n;lesson.dataset.page=String(page);
  const final=page===1;
  $('lessonPrev').hidden=!final;
  $('lessonSkip').hidden=final;
  $('lessonNext').innerHTML=final?icon('play')+t('Start Challenge'):t('Next')+icon('back');
  $('lessonPage').scrollTop=0;
 }
 function intro(run){
  demo=run;last=null;
  const {id,game:{rule:r}}=run;
  $('lessonCategory').textContent=familyName(r)+' '+taskNumber(id);
  $('lessonTitle').textContent=taskDetails(id)[0];
  $('lessonCues').replaceChildren();
  if(canvas){
   anchor=document.createComment('rink');
   canvas.replaceWith(anchor);$('lessonIce').append(canvas);
  }
  // Page changes leave the live rink and its cue strip in place.
  $('lessonPage').innerHTML=[0,1].map(n=>'<div class="lessonPanel">'+lessonPage(run,n,binding)+'</div>').join('');
  renderPage(0);
  openDialog('badgeLesson');
  $('lessonNext').focus({preventScroll:true});
 }
 function update(run){
  if(!demo)return;
  demo=run;
  const current=readout(run.game);
  if(last!==current){
   $('lessonReadout').hidden=!current;
   $('lessonReadout').innerHTML=current;last=current;
  }
 }
 function go(){closeDialog();begin()}
 $('lessonNext').onclick=()=>page?go():renderPage(1);
 $('lessonPrev').onclick=()=>{renderPage(0);$('lessonNext').focus({preventScroll:true})};
 $('lessonSkip').onclick=go;
 // Both pages use the same modal. A category award is only shown when
 // earned for the first time, after the task and before the next choice.
 function showAward(){
  if(!awardPage)return false;
  const show=awardPage;
  awardPage=null;show();chime('award');return true;
 }
 function complete(run){
  const {id,game:{rule:r},award}=run;
  const next=progress.next();
  const storage=progress.sessionOnly?line('Available only for this session.'):'';
  const summary=$('passSummary');
  const focus=id=>$(id).focus({preventScroll:true});
  function navigation(){
   $('passContinue').hidden=true;
   $('passList').hidden=false;
   $('passList').classList.toggle('accent',!next);
   $('passNext').hidden=!next;
   $('passNext').onclick=()=>{if(next){closeDialog();choose(next)}};
   focus(next?'passNext':'passList');
  }
  result.dataset.effect='pass';
  summary.innerHTML='<div class="passSeal" aria-hidden="true"><svg><use href="#checkMark"/></svg></div>'+
   '<h2 id="passTitle">'+t('Task Passed')+'</h2>'+
   '<div class="passField">'+familyName(r)+' '+taskNumber(id)+'</div>'+
   '<strong>'+taskDetails(id)[0]+'</strong>'+storage;
  awardPage=null;
  if(award){
   $('passContinue').hidden=false;
   $('passList').hidden=$('passNext').hidden=true;
   awardPage=()=>{
    result.dataset.effect='award';
    summary.innerHTML=emblem(r.field,progress.passed)+
     '<h2 id="passTitle">'+t('Badge Earned')+'</h2><strong>'+familyName(r)+'</strong>'+storage;
    summary.scrollTop=0;navigation();
   };
  }
  openDialog('badgeComplete');
  summary.scrollTop=0;
  if(award)focus('passContinue');else navigation();
 }
 $('passContinue').onclick=showAward;
 $('passList').onclick=()=>{closeDialog();back()};
 return {intro,restoreRink,update,complete,showAward,get active(){return !!demo}};
}
