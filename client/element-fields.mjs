import {patternOf} from './patterns.mjs';
import {familyIcon} from './families.mjs';
import {editor as defaults} from './generated/interface.mjs';
import {motions,minDuration,maxDuration,phrases,paths,byCode} from './plan.mjs';
import {gestures,gazes,leads,accents,joins,endings,maxFreeze,freezeSeconds} from './phrases.mjs';
import {language,t,positionText,locales,suffix} from './i18n.mjs';
import {TICKS} from './time.mjs';
import {bladeTag,numberStepper,valueScale} from './ui.mjs';
import {isSpin} from './spins.mjs';
import {spinSummary} from './spin-editor.mjs';
import {stepSummary} from './step-editor.mjs';
import {resourceUnits} from './rules.mjs';
import {elementName,withCode} from './program-labels.mjs';

const resource=x=>(resourceUnits(x*10)/10).toFixed(1);
const fmt=x=>Math.round(x*10)/10;
const option=(v,label,sel)=>'<option value="'+v+'" '+(sel===v?'selected':'')+'>'+label+'</option>';
function select(id,data,current,name){
 return '<label class="editField"><span>'+t(name)+'</span><select data-edit="'+id+'">'+
  data.map(([v,label])=>option(v,label,current)).join('')+'</select></label>';
}
// Native radio groups keep the same arrow-key and touch behavior as SP / FS.
function radios(id,data,current,name,layout='segments'){
 const label=t(name);
 return '<div class="editField"><span>'+label+'</span>'+
  '<div class="'+layout+'" role="radiogroup" aria-label="'+label+'" data-group="'+id+'">'+
  data.map(([v,text,spoken])=>'<label><input type="radio" name="edit-'+id+'" data-edit="'+id+'" value="'+v+'"'+
   (spoken?' aria-label="'+spoken+'"':'')+(v===current?' checked':'')+'><span>'+text+'</span></label>').join('')+
  '</div></div>';
}
const translated=labels=>Object.entries(labels).map(([key,name])=>[key,t(name)]);
// Join and ending are contextual. A change of order keeps the user's
// choices in the draft but only the relevant field is visible.
export function phraseControls(e,next){
 const field=(key,labels,title)=>select(key,translated(labels),e[key]||'auto',title);
 if(!e.smooth)return '';
 const movement=field('phrase',{auto:'자동',...phrases},'패턴');
 const stop=maxFreeze(e.n);
 const available=stop>=3?endings:{auto:endings.auto,hold:endings.hold};
 let exit=!next?field('ending',available,'마무리'):
  next.k==='gap'&&next.smooth?field('join',joins,'다음 안무'):'';
 if(!next&&e.ending==='beat'&&stop>=3){
  exit+=numberStepper({id:'freezeTime',label:t('정지 시간 (초)'),min:.3,max:stop/10,value:freezeSeconds(e).toFixed(1)});
 }
 return '<div class="phraseControls">'+movement+
  field('gesture',gestures,'팔 동작')+radios('lead',translated(leads),e.lead||'auto','주도하는 팔')+
  field('gaze',gazes,'시선')+field('accent',accents,'강세')+exit+'</div>';
}
// A single number model drives the stepper and optional range. Long passages
// use direct entry alone. Only the number of strokes advances in whole units.
export const increment=k=>k==='push'?1:.1;
export const displayLength=(k,n)=>n.toFixed(k==='push'?0:1);
export function durationControls({k,n,smooth}){
 const strokes=k==='push',phrase=k==='gap'&&smooth,auto=k==='steps'&&!n;
 const label=strokes?t('교대 횟수'):k==='choreo'?t('총 길이')+' ('+t('초')+')':
  k==='gap'||k==='connect'?t('길이 (초)'):t('유지 시간 (초)');
 const name=phrase?t('안무 길이 (초)'):label;
 const min=minDuration(k),max=maxDuration(k),step=increment(k);
 const value=auto?'':displayLength(k,n);
 const titles=phrase?{'-1':t('안무 길이 줄이기'),1:t('안무 길이 늘리기')}:null;
 const manual=numberStepper({id:'elementValue',label,name,min,max,value,step,titles});
 if(k==='steps')return '<label class="autoDuration"><input type="checkbox" data-edit="autoDuration"'+
  (auto?' checked':'')+'>'+t('자동')+'</label>'+manual;
 if(k==='gap'||k==='connect')return manual;
 return '<div class="scaleField">'+manual+valueScale('holdScale',name,min,max,value,step)+'</div>';
}
function patternControls(k,duration){
 const group=patternOf(k);
 if(!group)return duration;
 const {label,keys}=group;
 const variants=keys.map(key=>{
  const name=locales[language].palette[key]||elementName(key);
  return [key,motions[key]===label?t('기본'):withCode(key,name)];
 });
 const menu=isSpin(k)?select('pattern',variants,k,t(label)+' · '+t('자동')):
  radios('pattern',variants,k,label,'radioList');
 return '<div class="patternControls">'+menu+duration+'</div>';
}
export function elementControls(e,row,next,allowLink){
 const {k,n}=e;
 if(k==='gap')return phraseControls(e,next);
 if(k==='connect')return durationControls(e)+radios('path',translated(paths),e.path||'regular','활주 방식','radioList');
 if(k==='steps'||k==='choreo'){
  const summary=stepSummary(row);
  return summary+(e.steps||e.moves?'':durationControls(e));
 }
 if(byCode[k]){
  const options=k==='Eu'?'':radios('n',[1,2,3,4].map(v=>[v,v,t('{n}회전',{n:v})]),n,'회전수')+
   radios('variant',translated(defaults.arms),e.variant,'팔');
  if(!allowLink)return options;
  return options+'<label class="linkChoice"><input type="checkbox" data-edit="link" '+(e.link?'checked':'')+'>'+familyIcon('연결')+t('앞 점프와 연결')+'</label>';
 }
 if(e.spin)return spinSummary(row);
 return patternControls(k,n?durationControls(e):'');
}
function stance(value){
 const full=positionText(value);
 const edge=value.endsWith(' 인')?'인':value.endsWith(' 아웃')?'아웃':'플랫';
 return '<span title="'+full+'">'+bladeTag(edge,positionText(value,true))+'</span>';
}
export function telemetry(r,format){
 if(r.end<=r.start)return '';
 const change=(key,label,a,b)=>{
  const from=resource(a),to=resource(b);
  return '<div class="metric" data-value="'+key+'"><span>'+t(label)+'</span><b>'+
   (from===to?'':'<span>'+from+'</span><i>→</i>')+'<span>'+to+'</span></b></div>';
 };
 const lines=['<div class="stances">'+stance(r.at)+(r.at===r.exit?'':'<i>→</i>'+stance(r.exit))+'</div>',
  change('speed','속도',r.before,r.speed)];
 if(format!=='EX')lines.push(change('stamina','체력',r.energy,r.stamina));
 if(r.spinStart!=null&&r.rotations!=null)lines.push('<div>'+t('회전수')+' '+r.rotations.toFixed(2)+' · '+
  t('유지 시간')+' '+fmt((r.spinEnd-r.spinStart)/TICKS)+suffix('초')+'</div>');
 else if(r.item.k==='twizzle'&&r.rotations!=null)lines.push('<div>'+t('{n}회전',{n:r.rotations})+'</div>');
 if(r.repeatLoss)lines.push('<div>'+t('반복 감점')+' −'+r.repeatLoss.toFixed(2)+'</div>');
 if(r.bonus)lines.push('<div class="bonus">'+t('후반 가산점')+' +'+r.bonus.toFixed(2)+'</div>');
 return lines.join('');
}
