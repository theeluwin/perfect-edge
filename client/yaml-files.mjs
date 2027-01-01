// Program and replay files are local. Keep recorded audio outside the YAML.
import {MAX_BYTES,MatchFileError,ReplayVersionError,readProgram,readReplay,writeProgram,writeReplay} from './exchange.mjs';
import {personalTracks} from './sound.mjs';
import {trackOf} from './catalog.mjs';
import {hasFormatPrefix} from './replay.mjs';

export function downloadYml(data,title,replay=false){
 const contents=replay?writeReplay(data):writeProgram(data);
 const file=new Blob([contents],{type:'application/yaml;charset=utf-8'});
 if(file.size>MAX_BYTES)throw RangeError('YAML size');
 const base=title.replace(/[\\/:*?"<>|\u0000-\u001F]/g,' ').trim().slice(0,80)||'Perfect Edge';
 const a=document.createElement('a');
 const format=hasFormatPrefix(data)?'':' - '+data.format;
 a.download=base+format+(replay?' - Replay':' - Program')+'.yml';
 a.href=URL.createObjectURL(file);
 try{a.click()}finally{setTimeout(()=>URL.revokeObjectURL(a.href),30000)}
}

export function bindYmlImport(button,input,{format,accept,notice,importMatch,guard}){
 button.onclick=()=>input.click();
 input.onchange=async()=>{
  const file=input.files?.[0];
  input.value=''; // Selecting the same file after a correction must work.
  if(!file||button.disabled)return;
  if(file.size>MAX_BYTES)return notice('Choose a file of 2 MB or less.');
  const current=guard?.();
  button.disabled=true;
  try{
   const text=await file.text();
   // A bare element list has no segment. Prefer the editor's selection,
   // otherwise respect the name of a shared sample. File metadata wins.
   const segment=file.name?.match(/(?:^|[\W_])(FS|EX)(?:\d{2})?(?:[\W_]|$)/i)?.[1].toUpperCase()??'SP';
   const data=format?readProgram(text,format(),{routeMatch:!!importMatch}):readReplay(text,segment);
   const id=data.music;
   const unavailable=id&&!trackOf(id)&&(!id.startsWith('local:')||
    !(await personalTracks()).some(s=>s.id===id));
   if(current&&!current())return;
   if(unavailable)data.music='';
   if(format&&data.kind==='match'){
    // The match is playable but has no editable sequence. Keep the draft,
    // including its undo stack and selection, exactly as it was.
    const saved=importMatch(data);
    notice(!saved?'This replay is only available during this session.':unavailable?
     'This track is unavailable on this device. Playback will continue without music.':'Added to competition replays.');
    return;
   }
   const warning=format?'Track unavailable on this device. The default track is selected.':'This track is unavailable on this device. Playback will continue without music.';
   accept(data,unavailable?warning:'');
  }catch(error){
   if(current&&!current())return;
   if(error instanceof ReplayVersionError)return notice('This replay version is not supported.');
   if(format&&error instanceof MatchFileError)return notice('Import competition files from Replays.');
   notice(format?'Could not open this program. Your draft is unchanged.':'Could not open this file. Your replays are unchanged.');
  }finally{button.disabled=false}
 };
}
