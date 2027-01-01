import {languages,messageKeys,regions,zones} from './generated/locales.mjs';
import {input,recovery} from './generated/balance.mjs';
// One key table for every full translation. All strings ship with the game,
// but choosing a language materializes only its own lookup table, once.
function unpackLanguage({messages,...metadata}){
 if(!Array.isArray(messages))return {...metadata,messages};
 let dictionary;
 return {...metadata,get messages(){
  if(!dictionary){
   dictionary=Object.create(null);
   for(let i=0;i<messageKeys.length;i++)dictionary[messageKeys[i]]=messages[i];
  }
  return dictionary;
 }};
}
export const locales=Object.fromEntries(Object.entries(languages).map(([code,data])=>[code,unpackLanguage(data)]));
// Static practice copy, command search and drill tips use the same rule values.
const guideValues={
 linkTicks:input.linkTicks,unsteadyLinkTicks:input.unsteadyLinkTicks,recoverySpeed:recovery.slow
};
const fallback='en';
export let language=fallback;
// Only explicitly chosen languages persist across visits. On the first visit
// prefer the request region, using the device zone if the edge has no country.
export function initialLanguage(preference,region='',zone='',locale=''){
 if(preference&&Object.hasOwn(locales,preference))return preference;
 const country=String(region).trim().toUpperCase();
 if(Object.hasOwn(regions,country))return regions[country];
 const known=/^[A-Z]{2}$/.test(country)&&country!=='XX';
 if(!known&&Object.hasOwn(zones,zone))return zones[zone];
 // On multilingual and unlisted markets prefer the device language. Avoid
 // overriding a script preference with the generic zh default.
 try{
  const device=new Intl.Locale(locale);
  if(!known&&Object.hasOwn(regions,device.region))return regions[device.region];
  if(device.language==='zh')return device.maximize().script==='Hant'?'zh-Hant':'zh-Hans';
  if(device.language==='pt')return 'pt-BR';
  if(Object.hasOwn(locales,device.language))return device.language;
 }catch{}
 return fallback;
}
export function setLocale(id){
 language=Object.hasOwn(locales,id)?id:fallback;
 return language;
}
export function t(key,params={}){
 const dict=locales[language].messages,base=locales[fallback].messages;
 const template=String((Object.hasOwn(dict,key)&&dict[key])||(language!=='ko'&&Object.hasOwn(base,key)&&base[key])||key||'');
 // Commands share two grammar templates. Leave the action, arrows and
 // separators as authored, including when a language surrounds the key.
 if(template===key&&!template.includes('{')&&(template.endsWith(' 홀드')||template.endsWith(' 해제'))){
  return key.replace(/((?:[↖↑↗←→↙↓↘]+\+)?(?:Arm|Pose|Turn)) (홀드|해제)/g,
   (_,action,phase)=>t('{key} '+phase,{key:action}));
 }
 if(!template.includes('{'))return template;
 return template.replace(/\{(\w+)\}/g,(match,k)=>params[k]??guideValues[k]??match);
}
// Keep the number and its localized unit on the same line, including plain-text lists.
export const points=(value,unit=t('점'))=>value.toFixed(2)+'\u00a0'+unit;
// Unit spacing belongs to the formatter, not the translated label.
// In CJK scripts the counter directly follows the number.
export function suffix(key){
 const unit=t(key);
 return /^(ko|ja|zh-)/.test(language)||unit==='×'?unit:'\u202f'+unit;
}
export function jumpName(count,name){
 const lower=word=>word.toLocaleLowerCase(language);
 switch(locales[language].jumpStyle){
  case 'joined':return count+name;
  case 'compound':return count+lower(name);
  case 'hyphen':return count+'-'+name;
  case 'suffix':return name+' '+lower(count);
  case 'lower':return count+' '+lower(name);
  default:return count+' '+name;
 }
}
const stance=/^(전진|후진) (왼발|오른발|양발)(?: (인|아웃|플랫))?$/;
export function positionText(value,short=false,hideFlat=false){
 const m=value.match(stance);
 if(!m)return t(value);
 const [,d,foot,e]=m;
 if(foot==='양발')return t('{direction} 양발',{direction:t(d)});
 const code=(foot==='왼발'?'L':'R')+(d==='전진'?'F':'B')+(e==='인'?'I':e==='아웃'?'O':'');
 if(short&&language!=='ko'&&code.length===3)return code;
 return t('{direction} {foot} {edge}',{direction:t(d==='전진'?'전진 엣지':'후진 엣지'),foot:t(foot==='왼발'?'왼발 엣지':'오른발 엣지'),edge:hideFlat&&e==='플랫'?'':t(e+' 엣지')}).trim();
}
// The engine stores the original event so switching languages also relabels
// existing calls, recorded inputs, active timers and the simulation history.
const patterns=[
 [/^최대 (\d+)회전$/,'최대 {n}회전'],[/^([\d.]+)회전$/,'{n}회전'],
 [/^(\d+)개 자세$/,'{n}개 자세'],[/^축발 교체 (\d+)회$/,'축발 교체 {n}회'],
 [/^팔을 (\d+)f 더 일찍 풀어 보세요\.$/,'팔을 {n}f 더 일찍 풀어 보세요.'],
 [/^팔을 (\d+)f 더 늦게 풀어 보세요\.$/,'팔을 {n}f 더 늦게 풀어 보세요.']
];
export function msg(value){
 if(!value)return '';
 if(!/[가-힣]/.test(value))return value;
 if(Object.hasOwn(locales[language].messages,value)||Object.hasOwn(locales.en.messages,value))return t(value);
 if(value.includes(' · '))return value.split(' · ').map(msg).join(' · ');
 if(stance.test(value))return positionText(value);
 for(const [re,k] of patterns){const m=value.match(re);if(m)return t(k,{n:m[1]})}
 const phase=value.match(/^([^ ]+) (준비|개방|축 형성|체공|진입)$/);
 if(phase)return t('{jump} · {phase}',{jump:t(phase[1]),phase:t(phase[2])});
 if(value.startsWith('플라잉 '))return t('플라잉 {spin}',{spin:msg(value.slice(4))});
 if(value.endsWith(' 스핀'))return t('{pose} 스핀',{pose:t(value.slice(0,-3))});
 if(value.endsWith(' 해제')||value.endsWith(' 홀드'))return t(value);
 return value.split(' ').map(k=>t(k)).join(' ');
}
// Snapshot only original static copy at startup. No translated string ever
// becomes a key, and form values / focus are preserved during live changes.
export function bindStatic(root,change){
 const nodes=[],attrs=[],selectors=[];
 const localTitle=root.querySelector('#localTitle');
 const wordmark=root.querySelector('#home h1 strong')?.textContent;
 const walker=document.createTreeWalker(root,NodeFilter.SHOW_TEXT);
 while(walker.nextNode()){
  const node=walker.currentNode;
  // The build records the original key beside pre-translated copy.
  // Two different keys may share the same translation in one language.
  const prev=node.previousSibling;
  const mark=prev?.nodeType===8&&/^t(\d+)$/.exec(prev.data);
  if(mark)nodes.push([node,node.data,node.data.trim(),messageKeys[mark[1]]]);
 }
 for(const el of root.querySelectorAll('[aria-label],[title],[placeholder],[alt]')){
  for(const key of ['title','aria-label','placeholder','alt']){
   const index=el.getAttribute('data-t-'+key);
   if(index!==null)attrs.push([el,key,messageKeys[index]]);
  }
 }
 for(const ref of root.querySelectorAll('#languages')){
  const select=document.createElement('select');select.className='language';
  for(const [id,{name}] of Object.entries(locales))select.add(new Option(name,id));
  select.onchange=()=>{change(select.value);select.blur()};
  ref.append(select);
  selectors.push(select);
 }
 return ()=>{
  root.lang=language;
  for(const [node,raw,initial,key] of nodes)if(node.isConnected)node.data=raw.replace(initial,()=>t(key));
  for(const [el,key,value] of attrs)el.setAttribute(key,t(value));
  if(localTitle)localTitle.hidden=localTitle.textContent===wordmark;
  for(const select of selectors){select.value=language;select.setAttribute('aria-label',t('언어'))}
 };
}
