import {t} from './i18n.mjs';

// A skating input always has the same name, regardless of the bound key.
// Render only the canonical vocabulary, never whole translated sentences.
const symbols=/(\+?)([↖↑↗←→↙↓↘]+|\b(?:LK\s*\+\s*RK|RK\s*\+\s*LK|LK|RK|Pose|Arm|Jump|Turn)\b)/g;
// AK remains a convenient key binding. Teach the actual chord everywhere
// a command is shown, without changing saved drill IDs or the input tape.
export const expandFeet=text=>text.replace(/\bAK\b/g,'LK+RK');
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
export function inputText(text,source=text,released=false){
 // In translated hints, a verb such as “Turn” can also be ordinary prose.
 const roles=expandFeet(source);
 return escape(expandFeet(text)).replace(symbols,(raw,plus,key)=>{
  // Only an explicit two-foot chord shares a bubble. Consecutive taps stay separate.
  const [first,second]=key.split(/\s*\+\s*/);
  if(!roles.includes(first)||second&&!roles.includes(second))return raw;
  const token=second?
   '<span class="moveToken skate">'+first+'<span class="footPlus">+</span>'+second+'</span>':
   moveToken(key,'',released&&key==='Arm');
  return (plus?'<span class="inputPlus">+</span>':'')+token;
 });
}
export function commandLine(text,hint){
 // Chords stay together. A sequence may wrap between distinct inputs.
 const release=t('Arm 해제');
 return text.split(/( › | \/ )/).map((part,i)=>{
  if(i%2)return '<span class="inputSeparator">'+part+'</span>';
  const keys=hint?.(part);
  const title=keys?' title="'+escape(keys)+'"':'';
  return '<span class="inputChord"'+title+'>'+inputText(part,part,part===release)+'</span>';
 }).join('');
}
