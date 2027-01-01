import {languages,messageKeys} from './generated/locales.mjs';
import {input,recovery} from './generated/balance.mjs';
// One key table for every full translation. All strings ship with the game,
// but choosing a language materializes only its own lookup table, once.
function unpackLanguage({messages,...metadata}){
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
// The route wins at startup. Only a manual choice persists at the root URL.
export function initialLanguage(preference){
 return Object.hasOwn(locales,preference)?preference:fallback;
}
export function setLocale(id){
 language=Object.hasOwn(locales,id)?id:fallback;
 return language;
}
export function t(key,params={}){
 const dict=locales[language].messages,base=locales[fallback].messages;
 const template=String((Object.hasOwn(dict,key)&&dict[key])||(Object.hasOwn(base,key)&&base[key])||key||'');
 // Commands share two grammar templates. Leave the action, arrows and
 // separators as authored, including when a language surrounds the key.
 if(template===key&&!template.includes('{')&&(template.endsWith(' Hold')||template.endsWith(' Release'))){
  return key.replace(/((?:[↖↑↗←→↙↓↘]+\+)?(?:Arm|Pose|Turn)) (Hold|Release)/g,
   (_,action,phase)=>t(phase+' {key}',{key:action}));
 }
 if(!template.includes('{'))return template;
 return template.replace(/\{(\w+)\}/g,(match,k)=>params[k]??guideValues[k]??match);
}
// Keep the number and its localized unit on the same line, including plain-text lists.
export const points=(value,unit=t('pts'))=>value.toFixed(2)+'\u00a0'+unit;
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
const stance=/^(Forward|Backward) (Left Foot|Right Foot|Two Feet)(?: (Inside|Outside|Flat))?$/;
export function positionText(value,short=false,hideFlat=false){
 const m=value.match(stance);
 if(!m)return t(value);
 const [,d,foot,e]=m;
 if(foot==='Two Feet')return t('{direction} · Two Feet',{direction:t(d)});
 const code=(foot==='Left Foot'?'L':'R')+(d==='Forward'?'F':'B')+(e==='Inside'?'I':e==='Outside'?'O':'');
 if(short&&language!=='ko'&&code.length===3)return code;
 return t('{direction} {foot} {edge}',{direction:t(d==='Forward'?'Forward Edge':'Backward Edge'),foot:t(foot==='Left Foot'?'Left Foot Edge':'Right Foot Edge'),edge:hideFlat&&e==='Flat'?'':t(e+' Edge')}).trim();
}
// The engine stores the original event so switching languages also relabels
// existing calls, recorded inputs, active timers and the simulation history.
const patterns=[
 [/^Max (\d+) rev$/,'Max {n} rev'],[/^([\d.]+) rev$/,'{n} rev'],
 [/^Positions: (\d+)$/,'Positions · {n}'],[/^Changes of Foot: (\d+)$/,'Changes of Foot · {n}'],
 [/^Open (\d+)f earlier\.$/,'Open {n}f earlier.'],
 [/^Open (\d+)f later\.$/,'Open {n}f later.']
];
export function msg(value){
 if(!value)return '';
 if(Object.hasOwn(locales[language].messages,value)||Object.hasOwn(locales.en.messages,value))return t(value);
 if(value.includes(' · '))return value.split(' · ').map(msg).join(' · ');
 if(stance.test(value))return positionText(value);
 for(const [re,k] of patterns){const m=value.match(re);if(m)return t(k,{n:m[1]})}
 const phase=value.match(/^(.+) (Setup|Opening|Pull In|Airtime|Entry)$/);
 if(phase)return t('{jump} · {phase}',{jump:t(phase[1]),phase:t(phase[2])});
 if(value.startsWith('Flying '))return t('Flying {spin}',{spin:msg(value.slice(7))});
 if(value.endsWith(' Spin'))return t('{pose} Spin',{pose:t(value.slice(0,-5))});
 if(value.endsWith(' Release')||value.endsWith(' Hold'))return t(value);
 return value;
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
  for(const select of selectors){select.value=language;select.setAttribute('aria-label',t('Language'))}
 };
}
