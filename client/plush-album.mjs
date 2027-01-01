import {language,t} from './i18n.mjs';
import {icon} from './ui.mjs';
import {paintPortrait,plushSprites} from './plush-sprites.mjs';
import {catalogue} from './plush-catalogue.mjs';
import {plushCollection} from './plush-collection.mjs';

const tabs=[['all','All'],['jump','Jumps'],['spin','Spins'],['step','Steps'],['other','Other'],['owned','Collected']];
function mark(button,on){
 button.classList.toggle('plushDot',on);
 button.title=t('Plush Collection')+(on?' · '+t('New Plushie'):'');
 button.setAttribute('aria-label',button.title);
}

export function plushAlbum({$,saved,save,open}){
 const collection=plushCollection({saved,save}),home=$('homePlush'),match=$('matchPlush');
 const grid=$('plushGrid'),nav=$('plushTabs'),dialog=$('plushView');
 let result=null,fromBench=false,fresh=new Set(),selection,items,category;
 const sprites=plushSprites(grid),cards=new Map();
 let ordered;
 function card(item){
  if(!cards.has(item)){
   const button=document.createElement('button'),badge=document.createElement('span');
   button.type='button';
   button.append(badge,sprites.thumbnail(item));
   cards.set(item,{button,badge});
  }
  return cards.get(item);
 }
 async function preload(){
  await sprites.preload();
  for(const item of catalogue)updateCard(item);
 }
 function update(){
  const unread=new Set(collection.unread());
  mark(home,unread.size>0);
  mark(match,!!result?.fresh.some(item=>unread.has(item)));
 }
 function finish(session,game){
  result=collection.finish(session,game);
  match.hidden=!result;
  update();
  return result;
 }
 function reset(){
  match.hidden=true;
  result=null;
 }
 function select(index){
  if(selection!=null){
   const previous=grid.children[selection];
   previous.tabIndex=-1;previous.setAttribute('aria-pressed','false');
  }
  selection=index;
  const item=items[index],node=grid.children[index],at=collection.date(item);
  node.tabIndex=0;node.setAttribute('aria-pressed','true');
  paintPortrait($('plushPortrait'),item);
  $('plushEdition').textContent='#'+item.number+' · '+item.edition();
  $('plushName').textContent=item.name();
  const state=$('plushState');
  state.classList.toggle('owned',!!at);
  state.innerHTML=icon(at?'checkMark':'plushLock');
  state.append(at?t(fresh.has(item)?'New Plushie':'Collected')+' · '+
   new Date(at).toLocaleDateString(language):t('Not Collected'));
  $('plushGoal').textContent=item.title();
  $('plushGoalDetail').textContent=item.detail();
 }
 // Populate the icons and localized names at boot, then invalidate only
 // cards whose language, ownership or notification state has changed.
 function updateCard(item){
  const record=card(item),{button,badge}=record;
  const owned=!!collection.date(item),unread=fresh.has(item);
  if(record.owned===owned&&record.unread===unread&&record.language===language)return;
  record.language=language;record.unread=unread;
  if(record.owned!==owned){
   record.owned=owned;
   badge.innerHTML=icon(owned?'checkMark':'plushLock');
  }
  button.className='plushTile'+(owned?' owned':'')+(unread?' plushDot':'');
  const status=t(unread?'New Plushie':owned?'Collected':'Not Collected');
  button.setAttribute('aria-label',[item.number,item.name(),item.edition(),status,item.label()].join(' · '));
 }
 function filter(key){
  category=key;
  for(const tab of nav.children)tab.setAttribute('aria-pressed',String(tab.dataset.key===key));
  if(key==='match')items=result.items;
  else if(key==='all')items=ordered;
  else items=ordered.filter(item=>key==='owned'?collection.date(item):item.group===key);
  selection=null;
  grid.replaceChildren(...items.map(item=>{
   const {button}=cards.get(item);
   button.tabIndex=-1;button.setAttribute('aria-pressed','false');
   return button;
  }));
  grid.scrollTop=0;
  if(items.length)select(0);
 }
 function show(bench){
  fromBench=bench;
  const recent=bench?result.fresh:collection.unread();
  fresh=new Set(recent);
  const featured=bench?result.items:recent;
  ordered=[...new Set([...featured,...catalogue])];
  for(const item of ordered)updateCard(item);
  $('plushCount').textContent=collection.count+' / '+catalogue.length;
  $('plushNotice').hidden=collection.persistent;
  const groups=bench?[tabs[0],['match','This Competition'],...tabs.slice(1)]:tabs;
  nav.replaceChildren(...groups.map(([key,label])=>{
   const button=document.createElement('button');
   button.textContent=t(label);button.dataset.key=key;
   button.disabled=key==='owned'&&!collection.count;
   return button;
  }));
  nav.scrollLeft=0;
  open('plushView');
  filter('all');
 }
 function dismiss(){
  collection.seen(fresh);
  update();
  grid.replaceChildren();nav.replaceChildren();fresh.clear();
 }
 home.onclick=()=>show(false);
 match.onclick=()=>show(true);
 nav.onclick=e=>{
  const button=e.target.closest('button');
  if(button&&!button.disabled&&category!==button.dataset.key){
   filter(button.dataset.key);
   button.scrollIntoView({block:'nearest',inline:'nearest'});
  }
 };
 grid.onclick=e=>{
  const button=e.target.closest('button');
  if(button)select(Array.prototype.indexOf.call(grid.children,button));
 };
 grid.onkeydown=e=>{
  const keys=['ArrowLeft','ArrowRight','ArrowUp','ArrowDown','Home','End'];
  if(!keys.includes(e.key)||e.altKey||e.ctrlKey||e.metaKey)return;
  e.preventDefault();
  const cols=getComputedStyle(grid).gridTemplateColumns.split(' ').length;
  const next=[selection-1,selection+1,selection-cols,selection+cols,0,items.length-1][keys.indexOf(e.key)];
  if(next>=0&&next<items.length){
   select(next);grid.children[next].focus({preventScroll:true});
   grid.children[next].scrollIntoView({block:'nearest',inline:'nearest'});
  }
 };
 update();
 return {preload,drawGift:sprites.drawGift,finish,reset,dismiss,refresh(){
  update();
  if(dialog.open)show(fromBench);
 }};
}
