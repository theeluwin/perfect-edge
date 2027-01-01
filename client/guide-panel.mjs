import {drills,guide,drillHint} from './guide.mjs';
import {patternOf} from './patterns.mjs';
import {markChoice} from './choices.mjs';
import {commandLine,displayInput,expandFeet,inputText} from './inputs.mjs';
import {bladeTag} from './ui.mjs';
import {position} from './game.mjs';
import {language,locales,t,positionText} from './i18n.mjs';
import {jumps,elementCode} from './generated/elements.mjs';
import {edgeCode} from './steps.mjs';

const categories=['All',...new Set(guide.map(row=>row.group))];
const normalize=text=>text.replace(/\s+/g,'').toLowerCase();

// Include the international name and protocol notation in every locale.
// An edge query identifies the takeoff, not the landing shared by six jumps.
const aliases=guide.map(({name,code,element})=>{
 const international=locales.en.messages[name]??'';
 const words=[international,international.normalize('NFD').replace(/[\u0300-\u036f-]/g,''),elementCode[element]];
 if(code){
  const jump=jumps[code];
  words.push(edgeCode(jump),...jump.base.map((_,i)=>(i+1)+code));
 }
 return words.join(' ');
});

// Search both the new notation and the original authored commands. Players
// can also type the simultaneous LK+RK chord in place of its AK shortcut.
export function guideRows(practice,legend){
 return guide.map(({name,cmd,hint,group,code,element},index)=>{
  const drill=drills[index],jump=jumps[code];
  const base=patternOf(element??drill.turn);
  const title=t(name),command=t(cmd),detail=drillHint(drill);
  // The edge on a curve drill is its exit, so it must not look like a
  // required entry. Only constrained glides and takeoffs get markers.
  const edge=drill.goal==='glide'&&drill.edge;
  const label=edge?bladeTag(edge==='I'?'Inside':'Outside',title):title;
  const stance=jump?positionText(position(jump)):'';
  const entry=jump?'<small title="'+stance+'">'+bladeTag(jump.edge,edgeCode(jump))+'</small>':'';
  const heading='<div class="guideName"><b>'+label+(code?' · '+code:'')+'</b>'+entry+'</div>';
  const markup='<article>'+heading+'<section><div class="guideInputs">'+
   commandLine(command,legend?.hint)+'</div><p>'+inputText(detail,hint)+'</p></section>'+
   (practice?'<button data-drill="'+index+'">'+t('Practice')+'</button>':'')+'</article>';
  const shown=displayInput(command);
  return {markup,group,search:normalize([title,command,shown,detail,stance,expandFeet(cmd),expandFeet(shown),code,base&&t(base.label),aliases[index]].join(' '))};
 });
}

export function createGuidePanel({tabs,entries,search,practice,select,controls}){
 let category=0,locale,canPractice,rows,legend;
 function render(){
  const enabled=practice(),layout=controls?.();
  if(locale!==language||canPractice!==enabled||layout!==legend){
   // A localized query from the previous language can hide every technique.
   if(locale&&locale!==language)search.value='';
   locale=language;canPractice=enabled;
   legend=layout;
   rows=guideRows(enabled,legend);
   tabs.replaceChildren(...categories.map((key,i)=>{
    const button=document.createElement('button');
    button.dataset.category=i;button.textContent=t(key);
    return button;
   }));
   entries.innerHTML=rows.map(row=>row.markup).join('')+'<p>'+t('No matching elements.')+'</p>';
  }
  for(const [i,button] of Array.from(tabs.children).entries()){
   markChoice(button,i===category);
  }
  const query=normalize(search.value);
  let found=false;
  rows.forEach((row,index)=>{
   const hidden=!!category&&row.group!==categories[category]||!row.search.includes(query);
   const item=entries.children[index];
   if(item.hidden!==hidden)item.hidden=hidden;
   found||=!hidden;
  });
  entries.lastElementChild.hidden=found;
  entries.scrollTop=0;
 }
 tabs.onclick=e=>{
  const index=e.target.closest('[data-category]')?.dataset.category;
  if(index==null||category===Number(index))return;
  category=Number(index);render();
 };
 search.oninput=()=>{category=0;render()};
 entries.onclick=e=>{
  const id=e.target.closest('[data-drill]')?.dataset.drill;
  if(canPractice&&id!=null)select(Number(id));
 };
 return render;
}
