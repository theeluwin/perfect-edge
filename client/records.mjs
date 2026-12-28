import {icon} from './ui.mjs';
import {workspace} from './generated/session.mjs';
import {bindYmlImport,downloadYml} from './yaml-files.mjs';
import {musicName} from './music-ui.mjs';
import {resolveMusic} from './catalog.mjs';
import {points,t} from './i18n.mjs';
import {markChoice} from './choices.mjs';
import {clockTenths} from './plan.mjs';
import {archive,coachRecord,recordTotal} from './replay.mjs';
const $=id=>document.getElementById(id);
const el=(tag,copy,cls='')=>{
 const node=document.createElement(tag);node.className=cls;
 if(copy!=null)node.textContent=copy;
 return node;
};
const trackLabel=music=>music?musicName(music):'';
export function titleOf(record,song=trackLabel(resolveMusic(record.music))){
 return record.name||song||t(record.kind==='plan'?'프로그램':'경기');
}

export function recordsPanel({open,play,edit}){
 let storage;
 try{storage=window.localStorage}catch{}
 const db=archive(storage);
 const tabs=[...document.querySelectorAll('[data-kind]')];
 const list=$('archiveList');
 let filter='match',pending=null,status='',revealOnOpen=null;
 const icons={'이름 변경':'rename','삭제':'trash','편집':'edit','내보내기':'exportIcon','재생':'play','저장':'checkMark','삭제 확인':'trash'};
 const action=(key,job,cls='')=>{
  const button=el('button',null,cls),symbol=icons[key];
  button.type='button';button.onclick=job;button.dataset.action=key;
  if(symbol)button.innerHTML=icon(symbol);
  button.title=t(key);button.setAttribute('aria-label',button.title);
  button.append(el('span',button.title));
  return button;
 };
 const clear=()=>{pending=null;status=''};
 function notify(key){status=key;$('archiveStatus').textContent=t(status)}
 function save(record){filter=record.kind;revealOnOpen=null;return db.save(record)}
 function importMatch(record){
  const stored=save(record);
  revealOnOpen=record.id;
  return stored;
 }
 bindYmlImport($('importReplay'),$('replayFile'),{
  notice:notify,
  accept(rec,warning){
   const stored=save(rec);
   clear();
   status=stored?(warning||'리플레이를 불러왔습니다.'):'현재 세션에서만 볼 수 있습니다.';
   render({revealId:rec.id});
  }
 });
 function row(r,item=el('article')){
  const info=el('div',null,'recordInfo'),buttons=el('div',null,'rowButtons');
  const music=resolveMusic(r.music),song=trackLabel(music),title=titleOf(r,song);
  const name=el('strong',title),subtitle=el('small',song===title?'':song);
  name.title=title;subtitle.title=subtitle.textContent;
  const badge=el('b',r.format,'segment '+r.format);
  const stats=el('div',null,'recordStats');
  stats.append(el('b',points(recordTotal(r))),el('small',clockTenths(r.end)));
  item.replaceChildren(badge,info,stats,buttons);
  const change=remove=>{
   pending?.restore();
   pending={id:r.id,remove,draft:title};notify('');showChoice(pending);
   const target=list.querySelector(remove?'.rowChoice button':'input');
   target.focus({preventScroll:true});if(!remove)target.select();
  };
  const rename=action('이름 변경',()=>change(false));
  const remove=action('삭제',()=>change(true),'destructive');
  const actions=[rename,remove];
  if(r.kind==='plan')actions.unshift(action('편집',()=>edit(r),'editAction'));
  const download=action('내보내기',()=>{
   try{downloadYml(r,title,true);notify('')}
   catch{notify('파일을 내보낼 수 없습니다.')}
  },'exportYml');
  download.title=t('리플레이 내보내기');
  actions.push(download,action('재생',()=>{
   try{play({...r,music});revealOnOpen=r.id}
   catch{status='기록을 불러올 수 없습니다.';render()}
  },'accent'));
  // Leave every other row in place, including its focus and scroll position.
  // Only move the current buttons into the reserved space while editing.
  function restore(){
   info.replaceChildren(name,subtitle);
   buttons.replaceChildren(...actions);
  }
  function showChoice(state){
   state.restore=restore;
   const space=el('div',null,'rowActions'),choice=el('div',null,'rowChoice');
   space.inert=true;space.setAttribute('aria-hidden','true');space.append(...actions);
   buttons.replaceChildren(space,choice);
   const cancel=()=>{
    clear();restore();
    (state.remove?remove:rename).focus?.({preventScroll:true});
   };
   state.cancel=cancel;
   if(state.remove){
    const warning=el('small',t('이 리플레이를 삭제할까요?'),'warn');
    warning.title=warning.textContent;warning.setAttribute('role','alert');
    info.replaceChildren(name,warning);
    choice.append(action('취소',cancel),action('삭제 확인',()=>{
     clear();if(!db.remove(r.id))status='삭제할 수 없습니다.';render();
    },'warn'));
    return;
   }
   const input=el('input');input.maxLength=workspace.titleLength;input.value=state.draft;input.setAttribute('aria-label',t('리플레이 이름'));
   info.replaceChildren(input,subtitle);
   const commit=()=>{
    const fresh=state.draft.trim().slice(0,input.maxLength);
    if(!fresh)return;
    const ok=db.rename(r,fresh);
    clear();
    if(!ok)notify('현재 세션에서만 볼 수 있습니다.');
    row({...r,name:fresh},item);
    item.querySelector?.('[data-action="이름 변경"]')?.focus({preventScroll:true});
   };
   const save=action('저장',commit,'accent');save.disabled=!state.draft.trim();
   input.oninput=()=>{state.draft=input.value;save.disabled=!state.draft.trim()};
   input.onkeydown=e=>{
    if(e.isComposing)return;
    if(e.key==='Enter'){e.preventDefault();commit()}
    if(e.key==='Escape'){e.preventDefault();cancel()}
   };
   choice.append(action('취소',cancel),save);
  }
  if(pending?.id===r.id)showChoice(pending);else restore();
  return item;
 }
 function render({revealId,records=db.list()}={}){
  const rows=records.filter(r=>filter===r.kind);
  for(const b of tabs)markChoice(b,b.dataset.kind===filter);
  // The larger tab sets the shared viewport. The inactive list does not
  // need duplicate rows, focusable actions or a second simulation.
  const count=Math.max(1,rows.length,records.length-rows.length);
  list.style.height='min(61dvh, calc(var(--record-height) * '+count+'))';
  const scroll=list.scrollTop;
  list.replaceChildren(...rows.map(r=>row(r)));
  list.scrollTop=scroll;
  if(revealId)list.children[rows.findIndex(r=>r.id===revealId)]?.querySelector?.('.accent')?.focus();
  if(!rows.length)list.append(el('p',t(filter==='match'?'저장된 경기가 없습니다.':'저장된 프로그램이 없습니다.'),'emptyRecords'));
  $('archiveStatus').textContent=t(status);
 }
 for(const b of tabs)b.onclick=()=>{
  if(filter===b.dataset.kind)return;
  list.scrollTop=0;
  filter=b.dataset.kind;clear();render();
 };
 return {
  open(){
   clear();
   const records=db.list();
   if(!records.some(r=>r.kind===filter))filter=records[0]?.kind||filter;
   open('archiveView');render({records,revealId:revealOnOpen});revealOnOpen=null;
  },
  cancelChoice(){
   if(!pending)return false;
   pending.cancel();return true;
  },
  render,
  save,importMatch,
  savePlan(analysis,name,music=''){
   const rec=coachRecord(analysis,name);rec.music=music;
   // A manual save followed by Play on the same program needs just one entry.
   const items=JSON.stringify(rec.items);
   const prev=db.list().find(r=>r.kind==='plan'&&r.v===rec.v&&(r.music||'')===music&&
    r.name===rec.name&&r.format===rec.format&&r.limit===rec.limit&&JSON.stringify(r.items)===items);
   if(prev)rec.id=prev.id;
   return {rec,ok:save(rec)};
  }
 };
}
