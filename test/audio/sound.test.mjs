import test from 'node:test';
import assert from 'node:assert/strict';
import {near} from '../support/assertions.mjs';
import {installGlobal} from '../support/browser.mjs';
import {entry,simulate} from '../../client/plan.mjs';
import {pressure} from '../../client/contact.mjs';
import {Soundtrack,articulation} from '../../client/sound.mjs';
import {recordGame,stream} from '../../client/replay.mjs';
import {playlist} from '../../client/lobby.mjs';

function rig(){
 const ctx={state:'running',currentTime:0,sources:[],destination:{},startRendering:async()=>ctx};
 const param=()=>({events:[],setTargetAtTime(v,t,tau){this.events.push([v,t,tau])},
  setValueAtTime(v,t){this.events.push([v,t])},linearRampToValueAtTime(v,t){this.events.push([v,t,'linear'])}});
 const node=()=>({context:ctx,connect(target){this.target=target;return target},disconnect(){this.target=null}});
 ctx.createWaveShaper=node;
 ctx.createGain=()=>({...node(),gain:param()});
 ctx.createBufferSource=()=>({...node(),playbackRate:param(),
  start(at,offset=0){this.at=at;this.offset=offset;ctx.sources.push(this)},
  stop(at){this.stopAt=at}});
 return ctx;
}
function engine(t){
 const s=new Soundtrack();
 installGlobal(t,'OfflineAudioContext',class{constructor(){return rig()}});
 s.ctx=rig();s.loading=Promise.resolve();
 for(const id of ['loop-glide','loop-carve','loop-twizzle','loop-spin','loop-air','arena-air',
  'hit-lift','hit-stroke','hit-pick','hit-land','hit-turn','hit-spin','hit-stop'])s.bank[id]={id,duration:3};
 return s;
}
test('contact effects share the takeoff blade, preserve exact landing time, and respect spin-hop flight',()=>{
 const plan=simulate([entry('push',4),entry('Lz',3),entry('T',2,true),entry('gap',2),entry('flying',4)]);
 const g=plan.play(),events=[];
 for(let i=0;i<plan.end;i++){
  if(i)g.advance(1);
  const p=pressure(g);
  events.push(...p.events);
  assert.equal(pressure(g,g.now).events.length,0);
  if(g.spin?.hop!=null){
   const age=i-g.spin.hop;
   assert.equal(p.air,age>7&&age<21);
   if(p.air)assert.equal(p.loops.spin+p.loops.glide+p.loops.carve,0);
  }
 }
 const launches=events.filter(e=>e.type==='lift');
 const landings=events.filter(e=>e.type==='land');
 const picks=events.filter(e=>e.type==='pick');
 assert.deepEqual(picks.map(e=>e.side),['R','L']);
 assert.deepEqual(launches.slice(0,2).map(e=>e.side),['R','L']);
 assert.deepEqual(picks.map(e=>e.at+6),launches.slice(0,2).map(e=>e.at));
 assert.ok(landings.some(e=>!Number.isInteger(e.at)));
 assert.equal(landings[2].at-launches[2].at,14);
});
test('no loop leaks between elements and the live and offline envelopes match',async t=>{
 const sound=engine(t);
 const plan=simulate([entry('push',4),entry('gap',5),entry('flying',4),entry('gap',6),entry('twizzle')]);
 const g=plan.play();
 for(let i=0;i<plan.end;i++){
  if(i)g.advance(1);
  sound.ctx.currentTime=i/60;
  sound.sync(g,null,1,true);
 }
 const offline=await sound.mix(plan,null);
 const names=ctx=>ctx.sources.map(n=>n.buffer.id);
 assert.deepEqual(names(offline),names(sound.ctx));
 for(const id of names(offline).filter(name=>name.startsWith('loop-'))){
  const gains=ctx=>ctx.sources.find(n=>n.buffer.id===id).target.gain.events;
  assert.deepEqual(gains(offline),gains(sound.ctx));
  assert.equal(gains(offline).some(e=>e.includes('linear')),false);
  if(id==='loop-spin')assert.ok(gains(offline).find(([v])=>v>0)[1]>=5);
 }
 sound.stop();
});
test('finishing the effects load never restarts the song and seeking past a short recording keeps only the ice',t=>{
 const s=engine(t),music={id:'song',duration:2};
 const g=simulate([entry('gap',5)]).play();
 const bank=s.bank;s.bank={};s.sync(g,music,1,true);
 const first=s.live.music;
 g.advance(6);s.ctx.currentTime=.1;s.bank=bank;s.sync(g,music,1,true);
 assert.equal(s.live.music,first);
 g.advance(180);s.sync(g,music,1,true);
 assert.equal(s.live.music,null);
 assert.ok(first.src.stopAt>s.ctx.currentTime);
 assert.equal(s.ctx.sources.filter(src=>src.buffer===music).length,1);
 s.sync(g,music,1,false);
 assert.equal(s.live,null);
});
test('cancelling export while a shared recording loads returns immediately and leaves the recording reusable',async t=>{
 const sound=engine(t),controller=new AbortController();
 let resolveLoad;
 sound.cache={id:'song',task:new Promise(resolve=>resolveLoad=resolve)};
 const pending=sound.mix({end:2},'song',controller.signal,false);
 controller.abort();
 await assert.rejects(pending,{name:'AbortError'});
 resolveLoad({duration:3});
 assert.equal((await sound.get('song')).duration,3);
});
test('a browser without an audio device can still render a silent film, but never silently omit a requested song',async()=>{
 const sound=new Soundtrack();
 sound.unlock=()=>null;
 sound.sync({now:0},null,1,true);
 assert.equal(await sound.mix({end:600},null),null);
 await assert.rejects(sound.mix({end:600},'song'),{name:'NotSupportedError'});
});

test('match cutoff silences a long recording at all rates and on export without cutting the final pose',async t=>{
 const s=engine(t),music={id:'song',duration:12};
 const take=recordGame('SP'),g=take.game;
 g.setMusicLimit(120);
 g.advance(20);
 for(const rate of [.5,1,2]){
  s.sync(g,music,rate,true);
  near(s.live.music.src.stopAt,(120-20)/60/rate);
 }
 g.advance(100);
 s.sync(g,music,1,true);assert.equal(s.live.music,null);
 g.advance(120);assert.ok(g.ended);
 const allowed=new Set([music,...Object.values(s.bank)]);
 assert.ok(s.ctx.sources.every(source=>allowed.has(source.buffer)));
 const replay=stream(take.snapshot());
 assert.ok(replay.end>120);
 assert.equal(replay.musicEnd,120);
 s.get=async()=>music;
 const offline=await s.mix(replay,'song',null,false);
 assert.equal(offline.sources.find(x=>x.buffer===music).stopAt,2);
});
test('one shuffle and resume offset per session, followed by all tracks and a wrap',()=>{
 const store={getItem(){return this.value},setItem(k,v){this.value=v}},ids=['a','b','c','d'];
 const first=playlist(ids,store,()=>0);first.save(29.4);
 const restored=playlist(ids,store,()=>assert.fail('reshuffled on reload'));
 assert.equal(first.id,restored.id);assert.equal(restored.offset,29.4);
 const order=[];
 for(const id of ids){order.push(restored.id);restored.next();assert.equal(restored.offset,0)}
 assert.equal(restored.id,first.id);assert.deepEqual(order.sort(),ids);
});
test('stroke and spin timbres vary with the motion and repeat exactly after a seek',()=>{
 const play=i=>articulation({speed:83},{type:'stroke',at:i*18,side:i%2?'L':'R'});
 const strokes=Array.from({length:8},(_,i)=>play(i));
 assert.equal(new Set(strokes.map(x=>x.frequency)).size,8);
 assert.deepEqual(strokes[3],play(3));
 assert.ok(strokes[0].pan*strokes[1].pan<0);
 const spin=i=>articulation({spin:{turns:i,rpm:4,start:140}},{type:'spin',side:'L'});
 assert.notEqual(spin(1).type,strokes[0].type);assert.notEqual(spin(1).rate,spin(2).rate);
});

test('streaming and offline film audio share takeoff cues, levels and cutoff at different clock origins',async t=>{
 const sound=engine(t),music={id:'song',duration:12};
 sound.get=async()=>music;
 sound.level=0;sound.foley=0;sound.muted=true;
 const plan=simulate([entry('push',4),entry('Lz',3),entry('gap',2)]);
 const graph=await sound.prepareExport({...plan,musicEnd:300},'song',null,true);
 const offline=await graph.render();
 const dest={},ctx=rig(),stream=graph.connect(ctx,dest),shift=37;
 stream.start(shift);
 for(let tick=0;tick<plan.end;tick+=12)stream.through(tick+15);
 assert.deepEqual(ctx.sources.map(n=>n.buffer.id),offline.sources.map(n=>n.buffer.id));
 for(let i=0;i<ctx.sources.length;i++)near(ctx.sources[i].at-shift,offline.sources[i].at,1e-6,'source '+i);
 const song=ctx.sources.find(x=>x.buffer===music);
 assert.equal(song.stopAt,shift+5);
 assert.equal(song.target.target.gain.value,.8);
 assert.equal(song.target.target.target.target.target,dest);
 assert.equal(ctx.sources.find(x=>x.buffer.id==='arena-air').target.target.gain.value,.7);
 assert.equal(sound.level,0);assert.equal(sound.foley,0);
 stream.stop();stream.disconnect();
 assert.equal(song.target.target.target.target,null);
});
test('an unavailable requested source is never substituted with a silent audio mix',async t=>{
 const sound=engine(t),plan={end:60};
 sound.get=async()=>null;
 await assert.rejects(sound.prepareExport(plan,'missing',null,false),/Missing music/);
 sound.bank={};
 await assert.rejects(sound.prepareExport(plan,null,null,true),/Missing rink/);
 assert.equal(await sound.prepareExport(plan,null,null,false),null);
});

test('boot decodes only rink effects and reuses them after the first input',async t=>{
 const files=[];
 installGlobal(t,'OfflineAudioContext',class{
  createBuffer(){assert.fail('preloading should only decode the supplied rink effects')}
  async decodeAudioData(bytes){return {bytes}}
 });
 installGlobal(t,'fetch',async path=>{
  files.push(path);return {ok:true,arrayBuffer:async()=>new ArrayBuffer(8)};
 });
 const s=new Soundtrack();
 await s.loadBank();
 assert.equal(s.ctx,null);
 assert.ok(s.bank['arena-air']&&s.bank['hit-lift']&&s.bank['loop-carve']);
 const bankURL=new URL('../../client/audio/',import.meta.url).href;
 assert.ok(files.every(path=>path.startsWith(bankURL)&&/^(?:hit-|loop-|arena-air\.)/.test(path.slice(bankURL.length))));
 const count=files.length;
 s.ctx=rig();await s.loadBank();
 assert.equal(files.length,count);
});

test('a silent program keeps one arena loop across takeoff, landing and the next stroke',t=>{
 const sound=engine(t);
 const run=simulate([entry('push',4),entry('T',1),entry('push',3)]);
 const g=run.play();
 for(let i=0;i<run.end;i++){
  g.advance(1);
  sound.ctx.currentTime=g.now/60;
  sound.sync(g,null,1,true);
  assert.equal(sound.live.music,null);
 }
 const rooms=sound.ctx.sources.filter(s=>s.buffer.id==='arena-air');
 assert.equal(rooms.length,1);
 assert.ok(rooms[0].loop&&!rooms[0].stopAt);
 for(const id of ['hit-pick','hit-lift','hit-land'])assert.ok(sound.ctx.sources.some(s=>s.buffer.id===id),id);
 sound.stop();
 assert.ok(rooms[0].stopAt>sound.ctx.currentTime);
});
