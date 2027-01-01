import test from 'node:test';
import assert from 'node:assert/strict';
import {resolveObjectURL} from 'node:buffer';
import {installGlobal,documentFixture,StubElement} from '../support/browser.mjs';
import {Stage} from '../../client/stage.mjs';
import {defaultLook} from '../../client/appearance.mjs';
import {t as translate} from '../../client/i18n.mjs';
import {film,cancelFilm} from '../../client/film.mjs';
import {simulate,entry} from '../../client/plan.mjs';
import {exportVideo,videoSupported,ExportAudioError} from '../../client/export-video.mjs';

const canvas={width:1280,height:720};
const audio={numberOfChannels:2,sampleRate:24000,
 getChannelData:i=>new Float32Array(i?[-1,0,1]:[1,0,-1])};

// Simulate only the platform codecs. Exercise the actual encoder clock,
// audio packetization, indexed file muxing, progress and cancellation.
function install(t,globals){
 for(const [key,value] of Object.entries(globals))installGlobal(t,key,value);
}
function codecs(t,mp4=false){
 const frames=[],blocks=[],encoders=[];
 class Packet{
  constructor(frame,bytes,type){
   this.type=type;this.timestamp=frame.timestamp;this.duration=frame.duration;
   this.byteLength=bytes;
  }
  copyTo(target){target.fill(0x31)}
 }
 class Encoder{
  static async isConfigSupported({codec}){
   return {supported:mp4?codec.startsWith('avc1')||codec==='mp4a.40.2':codec==='vp8'||codec==='opus'};
  }
  constructor({output}){this.output=output;this.first=true;encoders.push(this)}
  configure(options){this.options=options;this.state='configured'}
  encode(frame,{keyFrame}={}){
   const video=!!this.options.width;
   // Force header corrections across the 1 MiB page boundary.
   const packet=new Packet(frame,video?105000:72,video&&!keyFrame?'delta':'key');
   (video?frames:blocks).push(frame);
   const description=new Uint8Array(video?[1,66,0,31,255,224,0]:[17,144]).buffer;
   this.output(packet,this.first&&mp4?{decoderConfig:{description}}:{});
   this.first=false;
  }
  flush(){return Promise.resolve()}
  close(){this.state='closed'}
 }
 class Frame{
  constructor(data,init){Object.assign(this,init||data)}
  close(){this.closed=true}
 }
 install(t,{AudioEncoder:Encoder,VideoEncoder:Encoder,EncodedVideoChunk:Packet,EncodedAudioChunk:Packet,
  AudioData:Frame,VideoFrame:Frame,MediaRecorder:undefined});
 return {frames,blocks,encoders};
}
for(const format of ['mp4','webm'])test(format+' export keeps the replay clock and includes both tracks',async t=>{
 const {frames,blocks,encoders}=codecs(t,format==='mp4');
 assert.equal(videoSupported(),true);
 const progress=[],calls=[];
 const blob=await exportVideo({canvas,audio,seconds:.5,onProgress:p=>progress.push(p),
  render:(time,index)=>calls.push([time,index])});
 assert.equal(blob.type,'video/'+format);
 assert.ok(blob.size>1<<20);
 const data=Buffer.from(await blob.arrayBuffer());
 for(const atom of format==='mp4'?['ftyp','moov','avc1','mp4a','mdat']:['webm','V_VP8','A_OPUS','OpusHead']){
  assert.ok(data.includes(atom),'missing '+atom);
 }
 if(format==='webm'){
  const offset=data.indexOf(Buffer.from([0x44,0x89,0x88]));
  assert.ok(offset>=0);
  assert.equal(data.readDoubleBE(offset+3),500);
 }
 assert.deepEqual(calls,Array.from({length:15},(_,i)=>[i/30,i]));
 assert.equal(frames.reduce((total,f)=>total+f.duration,0),500000);
 assert.equal(frames.at(-1).timestamp+frames.at(-1).duration,500000);
 assert.equal(blocks.length,format==='mp4'?24:25);
 const block=blocks[0];
 assert.equal(block.sampleRate,48000);
 assert.equal(block.numberOfChannels,2);
 const n=block.numberOfFrames;
 assert.deepEqual([...block.data.subarray(0,4)],[1,.5,0,-.5]);
 assert.deepEqual([...block.data.subarray(n,n+4)],[-1,-.5,0,.5]);
 assert.ok(blocks.at(-1).data.every(sample=>sample===0));
 for(const f of [...frames,...blocks])assert.equal(f.closed,true);
 assert.ok(encoders.every(x=>x.state==='closed'));
 assert.equal(progress[0],0);
 assert.equal(progress.at(-1),1);
});
test('one-tick silent replay and fractional final frame do not require an audio device',async t=>{
 const {frames,blocks}=codecs(t);
 const movie=await exportVideo({canvas,seconds:1/60,render(){}});
 assert.equal(frames.length,1);
 assert.equal(frames[0].duration,16667);
 assert.equal(blocks.length,0);
 assert.equal(Buffer.from(await movie.arrayBuffer()).includes('A_OPUS'),false);
});
test('cancelling an offline export closes both encoders and does not restart the simulation',async t=>{
 const {encoders,frames}=codecs(t);
 const abort=new AbortController();
 await assert.rejects(exportVideo({canvas,seconds:10,audio,signal:abort.signal,
  render:(time,index)=>{if(index===3)abort.abort()}}),{name:'AbortError'});
 assert.equal(frames.length,3);
 assert.equal(encoders.length,2);
 assert.ok(encoders.every(x=>x.state==='closed'));
});
test('unavailable codecs fail clearly while invalid inputs never render',async t=>{
 install(t,{VideoEncoder:undefined,MediaRecorder:undefined});
 assert.equal(videoSupported(),false);
 const render=()=>assert.fail('unexpected frame');
 await assert.rejects(exportVideo({canvas,seconds:30,render}),{name:'NotSupportedError'});
 await assert.rejects(exportVideo({canvas,seconds:0,render}),RangeError);
});

test('recorder fallback uses the private soundtrack bus and releases only its own tracks',async t=>{
 const tracks=[{kind:'video',stop(){this.stopped=true},requestFrame(){this.requested=true}}];
 const stream={addTrack:track=>tracks.push(track),getVideoTracks:()=>[tracks[0]],getTracks:()=>tracks};
 const out={stream:{getAudioTracks:()=>[{kind:'audio',stop(){this.stopped=true}}]}};
 const source={connect(bus){assert.equal(bus,out)},start(){this.started=true},stop(){this.stopped=true},disconnect(){}};
 const ctx={state:'running',get currentTime(){return performance.now()/1000},
  createBufferSource:()=>source,createMediaStreamDestination:()=>out};
 class Recorder{
  static isTypeSupported(type){return type.includes('webm')}
  constructor(input,{mimeType}){assert.equal(input,stream);this.mimeType=mimeType}
  start(){this.state='recording'}
  stop(){
   this.state='inactive';
   this.ondataavailable({data:new Blob(['webm\0A_OPUS'],{type:this.mimeType})});
   this.onstop();
  }
 }
 install(t,{VideoEncoder:undefined,MediaRecorder:Recorder});
 const result=await exportVideo({canvas:{...canvas,captureStream:()=>stream},seconds:.01,
  audio,audioContext:ctx,render(){}});
 assert.equal(result.type,'video/webm');
 assert.equal(source.buffer,audio);
 assert.ok(source.started&&source.stopped);
 assert.deepEqual(tracks.map(t=>t.kind),['video','audio']);
 assert.ok(tracks.every(t=>t.stopped));
});

function mp4Box(type,data){
 const head=Buffer.alloc(8);
 head.writeUInt32BE(data.length+8);head.write(type,4);
 return Buffer.concat([head,data]);
}
function mobileRecorder(t,{includeAudio=true,ended=false}={}){
 const video={kind:'video',stop(){this.stopped=true}};
 const sound={kind:'audio',readyState:ended?'ended':'live',stop(){this.stopped=true}};
 const tracks=[video];
 const stream={addTrack:track=>tracks.push(track),getVideoTracks:()=>[video],getTracks:()=>tracks};
 const destination={stream:{getAudioTracks:()=>[sound]}};
 const ctx={state:'running',get currentTime(){return performance.now()/1000},
  createMediaStreamDestination:()=>destination};
 const schedule=[];
 const graph={numberOfChannels:2,render:()=>assert.fail('recorder should not allocate offline PCM'),
  connect(c,d){
   assert.equal(c,ctx);assert.equal(d,destination);
   return {start(time){schedule.push(time)},through(tick){schedule.push(tick)},
    stop(){schedule.push('stop')},disconnect(){schedule.push('disconnect')}};
  }};
 let selected;
 class Recorder{
  static isTypeSupported(type){return type.startsWith('video/mp4')}
  constructor(input,{mimeType}){assert.equal(input,stream);selected=mimeType}
  start(){this.state='recording'}
  stop(){
   this.state='inactive';
   // Audio-looking data inside mdat cannot substitute for the media handler.
   const bytes=[mp4Box('ftyp',Buffer.from('isom')),mp4Box('mdat',Buffer.from('hdlr00000000soun')),
    mp4Box('moov',mp4Box('trak',mp4Box('mdia',mp4Box('hdlr',Buffer.from('00000000'+(includeAudio?'soun':'vide'))))))];
   this.ondataavailable({data:new Blob(bytes,{type:'video/mp4'})});
   this.onstop();
  }
 }
 install(t,{VideoEncoder:undefined,MediaRecorder:Recorder});
 const run=()=>exportVideo({canvas:{...canvas,captureStream:()=>stream},seconds:.035,
  audio:graph,audioContext:ctx,render(){}});
 return {run,video,sound,schedule,get selected(){return selected}};
}
test('a real-time MP4 uses a dedicated audio graph and an explicit AAC codec without offline PCM',async t=>{
 const m=mobileRecorder(t);
 assert.equal((await m.run()).type,'video/mp4');
 assert.match(m.selected,/mp4a\.40\.2/);
 assert.ok(m.schedule[0]>=0&&m.schedule[1]>=15);
 assert.deepEqual(m.schedule.slice(-2),['stop','disconnect']);
 assert.ok(m.sound.stopped&&m.video.stopped);
});
for(const [name,options] of [
 ['a video-only MP4 cannot be offered as an audio export',{includeAudio:false}],
 ['an ended soundtrack track fails before recording and closes both tracks',{ended:true}]
]){
 test(name,async t=>{
  const m=mobileRecorder(t,options);
  await assert.rejects(m.run(),ExportAudioError);
  assert.ok(m.sound.stopped,'sound track leaked');
  assert.ok(m.video.stopped,'video track leaked');
 });
}
test('a WebCodecs export with audio uses the offline PCM route exactly once',async t=>{
 const {blocks}=codecs(t,true);
 let count=0;
 const prepared={numberOfChannels:2,render(){count++;return audio},connect(){assert.fail('No real-time graph')}};
 const file=await exportVideo({canvas,seconds:.1,audio:prepared,render(){}});
 assert.equal(file.type,'video/mp4');assert.ok(blocks.length>0);assert.equal(count,1);
});

test('film checkboxes reflect zero-level sources and ignore the live monitor mute',t=>{
 const get=documentFixture(t);
 get('filmMusic').parentElement={};
 t.after(cancelFilm);
 const show=(music,level,foley)=>film({end:180},{format:'SP',music},null,{level,foley,muted:true});
 show('SP01',0,.7);
 assert.equal(get('filmMusic').checked,false);
 assert.equal(get('filmIce').checked,true);
 show('SP01',.8,0);
 assert.equal(get('filmMusic').checked,true);
 assert.equal(get('filmIce').checked,false);
 show('',.8,.7);
 assert.equal(get('filmMusic').parentElement.hidden,true);
 assert.equal(get('filmMusic').checked,false);
 cancelFilm();assert.equal(get('filmGo').onclick,null);
});

for(const angle of ['auto','current'])test('EX export can override preview lighting · '+angle,async t=>{
 codecs(t,true);
 const get=documentFixture(t,class extends StubElement{getContext(){return null}});
 const timeout=setTimeout;
 installGlobal(t,'setTimeout',(fn,ms,...args)=>ms===30000?fn(...args):timeout(fn,ms,...args));
 const frames=[],monitor=angle==='auto',stage={yaw:17,pitch:22,galaLights:monitor};
 t.mock.method(Stage.prototype,'draw',function(){frames.push(this.galaLights)});
 get('filmMusic').parentElement={};
 get('filmCamera').value=angle;
 const plan=simulate([entry('gap',.1)],{format:'EX'});
 plan.end=2;
 const show=()=>film(plan,{format:'EX'},stage,{stop(){},prepareExport:async()=>null});
 t.after(cancelFilm);
 show();
 assert.equal(get('filmLightsOption').hidden,false);
 assert.equal(get('filmLights').checked,monitor);
 get('filmLights').checked=!monitor;
 await get('filmGo').onclick();
 assert.deepEqual(frames,[!monitor]);
 assert.equal(stage.galaLights,monitor);
 show();
 assert.equal(get('filmLights').checked,monitor);
 for(const format of ['SP','FS']){
  film({format,end:2},{format},stage,{});
  assert.equal(get('filmLightsOption').hidden,true);
 }
});

function exportDialog(t,prepareExport=async()=>null){
 codecs(t,true);
 const get=documentFixture(t,class extends StubElement{getContext(){return null}});
 const look={...defaultLook,hair:'pony',top:'skating',bottom:'skirt'};
 t.mock.method(Stage.prototype,'draw',function(){assert.deepEqual(this.look,look)});
 get('filmMusic').parentElement={};
 get('filmCamera').value='default';
 const plan={end:2,play:()=>({now:0,advance(){}})};
 film(plan,{format:'SP',name:'Ice/Rink'},{look},{stop(){},prepareExport});
 t.after(cancelFilm);
 return get;
}

for(const mode of ['download','blocked','manual'])test('finished video keeps a direct link · '+mode,async t=>{
 const get=exportDialog(t),link=get('filmSave'),go=get('filmGo');
 const later=[],timeout=setTimeout;
 installGlobal(t,'setTimeout',(fn,ms,...args)=>ms===30000?later.push(()=>fn(...args)):timeout(fn,ms,...args));
 if(mode!=='manual')link.download='';
 let clicks=0;
 link.click=()=>{clicks++;if(mode==='blocked')throw Error('Requires user gesture')};
 assert.equal(get('filmCancel').hidden,true);
 const job=go.onclick();
 assert.equal(get('filmCancel').hidden,false);
 assert.equal(get('filmSettings').disabled,true);
 assert.equal(get('filmProgress').hidden,false);
 await go.onclick();
 await job;
 assert.equal(get('filmCancel').hidden,true);
 assert.equal(get('filmProgress').hidden,true);
 assert.equal(go.hidden,true);
 assert.equal(link.hidden,false);
 assert.equal(clicks,mode==='manual'?0:1);
 assert.equal(link.download,mode==='manual'?undefined:'Ice Rink.mp4');
 const url=link.href,blob=resolveObjectURL(url);
 assert.equal(blob.type,'video/mp4');
 const status=translate('Complete')+' · MP4 · '+(blob.size/1048576).toFixed(1)+' MB';
 assert.equal(get('filmStatus').textContent,status);
 cancelFilm();
 assert.ok(link.hidden&&!link.href);
 assert.ok(resolveObjectURL(url));
 later.forEach(fn=>fn());
 assert.equal(resolveObjectURL(url),undefined);
});

test('audio setup failure permits retry, and cancelling a retry cannot start a download',async t=>{
 let attempts=0;
 const get=exportDialog(t,async()=>{if(!attempts++)throw Error('audio unavailable')});
 t.mock.method(console,'error',()=>{});
 const go=get('filmGo'),link=get('filmSave');
 link.download='';
 link.click=()=>assert.fail('cancelled export requested a download');
 await go.onclick();
 assert.ok(!go.hidden&&!get('filmSettings').disabled);
 assert.ok(link.hidden&&get('filmCancel').hidden&&!link.href);
 assert.equal(get('filmStatus').textContent,translate('Could not include audio. Check your sound settings and browser support.'));
 const retry=go.onclick();
 cancelFilm();
 await retry;
 assert.equal(attempts,2);
 assert.ok(link.hidden&&!link.href);
});
