import test from 'node:test';
import assert from 'node:assert/strict';
import {evaluatePCS} from '../../client/pcs.mjs';
import {documentFixture as fixture,installGlobal,memoryStorage} from '../support/browser.mjs';
import {locales,points,setLocale} from '../../client/i18n.mjs';
import {isolateLocale} from '../support/locale.mjs';
import {showcases} from '../../client/showcase.mjs';
import {musicName} from '../../client/music-ui.mjs';
import {recordsPanel,matchSnapshot,playbackTitle} from '../../client/records.mjs';
import {coachRecord,stream,recordGame} from '../../client/replay.mjs';
import {readReplay,writeReplay} from '../../client/exchange.mjs';
import {bindYmlImport} from '../../client/yaml-files.mjs';
import {simulate,entry,clockTenths} from '../../client/plan.mjs';


function archiveFixture(t){
 const get=fixture(t),localStorage=memoryStorage(),played=[],edited=[];
 installGlobal(t,'window',{localStorage});
 const records=recordsPanel({open(){},play:r=>played.push(r),edit:r=>edited.push(r)});
 const list=get('archiveList'),replays=get('replayList');
 for(const target of [list,replays])target.querySelector=()=>({focus(){},select(){}});
 const actions=(row=list.children[0])=>row.children.find(node=>node.className==='rowButtons').children;
 const click=(key,row)=>actions(row).find(b=>b.dataset.action===key).onclick();
 return {get,localStorage,played,edited,records,list,actions,click,replays};
}

test('programs and competition replays have separate list and import controls',t=>{
 const {get,records,list,replays}=archiveFixture(t);
 records.open();records.replays();
 assert.ok(get('importProgram').onclick&&get('importReplay').onclick);
 assert.notEqual(list,replays);
 assert.notEqual(list.children[0].textContent,replays.children[0].textContent);
});

test('live match names use the local save date and the played chapter, including across UTC midnight',t=>{
 isolateLocale(t);
 const zone=process.env.TZ;
 t.after(()=>{if(zone===undefined)delete process.env.TZ;else process.env.TZ=zone});
 process.env.TZ='Asia/Seoul';
 t.mock.method(Date,'now',()=>Date.parse('2026-12-31T15:01:00Z'));
 setLocale('ko');
 const short=recordGame('SP');
 short.music='SP01';
 short.game.advance(60);
 const partial=matchSnapshot(short);
 assert.equal(partial.name,'SP · 2027-01-01');
 assert.equal(partial.music,short.music);
 assert.equal(readReplay(writeReplay(partial)).name,partial.name);
 const free=recordGame('FS');
 free.music='FS10';
 free.game.setMusicLimit(90);free.game.advance(400);
 const final=matchSnapshot(free,5);
 assert.equal(final.name,'FS · 챕터5 · 2027-01-01');
 assert.equal(playbackTitle(final),final.name+' · '+musicName(free.music));
 setLocale('en');
 assert.equal(matchSnapshot(free,5).name,'FS · Chapter 5 · 2027-01-01');
 assert.equal(readReplay(writeReplay(final)).name,final.name);
});

test('compact season titles preserve the full date and the editable name in every locale',t=>{
 isolateLocale(t);
 const {records,replays,click}=archiveFixture(t);
 const session=recordGame('FS');session.music='FS10';
 records.replays();
 for(const locale of Object.keys(locales)){
  setLocale(locale);
  const rec=matchSnapshot(session,5);
  records.render({records:[rec]});
  const info=replays.children[0].children[1],heading=info.children[0];
  assert.equal(heading.title,rec.name);
  assert.equal(heading.children[2].textContent,'#5');
  assert.ok(rec.name.endsWith(heading.children[3].textContent));
  click('Rename',replays.children[0]);
  assert.equal(info.children[0].value,rec.name);
  records.cancelChoice();
 }
});

test('renaming an automatic title keeps the song and score in place and updates playback immediately',t=>{
 const {records,replays,click,played}=archiveFixture(t);
 const live=recordGame('SP');live.music='SP02';
 const rec=matchSnapshot(live);
 records.save(rec);records.replays();
 const row=replays.children[0],[,info,stats]=row.children,[title,song]=info.children;
 assert.equal(title.textContent,rec.name);
 assert.equal(song.textContent,musicName(live.music));
 click('Rename',row);
 const input=info.children[0];
 assert.equal(input.value,rec.name);
 input.value='New name';input.oninput();input.onkeydown({key:'Enter',preventDefault(){}});
 assert.equal(row.children[2],stats);
 assert.equal(info.children[1],song);
 assert.equal(info.children[0].textContent,'New name');
 click('Play',row);
 assert.equal(playbackTitle(played.at(-1)),'SP · '+song.textContent+' · New name');
 records.replays();
 assert.equal(replays.children[0].children[1].children[0].textContent,'New name');
});

test('coach preview is transient, separate saves of an unchanged routine reuse one recording',t=>{
 const {list,localStorage,records}=archiveFixture(t);
 const plan=simulate([entry('push',4),entry('T',2)],{format:'FS'});
 const tmp=coachRecord(plan,'River');
 assert.equal(stream(tmp).play(plan.end).score,plan.score);
 assert.equal(localStorage.length,0);
 const save=(name='River',song='FS02')=>records.savePlan(plan,name,song).rec;
 const r=save();
 assert.equal(r.id,save().id);
 assert.equal(localStorage.length,1);
 records.open();
 assert.equal(list.children.length,1);
 assert.notEqual(r.id,save('New').id);
 assert.notEqual(r.id,save('River','FS01').id);
 assert.equal(localStorage.length,3);
});

test('imported replay files are routed to the appropriate list and never overwrite the original record',async t=>{
 const {get,localStorage,played,edited,replays,records,list,click}=archiveFixture(t);
 const {rec}=records.savePlan(simulate([entry('push',4),entry('backflip')]),'SP study','SP12');
 const key='if.replay.'+rec.id,before=localStorage.getItem(key);
 records.open();
 const file=get('programFile');
 async function select(text){
  file.files=[new Blob([text])];
  await file.onchange();
  assert.equal(localStorage.getItem(key),before);
 }
 await select(writeReplay(rec));
 assert.equal(localStorage.length,2);
 assert.equal(list.children.length,2);
 for(const row of list.children)click('Edit',row);
 assert.equal(played.length,0);
 assert.equal(new Set(edited.map(r=>r.id)).size,2);
 for(const program of edited)assert.deepEqual(program,{...rec,id:program.id});
 const live=recordGame('FS');
 live.game.advance(90);live.stopEarly();live.game.advance(300);
 const match={...live.snapshot(),music:'FS12'};
 await select(writeReplay(match));
 assert.equal(list.children.length,2);
 records.replays();
 assert.equal(replays.children.length,1);
 click('Play',replays.children[0]);
 assert.deepEqual(played.at(-1),{...match,id:played.at(-1).id});
 assert.notEqual(played.at(-1).id,match.id);
 const row=replays.children[0];
 replays.scrollTop=32;
 const badFile=new Blob(['kind: match\nevents: []']);
 for(const files of [[],[badFile],[badFile]]){
  get('replayStatus').textContent='';
  const file=get('replayFile');
  file.files=files;file.value=files.length?'replay.yml':'';
  await file.onchange();
  assert.equal(file.value,'');
  assert.ok(!get('importReplay').disabled);
  assert.equal(Boolean(get('replayStatus').textContent),files.length>0);
  assert.equal(localStorage.getItem(key),before);
  assert.equal(localStorage.length,3);
  assert.equal(replays.children.length,1);
  assert.equal(replays.children[0],row);
  assert.equal(replays.scrollTop,32);
 }
 records.open();
 assert.equal(list.children.length,2);
});

test('an input tape selected in the editor goes to Competition without replacing the draft',async t=>{
 const {records,localStorage,replays,click,played}=archiveFixture(t);
 records.savePlan(simulate([entry('push',4)]),'Draft','SP12');
 const saved=localStorage.getItem(localStorage.key(0));
 const live=recordGame('FS');
 live.game.advance(61);live.stopEarly();live.game.advance(500);
 const tape=live.snapshot(),input={files:[new Blob([writeReplay(tape)])]},notices=[];
 bindYmlImport({},input,{format:()=>'SP',accept(){assert.fail('would replace draft')},
  notice:key=>notices.push(key),importMatch:records.importMatch});
 await input.onchange();
 assert.deepEqual(notices,['Added to competition replays.']);
 assert.equal(localStorage.length,2);
 assert.equal(localStorage.getItem(localStorage.key(0)),saved);
 records.replays();
 assert.equal(replays.children[0].children[0].className,'segment FS');
 click('Play',replays.children[0]);
 assert.deepEqual(played[0],{...tape,music:'',id:played[0].id});
});

test('saving another program never changes competition history or the scroll position',t=>{
 const {records,replays,list}=archiveFixture(t);
 for(let i=0;i<4;i++)records.savePlan(simulate([entry('push',2)]),'No. '+i);
 records.open();list.scrollTop=100;
 records.replays();
 assert.equal(replays.children[0].className,'emptyRecords');
 records.open();
 assert.equal(list.children.length,4);
 assert.equal(list.scrollTop,100);
});

test('archive playback silences missing built-ins without changing stored replays',t=>{
 const {localStorage,played,records,click,replays}=archiveFixture(t);
 const rec=recordGame('SP').snapshot();
 for(const [music,expected] of [['SP99',''],['local:upload','local:upload'],['SP12','SP12']]){
  assert.ok(records.save({...rec,music}));
  const key='if.replay.'+rec.id,before=localStorage.getItem(key);
  records.replays();
  click('Play',replays.children[0]);
  assert.equal(played.at(-1).music,expected);
  assert.equal(played.at(-1).id,rec.id);
  assert.equal(localStorage.getItem(key),before);
 }
});

test('program edit keeps identity and only competition replays expose playback',t=>{
 const {records,replays,actions}=archiveFixture(t);
 records.save(recordGame('SP').snapshot());
 const first=records.savePlan(simulate([entry('push',3)]),'Routine','SP01').rec;
 const edit=records.savePlan(simulate([entry('push',4)]),'Routine 2','SP02',first.id).rec;
 assert.equal(edit.id,first.id);
 assert.deepEqual(records.programs(),[edit]);
 records.open();
 assert.deepEqual(actions().map(b=>b.dataset.action),['Rename','Delete','Export','Edit']);
 records.replays();
 const replay=actions(replays.children[0]);
 assert.deepEqual(replay.map(b=>b.dataset.action),['Rename','Delete','Export','Play']);
 assert.match(replay.find(b=>b.dataset.action==='Export').innerHTML,/exportIcon/);
});

test('EX saves stay editable and show only their duration outside the competition picker',t=>{
 isolateLocale(t);setLocale('ko');
 const {records,list,edited,click}=archiveFixture(t);
 const run=simulate([entry('push',4),entry('A',2)],{format:'EX'});
 const save=()=>records.savePlan(run,'Curtain call','FS12').rec;
 const first=save(),latest=save();
 assert.equal(latest.id,first.id);
 assert.deepEqual(records.programs(),[]);
 records.open();
 assert.equal(list.children.length,1);
 const [row]=list.children;
 assert.equal(row.children[0].className,'segment EX');
 assert.equal(row.children[0].title,'갈라쇼');
 assert.deepEqual(row.children[2].children.map(node=>node.textContent),[clockTenths(run.end)]);
 click('Edit',row);
 assert.deepEqual(edited,[latest]);
});

test('a gala adaptation saves separately and later edits stay on the copy',t=>{
 const {records,list}=archiveFixture(t);
 const save=(format,id,n)=>records.savePlan(simulate([entry('push',n)],{format}),'Encore','SP01',id).rec;
 const original=save('SP',null,3),gala=save('EX',original.id,3);
 assert.notEqual(original.id,gala.id);
 const edited=save('EX',gala.id,5);
 assert.equal(edited.id,gala.id);
 assert.deepEqual(records.programs(),[original]);
 records.open();
 assert.equal(list.children.length,2);
 assert.notEqual(save('SP',edited.id,5).id,edited.id);
 records.open();
 assert.equal(list.children.length,3);
});

test('program rows keep their song, score and duration while editing',t=>{
 const {records,localStorage,list,actions:buttons,click}=archiveFixture(t);
 const run=simulate(showcases.SP12),total=evaluatePCS(run).total;
 const {rec}=records.savePlan(run,'River','SP12');
 assert.ok(total>rec.score);
 records.open();
 const info=()=>list.children[0].children.find(node=>node.className==='recordInfo').children;
 const actions=buttons().map(b=>b.dataset.action);
 assert.deepEqual(actions,['Rename','Delete','Export','Edit']);
 assert.ok(buttons().every(b=>b.innerHTML.includes('<svg')));
 const stats=()=>list.children[0].children.find(node=>node.className==='recordStats').children.map(node=>node.textContent);
 assert.equal(list.children[0].children[0].className,'segment SP');
 assert.deepEqual(info().map(node=>node.textContent),['River',musicName('SP12')]);
 assert.deepEqual(stats(),[points(total),clockTenths(rec.end)]);
 assert.ok(buttons().every(b=>b.getAttribute('aria-label')));
 click('Rename');
 assert.equal(buttons()[0].inert,true);
 assert.deepEqual(buttons()[0].children.map(b=>b.dataset.action),actions);
 assert.deepEqual(stats(),[points(total),clockTenths(rec.end)]);
 const field=info()[0];
 field.value='Lake';field.oninput();field.onkeydown({key:'Enter',preventDefault(){}});
 assert.equal(info()[0].textContent,'Lake');
 assert.equal(localStorage.length,1);
 click('Rename');
 info()[0].onkeydown({key:'Escape',preventDefault(){}});
 assert.equal(info()[0].textContent,'Lake');
 assert.deepEqual(stats(),[points(total),clockTenths(rec.end)]);
});

test('opening the archive reads once and in-place edits preserve unrelated rows',t=>{
 const {localStorage:storage,list,records:panel,actions,click}=archiveFixture(t);
 const plan=simulate([entry('gap',2)]);
 for(const [date,name] of ['Sun','Moon'].entries()){
  const record={...coachRecord(plan,name),date};
  storage.setItem('if.replay.'+record.id,JSON.stringify(record));
 }
 let reads=0;
 const getItem=storage.getItem;
 storage.getItem=key=>{reads++;return getItem(key)};
 list.scrollTop=130;
 panel.open();
 const [first,second]=list.children;
 const name=row=>row.children[1].children[0];
 assert.equal(first.children.find(node=>node.className==='recordStats').children[0].textContent,points(evaluatePCS(plan).total));
 const otherTitle=name(second);
 click('Rename',first);
 assert.equal(name(first).value,'Moon');
 assert.equal(name(second),otherTitle);
 click('Delete',second);
 assert.equal(name(first).textContent,'Moon');
 actions(second)[1].children.find(button=>button.dataset.action==='Cancel').onclick();
 assert.equal(name(second),otherTitle);
 click('Rename',first);
 const input=name(first);
 input.value='Day';input.oninput();input.onkeydown({key:'Enter',preventDefault(){}});
 assert.equal(name(first).textContent,'Day');
 assert.equal(name(second),otherTitle);
 assert.equal(list.children[1],second);
 assert.equal(list.scrollTop,130);
 assert.equal(reads,2);
 panel.open();
 assert.equal(name(list.children[0]).textContent,'Day');
});

test('program saves with different cutoffs retain their distinct replay length',t=>{
 fixture(t);
 const localStorage=memoryStorage();
 installGlobal(t,'window',{localStorage});
 const panel=recordsPanel({open(){}});
 const save=limit=>panel.savePlan(simulate([entry('gap',5)],{limit}),'Practice').rec;
 const short=save(120),long=save(300);
 assert.notEqual(short.id,long.id);
 assert.equal(save(120).id,short.id);
 assert.equal(localStorage.length,2);
});

test('Back cancels an open archive action before dismissing the archive itself',t=>{
 const {list,records,click,actions}=archiveFixture(t);
 records.savePlan(simulate([entry('gap',2)]),'Nocturne','SP01');
 records.open();
 const row=list.children[0];
 assert.equal(records.cancelChoice(),false);
 for(const key of ['Delete','Rename']){
  click(key);
  assert.equal(records.cancelChoice(),true);
  assert.equal(records.cancelChoice(),false);
  assert.equal(list.children[0],row);
  assert.equal(row.children[1].children[0].textContent,'Nocturne');
  assert.ok(actions().every(b=>b.dataset.action));
 }
});

test('confirming removal only replaces the action strip in either list',t=>{
 const {get,records,list,replays,click,actions,localStorage}=archiveFixture(t);
 records.savePlan(simulate([entry('gap',2)]),'Nocturne','SP01');
 records.save({...recordGame('SP').snapshot(),music:'SP01'});
 for(const container of [list,replays]){
  const program=container===list;
  if(program)records.open();else records.replays();
  const status=get(program?'archiveStatus':'replayStatus');
  status.textContent='Imported';
  container.scrollTop=48;
  const row=container.children[0],info=row.children[1],subtitle=info.children[1];
  const open=()=>{
   click('Delete',row);
   assert.equal(info.children[1],subtitle);
   assert.equal(status.textContent,'Imported');
   assert.equal(container.scrollTop,48);
   const [space,choice]=actions(row);
   assert.ok(space.inert);
   assert.ok(choice.children.some(node=>node.getAttribute('role')==='alert'));
   return choice.children.filter(node=>node.dataset.action);
  };
  const size=localStorage.length;
  const buttons=open();
  assert.deepEqual(buttons.map(b=>b.dataset.action),['Cancel','Confirm Deletion']);
  buttons[0].onclick();
  assert.equal(info.children[1],subtitle);
  assert.equal(status.textContent,'Imported');
  assert.equal(localStorage.length,size);
  open()[1].onclick();
  assert.equal(localStorage.length,size-1);
  assert.equal(container.children[0].className,'emptyRecords');
 }
});

test('programs and competition replays show the track even when it is also the title',t=>{
 const {records,list,replays}=archiveFixture(t);
 const title=musicName('SP01');
 records.savePlan(simulate([entry('push',3)]),title,'SP01');
 records.open();
 const labels=container=>container.children[0].children.find(el=>el.className==='recordInfo').children.map(c=>c.textContent);
 assert.deepEqual(labels(list),[title,title]);
 const replay=recordGame('SP').snapshot();
 for(const name of ['',title,'First skate']){
  records.save({...replay,music:'SP01',name});
  records.replays();
  assert.deepEqual(labels(replays),[name||title,title]);
 }
});
