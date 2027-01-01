import {installGlobal} from '../support/browser.mjs';
import test from 'node:test';
import {isolateLocale} from '../support/locale.mjs';
import assert from 'node:assert/strict';
import {rowLabel} from '../../client/builder.mjs';
import {entry,phrases} from '../../client/plan.mjs';
import {setLocale} from '../../client/i18n.mjs';
import {trackName,trackOf,trackTime,tracks,musicLimit} from '../../client/catalog.mjs';
import {showcases} from '../../client/showcase.mjs';
import {writeProgram} from '../../client/exchange.mjs';
import {editorFixture as fixture} from '../support/editor.mjs';

test.beforeEach(isolateLocale);

test('gala keeps the program, clocks the actual song and drops judging UI until undone',t=>{
 setLocale('ko');
 const {node,snap,studio,previews,chooseMusic}=fixture(t,{format:'FS',music:'FS03',name:'Encore',index:1,
  items:[entry('push',3),entry('A',2),entry('gap',1)]});
 const original=snap();
 const change=value=>node('planFormat').onchange({target:{value}});
 change('EX');
 assert.deepEqual(snap(),{...original,format:'EX'});
 assert.equal(node('planEX').checked,true);
 assert.match(node('totals').innerHTML,/자유 구성/);
 assert.doesNotMatch(node('totals').innerHTML,/자동 조명|체력|가산점|점</);
 assert.doesNotMatch(node('graph').innerHTML,/#ca6808|#c28334/);
 assert.doesNotMatch(node('editor').innerHTML,/체력|반복 감점/);
 assert.equal(studio.document().analysis.limit,240*60);
 chooseMusic('FS11');
 assert.equal(studio.document().analysis.limit,5454);
 chooseMusic('SP02');
 node('playPlan').onclick();
 const [run,name,music]=previews[0];
 assert.equal(name,'Encore');assert.equal(music,'SP02');
 assert.equal(run.limit,160*60);
 assert.equal(run.play().format,'EX');
 node('playPlan').focus=()=>{};
 studio.resume();
 change('SP');
 assert.equal(snap().music,'SP02');
 assert.match(node('totals').innerHTML,/체력/);
 for(let i=0;i<4;i++)node('undo').onclick();
 assert.deepEqual(snap(),original);
});

test('gala opens on its own samples but can also adapt competition programs',t=>{
 const {node,snap,studio}=fixture(t,{format:'EX',music:'SP01',items:[]});
 node('presetDialog').showModal=()=>{};
 node('loadPreset').onclick();
 const list=node('preset').innerHTML;
 assert.match(list,/data-example="EX01"/);
 assert.doesNotMatch(list,/data-example="(SP|FS)/);
 assert.ok(list.includes('<time>'+trackTime(trackOf('EX01').durationSec)+'</time>'));
 node('presetTabs').onclick({target:{dataset:{presetGroup:'SP'}}});
 assert.match(node('preset').innerHTML,/data-example="SP01"/);
 node('presetTabs').onclick({target:{dataset:{presetGroup:'FS'}}});
 node('preset').onclick({target:{closest:()=>({dataset:{example:'FS11'}})}});
 assert.equal(snap().format,'EX');
 assert.equal(snap().music,'FS11');
 assert.equal(studio.document().analysis.limit,5454);
});

test('the longest EX sample opens in an empty editor and previews past the competition limit',t=>{
 const {node,snap,previews}=fixture(t,{format:'EX',music:'EX01',items:[]});
 const gala=tracks.filter(x=>x.program==='EX');
 const {id}=gala.at(-1);
 assert.deepEqual(gala.map(x=>x.durationSec),gala.map(x=>x.durationSec).sort((a,b)=>a-b));
 assert.ok(showcases[id].length>80);
 node('presetDialog').showModal=()=>{};
 node('loadPreset').onclick();
 node('preset').onclick({target:{closest:()=>({dataset:{example:id}})}});
 assert.deepEqual(snap().items,showcases[id]);
 node('playPlan').onclick();
 const [run,,music]=previews[0];
 assert.equal(music,id);
 assert.equal(run.end,musicLimit(id,'EX'));
 assert.equal(run.rows.length,showcases[id].length);
 assert.equal(run.issues,0);
 const finish=run.play(run.end);
 assert.equal(finish.now,run.end);
 assert.equal(finish.falls,0);
});

test('a blank gala starts with EX music unless a song was explicitly selected',t=>{
 const {node,snap,chooseMusic}=fixture(t,{format:'SP',music:'SP01',items:[]});
 const change=value=>node('planFormat').onchange({target:{value}});
 change('EX');
 assert.equal(snap().music,'EX01');
 change('FS');
 assert.equal(snap().music,'FS01');
 chooseMusic('FS04');change('EX');
 assert.equal(snap().music,'FS04');
});

test('a gala sample opens from SP with its own music and can be undone in one edit',t=>{
 const {node,snap,studio}=fixture(t,{format:'SP',music:'SP02',name:'My show',items:[]});
 const original=snap();
 node('presetDialog').showModal=()=>{};
 node('loadPreset').onclick();
 node('presetTabs').onclick({target:{dataset:{presetGroup:'EX'}}});
 node('preset').onclick({target:{closest:()=>({dataset:{example:'EX01'}})}});
 assert.equal(snap().format,'EX');
 assert.equal(snap().music,'EX01');
 assert.equal(snap().name,original.name);
 assert.deepEqual(snap().items,showcases.EX01);
 assert.equal(studio.document().analysis.limit,musicLimit('EX01','EX'));
 node('undo').onclick();
 assert.deepEqual(snap(),original);
});

test('leaving an original gala for a match changes only the track and scoring rules',t=>{
 const {node,snap}=fixture(t,{format:'EX',music:'EX01',items:[entry('push',3),entry('gap',2)]});
 const original=snap();
 for(const format of ['SP','FS']){
  node('planFormat').onchange({target:{value:format}});
  assert.equal(snap().format,format);
  assert.equal(snap().music,format+'01');
  assert.deepEqual(snap().items,original.items);
  node('undo').onclick();
  assert.deepEqual(snap(),original);
 }
});

test('returning to a competition cannot silently cut an extended gala draft',t=>{
 const items=Array.from({length:81},()=>entry('gap',1));
 const {node,snap}=fixture(t,{format:'EX',music:'SP02',items});
 node('planFormat').onchange({target:{value:'SP'}});
 assert.equal(node('planEX').checked,true);
 assert.equal(snap().format,'EX');
 assert.equal(snap().items.length,81);
 assert.match(node('saved').textContent,/80/);
});

test('a YML import replaces the whole draft in one undoable change, and a rejected file leaves no history',async t=>{
 const {node,snap,previews}=fixture(t,{name:'Original',format:'SP',music:'SP12',index:1,
  items:[entry('push',4),entry('backflip')]});
 const before=snap(),input=node('planFile'),undo=node('undo');
 const select=async text=>{
  input.files=[new Blob([text])];
  await input.onchange();
  assert.equal(node('importPlan').disabled,false);
 };
 await select('- {k: gap, n: 2}\n- {k: unknown}');
 assert.equal(snap(),before);
 assert.equal(undo.disabled,true);
 const draft={format:'FS',music:'FS11',defaultName:'FS11',name:'Imported',index:2,
  items:[entry('connect',3.4),entry('A',2),{...entry('gap',3),phrase:'reflect',ending:'beat',freeze:1.5}]};
 await select(writeProgram(draft));
 assert.deepEqual(snap(),draft);
 assert.equal(node('planAudio').value,'FS11');
 assert.equal(node('planFS').checked,true);
 assert.equal(node('planName').value,'Imported');
 assert.equal(undo.disabled,false);
 assert.equal(previews.length,0);
 node('playPlan').onclick();
 assert.equal(previews[0][0].limit,5454);
 assert.deepEqual(previews[0][0].items,draft.items);
 await select('[]');
 assert.deepEqual(snap(),draft);
 undo.onclick();
 assert.deepEqual(snap(),before);
 assert.equal(node('planAudio').value,'SP12');
 assert.equal(node('planName').value,'Original');
 assert.equal(undo.disabled,true);
 node('empty').onclick();
 assert.equal(node('exportPlan').disabled,true);
});

test('a removed track keeps the draft playable with matching default music',t=>{
 const items=[entry('gap',2)],music='SP99';
 const {node,snap,studio,previews}=fixture(t,{items,music,name:'Study'});
 assert.equal(node('planAudio').value,'SP01');
 node('playPlan').onclick();
 node('editor').onclick({target:{dataset:{op:'cue'},closest:()=>null}});
 assert.deepEqual(previews.map(([,name,id])=>[name,id]),[['Study','SP01'],['Study','SP01']]);
 assert.deepEqual(snap().items,items);
 assert.equal(snap().music,'SP01');
 for(const id of ['local:upload','SP12']){
  assert.ok(studio.load(items,'SP','Study',id));
  assert.equal(node('planAudio').value,id);
  node('playPlan').onclick();
  assert.equal(previews.at(-1)[2],id);
 }
});

test('the draft keeps a custom sequence and every named passage when reopened',t=>{
 const items=[{k:'steps',steps:[{k:'mohawk',entry:'LFI',glide:6}]},
  ...Object.keys(phrases).map(phrase=>({...entry('gap',2.3),phrase}))];
 const {node,snap,studio}=fixture(t,{items,music:'FS03',format:'FS',index:2,name:'Study'});
 const saved=snap();
 assert.equal(saved.items[0].steps[0].entry,'LFI');
 assert.equal(saved.items[2].n,2.3);
 assert.equal(node('planFS').checked,true);
 assert.equal(node('planName').value,'Study');
 for(const lang of ['en','ja','ko']){
  setLocale(lang);studio.refresh();
  for(const item of snap().items.slice(1)){
   const name=rowLabel({item},true);
   if(lang!=='ko')assert.doesNotMatch(name,/[가-힣]/);
   assert.ok(node('lineItems').innerHTML.includes(name));
  }
 }
 assert.deepEqual(snap(),saved);
 node('empty').onclick();
 assert.equal(node('playPlan').disabled,true);
 assert.deepEqual(snap().items,[]);
 node('undo').onclick();
 assert.deepEqual(snap(),saved);
});

test('a manual spin retains its family and a single position editor',t=>{
 setLocale('ko');
 const automatic=entry('donut',6);
 const manual={...automatic,spin:{stages:[{pose:'camel',turns:3},{pose:'yuna',turns:2}]}};
 const {node,snap}=fixture(t,{items:[manual]});
 const panel=node('editor'),original=snap();
 assert.match(panel.innerHTML,/카멜 스핀 · 직접 구성/);
 assert.match(panel.innerHTML,/data-edit-steps="spin"/);
 assert.doesNotMatch(panel.innerHTML,/data-edit="pattern"|resetSpin|자동 구성으로 복원/);
 panel.onchange({target:{dataset:{edit:'pattern'},value:'flying'}});
 assert.deepEqual(snap(),original);
});

test('an unfinished local combo remains available for correction without exporting it',t=>{
 setLocale('ko');
 const item={k:'comb',spin:{stages:[{pose:'up',turns:3},{pose:'layback',turns:2}]}};
 const {node,snap}=fixture(t,{items:[item]});
 assert.match(node('editor').innerHTML,/레이백은 업라이트에 포함됩니다/);
 assert.match(node('editor').innerHTML,/data-op="cue"[^>]*disabled/);
 assert.equal(node('playPlan').disabled,true);
 assert.equal(node('exportPlan').disabled,true);
 assert.deepEqual(snap().items[0].spin.stages.map(s=>s.pose),['up','layback']);
});

test('music changes refresh the localized title example while preserving a typed title and undo',t=>{
 setLocale('ko');
 const {node,chooseMusic,studio,previews}=fixture(t,{items:[entry('gap',1)],music:'SP01',format:'SP',defaultName:'My Program'});
 const title=node('planName');
 assert.equal(title.placeholder,'예: '+trackName(trackOf('SP01'),'ko'));
 chooseMusic('SP02');
 assert.equal(title.placeholder,'예: '+trackName(trackOf('SP02'),'ko'));
 node('playPlan').onclick();
 assert.equal(previews.at(-1)[1],trackName(trackOf('SP02'),'ko'));
 title.value='My title';title.oninput();chooseMusic('SP03');
 assert.equal(title.value,'My title');
 for(const lang of ['en','ja','ko']){
  setLocale(lang);studio.refresh();
  assert.ok(title.placeholder.includes(trackName(trackOf('SP03'),lang)));
  assert.equal(title.value,'My title');
 }
 node('undo').onclick();
 assert.equal(title.placeholder,'예: '+trackName(trackOf('SP02'),'ko'));
 assert.equal(title.value,'My title');
});

test('custom ChSq, FS11 and the active item survive editing and preview',t=>{
 setLocale('ko');
 const items=[entry('connect',3.5),{...entry('choreo'),moves:[{k:'catch',hold:120,join:'stroke'},{k:'bauer',join:'reverse',hold:145}]}];
 const {node,snap,previews}=fixture(t,{items,music:'FS11',name:'Me',format:'FS',index:1});
 assert.match(node('lineItems').innerHTML,/data-kind-name="choreo"/);
 assert.doesNotMatch(node('lineItems').innerHTML,/data-action="edit"/);
 assert.match(node('editor').innerHTML,/data-edit-steps/);
 assert.match(node('totals').innerHTML,/1:30.9/);
 node('playPlan').onclick();
 const [run,title,music]=previews[0];
 assert.equal(title,'Me');
 assert.equal(music,'FS11');
 assert.equal(run.limit,5454);
 assert.deepEqual(run.rows[1].parts.map(p=>p.spec),snap().items[1].moves);
 assert.equal(run.rows[1].parts[1].spec.hold,145);
 assert.equal(snap().index,1);
});

test('free choreography is editable channel by channel and previews from the selected row',t=>{
 setLocale('ko');
 const {node,snap,previews,studio}=fixture(t,{index:1,items:[entry('push',2),entry('gap',2.4),entry('gap',3)]});
 const editor=node('editor');
 const edit=(edit,value)=>editor.onchange({target:{dataset:{edit},value}});
 const op=op=>editor.onclick({target:{dataset:{op},closest:()=>null}});
 assert.match(editor.innerHTML,/data-edit="join"/);
 assert.doesNotMatch(editor.innerHTML,/data-edit="ending"/);
 const controls={phrase:'attitude',gesture:'wings',gaze:'high',lead:'R',accent:'late',join:'soft'};
 for(const [field,value] of Object.entries(controls)){
  assert.ok(editor.innerHTML.includes('data-edit="'+field+'"'));
  edit(field,value);
 }
 const choice={...entry('gap',2.4),...controls};
 assert.deepEqual(snap().items[1],choice);
 assert.match(editor.innerHTML,/날개 펼치기/);
 assert.doesNotMatch(node('lineItems').innerHTML,/날개 펼치기/);
 assert.equal(studio.load(snap().items,'FS','Trial','FS11'),true);
 assert.deepEqual(snap().items[1],choice);
 node('undo').onclick();
 op('cue');
 const [run,,,start]=previews[0];
 assert.equal(start,run.rows[1].start);
 assert.ok(start>0);
 assert.deepEqual(run.items[1],choice);
 edit('gaze','auto');
 assert.ok(!Object.hasOwn(snap().items[1],'gaze'));
 assert.equal(snap().items[1].gesture,'wings');
 assert.doesNotMatch(editor.innerHTML,/data-op="resetPhrase"|안무 초기화/);
 node('undo').onclick();
 assert.deepEqual(snap().items[1],choice);
 const before=snap();
 assert.doesNotMatch(editor.innerHTML,/value="off"|기본 동작<select/);
 edit('phrase','off');
 assert.equal(snap(),before);
});

test('simple glide is inserted from its own button and cannot become a choreography block',t=>{
 setLocale('ko');
 const {node,snap,Fake,event}=fixture(t,{items:[]});
 const editor=node('editor'),library=node('library'),list=node('lineItems');
 assert.match(library.innerHTML.split('<h3>')[1],/data-add="gap:glide"/);
 library.ondragstart(event(new Fake({add:'gap:glide'})));
 list.ondrop(event(list,20));
 assert.deepEqual(snap().items,[{k:'gap',n:1,smooth:false}]);
 assert.match(editor.innerHTML,/기본 활주/);
 assert.doesNotMatch(editor.innerHTML,/data-edit=/);
 editor.onchange({target:{dataset:{edit:'phrase'},value:'present'}});
 editor.onclick({target:{dataset:{nudge:'1'},closest:()=>null}});
 assert.deepEqual(snap().items,[{k:'gap',n:1.1,smooth:false}]);
});

test('the final movement can hold its pose, a technical element cannot be blended as a gap',t=>{
 const {node,snap,previews,studio}=fixture(t,{items:[entry('gap',3)]});
 const editor=node('editor');
 assert.match(editor.innerHTML,/data-edit="ending"/);
 assert.doesNotMatch(editor.innerHTML,/data-edit="join"/);
 editor.onchange({target:{dataset:{edit:'ending'},value:'hold'}});
 assert.equal(snap().items[0].ending,'hold');
 node('playPlan').onclick();
 assert.equal(previews[0][0].items[0].ending,'hold');
 assert.ok(studio.load([entry('gap',2),entry('sit')],'SP',''));
 assert.doesNotMatch(editor.innerHTML,/data-edit="(ending|join)"/);
});

test('the details panel controls jump revolutions and linking without changing later drops',t=>{
 const {node,snap,Fake,event}=fixture(t,{items:[]});
 const list=node('lineItems');
 const drop=add=>{
  list.children=snap().items.map((e,row)=>new Fake({row}));
  node('library').ondragstart(event(new Fake({add})));
  list.ondrop(event(list,999));
 };
 drop('F');
 assert.deepEqual(snap().items,[entry('F',3)]);
 assert.match(node('editor').innerHTML,/data-edit="n"/);
 const editor=node('editor');
 const link=()=>editor.onchange({target:{dataset:{edit:'link'},type:'checkbox',checked:true}});
 assert.doesNotMatch(editor.innerHTML,/data-edit="link"/);
 editor.onchange({target:{dataset:{edit:'n'},value:'2'}});
 link();
 assert.deepEqual(snap().items,[entry('F',2)]);
 drop('T');
 assert.match(editor.innerHTML,/data-edit="link"/);
 assert.match(editor.innerHTML,/data-family="link"/);
 link();drop('Eu');
 assert.match(editor.innerHTML,/data-edit="link"/);
 assert.deepEqual(snap().items,[entry('F',2),entry('T',3,true),entry('Eu',1)]);
 drop('gap');drop('Lz');
 assert.doesNotMatch(editor.innerHTML,/data-edit="link"/);
});

test('jump details offer only the links reachable off the previous landing',t=>{
 installGlobal(t,'innerHeight',900);
 const {studio,node,Fake,event,snap,previews}=fixture(t,{items:[]});
 const editor=node('editor');
 const check=checked=>editor.onchange({target:{dataset:{edit:'link'},type:'checkbox',checked}});
 for(const [previous,available] of [['T',['T','Lo','Eu','A']],['Eu',['F','S']]]){
  for(const jump of ['A','T','S','Lo','F','Lz','Eu']){
   const pair=[entry(previous,1),entry(jump,1)];
   studio.load(pair,'SP','');
   node('lineItems').onclick(event(new Fake({row:1})));
   const allowed=available.includes(jump),label=previous+' / '+jump;
   assert.equal(editor.innerHTML.includes('data-edit="link"'),allowed,label);
   check(true);
   assert.equal(snap().items[1].link,allowed,label);
   node('playPlan').onclick();
   assert.equal(previews.at(-1)[0].rows[1].link,allowed,label);
  }
 }
});

test('a new link cannot append a fourth jump or merge two groups beyond the limit',t=>{
 installGlobal(t,'innerHeight',900);
 const {studio,node,Fake,event}=fixture(t,{items:[]});
 for(const [links,index,canEdit] of [
  [[false,true,true,false],3,false],
  [[false,true,false,true],2,false],
  [[false,false,true],1,true],
  [[false,true,false],2,true]
 ]){
  studio.load(links.map(link=>entry('T',1,link)),'SP','');
  node('lineItems').onclick(event(new Fake({row:index})));
  assert.equal(node('editor').innerHTML.includes('data-edit="link"'),canEdit);
 }
});

test('a broken authored link can be removed but cannot be set again until repaired',t=>{
 const {node,snap}=fixture(t,{items:[entry('T',1),entry('Lz',1,true)],index:1});
 const editor=node('editor');
 assert.match(editor.innerHTML,/data-edit="link" checked/);
 editor.onchange({target:{dataset:{edit:'link'},type:'checkbox',checked:false}});
 assert.equal(snap().items[1].link,false);
 assert.doesNotMatch(editor.innerHTML,/data-edit="link"/);
 node('undo').onclick();
 assert.equal(snap().items[1].link,true);
});

test('separating jumps clears hidden links and undo restores them',t=>{
 const {node,snap,Fake,event}=fixture(t,{items:[entry('F',3),entry('T',3,true)],index:1});
 const list=node('lineItems'),editor=node('editor');
 assert.match(editor.innerHTML,/data-edit="link" checked/);
 list.onclick(event(new Fake({row:0,action:'delete'})));
 assert.doesNotMatch(editor.innerHTML,/data-edit="link"/);
 assert.deepEqual(snap().items,[entry('T',3)]);
 node('undo').onclick();
 assert.match(editor.innerHTML,/data-edit="link" checked/);
 assert.equal(snap().items[1].link,true);
 list.children=[new Fake({row:0}),new Fake({row:1})];
 node('library').ondragstart(event(new Fake({add:'gap'})));
 list.ondrop(event(list,39));
 assert.equal(snap().items[2].link,false);
});

test('sample picker replaces the prior clock, song and selection for every program',t=>{
 setLocale('ko');
 const {node,snap,previews,studio}=fixture(t,{format:'FS',music:'FS11',index:1,items:[entry('push'),entry('T',2)]});
 node('cancelSample').focus=()=>{};
 node('presetDialog').showModal=()=>{};
 const select=(group,id)=>{
  node('loadPreset').onclick();
  node('presetTabs').onclick({target:{dataset:{presetGroup:group}}});
  assert.ok(node('preset').innerHTML.includes('data-example="'+id+'"'),id);
  const button={dataset:{example:id},querySelector:()=>({textContent:id})};
  node('preset').onclick({target:{closest:()=>button}});
  node('confirmSample').onclick();
  node('playPlan').onclick();
  const [run,name,music]=previews.pop();
  const draft=snap(),track=trackOf(id);
  assert.equal(draft.index,0);
  assert.equal(draft.format,track.program);
  assert.equal(music,track.id);
  assert.equal(node('planAudio').value,music);
  assert.equal(run.limit,musicLimit(music,draft.format)??(draft.format==='FS'?14400:9600));
  assert.equal(run.issues,0,name);
  assert.equal(run.rows.length,draft.items.length);
  assert.equal(run.falls,0,name);
  assert.equal(run.end,run.limit,name);
  assert.ok(studio.load(draft.items,draft.format,name,music));
  node('playPlan').onclick();
  const [restored]=previews.pop();
  assert.equal(restored.score,run.score,name);
  assert.equal(restored.end,run.end,name);
  assert.equal(restored.issues,0,name);
 };
 for(const group of ['SP','FS','EX'])
  for(const track of tracks.filter(x=>x.program===group))select(group,track.id);
});

test('a sample only replaces a working draft on confirmation and can be undone',t=>{
 setLocale('ko');
 const {node,snap}=fixture(t,{format:'SP',items:[entry('gap',2)],name:'Working'});
 const original=snap();
 const button={dataset:{example:'FS11'},querySelector:()=>({textContent:'Me'}),focus(){}};
 node('cancelSample').focus=()=>{};
 node('presetDialog').showModal=()=>{};
 const select=()=>node('preset').onclick({target:{closest:()=>button}});
 node('loadPreset').onclick();
 node('presetTabs').onclick({target:{dataset:{presetGroup:'FS'}}});
 assert.ok(node('preset').innerHTML.indexOf('FS12')<node('preset').innerHTML.indexOf('FS11'));
 select();
 assert.equal(node('sampleConfirm').hidden,false);
 assert.match(node('replaceDetail').textContent,/Me/);
 node('cancelSample').onclick();
 assert.equal(node('sampleConfirm').hidden,true);
 assert.deepEqual(snap(),original);
 select();node('confirmSample').onclick();
 assert.equal(snap().music,'FS11');
 assert.equal(node('planName').value,'Working');
 assert.equal(snap().name,'Working');
 assert.equal(node('planName').placeholder,'예: Me');
 assert.equal(node('freeTime').textContent,'1:30.9');
 node('undo').onclick();assert.deepEqual(snap(),original);
 node('planFormat').onchange({target:{value:'FS'}});
 assert.equal(node('planFS').checked,true);
 assert.equal(node('freeTime').textContent,'4:00');
 assert.equal(node('planSP').checked,false);
 node('undo').onclick();assert.deepEqual(snap(),original);
});

test('editing and undoing a lineup leaves its current music excerpt alone',t=>{
 const {node,soundPanel}=fixture(t,{items:[entry('push',2),entry('gap',3)],music:'SP01'});
 soundPanel.silence=()=>assert.fail('interrupted excerpt');
 node('empty').onclick();node('undo').onclick();node('redo').onclick();
 assert.equal(node('planAudio').value,'SP01');
});

test('returning from a preview restores the editor viewport, music and invoking action',t=>{
 const {node,studio,previews,snap,soundPanel}=fixture(t,{items:[entry('push',2),entry('gap',3)],index:1});
 let listening=true;
 soundPanel.suspend=()=>{listening=false;return ()=>{listening=true}};
 const page=node('planner'),panel=node('editor'),play=node('playPlan'),cue=node('cue');
 const draft=snap();
 let focused;
 for(const item of [play,cue])item.focus=options=>{focused=item;assert.equal(options.preventScroll,true)};
 panel.querySelector=selector=>selector==='[data-op="cue"]'?cue:null;
 for(const button of [cue,play]){
  page.scrollTop=411;
  if(button===cue)panel.onclick({target:{dataset:{op:'cue'},closest:()=>null}});
  else play.onclick();
  const [analysis,,,at]=previews.at(-1);
  assert.equal(at,button===cue?analysis.rows[1].start:undefined);
  assert.equal(listening,false);
  page.scrollTop=0;
  studio.resume();
  assert.equal(listening,true);
  assert.equal(page.scrollTop,411);
  assert.equal(focused,button);
  assert.equal(snap(),draft);
 }
});

test('a pause returns to the reviewed row, leaving playback without a pause keeps the draft selection',t=>{
 installGlobal(t,'innerHeight',900);
 const {node,studio,snap}=fixture(t,{items:[entry('push',4),entry('A',2),entry('gap',3)]});
 const panel=node('editor');
 panel.getBoundingClientRect=()=>({top:100});
 const cue=node('cue');
 let focus;
 cue.focus=()=>focus='cue';
 node('playPlan').focus=()=>focus='play';
 panel.querySelector=sel=>sel==='[data-op="cue"]'?cue:null;
 node('playPlan').onclick();
 studio.resume(1);
 assert.equal(focus,'cue');
 assert.equal(snap().index,1);
 assert.match(panel.innerHTML,/2A/);
 node('playPlan').onclick();studio.resume();
 assert.equal(snap().index,1);
 node('playPlan').onclick();studio.resume(99);
 assert.equal(snap().index,1);
});

test('partial drafts show remaining music, flight data stays in the simulation',t=>{
 setLocale('ko');
 const {node,previews,studio}=fixture(t,{items:[entry('gap',3)]});
 assert.match(node('totals').innerHTML,/남은 시간 2:37.0/);
 node('empty').onclick();
 assert.doesNotMatch(node('totals').innerHTML,/완료 가능/);
 studio.load(Array.from({length:16},()=>entry('gap',10)),'SP','');
 assert.match(node('totals').innerHTML,/완료 가능/);
 studio.load([entry('A',2)],'SP','');
 node('playPlan').onclick();
 const first=previews.at(-1)[0].rows[0];
 assert.ok(first.lift>first.start&&first.landing>first.lift);
 const panel=node('editor').innerHTML;
 assert.ok(first.rotations>0&&first.height>0);
 assert.doesNotMatch(panel,/도약|착지|높이|체공|축 형성|클린|해제|[0-9]+\.[0-9]+회전/);
 assert.match(panel,/회전수/);
});

test('undo and redo preserve the whole draft and a new edit drops only the abandoned branch',t=>{
 const {node,snap,studio}=fixture(t,{items:[entry('gap',3)],name:'SP',format:'SP',music:'SP01'});
 const a=snap(),undo=node('undo'),redo=node('redo');
 assert.equal(redo.disabled,true);
 studio.load([entry('push',5),entry('T',2)],'FS','Test','FS02');
 const b=snap();
 node('empty').onclick();const c=snap();
 undo.onclick();assert.deepEqual(snap(),b);
 undo.onclick();assert.deepEqual(snap(),a);
 assert.ok(undo.disabled&&!redo.disabled);
 redo.onclick();assert.deepEqual(snap(),b);
 redo.onclick();assert.deepEqual(snap(),c);
 assert.ok(!undo.disabled&&redo.disabled);
 undo.onclick();node('planFormat').onchange({target:{value:'SP'}});
 const d=snap();
 assert.ok(redo.disabled);
 redo.onclick();assert.deepEqual(snap(),d);
 undo.onclick();assert.deepEqual(snap(),b);
});

test('one typing session makes a single rename that replaces the redo branch',t=>{
 const {node,snap}=fixture(t,{items:[entry('gap',3)],name:'A'});
 const title=node('planName'),undo=node('undo'),redo=node('redo');
 node('empty').onclick();undo.onclick();
 for(const value of ['B','Bl','Blue']){
  title.onbeforeinput();title.value=value;title.oninput();
 }
 title.onblur();
 assert.equal(redo.disabled,true);
 undo.onclick();
 assert.equal(snap().name,'A');
 assert.equal(undo.disabled,true);
 redo.onclick();
 assert.equal(snap().name,'Blue');
});

test('opening a different program isolates both its undo history and an unfinished YAML read',async t=>{
 const {node,studio,snap}=fixture(t,{name:'A',format:'SP',music:'SP01',items:[entry('push',4)]});
 const input=node('planFile');
 let finish;
 input.files=[{name:'old.yml',size:100,text:()=>new Promise(resolve=>{finish=resolve})}];
 const started=input.onchange();
 node('empty').onclick();
 assert.equal(node('undo').disabled,false);
 studio.openProgram({name:'B',format:'SP',music:'SP01',items:[entry('gap',3)]});
 finish(writeProgram({name:'late import',format:'SP',music:'SP01',items:[entry('T',2)]}));
 await started;
 assert.equal(snap().name,'B');
 assert.equal(node('undo').disabled,true);
 assert.equal(node('redo').disabled,true);
 assert.equal(node('importPlan').disabled,false);
});

test('a title alone survives loading a first sample without prompting to replace empty content',t=>{
 const {node,snap}=fixture(t,{format:'SP',items:[],name:'My Study'});
 node('presetDialog').showModal=()=>{};
 node('loadPreset').onclick();
 const button={dataset:{example:'SP01'}};
 node('preset').onclick({target:{closest:()=>button}});
 assert.equal(node('planName').value,'My Study');
 assert.ok(snap().items.length>0);
 node('undo').onclick();
 assert.equal(snap().items.length,0);
 assert.equal(snap().name,'My Study');
});
