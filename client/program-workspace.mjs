import {defaultTracks} from './generated/session.mjs';
import {readSnapshot} from './draft.mjs';

// Working copies are separate from the last explicit save, even if the tab
// is closed while editing. The competition picker never reads these keys.
const prefix='if.program.draft.',legacy='if.program';
const signature=({format,music,items,name})=>JSON.stringify([format,music,items,name?.trim()||'']);
const blank=()=>({format:'SP',music:defaultTracks.SP,name:'',items:[],index:0});
export function programWorkspace(storage){
 const recovery=new Map();
 let active,baseline,dirty=false;
 function read(key){
  try{
   const raw=JSON.parse(storage.getItem(key)),data=readSnapshot(raw);
   if(data&&(data.items.length||data.name||raw.sourceId)){
    recovery.set(key,{key,data,sourceId:key===legacy?null:raw.sourceId,sourceDate:raw.sourceDate,sourceName:raw.sourceName});
   }
  }catch{}
 }
 read(legacy);
 try{
  for(let i=0;i<storage.length;i++){
   const key=storage.key(i);
   if(key?.startsWith(prefix))read(key);
  }
 }catch{}
 function pending(records){
  const data=recovery.get(legacy)?.data;
  // Retire the old auto-save only after finding its twin in persistent
  // storage. Renaming that saved program must not resurrect a second copy.
  if(data){
   const items=JSON.stringify(data.items);
   const duplicate=records.find(r=>r.format===data.format&&r.music===data.music&&(!data.name||data.name===r.name)&&
    JSON.stringify(readSnapshot(r)?.items)===items);
   if(duplicate)try{
    const stored=readSnapshot(JSON.parse(storage.getItem('if.replay.'+duplicate.id)));
    if(stored&&signature(stored)===signature(readSnapshot(duplicate)))clear(legacy);
   }catch{}
  }
  return [...recovery.values()].filter(d=>!d.sessionId||!records.some(r=>r.id===d.sessionId));
 }
 function begin(record,draft){
  // An older recovered copy is still editable after the saved item was
  // changed or renamed. Save it separately instead of overwriting that edit.
  if(record&&draft?.sourceDate!=null&&(draft.sourceDate!==record.date||draft.sourceName!==record.name))record=null;
  const source=record?readSnapshot(record):blank();
  if(!source)return null;
  active={key:draft?.key??prefix+crypto.randomUUID(),sourceId:record?.id??null,sourceDate:record?.date,sourceName:record?.name};
  baseline=signature(source);dirty=!!draft;
  return structuredClone(draft?.data??source);
 }
 function clear(key){
  if(!recovery.has(key))return;
  try{storage.removeItem(key)}catch{}
  recovery.delete(key);
 }
 function checkpoint(data){
  if(!active)return true;
  dirty=signature(data)!==baseline;
  if(!dirty){clear(active.key);return true}
  const copy=structuredClone(data);
  recovery.set(active.key,{...active,data:copy});
  try{
   const {sourceId,sourceDate,sourceName}=active;
   storage.setItem(active.key,JSON.stringify({...copy,sourceId,sourceDate,sourceName}));
   return true;
  }catch{return false}
 }
 function saved(record,data,persisted){
  if(persisted){
   clear(active.key);
   if(active.key===legacy)active.key=prefix+crypto.randomUUID();
  }else if(recovery.has(active.key)){
   // Keep the recovery file for the next launch. In this session the
   // archive already contains the temporary entry.
   recovery.get(active.key).sessionId=record.id;
  }
  active.sourceId=record.id;active.sourceDate=record.date;active.sourceName=record.name;
  baseline=signature(data);dirty=false;
 }
 function discard(){clear(active.key);dirty=false}
 return {pending,begin,checkpoint,saved,discard,get dirty(){return dirty},get id(){return active?.sourceId}};
}
