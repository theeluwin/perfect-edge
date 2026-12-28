// Program and replay files are local. Keep recorded audio outside the YAML.
import {MAX_BYTES,MatchFileError,ReplayVersionError,readProgram,readReplay,writeProgram,writeReplay} from './exchange.mjs';
import {personalTracks} from './sound.mjs';
import {trackOf} from './catalog.mjs';

export function downloadYml(data,title,replay=false){
 const contents=replay?writeReplay(data):writeProgram(data);
 const file=new Blob([contents],{type:'application/yaml;charset=utf-8'});
 if(file.size>MAX_BYTES)throw RangeError('YAML size');
 const base=title.replace(/[\\/:*?"<>|\u0000-\u001F]/g,' ').trim().slice(0,80)||'Perfect Edge';
 const a=document.createElement('a');
 a.download=base+' - '+data.format+(replay?' - Replay':' - Program')+'.yml';
 a.href=URL.createObjectURL(file);
 try{a.click()}finally{setTimeout(()=>URL.revokeObjectURL(a.href),30000)}
}

export function bindYmlImport(button,input,{format,accept,notice,importMatch}){
 button.onclick=()=>input.click();
 input.onchange=async()=>{
  const file=input.files?.[0];
  input.value=''; // Selecting the same file after a correction must work.
  if(!file||button.disabled)return;
  if(file.size>MAX_BYTES)return notice('2MB 이하의 파일을 선택하세요.');
  button.disabled=true;
  try{
   const text=await file.text();
   // A bare element list has no segment. Prefer the editor's selection,
   // otherwise respect the name of a shared FS sample. File metadata wins.
   const segment=/(?:^|[\W_])FS(?:\d{2})?(?:[\W_]|$)/i.test(file.name||'')?'FS':'SP';
   const data=format?readProgram(text,format(),{routeMatch:!!importMatch}):readReplay(text,segment);
   const id=data.music;
   const unavailable=id&&!trackOf(id)&&(!id.startsWith('local:')||
    !(await personalTracks()).some(s=>s.id===id));
   if(unavailable)data.music='';
   if(format&&data.kind==='match'){
    // The match is playable but has no editable sequence. Keep the draft,
    // including its undo stack and selection, exactly as it was.
    const saved=importMatch(data);
    return notice(!saved?'리플레이의 경기 탭에 임시 저장했습니다.':unavailable?
     '리플레이의 경기 탭에 추가했습니다. 음원은 이 기기에 없습니다.':'리플레이의 경기 탭에 추가했습니다.');
   }
   const warning=format?'이 기기에 음원이 없어 기본 곡을 선택했습니다.':'이 기기에 없는 음원은 무음으로 재생됩니다.';
   accept(data,unavailable?warning:'');
  }catch(error){
   if(error instanceof ReplayVersionError)return notice('이 버전의 리플레이는 지원하지 않습니다.');
   if(format&&error instanceof MatchFileError)return notice('경기 파일은 리플레이 목록에서 가져오세요.');
   notice(format?'프로그램을 열 수 없습니다. 현재 구성은 그대로입니다.':'파일을 열 수 없습니다. 기존 리플레이는 그대로입니다.');
  }finally{button.disabled=false}
 };
}
