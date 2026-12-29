import test from 'node:test';
import assert from 'node:assert/strict';
import {evaluatePCS} from '../../client/pcs.mjs';
import {documentFixture as fixture,installGlobal,memoryStorage} from '../support/browser.mjs';
import {points} from '../../client/i18n.mjs';
import {showcases} from '../../client/showcase.mjs';
import {musicName} from '../../client/music-ui.mjs';
import {recordsPanel} from '../../client/records.mjs';
import {coachRecord,stream,recordGame} from '../../client/replay.mjs';
import {writeReplay} from '../../client/exchange.mjs';
import {bindYmlImport} from '../../client/yaml-files.mjs';
import {simulate,entry,clockTenths} from '../../client/plan.mjs';


function archiveFixture(t){
 const get=fixture(t),localStorage=memoryStorage(),played=[];
 installGlobal(t,'window',{localStorage});
 const tabs=['match','plan'].map(kind=>{
  const tab=get(kind);tab.dataset.kind=kind;return tab;
 });
 document.querySelectorAll=selector=>selector==='[data-kind]'?tabs:[];
 const records=recordsPanel({open(){},play:r=>played.push(r)});
 const list=get('archiveList');
 const actions=(row=list.children[0])=>row.children.find(node=>node.className==='rowButtons').children;
 const click=(key,row)=>actions(row).find(b=>b.dataset.action===key).onclick();
 return {get,localStorage,played,tabs,records,list,actions,click};
}

test('both replay tabs offer import, independent of the competition setup',t=>{
 const {tabs,get,records}=archiveFixture(t);
 records.open();
 for(const i of [1,0,1]){
  tabs[i].onclick();
  assert.ok(!get('importReplay').hidden);
 }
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

test('imported replay files select their archive tab and never overwrite the original record',async t=>{
 const {get,localStorage,played,tabs,records,list,click}=archiveFixture(t);
 const {rec}=records.savePlan(simulate([entry('push',4),entry('backflip')]),'SP study','SP12');
 const key='if.replay.'+rec.id,before=localStorage.getItem(key);
 records.open();
 const file=get('replayFile');
 async function select(text){
  file.files=[new Blob([text])];
  await file.onchange();
  assert.equal(localStorage.getItem(key),before);
 }
 await select(writeReplay(rec));
 assert.equal(localStorage.length,2);
 assert.equal(list.children.length,2);
 for(const row of list.children)click('재생',row);
 assert.equal(new Set(played.map(r=>r.id)).size,2);
 for(const replay of played)assert.deepEqual(replay,{...rec,id:replay.id});
 const live=recordGame('FS');
 live.game.advance(90);live.stopEarly();live.game.advance(300);
 const match={...live.snapshot(),music:'FS12'};
 await select(writeReplay(match));
 assert.deepEqual(tabs.map(tab=>tab.getAttribute('aria-pressed')),['true','false']);
 assert.equal(list.children.length,1);
 click('재생');
 assert.deepEqual(played.at(-1),{...match,id:played.at(-1).id});
 assert.notEqual(played.at(-1).id,match.id);
 const row=list.children[0];
 list.scrollTop=32;
 const badFile=new Blob(['kind: match\nevents: []']);
 for(const files of [[],[badFile],[badFile]]){
  get('archiveStatus').textContent='';
  file.files=files;file.value=files.length?'replay.yml':'';
  await file.onchange();
  assert.equal(file.value,'');
  assert.equal(get('importReplay').disabled,false);
  assert.equal(Boolean(get('archiveStatus').textContent),files.length>0);
  assert.equal(localStorage.getItem(key),before);
  assert.equal(localStorage.length,3);
  assert.equal(tabs[0].getAttribute('aria-pressed'),'true');
  assert.equal(list.children.length,1);
  assert.equal(list.children[0],row);
  assert.equal(list.scrollTop,32);
 }
 tabs[1].onclick();
 assert.equal(list.children.length,2);
});

test('an input tape selected in the editor goes to Competition without replacing the draft',async t=>{
 const {records,localStorage,tabs,list,click,played}=archiveFixture(t);
 records.savePlan(simulate([entry('push',4)]),'Draft','SP12');
 const saved=localStorage.getItem(localStorage.key(0));
 const live=recordGame('FS');
 live.game.advance(61);live.stopEarly();live.game.advance(500);
 const tape=live.snapshot(),input={files:[new Blob([writeReplay(tape)])]},notices=[];
 bindYmlImport({},input,{format:()=>'SP',accept(){assert.fail('would replace draft')},
  notice:key=>notices.push(key),importMatch:records.importMatch});
 await input.onchange();
 assert.deepEqual(notices,['리플레이의 경기 탭에 추가했습니다.']);
 assert.equal(localStorage.length,2);
 assert.equal(localStorage.getItem(localStorage.key(0)),saved);
 records.open();
 assert.equal(tabs[0].getAttribute('aria-pressed'),'true');
 assert.equal(list.children[0].children[0].className,'segment FS');
 click('재생');
 assert.deepEqual(played[0],{...tape,music:'',id:played[0].id});
});

test('switching archive tabs keeps the same viewport even when one list is empty',t=>{
 const {records,tabs,list}=archiveFixture(t);
 for(let i=0;i<4;i++)records.savePlan(simulate([entry('push',2)]),'No. '+i);
 records.open();
 const height=list.style.height;
 assert.ok(height);
 tabs[0].onclick();
 assert.equal(list.children[0].className,'emptyRecords');
 assert.equal(list.style.height,height);
 tabs[1].onclick();
 assert.equal(list.children.length,4);
 assert.equal(list.style.height,height);
});

test('archive playback silences missing built-ins without changing stored replays',t=>{
 const {localStorage,played,records,click}=archiveFixture(t);
 const rec=coachRecord(simulate([entry('gap',2)]),'Study');
 for(const [music,expected] of [['SP99',''],['local:upload','local:upload'],['SP12','SP12']]){
  assert.ok(records.save({...rec,music}));
  const key='if.replay.'+rec.id,before=localStorage.getItem(key);
  records.open();
  click('재생');
  assert.deepEqual(played.at(-1),{...JSON.parse(before),music:expected});
  assert.equal(localStorage.getItem(key),before);
 }
});

test('saving a program after a competition brings the user back to the program tab',t=>{
 const {records,tabs,actions}=archiveFixture(t);
 const match=recordGame('SP').snapshot();
 records.save(match);records.open();
 const p=simulate([entry('push',3)]);
 records.savePlan(p,'Routine','SP01');records.open();
 const active=()=>tabs.find(tab=>tab.getAttribute('aria-pressed')==='true').dataset.kind;
 assert.equal(active(),'plan');
 assert.ok(actions().some(b=>b.dataset.action==='편집'));
 records.save(match);records.open();
 assert.equal(active(),'match');
 assert.deepEqual(actions().map(b=>b.dataset.action),['이름 변경','삭제','내보내기','재생']);
 assert.match(actions().find(b=>b.dataset.action==='내보내기').innerHTML,/exportIcon/);
});

test('archive rows keep the score and duration separate while editing, without a date',t=>{
 const {records,localStorage,list,actions:buttons,click}=archiveFixture(t);
 const run=simulate(showcases.SP12),total=evaluatePCS(run).total;
 const {rec}=records.savePlan(run,'River','SP12');
 assert.ok(total>rec.score);
 records.open();
 const info=()=>list.children[0].children.find(node=>node.className==='recordInfo').children;
 const actions=buttons().map(b=>b.dataset.action);
 assert.deepEqual(actions,['편집','이름 변경','삭제','내보내기','재생']);
 assert.ok(buttons().every(b=>b.innerHTML.includes('<svg')));
 const stats=()=>list.children[0].children.find(node=>node.className==='recordStats').children.map(node=>node.textContent);
 assert.equal(list.children[0].children[0].className,'segment SP');
 assert.deepEqual(info().map(node=>node.textContent),['River',musicName('SP12')]);
 assert.deepEqual(stats(),[points(total),clockTenths(rec.end)]);
 assert.ok(buttons().every(b=>b.getAttribute('aria-label')));
 list.querySelector=()=>({focus(){},select(){}});
 click('이름 변경');
 assert.equal(buttons()[0].inert,true);
 assert.deepEqual(buttons()[0].children.map(b=>b.dataset.action),actions);
 assert.deepEqual(stats(),[points(total),clockTenths(rec.end)]);
 const field=info()[0];
 field.value='Lake';field.oninput();field.onkeydown({key:'Enter',preventDefault(){}});
 assert.equal(info()[0].textContent,'Lake');
 assert.equal(localStorage.length,1);
 click('이름 변경');
 info()[0].onkeydown({key:'Escape',preventDefault(){}});
 assert.equal(info()[0].textContent,'Lake');
 assert.deepEqual(stats(),[points(total),clockTenths(rec.end)]);
});

test('opening the archive reads once and in-place edits preserve unrelated rows',t=>{
 const get=fixture(t),storage=memoryStorage(),list=get('archiveList');
 installGlobal(t,'window',{localStorage:storage});
 const plan=simulate([entry('gap',2)]);
 for(const [date,name] of ['Sun','Moon'].entries()){
  const record={...coachRecord(plan,name),date};
  storage.setItem('if.replay.'+record.id,JSON.stringify(record));
 }
 const panel=recordsPanel({open(){}});
 let reads=0;
 const getItem=storage.getItem;
 storage.getItem=key=>{reads++;return getItem(key)};
 list.querySelector=()=>({focus(){},select(){}});
 list.scrollTop=130;
 panel.open();
 const [first,second]=list.children;
 const name=row=>row.children[1].children[0];
 const actions=row=>row.children.find(node=>node.className==='rowButtons').children;
 assert.equal(first.children.find(node=>node.className==='recordStats').children[0].textContent,points(evaluatePCS(plan).total));
 const otherTitle=name(second);
 actions(first).find(b=>b.dataset.action==='이름 변경').onclick();
 assert.equal(name(first).value,'Moon');
 assert.equal(name(second),otherTitle);
 actions(second).find(b=>b.dataset.action==='삭제').onclick();
 assert.equal(name(first).textContent,'Moon');
 actions(second)[1].children.find(button=>button.dataset.action==='취소').onclick();
 assert.equal(name(second),otherTitle);
 actions(first).find(b=>b.dataset.action==='이름 변경').onclick();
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
 list.querySelector=()=>({focus(){},select(){}});
 const row=list.children[0];
 assert.equal(records.cancelChoice(),false);
 for(const key of ['삭제','이름 변경']){
  click(key);
  assert.equal(records.cancelChoice(),true);
  assert.equal(records.cancelChoice(),false);
  assert.equal(list.children[0],row);
  assert.equal(row.children[1].children[0].textContent,'Nocturne');
  assert.ok(actions().every(b=>b.dataset.action));
 }
});
