import {icon} from './ui.mjs';
import {defaultTracks,timing} from './generated/session.mjs';
import {audio} from './generated/interface.mjs';
import {tracksFor,creditTracks,trackOf,trackName,artist,trackGain} from './catalog.mjs';
import {personalTracks} from './sound.mjs';
import {LIMITS} from './game.mjs';
import {TICKS} from './time.mjs';
import {t,language} from './i18n.mjs';
const $=id=>document.getElementById(id);
const personal=new Map();
const clock=n=>Math.floor(n/60)+':'+String(Math.floor(n%60)).padStart(2,'0');
const node=(tag,text)=>{const el=document.createElement(tag);if(text)el.textContent=text;return el};
export function musicName(id){
 if(!id)return '';
 return trackName(trackOf(id),language)||personal.get(id)?.name||t('내 음악');
}
export function musicUI(sound,{saved,save}){
 const panels=[];
 let audition=null,booted=false;
 function resolve(format,id,fallback=defaultTracks[format]){
  if(trackOf(id)?.program===format||id?.startsWith('local:')&&(!booted||personal.has(id)))return id;
  return fallback;
 }
 const api={attach,silence,refresh,resolve,ready:()=>booted,previewing:false};
 const previewing=on=>{if(api.previewing===on)return;api.previewing=on;api.onPreview?.()};
 function silence(){
  if(!audition)return;
  const prior=audition;
  audition=null;
  prior.src?.stop();
  prior.listen();
  previewing(false);
 }
 function refresh(){for(const p of panels)p.refresh()}
 function attach(target,change,guard){
  const panel=$(target);
  // An import can outlive the file picker. Never play or save the previous
  // track while decoding, or overwrite a different program on completion.
  const editable=target==='planAudio';
  const controls=editable?['planFormat','loadPreset','importPlan','exportPlan','playPlan','saveProgram'].map($):[];
  const busy=on=>{
   for(const el of controls)el.inert=on;
   panel.setAttribute('aria-busy',String(on));
   pending=select.disabled=pick.disabled=on;
   play.disabled=on||!id;
  };
  const title=node('span'),select=node('select'),play=node('button'),status=node('small');
  const pick=editable?node('button'):null,file=editable?node('input'):null;
  play.type='button';play.className='previewMusic';
  status.setAttribute('role','status');status.hidden=true;
  panel.append(title,select,play);
  if(editable){
   file.type='file';file.accept='audio/*,.mp3,.m4a,.wav,.ogg,.flac,.aac';file.hidden=true;
   pick.type='button';pick.className='chooseFile';
   panel.append(pick,file);
  }
  panel.append(status);
  let format='SP',id='',pending=false;
  const listen=()=>{
   const current=audition?.play===play,on=current&&!audition.paused;
   const text=t(on?'일시 정지':current?'계속하기':'미리듣기');
   play.setAttribute('aria-label',text);play.title=text;
   play.innerHTML=icon(on?'pause':'play');play.setAttribute('aria-pressed',String(on));
  };
  const refresh=()=>{
   const text=t('음악');title.innerHTML=icon('musicNote')+'<b>'+text+'</b>';title.title=text;select.setAttribute('aria-label',text);
   const options=[];
   for(const song of personal.values())if(editable||id===song.id)options.push(new Option(song.name+' · '+clock(song.duration),song.id));
   // Keep the built-in program in credit order, even after local uploads.
   if(editable&&id.startsWith('local:')&&!personal.has(id))options.push(new Option(musicName(id),id));
   for(const x of tracksFor(format))options.push(new Option(trackName(x,language)+' · '+artist(x,language),x.id));
   select.replaceChildren(...options);select.value=id;
   if(pick)pick.innerHTML=icon('importIcon')+t('내 음악');
   play.disabled=!id||pending;listen();
  };
  function set(seg,value){
   if(format===seg&&id===value&&select.length&&select.getAttribute('aria-label')===t('음악'))return;
   // Only a loaded program can bring personal audio into a competition.
   const allowed=editable||personal.has(value)||trackOf(value)?.program===seg;
   const next=allowed?resolve(seg,value):defaultTracks[seg];
   if(audition?.play===play&&(id!==next||format!==seg))silence();
   format=seg;id=next;status.hidden=true;refresh();
  }
  function note(s){status.textContent=s;status.hidden=!s}
  function choose(value){
   if(!editable&&trackOf(value)?.program!==format){select.value=id;return}
   silence();id=resolve(format,value);refresh();change(id);
   const r=personal.get(id);
   const delta=r?Math.round(r.duration*TICKS)-LIMITS[format]:0;
   note(delta<0?t('곡이 끝나면 남은 구간은 음악 없이 진행됩니다.'):delta>0?t('경기 종료 시 음악도 끝납니다.'):'');
  }
  select.onchange=()=>choose(select.value);
  if(editable){pick.onclick=()=>file.click();file.onchange=importMusic}
  async function importMusic(){
   const f=file.files[0];file.value='';if(!f)return;
   silence();note('');
   const wasId=id,wasFormat=format,current=guard?.();busy(true);
   try{
    const record=await sound.import(f);
    personal.set(record.id,record);
    for(const item of panels)if(item.refresh!==refresh)item.refresh();
    if(id!==wasId||format!==wasFormat||(current&&!current())){refresh();return}
    choose(record.id);if(!record.persisted)note(t('현재 세션에서만 사용할 수 있습니다.'));
   }catch{if(!current||current())note(t('음악 파일을 읽을 수 없습니다.'))}
   finally{busy(false)}
  }
  play.onclick=async()=>{
   if(!id||pending)return;
   if(audition?.play!==play)silence();
   const prior=audition;
   if(prior&&!prior.paused){
    // Buffer sources play once. Save the clip-relative playhead and keep
    // the lobby quiet while paused, including a pause during decoding.
    const elapsed=prior.src?sound.ctx.currentTime-prior.started:0;
    const offset=prior.offset+elapsed;
    if(offset>=prior.duration){silence();return}
    audition={play,listen,paused:true,offset};
    prior.src?.stop();listen();return;
   }
   // The object itself identifies this request. A stale decode or an old
   // source's ended event cannot reset a resumed or newly selected track.
   const run=audition={play,listen,offset:prior?.offset??0,duration:timing.previewSeconds};
   listen();previewing(true);note('');
   try{
    sound.unlock();
    const b=await sound.get(id);
    if(audition!==run)return;
    const start=trackOf(id)?.previewSec||0;
    run.duration=Math.min(run.duration,b.duration-start);
    if(run.duration<=run.offset){silence();return}
    const src=sound.ctx.createBufferSource(),gain=sound.ctx.createGain();
    gain.gain.value=sound.muted?0:sound.level*trackGain(id);
    src.buffer=b;src.connect(gain).connect(sound.ctx.destination);
    src.onended=()=>{if(audition===run){audition=null;listen();previewing(false)}};
    run.started=sound.ctx.currentTime;
    src.start(run.started,start+run.offset,run.duration-run.offset);
    run.src=src;
   }catch{if(audition===run){silence();note(t('음악 파일을 읽을 수 없습니다.'))}}
  };
  panels.push({refresh});refresh();return set;
 }
 // Older preferences are normalized gains. Round once when restoring them,
 // then keep the same representation for the mixer and video export.
 const options={...saved('audio',{})};
 const apply=(key,value)=>{
  options[key]=sound[key]=value;
  sound.volume();save('audio',options);
 };
 for(const [id,k,initial] of [['musicVolume','level',audio.music],['iceVolume','foley',audio.rink]]){
  const slider=$(id),output=$(id+'Out'),stored=options[k];
  const selected=Number.isFinite(stored)?Math.max(0,Math.min(10,Math.round(stored*10))):initial;
  options[k]=sound[k]=selected/10;
  output.value=slider.value=String(selected);
  slider.oninput=()=>{
   output.value=slider.value;
   apply(k,Number(slider.value)/10);
  };
 }
 const mute=$('muteAll');
 mute.checked=sound.muted=!!options.muted;
 mute.oninput=()=>apply('muted',mute.checked);
 api.loaded=personalTracks().then(rows=>{for(const r of rows)personal.set(r.id,r);booted=true;refresh()});
 return api;
}
export function credits(){
 const out=$('creditList');
 if(out.dataset.language===language){
  for(const button of out.querySelectorAll('[aria-expanded="true"]')){
   button.setAttribute('aria-expanded','false');
   button.nextElementSibling.inert=true;
  }
  return;
 }
 out.dataset.language=language;
 out.replaceChildren();
 for(const x of creditTracks){
  const block=node('article'),label=node('button'),original=x.sourceType==='artist';
  label.append(node('b',trackName(x,language)),node('small',artist(x,language)));
  const fold=node('div'),body=node('div');
  fold.className='creditBody';fold.id='credit-'+x.id;fold.inert=true;
  label.setAttribute('aria-expanded','false');label.setAttribute('aria-controls',fold.id);
  label.onclick=()=>{
   const active=label.getAttribute('aria-expanded')!=='true';
   label.setAttribute('aria-expanded',String(active));fold.inert=!active;
  };
  fold.append(body);block.append(label,fold);
  if(!original)body.append(node('p',language==='ko'?x.subtitle:language==='ja'?x.subtitleJa:x.titleEn));
  const info=node('p'),source=node('a');
  source.href=x.sourceUrl;source.target='_blank';source.rel='noopener noreferrer';
  source.textContent=x.sourceLabel??(original?'YouTube · '+x.titleEn:'Musopen · '+(x.sourceType==='cc0'?'The Complete Chopin Collection · CC0':'Lossless DVD · PDM 1.0'));
  info.append(node('strong',x.credit),node('br'),source);
  body.append(info);out.append(block);
 }
}
