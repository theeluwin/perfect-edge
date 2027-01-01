import {icon} from './ui.mjs';
import {timing} from './generated/session.mjs';
import {audio} from './generated/interface.mjs';
import {tracksFor,creditTracks,trackOf,trackName,trackSubtitle,trackTime as clock,
 artist,trackGain,defaultTrackFor,registerTrackDuration} from './catalog.mjs';
import {personalTracks} from './sound.mjs';
import {LIMITS} from './game.mjs';
import {TICKS} from './time.mjs';
import {t,language} from './i18n.mjs';
const $=id=>document.getElementById(id);
const personal=new Map();
function remember(record){
 personal.set(record.id,record);
 registerTrackDuration(record.id,record.duration);
}
const musicGroups={EX:'Gala',local:'My Music',SP:'Short Program',FS:'Free Skating'};
const node=(tag,text)=>{const el=document.createElement(tag);if(text)el.textContent=text;return el};
export function musicName(id){
 if(!id)return '';
 return trackName(trackOf(id),language)||personal.get(id)?.name||t('My Music');
}
export function musicUI(sound,{saved,save}){
 const panels=[];
 let audition=null,booted=false;
 function resolve(format,id,fallback=defaultTrackFor(format)){
  const song=trackOf(id);
  if(song&&(format==='EX'||song.program===format)||id?.startsWith('local:')&&(!booted||personal.has(id)))return id;
  return fallback;
 }
 const api={attach,silence,pause,suspend,refresh,resolve,ready:()=>booted,previewing:false};
 const previewing=on=>{if(api.previewing===on)return;api.previewing=on;api.onPreview?.()};
 const position=run=>run.offset+(run.src?sound.ctx.currentTime-run.started:0);
 function pause(){
  if(!audition||audition.paused)return;
  const prior=audition,offset=position(prior);
  if(offset>=prior.duration)return silence();
  // Replace the request even during decoding so a late response cannot play.
  const {play,listen,restore,duration}=prior;
  audition={play,listen,restore,duration,offset,paused:true};
  prior.src?.stop();listen();previewing(true);
 }
 // A program preview owns the speakers temporarily. Store only the excerpt
 // position and intent, not a playing source or its decoded audio buffer.
 function suspend(){
  if(!audition)return;
  const {restore,paused,duration}=audition,offset=position(audition);
  silence();
  if(offset<duration)return ()=>{if(!audition)return restore(offset,paused)};
 }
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
   const text=t(on?'Pause Playback':current?'Resume':'Preview Music');
   play.setAttribute('aria-label',text);play.title=text;
   play.innerHTML=icon(on?'pause':'play');play.setAttribute('aria-pressed',String(on));
  };
  const refresh=()=>{
   const text=t('Music');title.innerHTML=icon('musicNote')+'<b>'+text+'</b>';title.title=text;select.setAttribute('aria-label',text);
   const options=[],local=[],gala=format==='EX';
   for(const song of personal.values())if(editable||id===song.id)local.push(new Option(song.name+' · '+clock(song.duration),song.id));
   if(editable&&id.startsWith('local:')&&!personal.has(id))local.push(new Option(musicName(id),id));
   // The native menu keeps EX first and Me last even after local uploads.
   // Matches retain their original flat list, with no exhibition songs.
   for(const segment of gala?Object.keys(musicGroups):['local',format]){
    const songs=segment==='local'?local:tracksFor(segment).map(x=>{
     const duration=gala?clock(x.durationSec)+' · ':'';
     return new Option(duration+trackName(x,language)+' · '+artist(x,language),x.id);
    });
    if(!songs.length)continue;
    if(!gala){options.push(...songs);continue}
    const group=node('optgroup');
    group.label=t(musicGroups[segment]);group.append(...songs);options.push(group);
   }
   select.replaceChildren(...options);select.value=id;
   if(pick)pick.innerHTML=icon('importIcon')+t('My Music');
   play.disabled=!id||pending;listen();
  };
  function set(seg,value){
   if(format===seg&&id===value&&select.length&&select.getAttribute('aria-label')===t('Music'))return;
   // Only a loaded program can bring personal audio into a competition.
   const allowed=editable||personal.has(value)||trackOf(value)?.program===seg;
   const next=allowed?resolve(seg,value):defaultTrackFor(seg);
   if(audition?.play===play&&(id!==next||format!==seg))silence();
   format=seg;id=next;status.hidden=true;refresh();
   if(format==='EX')durationNote();
  }
  function note(s){status.textContent=s;status.hidden=!s}
  function durationNote(){
   const r=personal.get(id);
   const delta=r?Math.round(r.duration*TICKS)-LIMITS[format]:0;
   if(format==='EX')return note(delta>0?t('Gala playback stops at {time}.',{time:clock(LIMITS.EX/TICKS)}):'');
   note(delta<0?t('If the track ends early, the program continues without music.'):delta>0?t('Music stops when the program ends.'):'');
  }
  function choose(value){
   if(!editable&&trackOf(value)?.program!==format){select.value=id;return}
   silence();id=resolve(format,value);refresh();change(id);
   durationNote();
  }
  select.onchange=()=>choose(select.value);
  if(editable){pick.onclick=()=>file.click();file.onchange=importMusic}
  async function importMusic(){
   const f=file.files[0];file.value='';if(!f)return;
   silence();note('');
   const wasId=id,wasFormat=format,current=guard?.();busy(true);
   try{
    const record=await sound.import(f);
    remember(record);
    for(const item of panels)if(item.refresh!==refresh)item.refresh();
    if(id!==wasId||format!==wasFormat||(current&&!current())){refresh();return}
    choose(record.id);if(!record.persisted)note(t('Available only for this session.'));
   }catch{if(!current||current())note(t('Unable to load this audio file.'))}
   finally{busy(false)}
  }
  play.onclick=()=>{
   if(!id||pending)return;
   if(audition?.play!==play)silence();
   if(audition&&!audition.paused)return pause();
   return excerpt(audition?.offset);
  };
  function forSelection(track,segment,active=guard?.()){
   return (offset,paused)=>{
    if(!pending&&id===track&&format===segment&&(!active||active()))return excerpt(offset,paused,true);
   };
  }
  async function excerpt(offset=0,paused=false,restoring=false){
   // The object itself identifies this request. A stale decode or an old
   // source's ended event cannot reset a resumed or newly selected track.
   const run=audition={play,listen,offset,paused,restore:forSelection(id,format),duration:timing.previewSeconds};
   listen();note('');
   // Leave the menu playing through a cold decode. A return from playback
   // must instead stay quiet, without a burst of menu music in between.
   if(restoring)previewing(true);
   if(paused)return;
   try{
    sound.unlock();
    const b=await sound.get(id);
    if(audition!==run)return;
    const start=trackOf(id)?.previewSec||0;
    run.duration=Math.min(run.duration,b.duration-start);
    if(run.duration<=run.offset){silence();return}
    const src=sound.ctx.createBufferSource(),gain=sound.ctx.createGain();
    src.buffer=b;src.connect(gain).connect(sound.ctx.destination);
    src.onended=()=>{if(audition===run){audition=null;listen();previewing(false)}};
    previewing(true);run.started=sound.ctx.currentTime;
    // Excerpts can begin and end in the middle of a sustained note.
    const level=sound.muted?0:sound.level*trackGain(id),remaining=run.duration-run.offset;
    gain.gain.setValueAtTime(0,run.started);
    gain.gain.linearRampToValueAtTime(level,run.started+Math.min(.04,remaining/4));
    gain.gain.setValueAtTime(level,run.started+remaining-Math.min(.2,remaining/4));
    gain.gain.linearRampToValueAtTime(0,run.started+remaining);
    src.start(run.started,start+run.offset,remaining);
    run.src=src;
   }catch{if(audition===run){silence();note(t('Unable to load this audio file.'))}}
  }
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
 api.loaded=personalTracks().then(rows=>{for(const r of rows)remember(r);booted=true;refresh()});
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
  const block=node('article'),label=node('button'),artistLink=x.sourceType==='artist';
  label.append(node('b',trackName(x,language)),node('small',artist(x,language)));
  const fold=node('div'),body=node('div');
  fold.className='creditBody';fold.id='credit-'+x.id;fold.inert=true;
  label.setAttribute('aria-expanded','false');label.setAttribute('aria-controls',fold.id);
  label.onclick=()=>{
   const active=label.getAttribute('aria-expanded')!=='true';
   label.setAttribute('aria-expanded',String(active));fold.inert=!active;
  };
  fold.append(body);block.append(label,fold);
  if(!artistLink)body.append(node('p',trackSubtitle(x,language)||x.title));
  const info=node('p');
  info.append(node('strong',x.credit));
  const source=node('a');
  source.href=x.sourceUrl;source.target='_blank';source.rel='noopener noreferrer';
  source.textContent=x.sourceLabel??(artistLink?'YouTube · '+x.title:
   'Musopen · '+(x.sourceType==='cc0'?'The Complete Chopin Collection · CC0':'Lossless DVD · PDM 1.0'));
  info.append(node('br'),source);
  body.append(info);out.append(block);
 }
}
