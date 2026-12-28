// Render the replay against its own clock, independent of playback speed,
// display refresh and encoder throughput. Audio is the same mix on that clock.
// Only a few uncompressed frames and a single audio packet are in flight.
const RATE=48000, PAGE=1<<20;
export class ExportAudioError extends Error{}
const micros=t=>Math.round(t*1e6);
const yieldUI=()=>new Promise(resolve=>setTimeout(resolve,0));
function check(signal){
 if(signal?.aborted)throw new DOMException('Export cancelled','AbortError');
}
function offline(sound){
 return !!(globalThis.VideoEncoder?.isConfigSupported&&globalThis.VideoFrame&&
  (!sound||globalThis.AudioEncoder?.isConfigSupported&&globalThis.AudioData));
}
function realTime(canvas){
 return !!(globalThis.MediaRecorder&&(canvas||globalThis.HTMLCanvasElement?.prototype)?.captureStream);
}
export function videoSupported(sound=true){return offline(sound)||realTime()}

// Both muxers patch the header and seek indexes at the end. Store completed
// pages as immutable blobs so finalization needs no full-size buffer copy.
function pageStore(){
 const pages=[];
 function onData(bytes,position){
  const index=Math.floor(position/PAGE),offset=position%PAGE;
  const old=pages[index]||new Blob();
  const before=old.slice(0,offset);
  pages[index]=new Blob([before,new Uint8Array(offset-before.size),bytes,old.slice(offset+bytes.length)]);
 }
 return {onData,finish:type=>new Blob(pages,{type})};
}

// webm-muxer writes the timestamp of the last packet. Set the Segment
// Info duration to the end of that packet, including partial final frames.
// Only the fixed header is read. The encoded frames remain in their blobs.
async function finishWebM(file,seconds){
 const header=new Uint8Array(await file.slice(0,1024).arrayBuffer());
 const offset=header.findIndex((b,i)=>b===0x44&&header[i+1]===0x89&&header[i+2]===0x88);
 if(offset<0||offset+11>header.length)throw Error('Missing WebM duration');
 const ms=new ArrayBuffer(8);
 new DataView(ms).setFloat64(0,seconds*1000);
 return new Blob([file.slice(0,offset+3),ms,file.slice(offset+11)],{type:file.type});
}

async function supported(encoder,config){
 try{return (await encoder.isConfigSupported(config)).supported}catch{return false}
}
async function* formats({canvas:{width,height},fps,audio,bitrate}){
 if(!offline(audio))return;
 const avc=width*height<=1280*720&&fps<=30?'avc1.42E01F':'avc1.42E02A';
 const base={width,height,framerate:fps,bitrate,latencyMode:'quality'};
 for(const codec of [avc,'vp8','vp09.00.41.08']){
  const mp4=codec===avc;
  const video={...base,codec,...(mp4?{avc:{format:'avc'}}:{})};
  if(!await supported(VideoEncoder,video))continue;
  const sound=audio&&{sampleRate:RATE,numberOfChannels:Math.min(2,audio.numberOfChannels),
   codec:mp4?'mp4a.40.2':'opus',bitrate:160000};
  if(sound&&!await supported(AudioEncoder,sound))continue;
  yield {video,sound,mp4};
 }
}

// Read just the next packet at 48 kHz. Padding an upload shorter than the
// replay must not truncate the video. Use absolute sample positions to keep
// even 44.1 kHz sources phase-locked over a four-minute program.
function pcmReader(audio,channels,seconds){
 const planes=Array.from({length:channels},(_,i)=>audio.getChannelData(i));
 const ratio=audio.sampleRate/RATE,limit=Math.round(seconds*RATE);
 return (offset,n)=>{
  const data=new Float32Array(channels*n);
  for(let c=0;c<channels;c++){
   const src=planes[c],start=c*n,end=Math.min(n,limit-offset);
   if(ratio===1){data.set(src.subarray(offset,offset+end),start);continue}
   for(let i=0;i<end;i++){
    const x=(offset+i)*ratio,j=Math.floor(x);
    if(j>=src.length)break;
    const a=src[j],b=src[j+1]??a;
    data[start+i]=a+(b-a)*(x-j);
   }
  }
  return new AudioData({data,format:'f32-planar',numberOfFrames:n,
   sampleRate:RATE,numberOfChannels:channels,timestamp:micros(offset/RATE)});
 };
}

async function encode({canvas,render,seconds,fps,audio,signal,onProgress}, {video,sound,mp4}){
 const {Muxer,StreamTarget}=mp4?await import('mp4-muxer'):await import('webm-muxer');
 check(signal);
 const count=Math.max(1,Math.ceil(fps*seconds-1e-8)),duration=micros(seconds),packet=mp4?1024:960;
 const pages=pageStore(),target=new StreamTarget({chunked:true,chunkSize:PAGE,onData:pages.onData});
 const mux=new Muxer({target,
  video:{codec:mp4?'avc':video.codec==='vp8'?'V_VP8':'V_VP9',width:video.width,height:video.height,frameRate:fps},
  ...(sound?{audio:{codec:mp4?'aac':'A_OPUS',numberOfChannels:sound.numberOfChannels,sampleRate:RATE}}:{}),
  ...(mp4?{fastStart:{expectedVideoChunks:count,expectedAudioChunks:Math.ceil(seconds*RATE/packet)+3}}:{})
 });
 let failure,frames=0,samples=0,audioPackets=0,pendingMeta;
 const fail=error=>failure??=error;
 function ensure(){check(signal);if(failure)throw failure}
 // AVC baseline, VP8 and VP9 here have no presentation reordering. Use
 // absolute packet positions, including the duration of a partial last frame.
 function writeVideo(chunk,meta){
  if(failure)return;
  try{
   const t=micros(frames/fps),end=Math.min(duration,micros((frames+1)/fps));
   if(mp4&&chunk.duration==null){
    const data=new Uint8Array(chunk.byteLength);chunk.copyTo(data);
    mux.addVideoChunkRaw(data,chunk.type,t,end-t,meta);
   }else mux.addVideoChunk(chunk,meta,t);
   frames++;
  }catch(e){fail(e)}
 }
 function writeAudio(chunk,meta){
  if(failure)return;
  try{
   // Some AAC encoders output one priming packet before zero.
   if(chunk.timestamp+Math.round(packet*1e6/RATE)<=0){if(meta?.decoderConfig)pendingMeta=meta;return}
   const t=micros(audioPackets*packet/RATE),end=Math.min(duration,micros((audioPackets+1)*packet/RATE));
   if(t>=duration)return;
   let config=meta?.decoderConfig?meta:pendingMeta;pendingMeta=null;
   if(!mp4&&!audioPackets&&!config?.decoderConfig?.description){
    // Some platforms omit the Opus identification header for raw packets.
    const description=new Uint8Array([79,112,117,115,72,101,97,100,
     1,sound.numberOfChannels,56,1,128,187,0,0,0,0,0]).buffer;
    config={decoderConfig:{description}};
   }
   if(mp4){
    const data=new Uint8Array(chunk.byteLength);chunk.copyTo(data);
    mux.addAudioChunkRaw(data,chunk.type,t,end-t,config);
   }else mux.addAudioChunk(chunk,config,t);
   audioPackets++;
  }catch(e){fail(e)}
 }
 const read=audio&&pcmReader(audio,sound.numberOfChannels,seconds);
 let v,a;
 function close(){
  for(const encoder of [v,a])if(encoder&&encoder.state!=='closed')encoder.close();
 }
 signal?.addEventListener('abort',close,{once:true});
 try{
  v=new VideoEncoder({output:writeVideo,error:fail});v.configure(video);
  if(sound){a=new AudioEncoder({output:writeAudio,error:fail});a.configure(sound)}
  let last=performance.now();
  for(let i=0;i<count;i++){
   ensure();
   while(v.encodeQueueSize>=6||a?.encodeQueueSize>=12){await yieldUI();ensure()}
   const t=i/fps,end=Math.min(seconds,(i+1)/fps);
   await render(t,i);
   ensure();
   const frame=new VideoFrame(canvas,{timestamp:micros(t),duration:micros(end)-micros(t)});
   try{v.encode(frame,{keyFrame:i%(2*fps)===0})}finally{frame.close()}
   while(a&&samples<Math.round(end*RATE)){
    const block=read(samples,packet);
    try{a.encode(block)}finally{block.close()}
    samples+=packet;
   }
   if(performance.now()-last>36){onProgress(i/count);await yieldUI();last=performance.now()}
  }
  await Promise.all([v.flush(),a?.flush()]);
  ensure();
  if(sound&&audioPackets<Math.max(1,samples/packet-1))throw new ExportAudioError('Incomplete audio');
  if(frames!==count)throw Error('Incomplete movie');
  mux.finalize();
  return mp4?pages.finish('video/mp4'):finishWebM(pages.finish('video/webm'),seconds);
 }catch(error){ensure();throw error}
 finally{signal?.removeEventListener('abort',close);close()}
}

// Browsers lacking a matching pair of WebCodecs encoders record in real
// time. Never pull audio from the microphone or the device output.
async function resumeForRecording(context,signal){
 if(context.state==='running')return;
 let timer,cancel;
 try{
  await Promise.race([context.resume(),new Promise((_,reject)=>{
   cancel=()=>reject(new DOMException('Export cancelled','AbortError'));
   signal?.addEventListener('abort',cancel,{once:true});
   timer=setTimeout(()=>reject(new DOMException('Audio blocked','NotAllowedError')),5000);
  })]);
 }finally{clearTimeout(timer);signal?.removeEventListener('abort',cancel)}
}
// Prefer an explicit codec pair. Support for the container alone does not
// imply that a particular implementation will mux the soundtrack.
function createRecorder(stream,bitrate,audio){
 const types=audio?
  ['video/mp4;codecs=avc1.42E01F,mp4a.40.2','video/mp4;codecs=avc1,mp4a.40.2','video/webm;codecs=vp8,opus']:
  ['video/mp4;codecs=avc1.42E01F','video/webm;codecs=vp8'];
 const options={videoBitsPerSecond:bitrate,...(audio?{audioBitsPerSecond:160000}:{})};
 for(const mimeType of [...types,'video/mp4','video/webm']){
  try{
   if(MediaRecorder.isTypeSupported?.(mimeType))return new MediaRecorder(stream,{...options,mimeType});
  }catch{} // The platform can still refuse an advertised codec combination.
 }
 return new MediaRecorder(stream,options);
}

// Some recorders accept a combined stream but write only video. Check
// WebM's tracks header or the ISO media handler in moov. Skip mdat without
// loading video data, including when a large capture ends with moov.
async function hasRecordedAudio(blob){
 if(blob.type==='video/webm'){
  const head=await blob.slice(0,128*1024).arrayBuffer();
  return /A_(OPUS|VORBIS|AAC|PCM)/.test(new TextDecoder().decode(head));
 }
 if(blob.type!=='video/mp4')return false;
 let at=0;
 for(let i=0;i<128&&at+8<=blob.size;i++){
  const head=new DataView(await blob.slice(at,at+16).arrayBuffer());
  let size=head.getUint32(0);
  if(size===1){
   if(head.byteLength<16)return false;
   size=head.getUint32(8)*2**32+head.getUint32(12);
  }
  if(size===0)size=blob.size-at;
  if(size<8||at+size>blob.size)return false;
  if(head.getUint32(4)===0x6d6f6f76){ // moov
   const end=at+size;
   for(let p=at;p<end;p+=65536){
    const view=new DataView(await blob.slice(p,Math.min(end,p+65536+15)).arrayBuffer());
    for(let n=0;n+16<=view.byteLength;n++){
     if(view.getUint32(n)===0x68646c72&&view.getUint32(n+12)===0x736f756e)return true; // hdlr, soun
    }
   }
   return false;
  }
  at+=size;
 }
 return false;
}

async function record({canvas,render,seconds,fps,audio,signal,onProgress,audioContext,bitrate}){
 const stream=canvas.captureStream(fps),chunks=[];
 let ctx,source,track,recorder;
 function audioActive(){
  if(audio&&(ctx.state!=='running'||track.readyState==='ended'||track.enabled===false))
   throw new ExportAudioError('Recording interrupted');
 }
 try{
  if(audio){
   try{
    ctx=audioContext||new AudioContext();
    await resumeForRecording(ctx,signal);
    check(signal);
    const destination=ctx.createMediaStreamDestination();
    [track]=destination.stream.getAudioTracks();
    if(!track)throw Error('No audio track');
    audioActive();
    if(audio.connect)source=audio.connect(ctx,destination);
    else{
     source=ctx.createBufferSource();source.buffer=audio;source.connect(destination);
    }
    stream.addTrack(track);
   }catch(e){check(signal);throw new ExportAudioError('Audio capture unavailable',{cause:e})}
  }
  recorder=createRecorder(stream,bitrate,audio);
  let error;
  const stopped=new Promise(resolve=>{
   recorder.ondataavailable=e=>{if(e.data.size)chunks.push(e.data)};
   recorder.onerror=e=>{error=e.error||Error('Recording failed');resolve()};
   recorder.onstop=resolve;
  });
  await render(0,0);check(signal);
  const clock=()=>ctx?ctx.currentTime:performance.now()/1000;
  recorder.start(1000);
  const start=clock();
  source?.start(start);
  source?.through?.(15);
  stream.getVideoTracks()[0].requestFrame?.();
  let last=0,played=0,lastMove=performance.now();
  while(clock()-start<seconds){
   check(signal);audioActive();
   if(error)throw error;
   if(recorder.state==='inactive')throw Error('Recording interrupted');
   const elapsed=clock()-start,i=Math.floor(elapsed*fps);
   if(audio){
    if(elapsed>played){played=elapsed;lastMove=performance.now()}
    if(elapsed>.5&&track.muted||performance.now()-lastMove>5000)
     throw new ExportAudioError('Audio track interrupted');
   }
   // Queue the next 250 ms of effects even when a device drops frames.
   source?.through?.(Math.ceil(elapsed*60)+15);
   if(i>last&&i/fps<seconds){
    await render(i/fps,i);
    last=i;onProgress(i/fps/seconds);
   }
   const wait=Math.min((last+1)/fps,seconds)-(clock()-start);
   await new Promise(resolve=>setTimeout(resolve,Math.min(20,Math.max(0,wait*1000))));
  }
  audioActive();recorder.stop();await stopped;check(signal);
  if(error||!chunks.length)throw error||Error('Empty recording');
  const type=[chunks[0].type,recorder.mimeType].find(t=>t?.startsWith('video/'));
  const file=new Blob(chunks,{type:type?.split(';')[0]||''});
  if(audio&&!await hasRecordedAudio(file))throw new ExportAudioError('Missing audio track');
  return file;
 }finally{
  if(recorder&&recorder.state!=='inactive')recorder.stop();
  if(source){try{source.stop()}catch{}source.disconnect()}
  const tracks=new Set(stream.getTracks());
  if(track)tracks.add(track);
  for(const item of tracks)item.stop();
  if(ctx&&ctx!==audioContext)await ctx.close();
 }
}

/** Export from a dedicated fixed-camera canvas. render(seconds, index)
 * advances the replay to absolute time. No controls or page UI are captured.
 * audio can be a pre-mixed AudioBuffer or a Soundtrack export graph.
 * WebCodecs consumes offline PCM. MediaRecorder connects the graph directly.
 */
export async function exportVideo({canvas,render,seconds,audio=null,fps=30,signal,onProgress=()=>{},audioContext}){
 check(signal);
 if(!Number.isFinite(seconds)||seconds<=0||!Number.isInteger(fps)||fps<1||fps>60||
    !canvas?.width||!canvas.height||canvas.width%2||canvas.height%2||typeof render!=='function')
  throw new RangeError('Invalid export dimensions, frame rate or duration');
 const bitrate=Math.round(Math.max(1e6,Math.min(12e6,canvas.width*canvas.height*fps*.16)));
 let lastIndex=-1,lastError,pcm;
 const options={canvas,seconds,audio,fps,signal,onProgress,audioContext,bitrate,
  render:(time,index)=>{lastIndex=index;return render(time,index)}};
 onProgress(0);
 // Some platforms advertise a hardware codec but cannot open a session.
 // Retry only an initial failure, never restart a long export unexpectedly.
 for await(const codec of formats(options)){
  check(signal);
  if(audio?.render&&!pcm){
   try{
    pcm=await audio.render();check(signal);
    if(!pcm)throw Error('Empty audio mix');
   }catch(e){
    check(signal);
    lastError=new ExportAudioError('Audio rendering unavailable',{cause:e});
    break;
   }
  }
  try{
   const blob=await encode({...options,audio:pcm||audio},codec);
   check(signal);onProgress(1);return blob;
  }catch(error){
   check(signal);
   if(lastIndex>=fps)throw error;
   lastError=error;
  }
 }
 check(signal);
 if(!realTime(canvas))throw lastError||new DOMException('Video export unavailable','NotSupportedError');
 pcm=null;
 const blob=await record(options);
 check(signal);onProgress(1);return blob;
}
