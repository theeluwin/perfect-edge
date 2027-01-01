import {workspace} from '../../client/generated/session.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {readProgram,readReplay,writeProgram,writeReplay,MAX_BYTES} from '../../client/exchange.mjs';
import {showcases} from '../../client/showcase.mjs';
import {entry,simulate} from '../../client/plan.mjs';
import {recordGame,coachRecord,stream,replayVersion,archive} from '../../client/replay.mjs';
import {musicLimit,registerTrackDuration,trackOf} from '../../client/catalog.mjs';
import {readSnapshot,maxElements} from '../../client/draft.mjs';
import {TICKS} from '../../client/time.mjs';
import {roll,tap,chord} from '../support/input.mjs';
import {bindYmlImport,downloadYml} from '../../client/yaml-files.mjs';
import {installGlobal} from '../support/browser.mjs';

test('all authored YML lists and exported drafts preserve the full editable configuration',()=>{
 for(const [id,items] of Object.entries(showcases)){
  const format=id.slice(0,2);
  const yaml=readFileSync(new URL('../../content/programs/'+id+'.yml',import.meta.url),'utf8');
  const plain=readProgram(yaml,format);
  assert.equal(plain.format,format);
  assert.deepEqual(plain.items,items,id);
  const draft={items,format,music:id,name:'  # 녹턴: 夜想曲',defaultName:id,index:items.length-1};
  const text=writeProgram(draft);
  assert.match(text,/^kind: program/m);
  assert.deepEqual(readProgram(text),draft,id);
 }
});

test('programs made with retired practice samples can still be edited and exported',()=>{
 // Existing drafts persist the old label, independent of the sample catalog.
 const items=[entry('push',4),entry('F',3),entry('Eu',1,true),entry('S',3,true)];
 const format='SP';
 for(const defaultName of ['Quad Combination','Double Jumps','Euler Combination','SP Practice','Spin Variations']){
  const draft={items,defaultName,format,music:'local:user-track',name:'',index:0};
  assert.deepEqual(readSnapshot(draft),draft);
  assert.deepEqual(readProgram(writeProgram(draft)),draft,defaultName);
 }
});

test('a program opens as a replay and a program replay remains editable',()=>{
 for(const id of ['SP12','FS11','FS12']){
  const format=id.slice(0,2),items=showcases[id];
  const record=readReplay(writeProgram({items,format,music:id,name:'No. 1'}));
  const run=simulate(items,{format,limit:musicLimit(id)});
  assert.equal(record.kind,'plan');
  assert.equal(record.v,replayVersion);
  assert.equal(record.limit,run.limit);
  assert.equal(record.score,run.score);
  const text=writeReplay(record),imported=readReplay(text);
  assert.ok(!text.includes(record.id));
  assert.notEqual(imported.id,record.id);
  assert.deepEqual(imported,{...record,id:imported.id});
  assert.deepEqual(readProgram(text).items,record.items);
  assert.equal(stream(imported).play(run.end).score,run.score);
 }
});

test('EX drafts and shared programs preserve long sequences, local clocks and noncompetitive spins',()=>{
 const format='EX',items=Array.from({length:803},()=>entry('gap',.5));
 assert.equal(maxElements(format),Infinity);
 const local='local:gala',name='Curtain call';
 registerTrackDuration(local,401.25);
 for(const [music,seconds] of [['SP01',160],['FS12',240],['FS11',90.9],['EX01',trackOf('EX01').durationSec],[local,401.25]]){
  const source=readSnapshot({format,music,name,items,index:items.length-1});
  assert.equal(source.items.length,items.length);
  assert.equal(source.index,items.length-1);
  const file=writeProgram(source);
  assert.deepEqual(readProgram(file),source);
  const record=readReplay(file);
  assert.equal(record.limit,Math.round(seconds*TICKS));
  assert.equal(record.end,record.limit);
  assert.equal(record.score,0);
  const copy=readReplay(writeReplay(record));
  assert.deepEqual(copy,{...record,id:copy.id});
  const g=stream(copy).play(copy.end);
  assert.equal(g.format,format);
  assert.equal(g.now,record.limit);
 }
 assert.deepEqual(readProgram(writeProgram({format,items:[...items,entry('gap',1)]})).items.at(-1),entry('gap',1));
 registerTrackDuration(local,601);
 const extended={v:replayVersion,format,music:local,items:[entry('push')]};
 assert.equal(readReplay(JSON.stringify(extended)).limit,600*TICKS);
 assert.throws(()=>readReplay(JSON.stringify({...extended,limit:601*TICKS})));
 assert.throws(()=>writeProgram({format:'SP',items}));
 assert.throws(()=>writeProgram({format:'SP',music:'FS12',items:[entry('push')]}));
 for(const format of ['SP','FS'])assert.throws(()=>writeProgram({format,music:'EX01',items:[entry('push')]}));
 const spin={k:'comb',spin:{stages:[{pose:'up',turns:2},{pose:'layback',turns:2}]}};
 const rec=readReplay(writeProgram({format,items:[spin]}));
 assert.deepEqual(readProgram(writeReplay(rec)).items,rec.items);
 assert.throws(()=>writeProgram({format:'FS',items:[spin]}));
});

test('EX cannot be used for match input recordings even if a file mislabels the playable source',()=>{
 const invalid={...recordGame('SP').snapshot(),format:'EX'};
 assert.throws(()=>recordGame('EX'));
 assert.throws(()=>stream(invalid));
 assert.throws(()=>writeReplay(invalid));
 const db=archive(null);
 assert.equal(db.save(invalid),false);
 assert.deepEqual(db.list(),[]);
 for(const kind of ['match','plan',undefined]){
  const text=JSON.stringify({...invalid,id:undefined,kind});
  assert.throws(()=>readReplay(text));
  assert.throws(()=>readProgram(text,'SP',{routeMatch:true}));
 }
});

test('retired and unknown replay formats are rejected, while program files stay independent',async()=>{
 const current=coachRecord(simulate([entry('backflip')]),'Jump');
 assert.equal(stream(readReplay(writeReplay(current))).issues,1);
 const notices=[];
 for(const source of [current,match()]){
  for(let v=1;v<=replayVersion+1;v++){
   if(v>=21&&v<=replayVersion)continue;
   const old={...source,v},text=JSON.stringify({...old,id:undefined});
   assert.throws(()=>writeReplay(old));
   assert.throws(()=>readReplay(text),/unsupported replay version/);
   assert.throws(()=>readProgram(text),/unsupported replay version/);
   for(const format of [undefined,()=>'SP']){
    const button={},input={files:[new Blob([text])]};
    bindYmlImport(button,input,{format,accept(){assert.fail()},notice:n=>notices.push(n)});
    await input.onchange();
    assert.equal(button.disabled,false);
    assert.equal(notices.at(-1),'This replay version is not supported.');
   }
  }
 }
 const program=writeProgram({format:'SP',items:[entry('backflip')]});
 assert.equal(readReplay(program).v,replayVersion);
 assert.deepEqual(readProgram(program).items,current.items);
});

test('key recordings retain the Loop rules used when recorded, including after re-export',()=>{
 // A real v21 take: RBI, three-turn to RBO, then 6323 and Jump.
 const events=[
  [0,'ArrowLeft',1],[0,'KeyF',1],[0,'KeyF',0],[0,'ArrowLeft',0],[24,'ShiftLeft',1],[24,'ShiftLeft',0],
  [50,'ArrowRight',1],[52,'ArrowDown',1],[54,'ArrowRight',0],[56,'ArrowRight',1],
  [56,'Space',1],[56,'Space',0],[56,'ArrowRight',0],[56,'ArrowDown',0]
 ];
 const old={kind:'match',v:21,format:'SP',limit:9600,end:136,events,score:.65};
 const roll=events.filter(([at,key])=>at!==56||key!=='ArrowRight');
 // Release Down before Jump to complete 236. Only v21 preferred the
 // earlier 6323 over a finished Toe Loop.
 const toe=[...events.slice(0,10),events.at(-1),...events.slice(10,-1)];
 for(let v=21;v<=replayVersion;v++){
  const imported=readReplay(JSON.stringify({...old,v,score:v===22?0:.65}));
  for(const tape of [imported,readReplay(writeReplay(imported))]){
   assert.equal(tape.v,v);
   const run=stream(tape);
   assert.equal(run.play(60).air?.trick.code,v===22?undefined:'Lo');
   assert.equal(run.play(136).score,v===22?0:.65);
   if(v!==22)assert.equal(run.rows.at(-1).label,'1Lo');
  }
  assert.equal(stream({...old,v,events:roll}).play(60).air?.trick.code,v===21?undefined:'Lo');
  assert.equal(stream({...old,v,events:toe}).play(60).air?.trick.code,v===21?'Lo':'T');
 }
});

test('slow rolls remain misses in v21–23 exports and play back as jumps from v24',()=>{
 const live=recordGame('SP'),g=live.game;
 roll(g,{interval:21});
 assert.equal(g.air?.trick.code,'A');
 g.advance(140);
 const current=live.snapshot();
 assert.equal(current.v,replayVersion);
 assert.ok(current.score>0);
 for(let v=21;v<=replayVersion;v++){
  const record=v>=24?{...current,v}:{...current,v,score:0,rows:[]};
  const copy=readReplay(writeReplay(record)),run=stream(copy);
  assert.equal(copy.v,v);
  assert.equal(run.play(65).air?.trick.code,v>=24?'A':undefined);
  assert.equal(run.play(run.end).score,record.score);
 }
});

function match(){
 const live=recordGame('FS'),g=live.game;
 g.setMusicLimit(7200);
 live.pin(5);
 g.input('KeyF',true);g.advance(1);g.clearKeys();g.advance(4);
 roll(g);
 const {lift,target}=g.air;
 g.advance(lift-g.now+target.close);g.input('KeyS',true);
 g.advance(target.open-target.close);g.input('KeyS',false);
 g.advance(100);live.stopEarly();g.advance(1000);
 return {...live.snapshot(),music:'local:user-track',name:'A: #1 & #2'};
}
test('a recorded match preserves all transitions, pins, early cut and final seek, under a fresh archive ID',()=>{
 const r=match(),text=writeReplay(r),next=readReplay(text);
 assert.throws(()=>readProgram(text));
 assert.ok(r.events.some(e=>e[1]==='clear')&&r.rows.length&&r.stoppedAt);
 assert.deepEqual(next,{...r,id:next.id});
 assert.notEqual(next.id,r.id);
 assert.notEqual(next.id,readReplay(text).id);
 const plan=stream(next);
 assert.equal(plan.musicEnd,r.stoppedAt);
 assert.equal(plan.play(plan.end).score,r.score);
 assert.equal(plan.play(0).pinned.code,stream(r).play(0).pinned.code);
});

test('the playable source selects the tab and missing cached judgments are rebuilt',()=>{
 const tape=match(),plan=coachRecord(simulate([entry('push',3),entry('T',2)]),'Study');
 for(const original of [tape,plan]){
  for(const kind of [undefined,original.kind==='match'?'plan':'match']){
   const file={...original,kind,id:undefined,score:undefined,rows:undefined,stoppedAt:undefined};
   if(original.kind==='plan')delete file.end;
   const restored=readReplay(JSON.stringify(file));
   assert.deepEqual({...restored,id:original.id},original);
   assert.equal(stream(restored).play(restored.end).score,original.score);
  }
 }
 for(const patch of [{events:undefined},{events:undefined,rows:undefined},{items:plan.items},
   {rows:undefined,score:tape.score+1},{rows:undefined,events:null},
   {rows:undefined,score:undefined,events:[[0,'invalid',1]]}]){
  assert.throws(()=>readReplay(JSON.stringify({...tape,id:undefined,...patch})));
 }
});

test('a bare list imported from Replays uses the segment in the filename only if metadata is absent',async()=>{
 for(const [name,text,format] of [
  ['FS12.yml','- {k: push, n: 3}','FS'],
  ['Finale - EX.yml','- {k: push, n: 3}','EX'],
  ['study.yml','- {k: push, n: 3}','SP'],
  ['FS.yml',writeProgram({format:'SP',items:[entry('push',3)]}),'SP']
 ]){
  const input={files:[new File([text],name)]},imported=[];
  bindYmlImport({},input,{accept:r=>imported.push(r),notice:key=>assert.fail(key)});
  await input.onchange();
  assert.equal(imported.length,1);
  assert.equal(imported[0].kind,'plan');
  assert.equal(imported[0].format,format);
  assert.deepEqual(imported[0].items,[entry('push',3)]);
 }
});

test('YAML validation rejects partial recipes, unsupported versions, arbitrary tags, aliases and oversized files',()=>{
 for(const text of [
  '', '[]','null','{}','- {k: gap, n: 1, n: 2}', '- {k: A, n: 5}', '- {k: A, link: 1}',
  '- {k: connect, n: 12.1}', '- {k: connect, n: 1.01}', '- {k: gap, n: 0}', '- {k: gap, phrase: [wing]}', '- {k: choreo, moves: [{k: [fan]}, {k: Y}]}', '- {k: gap, phrase: fake}', '- {k: gap, ending: beat, freeze: 7}',
  '- {k: steps, steps: [{}]}','- {k: steps, steps: [{k: bad}]}',
  '- {k: steps, steps: [{k: three, entry: LFR}]}','- {k: steps, steps: [{k: three, glide: 181}]}',
  '- {k: choreo, moves: [{k: eagle}]}','- {k: choreo, moves: [{k: eagle, hold: 5}, {k: fan}]}',
  '- {k: backflip, n: 1}', '- {k: constructor}', '- {k: A, __proto__: {n: 3}}',
  '- {k: A}\n- {k: bad}', '- {k: A}\n---\n- {k: Lz}', '- !x {k: A}', '- &a {k: A}\n- *a',
  '[&a [*a]]', '- {k: gap}\n'.repeat(workspace.maxElements+1), '['.repeat(100)+']'.repeat(100),
  'kind: program\nv: 2\nformat: SP\nitems: [{k: A}]',
  'kind: program\nv: 1\nformat: SP\nmusic: https://bad\nitems: [{k: A}]',
  '- {k: A}\n#'+'가'.repeat(Math.ceil(MAX_BYTES/3))
 ])assert.throws(()=>readProgram(text),text.slice(0,90));
});

test('malformed match data cannot change clock limits, overwrite IDs, spoof a score or insert markup',()=>{
 const r=match();
 for(const patch of [
  {id:'existing'}, {v:999}, {limit:0}, {score:r.score+1}, {end:1e12}, {rows:[]},
  {stoppedAt:null}, {events:[[0,'pin',100]]}, {events:[[10,'clear'],[5,'clear']]},
  {events:[[0,'invalid',1]]}, {events:[[0,'KeyD',3]]},
  {events:[...r.events,[r.stoppedAt,'clear']]}, {events:[[0,'clear',1]]},
  {rows:[{...r.rows[0],label:'<b>Jump</b>'}]}, {rows:[{...r.rows[0],start:-1}]},
  {rows:[{...r.rows[0],label:'4Lz'}]}, {rows:[{...r.rows[0],start:0}]},
  {rows:[{...r.rows[0],issue:!r.rows[0].issue}]}
 ])assert.throws(()=>readReplay(JSON.stringify({...r,id:undefined,...patch})));
});

test('local YML downloads can be selected again after a failed read, without committing invalid data',async t=>{
 const files=[],notices=[],received=[];
 let picked=0;
 installGlobal(t,'URL',{createObjectURL(blob){files.push(blob);return 'blob:test'},revokeObjectURL(){}});
 installGlobal(t,'setTimeout',fn=>fn());
 const names=[];
 installGlobal(t,'document',{createElement:()=>({click(){names.push(this.download)}})});
 const program={format:'FS',items:[entry('push',4),entry('backflip')],music:'FS12'};
 downloadYml(program,'Program: / file');
 downloadYml(match(),'Saved / match',true);
 assert.equal(files.length,2);
 for(const name of names){
  assert.match(name,/\.yml$/);
  assert.doesNotMatch(name,/[/:]/);
 }
 for(const [i,file] of files.entries()){
  const button={},input={click(){picked++}};
  bindYmlImport(button,input,{
   format:i===0?()=>'SP':undefined,notice:k=>notices.push(k),accept:(data,message)=>received.push({data,message})
  });
  button.onclick();
  for(const bad of [{size:MAX_BYTES+1},new Blob(['# Bad file'])]){
   input.files=[bad];await input.onchange();
   assert.equal(received.length,i);
  }
  input.files=[file];input.value='file.yml';await input.onchange();
  assert.equal(input.value,'');assert.equal(button.disabled,false);
  assert.equal(received.length,i+1);
 }
 assert.equal(notices.length,4);
 assert.equal(picked,2);
 assert.deepEqual(received[0].data.items,program.items);
 assert.equal(received[0].data.music,'FS12');
 assert.equal(received[0].message,'');
 assert.equal(received[1].data.kind,'match');
 assert.equal(received[1].data.music,'');
 assert.ok(received[1].message);
 const name='FS · 챕터5 · 2026-12-31';
 downloadYml({...match(),name},name,true);
 assert.equal(names.at(-1),name+' - Replay.yml');
 assert.equal(readReplay(await files.at(-1).text()).name,name);
});


test('selecting a match in the editor explains where to open it and preserves the draft',async()=>{
 const button={},input={files:[new Blob([writeReplay(match())])]},messages=[];
 let imports=0;
 bindYmlImport(button,input,{format:()=>'FS',accept(){imports++},notice:text=>messages.push(text)});
 await input.onchange();
 assert.equal(imports,0);
 assert.equal(input.value,'');
 assert.equal(button.disabled,false);
 assert.match(messages[0],/Replays/);
});

test('a low-speed backflip replay preserves the music cut without a landing',()=>{
 const live=recordGame('SP'),g=live.game;
 tap(g,'ShiftLeft');g.advance(30);
 tap(g,'ArrowDown');tap(g,'ArrowUp');tap(g,'ArrowDown');chord(g,['ArrowUp','Space']);
 g.advance(5);live.stopEarly();g.advance(500);
 const current=live.snapshot();
 const imported=readReplay(writeReplay(current));
 assert.deepEqual({...imported,id:current.id},current);
 const replay=stream(imported),flip=replay.rows.at(-1);
 assert.equal(flip.kind,'acro');assert.equal(flip.start,30);
 assert.equal(flip.end,g.lastAction.at);assert.equal(g.lastAction.aborted,true);assert.equal(flip.score,0);assert.ok(flip.issue);
 assert.equal(replay.musicEnd,current.stoppedAt);
 assert.ok(replay.play(replay.end).ended);
 assert.deepEqual(stream(readReplay(writeReplay(imported))).rows,replay.rows);
});

test('the missing-track message reflects the destination of an import',async()=>{
 const program={format:'FS',music:'FS99',items:[entry('push',4)]};
 for(const format of [undefined,()=>'SP']){
  const input={files:[new Blob([writeProgram(program)])]};
  let received;
  bindYmlImport({},input,{format,notice:key=>assert.fail(key),accept:(value,warning)=>received={value,warning}});
  await input.onchange();
  assert.equal(received.value.music,'');
  assert.match(received.warning,format?/default track/:/without music/);
 }
});
