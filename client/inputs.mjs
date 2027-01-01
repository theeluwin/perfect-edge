import {t} from './i18n.mjs';

// A skating input always has the same name, regardless of the bound key.
// Render only the canonical vocabulary, never whole translated sentences.
const symbols=/([+›]?)([↖↑↗←→↙↓↘]+|\b(?:LK|RK|AK|Pose|Arm|Jump|Turn)\b)/g;
// Keep the authored grammar intact for saved drill IDs, demos and the
// simulation. In the UI a roll completes before the button, while a
// single held direction is simultaneous. A double chevron starts a move.
export const nextMove='»';
export const expandFeet=text=>text.replace(/\bAK\b/g,'LK+RK');
export const compactFeet=text=>text.replace(/\b(?:LK\s*\+\s*RK|RK\s*\+\s*LK)\b/g,'AK');
export const displayInput=text=>compactFeet(text).replaceAll(' › ',' '+nextMove+' ')
 .replace(/([↖↑↗←→↙↓↘]{2,})\s*\+\s*(?=(?:LK|RK|AK|Pose|Arm|Jump|Turn)\b)/g,'$1›');
const escape=text=>String(text).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
export function tokenClass(key){
 if(key==='Arm'||key==='Pose')return 'upper';
 if(key==='LK'||key==='RK'||key==='AK')return 'skate';
 if(key==='Jump'||key==='Turn')return 'action';
 return 'direction';
}
export function moveToken(key,label='',released=false){
 const group=tokenClass(key),name=escape(label);
 const description=label?' aria-label="'+name+'" title="'+name+'"':'';
 return '<span class="moveToken '+group+(released?' released':'')+'"'+description+'>'+escape(key)+'</span>';
}
export function inputText(text,source=text,released=''){
 // An instruction may start with an imperative verb instead of a key name.
 const roles=compactFeet(source).replace(/^(?:Jump from|Turn (?:from|with|against|both)) /,'');
 return escape(displayInput(text)).replace(symbols,(raw,join,key)=>{
  if(!roles.includes(key))return raw;
  const separator=join==='›'?'<span class="inputThen">›</span>':join?'<span class="inputPlus">+</span>':'';
  return separator+moveToken(key,'',released===key);
 });
}
export function commandLine(text,hint){
 // Chords stay together. A sequence may wrap between distinct inputs.
 const parts=text.split(/( › | \/ )/);
 return parts.map((part,i)=>{
  if(i%2)return '';
  const keys=hint?.(part);
  const title=keys?' title="'+escape(keys)+'"':'';
  const key=part.match(/\b(?:Arm|Turn|Pose)\b/)?.[0];
  const released=key&&part===t('Release {key}',{key})?key:'';
  const chord='<span class="inputChord"'+title+'>'+inputText(part,part,released)+'</span>';
  if(!i)return chord;
  const separator=parts[i-1]===' › '?nextMove:'/';
  return '<span class="inputStep"><span class="inputSeparator"> '+separator+' </span>'+chord+'</span>';
 }).join('');
}
