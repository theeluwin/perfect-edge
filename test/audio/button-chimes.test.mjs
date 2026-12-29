import test from 'node:test';
import assert from 'node:assert/strict';
import {buttonChimes} from '../../client/button-chimes.mjs';
import {audio} from '../../client/generated/interface.mjs';
import {contentFixture} from '../support/content.mjs';

function setup(sampleRate=48000){
 const played=[],gain={setTargetAtTime(v){this.value=v}};
 const sound={foley:.7,muted:false,level:0};
 const ctx={
  currentTime:0,state:'running',sampleRate,
  createGain:()=>({gain,connect(){}}),
  createBufferSource:()=>({playbackRate:{value:1},connect(){},start(){played.push(this.buffer.data)}}),
  createBuffer(channels,n){
   const data=Array.from({length:channels},()=>new Float32Array(n));
   return {data,getChannelData:i=>data[i]};
  }
 };
 const chimes=buttonChimes(ctx,sound);
 const tap=(time,token='',isTrusted=true)=>{
  ctx.currentTime=time;
  const control={matches:s=>s.split(',').includes(token),closest:s=>s===token?control:null};
  chimes.click({target:{closest:()=>control},isTrusted});
 };
 return {played,ctx,gain,sound,tap,chimes};
}

test('tap and confirmation cues have soft attacks, bounded peaks and a decaying stereo tail',()=>{
 for(const rate of [24000,44100,48000,96000]){
  const {tap,played}=setup(rate);
  tap(0);tap(1,'.accent');
  const rms=(signal,t)=>{
   const w=signal.subarray(Math.round(rate*t),Math.round(rate*(t+.018)));
   return Math.sqrt(w.reduce((v,a)=>v+a*a,0)/w.length);
  };
  for(const [left,right] of played){
   assert.notDeepEqual(left,right);
   for(const wave of [left,right]){
    assert.equal(wave[0],0);
    assert.equal(Math.abs(wave.at(-1)),0);
    assert.ok(wave.every(v=>Math.abs(v)<.1));
    // The first few milliseconds should swell, not produce a tick.
    const first=wave.subarray(0,Math.floor(rate*.003));
    assert.ok(first.every(v=>Math.abs(v)<.012));
    const attack=rms(wave,.012),tail=rms(wave,.25);
    assert.ok(attack>.025&&attack<.05);
    assert.ok(rms(wave,.18)>tail);
    assert.ok(tail>attack*.14&&tail<attack*.38);
    assert.ok(rms(wave,.4)>.0015&&rms(wave,.4)<tail);
    assert.ok(rms(wave,.7)<.003);
   }
  }
 }
});

test('ordinary controls give one fixed-pitch strike and only the attack carries bright overtones',()=>{
 const rate=48000,{tap,played}=setup(rate);
 tap(0);tap(1,'[role="tab"]');tap(2,'[data-mode]');tap(3,'.close');tap(4,'.accent');
 for(const [i,kind] of ['tap','select','open','back','confirm'].entries()){
  const {strikes}=audio.chimes[kind],hz=strikes[0][1],signal=played[i][0];
  assert.equal(strikes.length,1);
  // Interpolate rising zero crossings to compare the attack, body and tail.
  function pitch(ms){
   const start=ms*rate/1000,crossings=[];
   for(let j=start;j<start+rate*.022;j++){
    if(signal[j]>0&&signal[j-1]<=0)crossings.push(j-signal[j]/(signal[j]-signal[j-1]));
   }
   return rate*(crossings.length-1)/(crossings.at(-1)-crossings[0]);
  }
  for(const at of [4,65,250])assert.ok(Math.abs(pitch(at)-hz)<3,kind+' at '+at+' ms');
  function strength(f,ms){
   let x=0,y=0;
   const start=rate*ms/1000,length=rate*.03;
   for(let j=0;j<length;j++){
    const v=signal[start+j]*(1-Math.cos(2*Math.PI*j/length));
    const phase=2*Math.PI*f*j/rate;
    x+=v*Math.cos(phase);y+=v*Math.sin(phase);
   }
   return Math.hypot(x,y);
  }
  const ratio=(partial,ms)=>strength(partial*hz,ms)/strength(hz,ms);
  assert.ok(ratio(.5,0)<.01&&ratio(.5,65)<.01);
  assert.ok(ratio(2.69,0)>.07&&ratio(2.69,0)<.17);
  assert.ok(ratio(2.69,180)<.025);
 }
});

test('button sounds use the effects slider, reuse buffers and ignore duplicate or inactive input',()=>{
 const {tap,played,sound,gain,ctx,chimes}=setup();
 assert.equal(gain.value,.7);
 tap(0);tap(.002);tap(.15);tap(.24,'.accent');tap(.31,'.mainAction');
 assert.equal(played.length,4);
 assert.equal(played[0],played[1]);
 assert.equal(played[2],played[3]);
 assert.notEqual(played[1],played[2]);
 sound.muted=true;chimes.volume();
 assert.equal(gain.value,0);
 tap(.4);
 sound.muted=false;sound.foley=0;tap(.6);
 sound.foley=.4;tap(.7,':disabled');tap(.8,'[inert]');
 ctx.state='suspended';tap(.9,'',false);
 assert.equal(played.length,4);
 tap(1);
 assert.equal(played.length,5);
 assert.equal(gain.value,.4);
});

test('planner controls leave feedback to the insert result, with a lower falling pair at capacity',()=>{
 const {tap,played,chimes,sound,ctx}=setup();
 tap(0,'[data-add]');tap(.2,'[data-place]');
 assert.equal(played.length,0);
 chimes.press('reject');
 tap(.3,'[data-add]');
 assert.equal(played.length,1);
 const [left]=played[0],rate=ctx.sampleRate;
 const cycles=ms=>left.subarray(Math.round(ms*rate/1000),Math.round((ms+50)*rate/1000))
  .reduce((n,v,i,a)=>n+(v>0&&a[i-1]<=0),0);
 const second=audio.chimes.reject.strikes[1][0];
 assert.ok(left.every(v=>Math.abs(v)<.1));
 assert.ok(cycles(10)<audio.chimes.tap.strikes[0][1]*.05);
 assert.ok(cycles(10)>cycles(second+10)&&cycles(second+10)>10);
 sound.muted=true;chimes.press('reject');
 assert.equal(played.length,1);
});

test('badge confirmations respect the effects and audio controls',()=>{
 const {chimes,played,sound,ctx}=setup();
 for(const kind of ['hit','pass','award'])chimes.progress(kind);
 assert.equal(played.length,3);
 assert.notEqual(played[0],played[1]);
 assert.notEqual(played[1],played[2]);
 assert.ok(played[2][0].length>played[1][0].length);
 for(const [index,kind] of [[1,'pass'],[2,'award']]){
  const {strikes}=audio.chimes[kind];
  assert.equal(strikes.length,3);
  for(const [delay] of strikes){
   const start=Math.round(ctx.sampleRate*delay/1000);
   assert.ok(played[index][0].subarray(start,start+1200).some(x=>x>.04));
  }
 }
 sound.muted=true;chimes.progress('pass');
 sound.muted=false;sound.foley=0;chimes.progress('hit');
 sound.foley=.7;ctx.state='suspended';chimes.progress('award');
 assert.equal(played.length,3);
});

test('selecting SP/FS by label or keyboard uses the same sound as match selection',()=>{
 const {chimes,ctx,tap,played}=setup();
 const radio='input[type="radio"]';
 const click=tag=>{
  const el={matches:s=>s.split(',').includes(tag),closest:s=>el.matches(s)?el:null};
  chimes.click({target:el,isTrusted:true});
 };
 click('label');
 assert.equal(played.length,0);
 click(radio);
 ctx.currentTime=.3;click(radio);
 tap(.6,'[data-format]');tap(.9,'[role="tab"]');
 assert.equal(played.length,4);
 assert.ok(played.every(cue=>cue===played[0]));
 tap(1.2);tap(1.5,'[data-mode]');tap(1.8,'.close');tap(2.1,'.accent');
 assert.equal(new Set(played).size,5);
});

test('the award button leaves all three attacks to the badge reveal',()=>{
 const {chimes,tap,played}=setup();
 tap(1,'#passContinue');
 chimes.progress('award');
 tap(1.15,'#passNext');
 assert.equal(played.length,1);
 tap(2,'#passNext');
 assert.equal(played.length,2);
});

test('opening the free skate report during the tally yields to a new verdict only',async()=>{
 const {chimes,ctx,played}=setup();
 const control={matches:s=>s.includes('#showReport'),closest:s=>s==='[data-badge="free"]'?control:null};
 const click=()=>chimes.click({target:{closest:()=>control},isTrusted:true});
 click();
 chimes.progress('pass');
 await new Promise(resolve=>setTimeout(resolve,0));
 assert.equal(played.length,1);
 ctx.currentTime=2;click();
 await new Promise(resolve=>setTimeout(resolve,0));
 assert.equal(played.length,2);
 assert.notEqual(played[0],played[1]);
});

test('the compiler checks chime levels and strike spacing before allocating audio buffers',t=>{
 contentFixture(t).rejects('interface',[
  [ui=>ui.audio.chimes.award.strikes[1][0]=0,/audio.chimes.award/],
  [ui=>ui.audio.chimes.tap.strikes[0][2]=1,/audio.chimes.tap/]
 ]);
});
