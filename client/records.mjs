import {icon} from './ui.mjs';
import {workspace} from './generated/session.mjs';
import {bindYmlImport,downloadYml} from './yaml-files.mjs';
import {musicName} from './music-ui.mjs';
import {resolveMusic} from './catalog.mjs';
import {points,t} from './i18n.mjs';
import {programWorkspace} from './program-workspace.mjs';
import {matchFormat} from './draft.mjs';
import {clockTenths} from './plan.mjs';
import {archive,coachRecord,hasFormatPrefix,recordTotal} from './replay.mjs';
const $=id=>document.getElementById(id);
const el=(tag,copy,cls='')=>{
 const node=document.createElement(tag);node.className=cls;
 if(copy!=null)node.textContent=copy;
 return node;
};
// Only new live recordings get an automatic name. Use the local calendar
// day of the save, including a performance that crossed midnight.
export function matchSnapshot(session,chapter){
 const rec=session.snapshot(),date=new Date(rec.date);
 const two=n=>String(n).padStart(2,'0');
 const day=[date.getFullYear(),two(date.getMonth()+1),two(date.getDate())].join('-');
 rec.name=[rec.format,chapter&&t('Chapter {n}',{n:chapter}),day].filter(Boolean).join(' · ');
 rec.music=session.music;
 return rec;
}
export function titleOf(record,song=musicName(resolveMusic(record.music))){
 return record.name||song||t(record.kind==='plan'?'Program':'Competition');
}
export function playbackTitle(record){
 const song=musicName(record.music);
 if(!song&&!record.name)return titleOf(record,song);
 if(record.format==='EX'&&record.name?.split(' · ').includes(song))return 'EX · '+record.name;
 const labels=hasFormatPrefix(record)?[record.name,song]:[record.format,song,record.name];
 return [...new Set(labels.filter(Boolean))].join(' · ');
}
function segmentBadge(format){
 const badge=el('b',format,'segment '+format);
 badge.title=t(format==='EX'?'Gala':format==='FS'?'Free Skating':'Short Program');
 return badge;
}

// The adjacent badge already identifies the format. A narrow column can
// omit it and abbreviate the chapter without clipping the save date.
function recordHeading(record,song){
 const text=titleOf(record,song),label=el('strong',text);
 label.title=text;
 const parts=hasFormatPrefix(record)&&text.match(/^(SP|FS) · ([^·\d]*(\d+)[^·\d]*) · (\d{4}-\d{2}-\d{2})$/u);
 if(parts){
  const [,format,chapter,no,date]=parts;
  label.className='seasonTitle';
  label.setAttribute('aria-label',text);
  label.replaceChildren(el('span',format+' · ','recordFormat'),el('span',chapter,'chapterName'),
   el('span','#'+no,'chapterNumber'),el('span',' · '+date));
 }
 return label;
}

export function recordsPanel({open,play,edit}){
 let storage;
 try{storage=window.localStorage}catch{}
 const db=archive(storage),drafts=programWorkspace(storage);
 let filter='plan',pending=null,status='',list=$('archiveList'),message=$('archiveStatus');
 const reveal={plan:null,match:null};
 const icons={'Rename':'rename','Delete':'trash','Edit':'edit','Export':'exportIcon','Play':'play','Resume Editing':'edit','Save':'checkMark','Confirm Deletion':'trash'};
 const action=(key,job,cls='')=>{
  const button=el('button',null,cls),symbol=icons[key];
  button.type='button';button.onclick=job;button.dataset.action=key;
  if(symbol)button.innerHTML=icon(symbol);
  button.title=t(key);button.setAttribute('aria-label',button.title);
  button.append(el('span',button.title));
  return button;
 };
 const clear=()=>{pending=null;status=''};
 function notify(key){status=key;message.textContent=t(status)}
 function save(record){return db.save(record)}
 function importMatch(record){
  reveal.match=record.id;
  return save(record);
 }
 function importFile(button,input){
  bindYmlImport($(button),$(input),{
   notice:notify,
   accept(rec,warning){
    const stored=save(rec);
    reveal[rec.kind]=rec.id;
    if(filter!==rec.kind){
     notify(!stored?'This replay is only available during this session.':rec.kind==='plan'?'Added to Programs.':'Added to competition replays.');
     return;
    }
    clear();
    status=stored?(warning||(filter==='plan'?'Program imported.':'Replay imported.')):'This replay is only available during this session.';
    render({revealId:rec.id});
   }
  });
 }
 importFile('importReplay','replayFile');
 importFile('importProgram','programFile');
 function workingRow(draft,rows){
  const item=el('article',null,'workingCopy');
  const {data}=draft;
  const info=el('div',null,'recordInfo');
  const song=musicName(resolveMusic(data.music));
  info.append(el('strong',titleOf({...data,kind:'plan'},song)),el('small',song));
  info.title=t('You have an unfinished program.');
  const source=rows.find(r=>r.id===draft.sourceId);
  item.append(segmentBadge(data.format),info,action('Resume Editing',()=>edit(source,draft),'resumeCopy'));
  return item;
 }
 function row(r){
  const item=el('article'),info=el('div',null,'recordInfo'),buttons=el('div',null,'rowButtons');
  const music=resolveMusic(r.music),song=musicName(music);
  let heading=recordHeading(r,song);
  const subtitle=el('small',song);
  subtitle.title=song;
  const badge=segmentBadge(r.format);
  const stats=el('div',null,'recordStats');
  if(r.format==='EX')stats.append(el('b',clockTenths(r.end)));
  else stats.append(el('b',points(recordTotal(r))),el('small',clockTenths(r.end)));
  item.replaceChildren(badge,info,stats,buttons);
  const change=remove=>{
   pending?.restore();
   // Clearing a visible import notice here would resize the whole dialog.
   pending={id:r.id,remove,draft:titleOf(r,song)};showChoice(pending);
   const target=list.querySelector(remove?'.rowChoice button':'input');
   target.focus({preventScroll:true});if(!remove)target.select();
  };
  const rename=action('Rename',()=>change(false));
  const remove=action('Delete',()=>change(true),'destructive');
  const actions=[rename,remove],program=r.kind==='plan';
  const download=action('Export',()=>{
   try{
    const {items,format,name,music}=r;
    downloadYml(program?{items,format,name,music}:r,titleOf(r,song),!program);notify('');
   }
   catch{notify('Unable to export this file.')}
  },'exportYml');
  download.title=t(program?'Export Program':'Export Replay');
  actions.push(download,action(program?'Edit':'Play',()=>{
   reveal[r.kind]=r.id;
   if(program)return edit(r);
   try{play({...r,music})}
   catch{status='Unable to load this replay.';render()}
  },program?'accent editAction':'accent'));
  // Leave every other row in place, including its focus and scroll position.
  // Only move the current buttons into the reserved space while editing.
  function restore(){
   info.replaceChildren(heading,subtitle);
   buttons.replaceChildren(...actions);
  }
  function showChoice(state){
   state.restore=restore;
   const space=el('div',null,'rowActions'),choice=el('div',null,'rowChoice');
   space.inert=true;space.setAttribute('aria-hidden','true');space.append(...actions);
   buttons.replaceChildren(space,choice);
   const cancel=()=>{
    pending=null;restore();
    (state.remove?remove:rename).focus?.({preventScroll:true});
   };
   state.cancel=cancel;
   if(state.remove){
    // Keep the title and song in place so the user can verify the target.
    const warning=el('span',t(program?'Delete this program?':'Delete this replay?'));
    warning.setAttribute('role','alert');
    const confirm=action('Confirm Deletion',()=>{
     clear();if(!db.remove(r.id))status='Unable to delete.';render();
    },'warn');
    confirm.title=warning.textContent;
    choice.append(warning,action('Cancel',cancel),confirm);
    return;
   }
   const input=el('input');input.maxLength=workspace.titleLength;input.value=state.draft;input.setAttribute('aria-label',t(program?'Program Name':'Replay Name'));
   info.replaceChildren(input,subtitle);
   const commit=()=>{
    const fresh=state.draft.trim().slice(0,input.maxLength);
    if(!fresh)return;
    const ok=db.rename(r,fresh);
    pending=null;
    if(!ok)notify('This replay is only available during this session.');
    // The score and its timeline are unchanged. Keep the existing row.
    r={...r,name:fresh};
    heading=recordHeading(r,song);
    restore();
    item.querySelector?.('[data-action="Rename"]')?.focus({preventScroll:true});
   };
   const save=action('Save',commit,'accent');save.disabled=!state.draft.trim();
   input.oninput=()=>{state.draft=input.value;save.disabled=!state.draft.trim()};
   input.onkeydown=e=>{
    if(e.isComposing)return;
    if(e.key==='Enter'){e.preventDefault();commit()}
    if(e.key==='Escape'){e.preventDefault();cancel()}
   };
   choice.append(action('Cancel',cancel),save);
  }
  if(pending?.id===r.id)showChoice(pending);else restore();
  return item;
 }
 function render({revealId,records=db.list({kind:filter})}={}){
  const working=filter==='plan'?drafts.pending(records):[];
  const scroll=list.scrollTop;
  const rows=records.map(row);
  list.replaceChildren(...working.map(d=>workingRow(d,records)),...rows);
  if(!list.children.length)list.append(el('p',t(filter==='match'?'No saved competitions yet.':'No saved programs yet.'),'emptyRecords'));
  list.scrollTop=scroll;
  if(revealId)rows[records.findIndex(r=>r.id===revealId)]?.querySelector?.('.accent')?.focus();
  message.textContent=t(status);
 }
 function display(kind){
  clear();filter=kind;
  list=$(kind==='plan'?'archiveList':'replayList');
  message=$(kind==='plan'?'archiveStatus':'replayStatus');
  if(kind==='plan')open('archiveView');
  render({revealId:reveal[kind]});reveal[kind]=null;
 }
 return {
  drafts,programs:()=>db.list({programsOnly:true}).filter(r=>matchFormat(r.format)),
  open:()=>display('plan'),replays:()=>display('match'),
  cancelChoice(){
   if(!pending)return false;
   pending.cancel();return true;
  },
  render,
  save,importMatch,
  savePlan(analysis,name,music='',id){
   const rec=coachRecord(analysis,name);rec.music=music;
   // A gala adaptation gets its own save. Switching back to competitive
   // skating likewise leaves the exhibition available in the editor.
   const plans=db.list({programsOnly:true});
   const original=id&&plans.find(r=>r.id===id);
   if(id&&(!original||matchFormat(original.format)===matchFormat(rec.format))){
    rec.id=id;reveal.plan=id;
    return {rec,ok:save(rec)};
   }
   // Keep a duplicate of an identical new program out of the list.
   const items=JSON.stringify(rec.items);
   const prev=plans.find(r=>r.kind==='plan'&&r.v===rec.v&&(r.music||'')===music&&
    r.name===rec.name&&r.format===rec.format&&r.limit===rec.limit&&JSON.stringify(r.items)===items);
   if(prev)rec.id=prev.id;
   reveal.plan=rec.id;
   return {rec,ok:save(rec)};
  }
 };
}
