import test from 'node:test';
import {isolateLocale} from '../support/locale.mjs';
import assert from 'node:assert/strict';
import {documentFixture as fixture} from '../support/browser.mjs';
import {setLocale,t as translate} from '../../client/i18n.mjs';
import {creditTracks,tracks,musicLimit,trackTime,trackOf} from '../../client/catalog.mjs';
import {musicUI,credits,musicName} from '../../client/music-ui.mjs';
import {film,cancelFilm} from '../../client/film.mjs';

test.beforeEach(isolateLocale);

test('gala offers the full catalog and follows the duration of imported music',async t=>{
 const get=fixture(t),local={id:'local:ex-test',duration:301.25,name:'Gala',persisted:true};
 const ui=musicUI({import:async()=>local},{save(){},saved:()=>({})});
 await ui.loaded;
 const changed=[];
 const setTrack=ui.attach('planAudio',id=>changed.push(id));
 setTrack('EX','FS11');
 const [,select,,,file,status]=get('planAudio').children;
 assert.equal(select.value,'FS11');
 const groups=select.children;
 assert.deepEqual(groups.map(g=>g.label),['Gala','Short Program','Free Skating'].map(k=>translate(k)));
 assert.equal(groups.flatMap(g=>g.children).length,tracks.length);
 for(const [i,format] of ['EX','SP','FS'].entries()){
  const options=groups[i].children;
  assert.equal(options.length,tracks.filter(x=>x.program===format).length);
  assert.ok(options.every(o=>trackOf(o.value).program===format&&o.text.startsWith(trackTime(trackOf(o.value).durationSec)+' · ')));
 }
 assert.equal(groups.at(-1).children.at(-1).value,'FS11');
 assert.equal(groups[0].children.length,12);
 for(const option of groups[0].children){
  const song=trackOf(option.value);
  assert.equal(musicLimit(song.id),musicLimit(song.id,'EX'));
  assert.ok(option.text.includes(song.surname));
  assert.ok(['cc0','public-domain'].includes(song.sourceType),song.id);
  assert.match(song.sourceUrl,/^https:\/\/(archive\.org|commons\.wikimedia\.org)\//);
  const license=song.sourceType==='cc0'?/CC0/:/public domain/i;
  assert.match(song.sourceLabel,license);
  assert.match(song.licenseNote,license);
 }
 for(const song of tracks){
  assert.equal(ui.resolve('EX',song.id),song.id);
  assert.equal(musicLimit(song.id,'EX'),Math.round(song.durationSec*60));
 }
 assert.equal(ui.resolve('SP','FS11',''),'');
 assert.equal(ui.resolve('EX','removed'),'EX01');
 for(const format of ['FS','SP']){
  assert.equal(ui.resolve(format,'EX01',''),'');
  assert.equal(ui.resolve(format,'EX01'),format+'01');
  assert.equal(musicLimit('EX01',format),undefined);
 }
 file.files=[{}];await file.onchange();
 assert.deepEqual(changed,[local.id]);
 assert.equal(select.value,local.id);
 assert.equal(select.children[0].children[0].value,'EX01');
 assert.equal(select.children[1].label,translate('My Music'));
 assert.equal(select.children[1].children[0].value,local.id);
 assert.equal(select.children.at(-1).children.at(-1).value,'FS11');
 assert.equal(musicLimit(local.id,'EX'),301.25*60);
 assert.equal(musicLimit(local.id,'FS'),undefined);
 assert.ok(status.hidden);
});


function auditionFixture(t) {
 const get=fixture(t),sources=[];
 const connect=target=>target;
 const ctx={currentTime:3,destination:{},createGain:()=>({connect,gain:{setValueAtTime(){},linearRampToValueAtTime(){}}}),
  createBufferSource:()=>({connect,start(...args){this.args=args;sources.push(this)},stop(){this.stopped=true}})};
 const sound={ctx,unlock(){},get:async()=>({duration:160})};
 const ui=musicUI(sound,{save(){},saved:()=>({})});
 for(const panel of ['matchAudio','planAudio'])ui.attach(panel,()=>{})('SP','SP01');
 return {get,ui,sound,ctx,sources};
}
test('both music pickers pause and resume the same excerpt, then reset on end or song change',async t=>{
 const {get,ui,ctx,sources}=auditionFixture(t);
 await ui.loaded;
 const mark=tracks.find(song=>song.id==='SP01').previewSec;
 for(const panel of ['matchAudio','planAudio']){
  const [,select,button]=get(panel).children;
  await button.onclick();
  const first=sources.at(-1);
  assert.deepEqual(first.args,[ctx.currentTime,mark,20]);
  assert.match(button.innerHTML,/#pause/);
  assert.equal(button.title,translate('Pause Playback'));
  ctx.currentTime+=3.5;
  await button.onclick();
  assert.ok(first.stopped&&ui.previewing);
  assert.match(button.innerHTML,/#play/);
  assert.equal(button.title,translate('Resume'));
  ctx.currentTime+=60;
  await button.onclick();
  first.onended();
  ui.refresh();
  assert.equal(button['aria-pressed'],'true');
  const resumed=sources.at(-1);
  assert.deepEqual(resumed.args,[ctx.currentTime,mark+3.5,16.5]);
  resumed.onended();
  assert.equal(button.title,translate('Preview Music'));
  assert.equal(ui.previewing,false);
  await button.onclick();ctx.currentTime+=2;await button.onclick();
  select.value='SP02';select.onchange();
  assert.equal(ui.previewing,false);
  await button.onclick();
  assert.deepEqual(sources.at(-1).args,[ctx.currentTime,tracks.find(song=>song.id==='SP02').previewSec,20]);
  ui.silence();
  assert.ok(sources.at(-1).stopped);
 }
});
test('a program preview returns to the editor excerpt, preserving both position and explicit pause',async t=>{
 const {get,ui,ctx,sources}=auditionFixture(t);
 await ui.loaded;
 const button=get('planAudio').children[2],mark=tracks.find(song=>song.id==='SP01').previewSec;
 assert.equal(ui.suspend(),undefined);
 await button.onclick();
 ctx.currentTime+=7;
 const restore=ui.suspend();
 assert.ok(sources[0].stopped);assert.equal(ui.previewing,false);
 ctx.currentTime+=90;
 await restore();
 sources[0].onended();
 assert.deepEqual(sources[1].args,[ctx.currentTime,mark+7,13]);
 assert.equal(button.title,translate('Pause Playback'));
 ctx.currentTime+=3;
 await button.onclick();
 const paused=ui.suspend();
 ctx.currentTime+=60;
 await paused();
 assert.equal(sources.length,2);assert.equal(ui.previewing,true);
 assert.equal(button.title,translate('Resume'));
 await button.onclick();
 assert.deepEqual(sources[2].args,[ctx.currentTime,mark+10,10]);
 sources[2].onended();assert.equal(ui.previewing,false);
});
test('an editor decode leaves title music running and cannot leak across a program preview or song change',async t=>{
 const {get,ui,sound,sources}=auditionFixture(t);
 await ui.loaded;
 const [,select,button]=get('planAudio').children;
 let settle;
 sound.get=()=>new Promise(resolve=>settle=resolve);
 const loading=button.onclick();
 assert.equal(ui.previewing,false);
 const restore=ui.suspend();
 settle({duration:160});await loading;
 select.value='SP02';select.onchange();
 await restore();
 assert.equal(sources.length,0);assert.equal(ui.previewing,false);
});
test('a paused decode cannot begin playing or override the next preview',async t=>{
 const {get,ui,sound,sources}=auditionFixture(t);
 await ui.loaded;
 let settle;
 sound.get=()=>new Promise(resolve=>settle=resolve);
 const button=get('matchAudio').children[2];
 const loading=button.onclick();
 await button.onclick();
 settle({duration:160});await loading;
 assert.equal(sources.length,0);
 assert.equal(button.title,translate('Resume'));
 const retry=button.onclick();
 ui.silence();
 settle({duration:160});await retry;
 assert.equal(sources.length,0);
 assert.equal(button.title,translate('Preview Music'));
});
test('import blocks premature starts, keeps competition tracks fixed and recovers on decode failure',async t=>{
 const get=fixture(t);
 let done,fail,chosen;
 const audio={import:()=>new Promise((resolve,reject)=>{done=resolve;fail=reject})};
 const ui=musicUI(audio,{save(){},saved:()=>({})});
 const match=ui.attach('matchAudio',()=>{});match('FS','FS01');
 ui.attach('planAudio',value=>chosen=value)('SP','SP01');
 assert.ok(!get('matchAudio').children.some(c=>c.type==='file'||c.className==='chooseFile'));
 const [,select,,pick,file,status]=get('planAudio').children;
 assert.ok(!pick.title);
 file.files=[{name:'song.mp3'}];
 const reading=file.onchange();
 assert.equal(get('playPlan').inert,true);
 done({id:'local:sample',duration:161,name:'Test',persisted:true});
 await reading;
 assert.equal(get('playPlan').inert,false);
 assert.equal(chosen,'local:sample');
 assert.equal(status.textContent,translate('Music stops when the program ends.'));
 const choices=get('matchAudio').children[1].children.map(option=>option.value);
 assert.ok(!choices.includes(chosen)&&choices.every(id=>id.startsWith('FS')));
 const songs=get('planAudio').children[1].children.map(option=>option.value);
 assert.ok(songs.includes(chosen)&&!songs.includes(''));
 assert.equal(choices.at(-1),'FS11');
 const competition=get('matchAudio').children[1];
 match('SP',chosen);
 assert.equal(competition.value,chosen);
 assert.ok(competition.children.some(option=>option.value===chosen));
 match('SP','SP01');
 assert.ok(competition.children.every(option=>option.value.startsWith('SP')));
 const next=file.onchange();
 fail(Error('invalid audio'));
 await next;
 assert.equal(get('playPlan').inert,false);
 assert.equal(chosen,'local:sample');
 assert.equal(status.textContent,translate('Unable to load this audio file.'));
 select.onchange();
 assert.equal(status.textContent,translate('Music stops when the program ends.'));
 for(const [duration,note] of [[153,'If the track ends early, the program continues without music.'],[160,'']]){
  const upload=file.onchange();
  done({id:'local:sample',duration,name:'Test',persisted:true});
  await upload;
  assert.equal(status.textContent,translate(note));
  assert.equal(status.hidden,!note);
 }
});

test('Me closes all music choices and credits, with Wizard Waltz reserved for badge tests',t=>{
 const get=fixture(t);
 const ui=musicUI({},{save(){},saved:()=>({})});
 for(const key of ['matchAudio','planAudio']){
  const setTrack=ui.attach(key,()=>{});
  const select=get(key).children[1];
  for(const format of ['SP','FS']){
   setTrack(format,'EX01');
   assert.equal(select.value,format+'01');
   assert.ok(select.children.every(o=>o.value.startsWith('local:')||trackOf(o.value)?.program===format));
  }
  setTrack('FS','FS11');
  assert.deepEqual(select.children.slice(-2).map(o=>o.value),['FS12','FS11']);
  assert.equal(select.value,'FS11');
  assert.ok(!select.children.some(option=>option.value==='Wizard-Waltz'));
  setTrack('SP','');
  assert.equal(select.value,'SP01');
  assert.ok(select.children.every(option=>option.value));
  if(key==='matchAudio'){
   setTrack('FS','local:file');
   assert.equal(select.value,'FS01');
  }
  setTrack('SP','SP01');
  assert.ok(!select.children.some(option=>option.value==='Wizard-Waltz'));
 }
 credits();
 const songs=get('creditList').children;
 assert.equal(songs.length,tracks.length+1);
 assert.equal(songs.at(-2).lastElementChild.id,'credit-Wizard-Waltz');
 assert.equal(songs.at(-1).lastElementChild.id,'credit-FS11');
 assert.equal(songs.at(-1).children[0].children[0].textContent,'Me');
 const [label,fold]=songs.at(-2).children;
 assert.deepEqual(label.children.map(el=>el.textContent),['Wizard Waltz','theeluwin']);
 const [credit]=fold.children;
 assert.equal(credit.children.length,1);
 assert.equal(credit.children[0].children[0].textContent,'theeluwin');
});

test('film settings show a shared song title once and use the program duration format',t=>{
 const get=fixture(t),music='SP12',song=musicName(music);
 get('filmMusic').parentElement={};
 t.after(cancelFilm);
 for(const name of [song,'Routine','']){
  film({end:9600},{format:'SP',name,music});
  const expected=name==='Routine'?'Routine · '+song:song;
  assert.equal(get('filmInfo').textContent,'SP · '+expected+' · 2:40.0');
 }
 const name='SP · Chapter 2 · 2026-12-31';
 film({end:9600},{kind:'match',format:'SP',name,music});
 assert.equal(get('filmInfo').textContent,name+' · '+song+' · 2:40.0');
});

test('Japanese credits use the localized subtitle and finish with attribution and source',t=>{
 const get=fixture(t);
 setLocale('ja');credits();
 const songs=get('creditList').children;
 for(const [i,song] of songs.entries()){
  const body=song.lastElementChild.children[0];
  if(creditTracks[i].sourceType!=='artist'){
   assert.ok(creditTracks[i].subtitleJa?.trim(),creditTracks[i].id);
   assert.equal(body.children[0].textContent,creditTracks[i].subtitleJa);
  }
  const info=body.lastElementChild;
  assert.equal(info.children[0].textContent,creditTracks[i].credit);
  assert.equal(info.children.length,3);
  assert.match(creditTracks[i].sourceUrl,/^https:\/\//);
  assert.equal(info.lastElementChild.href,creditTracks[i].sourceUrl);
 }
});

test('playback and film retain silent imports while new drafts still choose a default song',async t=>{
 const {ui}=auditionFixture(t);
 await ui.loaded;
 for(const id of [undefined,'','SP99','local:missing-file','FS02']){
  assert.equal(ui.resolve('SP',id,''),'');
  assert.equal(ui.resolve('SP',id),'SP01');
 }
 assert.equal(ui.resolve('SP','SP02',''),'SP02');
});

test('a late audio import does not replace music on a newly opened program with the same song',async t=>{
 const get=fixture(t);
 let finish,changed=false,active=true;
 const ui=musicUI({import:()=>new Promise(resolve=>{finish=resolve})},{save(){},saved:()=>({})});
 ui.attach('planAudio',()=>{changed=true},()=>()=>active)('SP','SP01');
 const [,select,,,file]=get('planAudio').children;
 file.files=[{name:'a.mp3'}];
 const reading=file.onchange();
 active=false;
 finish({id:'local:previous',duration:160,name:'Old',persisted:true});
 await reading;
 assert.equal(select.value,'SP01');
 assert.equal(changed,false);
 assert.equal(get('saveProgram').inert,false);
});
