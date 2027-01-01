import {patternOf} from './patterns.mjs';
import {elementMark} from './families.mjs';
import {editor as defaults} from './generated/interface.mjs';
import {elementCode} from './generated/elements.mjs';
import {motions,clockTenths,phrases,paths,groups,byCode} from './plan.mjs';
import {gestures} from './phrases.mjs';
import {t,msg,suffix,jumpName} from './i18n.mjs';
import {TICKS} from './time.mjs';
import {sequenceLabel} from './step-editor.mjs';
import {secondHalfMultiplier} from './rules.mjs';
import {icon} from './ui.mjs';

const countName=n=>t(['','Single','Double','Triple','Quadruple'][n]);
export const elementName=k=>t(byCode[k]?.name||motions[k]);
export const withCode=(k,name)=>elementCode[k]?elementCode[k]+' · '+name:name;
const familyOf=new Map(Object.entries(groups).flatMap(([group,keys])=>keys.map(k=>[k,group])));
familyOf.set('gap','Choreo');
export function elementIcon(item,previous,next){
 const group=item?.k==='gap'&&item.smooth===false?'Skating':familyOf.get(item?.k);
 if(!group)return '';
 const from=group==='Jumps'&&item.link&&byCode[previous?.k];
 const to=group==='Jumps'&&next?.link&&byCode[next.k];
 return elementMark(group,from,to);
}
const skatingLabels=defaults.glidingLabels;
function motionLabel(e){
 if(e.k==='gap')return t(!e.smooth?'Simple Glide':phrases[e.phrase]||gestures[e.gesture]||'Free');
 if(Object.hasOwn(skatingLabels,e.k)){
  const detail=e.k==='connect'&&e.path!=='regular'&&Object.hasOwn(paths,e.path)?paths[e.path]:skatingLabels[e.k];
  return t(detail);
 }
 const name=e.k==='steps'||e.k==='choreo'?sequenceLabel(e.k):elementName(e.k);
 return withCode(e.k,name);
}
export function rowLabel(r,compact=false){
 const e=r?.item;
 if(!e)return r?.label?msg(r.label):'';
 if(e.spin||r.spinFallback){
  const label=r.spinLabel?msg(r.spinLabel):t(patternOf(e.k)?.label??'Spins')+' · '+t('Custom');
  return compact||r.end==null?label:label+' '+Number(((r.end-r.start)/TICKS).toFixed(2))+suffix('s');
 }
 const name=motionLabel(e);
 if(compact&&!byCode[e.k])return name+(e.k==='push'?' ×'+e.n:'');
 if((e.steps?.length||e.moves?.length)&&r.end!=null)return name+' '+Number(((r.end-r.start)/TICKS).toFixed(2))+suffix('s');
 if(['connect','gap'].includes(e.k))return name+' '+e.n.toFixed(1)+suffix('s');
 if(!byCode[e.k])return name+(e.k==='push'?' ×'+e.n:e.n?' '+e.n+suffix('s'):'');
 if(e.k==='Eu')return 'Eu · '+name;
 const count=countName(e.n);
 return e.n+e.k+' · '+jumpName(count,name);
}
const trash=icon('trash');
const grip='<svg aria-hidden="true" class="grip" viewBox="0 0 16 20" stroke-width="3"><path d="M5 4v.1M11 4v.1M5 10v.1M11 10v.1M5 16v.1M11 16v.1"/></svg>';
export function renderRow(r,i,items,index){
 const e=r.item,k=e.k;
 const arm=byCode[k]&&e.variant!=='normal'?defaults.arms[e.variant]:'';
 const label=rowLabel(r,true)+(arm?' · '+t(arm):'');
 const seconds=r.end>r.start?((r.end-r.start)/TICKS).toFixed(1)+suffix('s'):'—';
 return '<div role="listitem" draggable="true" data-kind-name="'+k+'" data-row="'+i+'" class="planRow'+(i===index?' sel':'')+'">'+
  '<button data-id="'+i+'" class="rowSelect" aria-pressed="'+(i===index)+'" aria-describedby="rowPoints'+i+'">'+grip+
   '<span class="rowTime"><time>'+clockTenths(r.start)+'</time><small class="duration">'+seconds+'</small></span>'+
   elementIcon(e,items[i-1],items[i+1])+
   '<span class="rowCopy"><b>'+label+(r.bonus?' <small class="bonus">×'+secondHalfMultiplier+'</small>':'')+'</b>'+
   (r.issue?'<span class="warn">'+msg(r.issue)+'</span>':'')+'</span>'+
  '</button><b id="rowPoints'+i+'" class="points">'+(r.score?(r.score>0?'+':'')+r.score.toFixed(2):'')+'</b>'+
  '<button data-action="delete" aria-label="'+label+' · '+t('Delete')+'" title="'+t('Delete')+'">'+trash+'</button></div>';
}
