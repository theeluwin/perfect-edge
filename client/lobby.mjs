import {projectSlug} from './project.mjs';
import {resource} from './site.mjs';
import {trackOf,tracks,trackGain} from './catalog.mjs';
import {buttonChimes} from './button-chimes.mjs';

// The menu track has its own transport so a preview or a replay seek can't
// evict it from the decode cache. Browsers may defer it until a user gesture.
export function playlist(ids,store,random=Math.random){
 const key=projectSlug+'.playlist';
 let state;
 try{store??=window.sessionStorage;state=JSON.parse(store.getItem(key))}catch{}
 if(!state||!Array.isArray(state.ids)||state.ids.length!==ids.length||!ids.every(id=>state.ids.includes(id))||!state.ids[state.index]){
  const order=ids.slice();
  for(let i=order.length-1;i>0;i--){
   const j=Math.floor(random()*(i+1));
   [order[i],order[j]]=[order[j],order[i]];
  }
  state={ids:order,index:0,offset:0};
 }
 function save(t){state.offset=t;try{store.setItem(key,JSON.stringify(state))}catch{}}
 save(Number(state.offset)||0);
 return {save,get id(){return state.ids[state.index]},get offset(){return state.offset},
  next(){state.index=(state.index+1)%ids.length;save(0)}};
}
export function lobby(sound){
 const queue=playlist(tracks.map(x=>x.id));
 const song=new Audio();
 song.preload='none';
 song.src=resource(trackOf(queue.id).file);
 if(queue.offset>0)song.currentTime=queue.offset;
 song.addEventListener('ended',()=>{
  queue.next();song.src=resource(trackOf(queue.id).file);refresh();
 });
 song.addEventListener('pause',()=>{if(!song.ended)queue.save(song.currentTime)});
 window.addEventListener('pagehide',()=>queue.save(song.currentTime));
 let wanted=false,attempting=null,pausedByPolicy=false,chimes;
 function volume(){
  chimes?.volume();
  song.volume=.38*sound.level*trackGain(queue.id);
  song.muted=sound.muted||!sound.level;
 }
 function refresh(){
  const canPlay=wanted&&!document.hidden&&!sound.muted&&sound.level>0;
  volume();
  if(!canPlay){attempting=null;if(!song.paused)song.pause();return}
  if(!song.paused||attempting||pausedByPolicy)return;
  // A fast return can precede rejection of the previous play request.
  const request=attempting=song.play();
  request.catch(e=>{
   if(attempting===request)pausedByPolicy=e.name==='NotAllowedError';
  }).finally(()=>{if(attempting===request)attempting=null});
 }
 function preload(){
  const ctx=sound.unlock();
  if(!ctx||ctx===chimes?.context)return;
  chimes=buttonChimes(ctx,sound);
  sound.loadBank();
 }
 preload();
 for(const ev of ['pointerdown','keydown'])document.addEventListener(ev,e=>{
  if(!e.isTrusted||e.repeat)return;
  preload();pausedByPolicy=false;refresh();
 },true);
 document.addEventListener('click',e=>{
  // Some touch devices grant audio only when the gesture finishes.
  if(e.isTrusted){
   if(chimes?.context.state!=='running')preload();
   if(pausedByPolicy){pausedByPolicy=false;refresh()}
  }
  chimes?.click(e);
 },true);
 document.addEventListener('input',e=>{
  if(e.target.closest('#soundView'))queueMicrotask(refresh);
 });
 document.addEventListener('visibilitychange',refresh);
 const menu=document.querySelector('#mode');
 const choose=el=>{
  if(el?.parentElement!==menu||el.disabled||el.classList.contains('picked'))return;
  for(const entry of menu.children)entry.classList.toggle('picked',entry===el);
 };
 for(const event of ['pointerover','focusin','click']){
  menu.addEventListener(event,e=>choose(e.target.closest('button')));
 }
 return {menuMusic(mode,auditioning){
   wanted=!auditioning&&(mode==='home'||mode==='badge');
   refresh();
  },
  editorChime:kind=>chimes?.press(kind),badgeChime:kind=>chimes?.progress(kind)};
}

