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

const countName=n=>t(['','싱글','더블','트리플','쿼드러플'][n]);
export const elementName=k=>t(byCode[k]?.name||motions[k]);
export const withCode=(k,name)=>elementCode[k]?elementCode[k]+' · '+name:name;
const familyOf=new Map(Object.entries(groups).flatMap(([group,keys])=>keys.map(k=>[k,group])));
familyOf.set('gap','안무');
export function elementIcon(item,previous,next){
 const group=item?.k==='gap'&&item.smooth===false?'활주':familyOf.get(item?.k);
 if(!group)return '';
 const from=group==='점프'&&item.link&&byCode[previous?.k];
 const to=group==='점프'&&next?.link&&byCode[next.k];
 return elementMark(group,from,to);
}
const skatingLabels=defaults.glidingLabels;
function motionLabel(e){
 if(e.k==='gap')return t(!e.smooth?'기본 활주':phrases[e.phrase]||gestures[e.gesture]||'자유');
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
  const label=r.spinLabel?msg(r.spinLabel):t(patternOf(e.k)?.label??'스핀')+' · '+t('직접 구성');
  return compact||r.end==null?label:label+' '+Number(((r.end-r.start)/TICKS).toFixed(2))+suffix('초');
 }
 const name=motionLabel(e);
 if(compact&&!byCode[e.k])return name+(e.k==='push'?' ×'+e.n:'');
 if((e.steps?.length||e.moves?.length)&&r.end!=null)return name+' '+Number(((r.end-r.start)/TICKS).toFixed(2))+suffix('초');
 if(['connect','gap'].includes(e.k))return name+' '+e.n.toFixed(1)+suffix('초');
 if(!byCode[e.k])return name+(e.k==='push'?' ×'+e.n:e.n?' '+e.n+suffix('초'):'');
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
 const seconds=r.end>r.start?((r.end-r.start)/TICKS).toFixed(1)+suffix('초'):'—';
 return '<div role="listitem" draggable="true" data-kind-name="'+k+'" data-row="'+i+'" class="planRow'+(i===index?' sel':'')+'">'+
  '<button data-id="'+i+'" class="rowSelect" aria-pressed="'+(i===index)+'" aria-describedby="rowPoints'+i+'">'+grip+
   '<span class="rowTime"><time>'+clockTenths(r.start)+'</time><small class="duration">'+seconds+'</small></span>'+
   elementIcon(e,items[i-1],items[i+1])+
   '<span class="rowCopy"><b>'+label+(r.bonus?' <small class="bonus">×'+secondHalfMultiplier+'</small>':'')+'</b>'+
   (r.issue?'<span class="warn">'+msg(r.issue)+'</span>':'')+'</span>'+
  '</button><b id="rowPoints'+i+'" class="points">'+(r.score?(r.score>0?'+':'')+r.score.toFixed(2):'')+'</b>'+
  '<button data-action="delete" aria-label="'+label+' · '+t('삭제')+'" title="'+t('삭제')+'">'+trash+'</button></div>';
}
