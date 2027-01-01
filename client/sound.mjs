import {resource} from './site.mjs';
import {projectSlug} from './project.mjs';
import {audio as settings} from './generated/interface.mjs';
import {trackOf,trackGain,wizard} from './catalog.mjs';
import {pressure} from './contact.mjs';

const loops=['carve','glide','spin','twizzle','air'];
const strikes=['land','pick','lift','spin','stop','turn','stroke'];
const sources=[...loops.map(k=>'loop-'+k),...strikes.map(k=>'hit-'+k),'arena-air'];
const memory=new Map();
let store;
function database(){
 return store??=new Promise((resolve,reject)=>{
  const req=indexedDB.open(projectSlug+'-tracks',1);
  req.onupgradeneeded=()=>req.result.createObjectStore('recordings',{keyPath:'id'});
  req.onerror=()=>reject(req.error);
  req.onblocked=()=>reject(new DOMException('Storage blocked','InvalidStateError'));
  req.onsuccess=()=>resolve(req.result);
 });
}
async function tx(mode,op){
 const db=await database();
 return new Promise((resolve,reject)=>{
  const t=db.transaction('recordings',mode),q=op(t.objectStore('recordings'));
  t.oncomplete=()=>resolve(q.result);
  t.onabort=t.onerror=()=>reject(t.error||q.error);
 });
}
export async function personalTracks(){
 const all=await tx('readonly',s=>s.getAll()).catch(()=>[]);
 const result=new Map(all.map(r=>[r.id,r]));
 for(const [id,r] of memory)result.set(id,r);
 return Array.from(result.values(),({id,name,duration})=>({id,name,duration}));
}
function playBuffer(ctx,buffer,bus,time,level=1,loop=false,offset=0,rate=1){
 const src=ctx.createBufferSource(),gain=ctx.createGain();
 src.buffer=buffer;src.loop=loop;src.playbackRate.value=rate;gain.gain.value=level;
 src.connect(gain).connect(bus);
 src.start(time,offset);
 return {src,gain:gain.gain};
}
// Per-source balance for the supplied 48 kHz stereo Foley set. The music
// measures about -18.4 LUFS. Turns and contacts should read over the bed.
const {bed,accent}=settings;
// Use the same articulation after a replay seek and during a video export.
// Alternate feet differ slightly in contact area and pressure. Spin accents
// stay in phase with revolutions, but change texture as the skater tightens.
export function articulation(g,e){
 const spin=e.type==='spin',stroke=e.type==='stroke';
 if(!spin&&!stroke)return {rate:1,gain:1,offset:0,pan:0};
 const left=e.side==='L'?-1:1;
 const phase=spin?Math.round(Math.abs(g.spin?.turns||0))+(g.spin?.start||0):e.at;
 const u=.5+.5*Math.sin(phase*1.437+left),v=.5+.5*Math.cos(phase*.7183);
 if(spin)return {rate:1.16+.27*u+.05*((g.spin?.rpm||3)-3),gain:.6+.38*v,offset:.002*u,pan:.05*left,
  type:'bandpass',frequency:1850+950*u};
 return {rate:.82+.25*u+.048*left+.06*g.speed/100,gain:.62+.45*v,offset:.009*v,pan:left*.13,
  type:'lowpass',frequency:2800+4900*u};
}
function filter(ctx,bus,type,freq){
 if(!ctx.createBiquadFilter)return bus;
 const f=ctx.createBiquadFilter();f.type=type;f.frequency.value=freq;f.Q.value=.6;f.connect(bus);return f;
}
function effects(ctx,bank,bus,time,offset,rate){
 const layers={},tails=new Set();
 let previous;
 for(const k of [...loops,'room']){
  const buf=bank[k==='room'?'arena-air':'loop-'+k];
  if(!buf)continue;
  const dest=k==='spin'?filter(ctx,bus,'highpass',1320):bus;
  layers[k]=playBuffer(ctx,buf,dest,time,k==='room'?bed.room:0,true,offset%buf.duration,k==='room'?1:rate);
 }
 function sample(g,from,at,live){
  const p=pressure(g,from,previous),turn=g.spin||g.twizzle;
  previous={turn,turns:Math.abs(turn?.turns??0),speed:g.speed,hop:g.spin?.hop};
  for(const [id,value] of Object.entries(p.loops)){
   const layer=layers[id];if(!layer)continue;
   let gain=value*bed[id];
   if(id==='glide'||id==='carve'){
    const flow=Math.sin(g.distance*.049+1.1*(g.foot==='R'));
    gain*=.9+.1*flow;
    const pitch=.78+.26*g.speed/100+.039*flow;
    if(!layer.hz||Math.abs(pitch-layer.hz)>.023){
     layer.src.playbackRate.setTargetAtTime(rate*pitch,at,.065/rate);layer.hz=pitch;
    }
   }
   if(id==='spin'&&value)gain*=.86+.14*Math.cos(2*Math.PI*((turn?.turns||0)-.18));
   // Schedule from this tick only. A ramp from the previous non-zero
   // change could otherwise expose the next spin throughout a long glide.
   if(layer.last==null||Math.abs(layer.last-gain)>.008||gain===0&&layer.last!==0){
    layer.gain.setTargetAtTime(gain,at,(gain===0?.006:.014)/rate);
    layer.last=gain;
   }
   if(id==='spin'&&value&&(!layer.hz||Math.abs(p.spin-layer.hz)>.08)){
    layer.src.playbackRate.setTargetAtTime(rate*Math.max(.6,p.spin/3),at,.015/rate);layer.hz=p.spin;
   }
  }
  for(const e of p.events){
   const buffer=bank['hit-'+e.type];if(!buffer)continue;
   const hit=articulation(g,e);
   let output=bus;
   if(hit.pan&&ctx.createStereoPanner){
    const p=ctx.createStereoPanner();p.pan.value=hit.pan;p.connect(output);output=p;
   }
   if(hit.type)output=filter(ctx,output,hit.type,hit.frequency);
   const {src}=playBuffer(ctx,buffer,output,live?at:time+e.at/60,e.level*accent[e.type]*hit.gain,false,hit.offset,rate*hit.rate);
   if(live){tails.add(src);src.onended=()=>tails.delete(src)}
  }
 }
 return {sample,stop(when){
  for(const {src} of Object.values(layers))src.stop(when);
  for(const src of tails)src.stop(when);
 }};
}

// Unity through the ordinary range, then a soft knee for coincident
// transients or particularly loud personal recordings. No look-ahead lag.
const knee=Float32Array.from({length:4097},(_,i)=>{
 const x=i/2048-1;
 return Math.abs(x)<=.82?x:Math.sign(x)*(.82+.17*Math.tanh((Math.abs(x)-.82)/.17));
});
function mixer(ctx,destination=ctx.destination){
 const master=ctx.createGain(),musicBus=ctx.createGain(),iceBus=ctx.createGain();
 const out=ctx.createWaveShaper();out.curve=knee;
 musicBus.connect(master);iceBus.connect(master);master.connect(out);out.connect(destination);
 return {master,musicBus,iceBus,out};
}
const musicLevels=new WeakMap();
function score(ctx,buffer,bus,now,offset,rate,limit=Infinity){
 if(!buffer)return null;
 const until=Math.min(buffer.duration,limit);
 if(offset>=until)return null;
 const level=musicLevels.get(buffer)??1;
 const sound=playBuffer(ctx,buffer,bus,now,level,false,offset,rate);
 // Leave room for a late landing and the bow without extending the song.
 const end=now+(until-offset)/rate;
 if(until<buffer.duration)sound.src.stop(end);
 sound.gain.setValueAtTime(level,Math.max(now,end-.016));
 sound.gain.linearRampToValueAtTime(0,end);
 return sound;
}

function cancelled(signal){
 if(signal?.aborted)throw signal.reason||new DOMException('Cancelled','AbortError');
}
// Decoding and offline rendering have no native AbortSignal. Stop waiting
// immediately without cancelling a shared load needed by another playback.
async function waiting(task,signal){
 if(!signal)return task;
 let abort;
 try{
  return await Promise.race([task,new Promise((_,reject)=>{
   abort=()=>reject(signal.reason||new DOMException('Cancelled','AbortError'));
   signal.addEventListener('abort',abort,{once:true});
   if(signal.aborted)abort();
  })]);
 }finally{signal.removeEventListener('abort',abort)}
}

// The recorder streams this same graph straight into its private audio
// track. Only WebCodecs needs a full offline PCM copy (88 MiB for a FS).
// Both branches schedule all effects on the replay clock, independently
// of display refresh or skipped video frames.
function exportMix(plan,song,bank,musicLevel,iceLevel,signal){
 const seconds=plan.end/60;
 function connect(ctx,destination){
  const {master,musicBus,iceBus,out}=mixer(ctx,destination);
  musicBus.gain.value=musicLevel;iceBus.gain.value=iceLevel;
  const game=bank?plan.play():null;
  let first=0,next=0,music,effect;
  return {
   start(at){
    first=at;
    master.gain.setValueAtTime(0,at);
    master.gain.linearRampToValueAtTime(1,at+Math.min(seconds*.25,.008));
    master.gain.linearRampToValueAtTime(1,at+Math.max(seconds*.5,seconds-.018));
    master.gain.linearRampToValueAtTime(0,at+seconds);
    music=score(ctx,song,musicBus,at,0,1,(plan.musicEnd??plan.end)/60);
    if(game)effect=effects(ctx,bank,iceBus,at,0,1);
   },
   through(tick){
    if(!game)return;
    const end=Math.min(tick,plan.end);
    for(;next<end;next++){
     if(next)game.advance(1);
     effect.sample(game,next-1,first+next/60,false);
    }
   },
   stop(){music?.src.stop();effect?.stop(ctx.currentTime)},
   disconnect(){master.disconnect();out.disconnect()}
  };
 }
 async function render(){
  cancelled(signal);
  const Offline=globalThis.OfflineAudioContext||globalThis.webkitOfflineAudioContext;
  if(!Offline)throw new DOMException('Audio mixing unavailable','NotSupportedError');
  const ctx=new Offline(2,Math.max(1,Math.round(seconds*48000)),48000);
  const mix=connect(ctx);
  mix.start(0);
  if(bank)for(let next=0;next<plan.end;next+=600){
   mix.through(next+600);
   if(next+600<plan.end)await new Promise(r=>setTimeout(r,0));
   cancelled(signal);
  }
  return waiting(ctx.startRendering(),signal);
 }
 return {numberOfChannels:2,connect,render};
}

const defaults={level:settings.music/10,foley:settings.rink/10};
export class Soundtrack{
 constructor(){this.ctx=null;this.bank={};this.cache=null;this.level=defaults.level;this.foley=defaults.foley;this.muted=false}
 unlock(){
  try{
   if(!this.ctx||this.ctx.state==='closed'){
    const Audio=globalThis.AudioContext||globalThis.webkitAudioContext;
    if(!Audio)return null;
    try{this.ctx=new Audio({sampleRate:48000})}catch{this.ctx=new Audio()}
   }
   if(this.ctx.state!=='running')this.ctx.resume().catch(()=>{});
  }catch{return null}
  return this.ctx;
 }
 loadBank(){
  if(this.loading)return this.loading;
  // Decode the rink sounds before first paint without activating the speakers.
  // A browser without an offline context can still load them on first input.
  let ctx=this.ctx;
  if(!ctx){
   const Offline=globalThis.OfflineAudioContext||globalThis.webkitOfflineAudioContext;
   if(!Offline)return Promise.resolve();
   try{ctx=new Offline(1,1,48000)}catch{return Promise.resolve()}
  }
  // Install the full set in one transaction. Thirteen successive updates
  // must not restart either a live song or the replay clock.
  return this.loading=Promise.all(sources.map(async id=>{
   try{
    const res=await fetch(resource('audio/'+id+(id==='arena-air'?'.mp3':'.flac')));
    if(!res.ok)throw Error(id);
    return [id,await ctx.decodeAudioData(await res.arrayBuffer())];
   }catch{console.warn('No rink audio:',id)}
  })).then(rows=>{this.bank=Object.fromEntries(rows.filter(Boolean))});
 }
 async import(file){
  const ctx=this.unlock();
  if(!ctx||!file.size)throw Error('unreadable');
  const data=await ctx.decodeAudioData(await file.arrayBuffer());
  const id='local:'+crypto.randomUUID(),r={id,name:file.name.replace(/\.[a-z0-9]{1,8}$/i,'').slice(0,84)||file.name,duration:data.duration,file};
  let persisted=true;
  try{await tx('readwrite',s=>s.put(r))}catch{persisted=false;memory.set(id,r)}
  this.cache={id,task:Promise.resolve(data)};
  return {id,name:r.name,duration:r.duration,persisted};
 }
 async get(id){
  if(!id)return null;
  if(this.cache?.id===id)return this.cache.task;
  const ctx=this.unlock();if(!ctx)throw Error('audio');
  const task=(async()=>{
   const song=id===wizard.id?wizard:trackOf(id);
   // An updated performance can keep the same catalog slot.
   const data=song?await fetch(resource(song.file)+'?v='+song.sha256.slice(0,12)):(memory.get(id)||await tx('readonly',s=>s.get(id)))?.file;
   if(!data||data.ok===false)throw Error('missing');
   const audio=await ctx.decodeAudioData(await data.arrayBuffer());
   musicLevels.set(audio,trackGain(id));
   return audio;
  })();
  this.cache={id,task};
  try{return await task}catch(e){if(this.cache?.task===task)this.cache=null;throw e}
 }
 stop(){
  const live=this.live;if(!live)return;
  this.live=null;
  const ctx=live.master.context;
  const now=ctx.currentTime,end=now+.04;
  live.master.gain.setTargetAtTime(0,now,.006);
  live.music?.src.stop(end);live.ice.stop(end);
  // Disconnect after the fade so seek, pause and restart remain click-free.
  const release=()=>{live.master.disconnect();live.out.disconnect()};
  if(ctx.state==='running')setTimeout(release,70);else release();
 }
 volume(){
  const live=this.live;if(!live)return;
  const now=live.master.context.currentTime;
  live.master.gain.setTargetAtTime(this.muted?0:1,now,.006);
  live.musicBus.gain.setTargetAtTime(this.level,now,.012);
  live.iceBus.gain.setTargetAtTime(this.foley,now,.012);
 }
 sync(g,buffer,rate,run){
  const ctx=this.ctx;
  if(!ctx||ctx.state!=='running'||!run||!(rate>0)||globalThis.document?.hidden){this.stop();return}
  if(!this.loading&&!Object.keys(this.bank).length)this.loadBank();
  const now=ctx.currentTime,at=g.now/60;
  let live=this.live;
  if(live&&(live.game!==g||live.buffer!==buffer||rate!==live.rate||g.now<live.prev||
    Math.abs(live.at+(now-live.time)*rate-at)>Math.max(.05,.036*rate))){
   this.stop();live=null;
  }
  if(!live){
   const buses=mixer(ctx);
   buses.master.gain.value=0;
   buses.musicBus.gain.value=this.level;buses.iceBus.gain.value=this.foley;
   const music=score(ctx,buffer,buses.musicBus,now,at,rate,g.mode==='match'?g.limit/60:Infinity);
   this.live=live={game:g,time:now,at,rate,buffer,...buses,music,prev:g.now-1};
   this.volume();
  }
  if(live.bank!==this.bank){
   live.ice?.stop(now);
   live.ice=effects(ctx,this.bank,live.iceBus,now,at,rate);
   live.bank=this.bank;
  }
  if(live.prev<g.now)live.ice.sample(g,Math.max(g.now-12,live.prev),now,true);
  live.prev=g.now;
 }
 async prepareExport(plan,track,signal,withIce=true){
  cancelled(signal);
  if(!plan.end||!track&&!withIce)return null;
  if(!this.unlock())throw new DOMException('Audio device unavailable','NotSupportedError');
  const [song]=await waiting(Promise.all([this.get(track),withIce?this.loadBank():null]),signal);
  cancelled(signal);
  if(track&&(!song?.duration||plan.musicEnd===0))throw Error('Missing music');
  if(withIce&&!Object.keys(this.bank).length)throw Error('Missing rink audio');
  // The checkboxes control inclusion. If a zero-level source was explicitly
  // rechecked, use its default level for this file, leaving playback untouched.
  return exportMix(plan,song,withIce?this.bank:null,this.level||defaults.level||1,this.foley||defaults.foley||1,signal);
 }
 async mix(plan,track,signal,withIce=true){
  cancelled(signal);
  if(!track&&(!withIce||!this.unlock()))return null;
  const audio=await this.prepareExport(plan,track,signal,withIce);
  return audio?audio.render():null;
 }
}
