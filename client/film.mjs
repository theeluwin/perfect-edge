import {Stage,defaultAngle} from './stage.mjs';
import {replayShot} from './shot.mjs';
import {t} from './i18n.mjs';
import {musicName} from './music-ui.mjs';
import {hasFormatPrefix} from './replay.mjs';
import {exportVideo,videoSupported,ExportAudioError} from './export-video.mjs';
import {clockTenths} from './plan.mjs';
const $=id=>document.getElementById(id);
let cancel;
export function cancelFilm(){
 cancel?.abort();cancel=null;
}
// Drive the movie by the replay tick, not by wall time or the user's
// current onscreen orbit. Fixed angles remain useful for motion study.
export function filmView(rink,plan,angle,stage,galaLights=stage?.galaLights!==false){
 rink.plan=plan;
 rink.galaLights=plan.format==='EX'&&galaLights;
 if(angle==='auto'){
  const sample=replayShot(plan);
  rink.updateView=g=>{
   [rink.yaw,rink.pitch,rink.magnification,rink.lift]=sample(g.now);
  };
 }else{
  rink.updateView=null;
  rink.yaw=angle==='current'?stage.yaw:angle==='default'?defaultAngle[0]:Number(angle);
  rink.pitch=angle==='current'?stage.pitch:defaultAngle[1];
  rink.magnification=1;rink.lift=0;
 }
}
export function film(plan,record,stage,sound){
 cancelFilm();
 const music=record?.music;
 const go=$('filmGo'),progress=$('filmProgress'),download=$('filmSave'),stop=$('filmCancel');
 const status=$('filmStatus'),settings=$('filmSettings'),job=new AbortController();
 let url;
 cancel=job;
 // Closing an export must not interrupt a download the browser just queued.
 job.signal.addEventListener('abort',()=>{
  go.onclick=null;
  if(!url)return;
  download.hidden=true;
  download.removeAttribute('href');
  download.removeAttribute('download');
  setTimeout(URL.revokeObjectURL,30000,url);
 },{once:true});
 const {signal}=job;
 const song=music?musicName(music):'';
 const title=record.name||song||t('Perfect Edge');
 const format=hasFormatPrefix(record)?'':record.format;
 $('filmInfo').textContent=[format,title,song!==title?song:'',clockTenths(plan.end)].filter(Boolean).join(' · ');
 // Each export starts with the monitor setting and can override it locally.
 $('filmLightsOption').hidden=plan.format!=='EX';
 $('filmLights').checked=stage?.galaLights!==false;
 $('filmMusic').parentElement.hidden=!music;
 $('filmMusic').checked=!!music&&sound?.level!==0;
 $('filmIce').checked=sound?.foley!==0;
 const supported=videoSupported(false);
 status.textContent=supported?'':t('This browser cannot export video.');
 go.disabled=!supported||!plan.end;
 function phase(state){
  const rendering=state==='rendering',complete=state==='complete';
  progress.hidden=stop.hidden=!rendering;
  settings.disabled=go.hidden=rendering||complete;
  download.hidden=!complete;
 }
 phase('ready');
 go.onclick=async()=>{
  if(signal.aborted||go.hidden||go.disabled)return;
  let rink,preparing=false;
  try{
   const withSong=music&&$('filmMusic').checked,withIce=$('filmIce').checked;
   const lights=$('filmLights').checked;
   sound.stop();
   phase('rendering');
   progress.value=0;status.textContent=t('Rendering Video')+'  0%';
   preparing=true;
   const audio=await sound.prepareExport(plan,withSong?music:'',signal,withIce);
   preparing=false;
   if(signal.aborted)return;
   const canvas=document.createElement('canvas');canvas.width=1280;canvas.height=720;
   rink=new Stage(canvas,{film:true,look:stage?.look});
   filmView(rink,plan,$('filmCamera').value,stage,lights);
   let game=plan.play();
   const render=seconds=>{
    const ticks=Math.round(seconds*60);
    if(ticks<game.now)game=plan.play();
    game.advance(ticks-game.now);rink.draw(game);
   };
   let shown=-1;
   const onProgress=value=>{
    const percent=Math.floor(value*100);
    if(signal.aborted||percent===shown)return;
    shown=percent;progress.value=value;status.textContent=t('Rendering Video')+'  '+percent+'%';
   };
   onProgress(0);
   const blob=await exportVideo({canvas,render,seconds:plan.end/60,audio,audioContext:sound.ctx,signal,onProgress,fps:30});
   if(signal.aborted)return;
   const ext=blob.type.includes('mp4')?'mp4':'webm';
   const name=(record.name||t('Perfect Edge')+' '+record.format).replace(/[\\/:*?"<>|]/g,' ').trim()+'.'+ext;
   const canDownload='download' in download;
   url=URL.createObjectURL(blob);
   download.href=url;
   if(canDownload)download.download=name;
   phase('complete');
   status.textContent=[t('Complete'),ext.toUpperCase(),(blob.size/1048576).toFixed(1)+' MB'].join(' · ');
   // A delayed click may be blocked without notification. Always retain the
   // same playable file for a user gesture, and only report render completion.
   if(canDownload){
    try{download.click()}catch{}
   }
  }catch(e){
   if(signal.aborted)return;
   console.error(e);
   phase('ready');
   status.textContent=t(preparing||e instanceof ExportAudioError?
    'Could not include audio. Check your sound settings and browser support.':
    'Could not export. Check the audio file and browser support.');
  }finally{rink?.dispose()}
 };
}
