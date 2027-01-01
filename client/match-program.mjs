import {showcases} from './showcase.mjs';
import {trackOf,tracksFor} from './catalog.mjs';
import {musicName} from './music-ui.mjs';
import {readSnapshot,matchFormat} from './draft.mjs';
import {t} from './i18n.mjs';

export function fitsProgram(data,format,chapter,available){
 if(!matchFormat(format)||!data?.items?.length||!data.music||data.format!==format)return false;
 if(chapter&&(chapter.format!==format||chapter.music!==data.music))return false;
 const track=trackOf(data.music);
 return track?track.program===format:data.music.startsWith('local:')&&!!available?.(data.music);
}
const scope=(format,chapter)=>chapter?'chapter:'+chapter.no:format;

export function matchPrograms({$,records,available,change}){
 const select=$('matchProgram'),guided=$('guidedMode'),free=$('freeMode');
 const choices=new Map();
 let format,chapter,options,archive=[];
 function selection(attempt,segment){
  const f=attempt?.format??segment;
  const data=options?.get(select.value);
  if(guided.checked&&scope(f,attempt)===scope(format,chapter)&&fitsProgram(data,f,attempt,available))return data;
  return null;
 }
 function update(){
  // Reserve the picker row even on small screens, without a focusable
  // or screen-reader-visible selector in free skating.
  select.disabled=!guided.checked;
  select.style.visibility=guided.checked?'visible':'hidden';
  change(chapter,selection(chapter,format));
 }
 function show(segment,item){
  format=item?.format??segment;chapter=item;
  options=new Map();
  const groups=new Map();
  function add(id,group,data){
   if(!fitsProgram(data,format,chapter,available))return;
   const name=data.name?.trim()||musicName(data.music);
   // Keep the collapsed field readable on phones. Show the category
   // once per section in the native picker, leaving room for the title.
   if(!groups.has(group)){
    const section=document.createElement('optgroup');
    section.label=t(group);groups.set(group,section);
   }
   groups.get(group).append(new Option(name,id));
   options.set(id,data);
  }
  for(const data of archive)add('saved:'+data.id,'Program',data);
  for(const {id} of tracksFor(format))add(id,'Examples',{music:id,items:showcases[id],format});
  select.replaceChildren(...groups.values());
  const preferred=choices.get(scope(format,chapter));
  if(options.has(preferred))select.value=preferred;
  update();
 }
 guided.onchange=free.onchange=update;
 select.onchange=()=>{choices.set(scope(format,chapter),select.value);update()};
 function refresh(){
  archive=[];
  for(const r of records()){
   const data=readSnapshot(r);
   if(data)archive.push({...data,id:r.id});
  }
 }
 function prefer(record){
  choices.set(record.format,'saved:'+record.id);
 }
 return {refresh,show,selection,prefer};
}
