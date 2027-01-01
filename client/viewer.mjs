import {camera} from './generated/interface.mjs';
import {defaultAngle,magnify,elevate} from './orbit.mjs';
import {liveShot,replayShot} from './shot.mjs';
import {stamp} from './replay.mjs';
import {TICKS} from './time.mjs';
import {t} from './i18n.mjs';
const $=id=>document.getElementById(id);
const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
const wrap=x=>((x+180)%360+360)%360-180;
export function orbit(stage,invalidate,initial=defaultAngle,onMatchTap=()=>{},saveLights=()=>{}){
 const panel=$('cameraPanel'),canvas=stage.canvas,auto=$('autoView'),lights=$('galaLights');
 const yawInput=$('yaw'),pitchInput=$('pitch'),zoomInput=$('magnification');
 pitchInput.min=camera.minPitch;
 pitchInput.max=camera.maxPitch;
 zoomInput.max=camera.maxZoom;
 let locked=false,title=false,fixed=false,tap=null;
 let live=liveShot(),rail=null,catchUp=false,last=-1;
 // Keep the full precision on stage, but paint controls only at the precision
 // of their sliders. The automatic camera can move less than a degree a frame.
 function control(input,output,suffix){
  let shown;
  return value=>{
   if(value===shown)return;
   shown=value;
   input.value=value;output.textContent=value+suffix;
  };
 }
 const showYaw=control(yawInput,$('yawOut'),'°');
 const showPitch=control(pitchInput,$('pitchOut'),'°');
 const showZoom=control(zoomInput,$('magnificationOut'),'×');
 function sync(){
  showYaw(Math.round(stage.yaw));
  showPitch(Math.round(stage.pitch));
  showZoom(stage.magnification.toFixed(2));
 }
 function set(yaw,mag,pitch=stage.pitch){
  if(locked||title)return;
  auto.checked=false;catchUp=false;
  stage.yaw=yaw===180?180:wrap(yaw);
  stage.pitch=elevate(pitch);stage.magnification=magnify(mag);
  sync();invalidate();
 }
 const reset=()=>{if(locked||title)return;stage.lift=0;set(initial[0],1,initial[1])};reset();
 const start=(layout,plan=null)=>{
  locked=title=fixed=false;tap=null;points.clear();panel.hidden=true;
  reset();stage.plan=plan;
  $('galaLightsOption').hidden=plan?.format!=='EX';
  lights.checked=stage.galaLights!==false;
  fixed=layout==='badge';locked=fixed||layout==='match';title=layout==='home';
  live=liveShot();rail=null;last=-1;
  auto.checked=layout==='match'||layout==='plan'&&
   !globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
 };
 stage.updateView=g=>{
  if(fixed)return;
  const now=g.now+(g.ceremony||0);
  if(title){
   const t=now/TICKS;
   stage.yaw=122+3.6*Math.sin(t*.39)+1.1*Math.sin(t*.21);
   stage.pitch=15+.9*(1-Math.cos(t*.34));
   stage.magnification=1+.013*(1-Math.cos(t*.44));
   return;
  }
  if(!locked&&!auto.checked){last=now;return}
  if(stage.plan&&!rail)rail=replayShot(stage.plan);
  const next=rail?rail(g.now):live(g);
  const elapsed=now-last;
  if(catchUp&&last>=0&&elapsed>=0&&elapsed<=20){
   // Rejoining after a manual orbit follows the shortest route. A seek,
   // on the other hand, uses the destination shot immediately.
   const old=[stage.yaw,stage.pitch,stage.magnification,stage.lift];
   const rates=[21,12,.15,.065];
   catchUp=false;
   for(let i=0;i<old.length;i++){
    const delta=i===0?wrap(next[i]-old[i]):next[i]-old[i];
    const step=rates[i]*elapsed/TICKS;
    if(Math.abs(delta)>step){catchUp=true;next[i]=old[i]+clamp(delta,-step,step)}
   }
  }else catchUp=false;
  last=now;stage.yaw=wrap(next[0]);stage.pitch=elevate(next[1]);stage.magnification=magnify(next[2]);
  stage.lift=next[3];
  if(!panel.hidden)sync();
 };
 auto.onchange=()=>{if(locked){auto.checked=!fixed;return}catchUp=auto.checked;invalidate()};
 lights.onchange=()=>{
  if(stage.plan?.format!=='EX')return;
  stage.galaLights=lights.checked;
  saveLights(lights.checked);
  invalidate();
 };
 const toggleZoom=()=>set(stage.yaw,stage.magnification>1?1:1.35);
 yawInput.oninput=()=>set(+yawInput.value,stage.magnification);
 pitchInput.oninput=()=>set(stage.yaw,stage.magnification,+pitchInput.value);
 zoomInput.oninput=()=>set(stage.yaw,+zoomInput.value);
 $('camReset').onclick=reset;
 for(const button of panel.querySelectorAll('[data-angle]'))button.onclick=()=>{
  set(parseFloat(button.dataset.angle),stage.magnification);
 };
 const points=new Map();
 const span=()=>{const [a,b]=points.values();return b?Math.hypot(a.x-b.x,a.y-b.y):0};
 // Competition hides the entire toolbar. Touch-only players can still
 // reach the pause menu without affecting the locked camera. Use click so
 // the finger that opened the menu cannot activate an action in it.
 canvas.onpointerdown=e=>{
  tap=null;
  if(locked&&!fixed&&e.isPrimary&&e.button===0&&['touch','pen'].includes(e.pointerType))
   tap={id:e.pointerId,x:e.clientX,y:e.clientY};
  if(locked||title||e.button!==0)return;
  canvas.setPointerCapture(e.pointerId);points.set(e.pointerId,{x:e.clientX,y:e.clientY});
 };
 canvas.onpointermove=e=>{
  if(tap&&Math.hypot(tap.x-e.clientX,tap.y-e.clientY)>10)tap=null;
  const prev=points.get(e.pointerId);if(!prev)return;
  const before=span();points.set(e.pointerId,{x:e.clientX,y:e.clientY});
  if(points.size>1){
   if(before>2)set(stage.yaw,stage.magnification*span()/before);
  }else if(e.clientX!==prev.x||e.clientY!==prev.y){
   set(stage.yaw-(e.clientX-prev.x)*camera.dragYaw,stage.magnification,stage.pitch+(e.clientY-prev.y)*camera.dragPitch);
  }
 };
 canvas.onpointerup=canvas.onlostpointercapture=e=>points.delete(e.pointerId);
 canvas.onpointercancel=e=>{tap=null;points.delete(e.pointerId)};
 canvas.onclick=e=>{
  const start=tap;tap=null;
  if(start&&e.detail&&(e.pointerId==null||e.pointerId===start.id)&&
    Math.hypot(start.x-e.clientX,start.y-e.clientY)<=10)onMatchTap();
 };
 canvas.ondblclick=reset;
 canvas.addEventListener('wheel',e=>{
  if(locked||title||e.ctrlKey||e.metaKey)return;
  e.preventDefault();set(stage.yaw,stage.magnification*Math.exp(-e.deltaY*.0013));
 },{passive:false});
 return {reset,toggleZoom,start,sync};
}
export function transport({scrub,seek,toggle,jump}){
 const bar=$('transport'),range=$('scrub'),dots=$('pins');
 const prev=$('prevTick'),next=$('nextTick'),play=$('timelinePlay');
 const current=$('timeNow'),duration=$('duration');
 let lastRows=null,lastEnd=-1,lastPause=null,lastAt=-1;
 prev.onclick=()=>jump(-1);
 next.onclick=()=>jump(1);
 play.onclick=toggle;
 // Keep the original state even if a drag crosses the last frame and
 // returns. Only the pointer that acquired the slider may release it.
 let drag;
 range.onpointerdown=e=>{
  if(bar.hidden||e.button!==0||drag)return;
  range.setPointerCapture(e.pointerId);
  drag={id:e.pointerId,resume:scrub(true)};
 };
 function release(e){
  if(!drag||(e&&drag.id!==e.pointerId))return;
  drag=null;scrub(false);
 }
 range.onpointerup=range.onpointercancel=range.onlostpointercapture=release;
 range.oninput=()=>{if(!bar.hidden)seek(Number(range.value),drag?.resume)};
 range.onkeydown=e=>{
  const d=({ArrowLeft:-1,ArrowRight:1,ArrowDown:-1,ArrowUp:1})[e.key];
  if(d){e.preventDefault();jump(d*(e.shiftKey?TICKS:1))}
 };
 function configure(active){
  release();bar.hidden=!active;
  lastRows=null;lastPause=null;lastAt=-1;
 }
 function update(now,end,rows,paused){
  // Scrubbing to a fractional final tick must reach the slider's last
  // position and disable Next, just like an integral program duration.
  const limit=Math.ceil(end),at=now>=end-1e-5?limit:Math.floor(now+1e-7);
  if(lastRows!==rows||lastEnd!==end){
   lastRows=rows;lastEnd=end;lastAt=-1;
   range.max=limit;
   duration.textContent=stamp(limit);
   dots.replaceChildren(...rows.map(r=>{
    const dot=document.createElement('i');
    if(r.issue)dot.className='fault';
    dot.style.left=100*r.start/Math.max(1,end)+'%';
    return dot;
   }));
  }
  if(at!==lastAt){
   lastAt=at;
   range.value=at;
   range.style.setProperty('--elapsed',100*at/Math.max(1,limit)+'%');
   const time=stamp(at);
   current.textContent=time;
   range.setAttribute('aria-valuetext',time);
   if(prev.disabled!==(at===0))prev.disabled=at===0;
   if(next.disabled!==(at>=limit))next.disabled=at>=limit;
  }
  if(lastPause!==paused){
   lastPause=paused;
   play.setAttribute('aria-label',t(paused?'Resume':'Pause Playback'));
   play.querySelector('use').setAttribute('href',paused?'#play':'#pause');
  }
 }
 return {configure,update,release};
}


// The compact list suspends playback for reading. Closing it or choosing
// a row restores the previous play state, including an intentional pause.
export function orderPanel(toggle,list,{playing,pause,seek}){
 let resume=false;
 const expanded=()=>toggle.getAttribute('aria-expanded')==='true';
 function reset(){
  if(expanded())toggle.setAttribute('aria-expanded','false');
  resume=false;
 }
 function close(){
  const play=resume;
  reset();
  if(play)pause(false);
 }
 if(globalThis.ResizeObserver)new ResizeObserver(()=>{
  if(expanded()&&!toggle.getClientRects().length)close();
 }).observe(toggle);
 toggle.onclick=()=>{
  if(expanded()){close();return}
  resume=playing();
  pause(true);
  toggle.setAttribute('aria-expanded','true');
 };
 list.onclick=e=>{
  const row=e.target.closest('button[data-seek]');
  if(!row)return;
  if(expanded())close();
  seek(+row.dataset.seek);
 };
 return {reset,close,get expanded(){return expanded()}};
}
