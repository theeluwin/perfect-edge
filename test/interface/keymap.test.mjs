import {controlLegend} from '../../client/control-legend.mjs';
import test from 'node:test';
import {isolateLocale} from '../support/locale.mjs';
import assert from 'node:assert/strict';
import {StubElement} from '../support/browser.mjs';
import {assignKey,bindingRows,canonicalKeys,cleanKeys,createKeyEditor,defaultKeys,keyLabel,shortcutNames,shortcutsFor} from '../../client/keymap.mjs';
import {locales,setLocale} from '../../client/i18n.mjs';

test.beforeEach(isolateLocale);

test('defaults cover every skating, direction and utility role',()=>{
 assert.deepEqual(defaultKeys,{
  LK:'KeyD',RK:'KeyF',AK:'KeyG',Arm:'KeyS',Pose:'KeyA',Turn:'ShiftLeft',Jump:'Space',
  Up:'ArrowUp',Down:'ArrowDown',Left:'ArrowLeft',Right:'ArrowRight',
  Help:'KeyH',Elements:'KeyC',Previous:'Comma',Next:'Period'
 });
 for(const data of [undefined,null,{},'oops',[],{LK:'Tab',RK:'F5',Jump:'Escape',Arm:'ControlLeft'}]){
  assert.deepEqual(cleanKeys(data),defaultKeys);
 }
 assert.notEqual(cleanKeys(defaultKeys),defaultKeys);
});

test('only playback uses frame keys and obsolete bindings do not return from storage',()=>{
 assert.deepEqual(shortcutsFor(false),['Pause','Help','Elements']);
 assert.deepEqual(shortcutsFor(true),['Pause','Previous','Next','Help']);
 assert.deepEqual(new Set([...shortcutsFor(false),...shortcutsFor(true)]),new Set(Object.keys(shortcutNames)));
 const old={...defaultKeys,Zoom:'KeyV',Restart:'KeyR',Pause:'KeyI'};
 assert.deepEqual(cleanKeys(old),defaultKeys);
 for(const [role,key] of [['Zoom','KeyV'],['Restart','KeyR']]){
  assert.equal(assignKey(defaultKeys,role,key),defaultKeys);
  assert.equal(cleanKeys({LK:key})['LK'],key);
 }
});

test('Escape pauses in every skating view and cannot be reassigned or displaced by an old mapping',()=>{
 assert.equal(canonicalKeys.Pause,'Escape');
 assert.equal(keyLabel(canonicalKeys.Pause),'Esc');
 assert.equal(Object.values(defaultKeys).includes('KeyP'),false);
 for(const view of [false,true])assert.equal(shortcutsFor(view).filter(role=>role==='Pause').length,1);
 for(const key of ['KeyP','KeyI','Escape']){
  const old={...defaultKeys,Pause:key,Help:'KeyJ'};
  assert.deepEqual(cleanKeys(old),{...defaultKeys,Help:'KeyJ'});
  assert.equal(assignKey(defaultKeys,'Pause',key),defaultKeys);
 }
 assert.equal(assignKey(defaultKeys,'Help','Escape'),defaultKeys);
 // A player who swapped Help and Pause before the update retains Help.
 assert.deepEqual(cleanKeys({...defaultKeys,Pause:'KeyH',Help:'KeyP'}),{...defaultKeys,Help:'KeyP'});
});

test('a key may be moved across groups, with no unbound or duplicate roles',()=>{
 const swapped=assignKey(defaultKeys,'Jump','ArrowLeft');
 assert.equal(swapped.Jump,'ArrowLeft');
 assert.equal(swapped.Left,'Space');
 assert.equal(defaultKeys.Left,'ArrowLeft');
 const moved=assignKey(swapped,'Left','Numpad1');
 assert.equal(moved.Left,'Numpad1');
 assert.deepEqual(cleanKeys(moved),moved);
 for(const [role,code] of [['__proto__','KeyL'],['Jump','MetaLeft'],['Jump','AltRight']]){
  assert.equal(assignKey(moved,role,code),moved);
 }
 const repaired=cleanKeys({LK:'KeyS',RK:'KeyS',Arm:1234,Other:'KeyL'});
 assert.equal(repaired.LK,'KeyS');
 assert.equal(repaired.RK,'KeyF');
 assert.equal(repaired.Arm,'KeyD');
 assert.equal(repaired.Other,undefined);
 assert.equal(new Set(Object.values(repaired)).size,Object.keys(defaultKeys).length);
 const codes=Object.values(defaultKeys);
 for(const [offset] of codes.entries()){
  const cycle=Object.fromEntries(Object.keys(defaultKeys).map((role,i)=>[role,codes[(i+offset)%codes.length]]));
  assert.deepEqual(cleanKeys(cycle),cycle);
 }
});

test('English key names distinguish the two shifts, keypad and punctuation',()=>{
 for(const [code,label] of Object.entries({
  KeyD:'D',Digit2:'2',Numpad2:'Num 2',ShiftLeft:'Shift',ShiftRight:'R Shift',ArrowUp:'↑',Space:'Space',
  Period:'.',Comma:',',NumpadEnter:'Num ↵',Backslash:'\\'
 }))assert.equal(keyLabel(code),label);
 for(const locale of ['ko','en','ja']){
  assert.deepEqual(Object.keys(locales[locale].keymap).sort(),Object.keys(locales.en.keymap).sort());
 }
});

// Minimal node interface for exercising the click flow with no browser globals.
function editorFixture(){
 class KeyElement extends StubElement {
  active=new Set();
  classList={
   add:name=>this.active.add(name),
   toggle:(name,on)=>on?this.active.add(name):this.active.delete(name),
   contains:name=>this.active.has(name)
  };
  addEventListener(type,listener){assert.equal(type,'click');this.click=listener}
  getBoundingClientRect(){return {left:0,right:100}}
 }
 const document={createElement:tag=>Object.assign(new KeyElement(),{tag,ownerDocument:document})};
 const root=document.createElement('div');
 const dialog=document.createElement('dialog');
 dialog.querySelector=()=>root;
 const all=el=>[el,...el.children.flatMap(all)];
 let current=cleanKeys(),open=false;
 const editor=createKeyEditor({
  dialog,read:()=>current,commit:value=>current=value,open:()=>open=true,close:()=>open=false
 });
 return {
  ...editor,all:cls=>all(root).filter(el=>el.className===cls),
  aim:()=>all(root).find(el=>el.classList.contains('kmAim'))?.children[0].textContent??'·',
  held:()=>all(root).filter(el=>el.classList.contains('kmDown')).map(el=>el.dataset.role),
  get current(){return current},get isOpen(){return open}
 };
}

test('help and the skating panel group body actions and feet consistently',()=>{
 const rows=[['Pose','Arm','Turn','Jump'],['LK','RK','AK']];
 const markup=bindingRows(name=>'<kbd>'+name+'</kbd>');
 const rendered=[...markup.matchAll(/<div class="bindingRow">(.*?)<\/div>/g)]
  .map(row=>[...row[1].matchAll(/<kbd>(.*?)<\/kbd>/g)].map(key=>key[1]));
 assert.deepEqual(rendered,rows);
 const editor=editorFixture();
 editor.show();
 assert.deepEqual(editor.all('kmGroup')[0].children.map(el=>el.dataset.role),rows.flat());
});

test('practice and help show the action before the assigned key without changing the input code',()=>{
 setLocale('ko');
 const legend=controlLegend({Pose:'Numpad1',Left:'KeyB',Help:'KeyX'});
 for(const html of [legend.actions(),bindingRows(legend.binding)]){
  assert.match(html,/>Pose<\/span>\s*<kbd data-code="KeyA">Num 1<\/kbd>/);
 }
 assert.match(legend.directions(),/>←<\/span>\s*<kbd data-code="ArrowLeft">B<\/kbd>/);
 assert.match(legend.shortcuts(false),/도움말\s*<kbd data-code="KeyH">X<\/kbd>/);
});

test('key panels share the layout while only the selected panel is interactive',()=>{
 const editor=editorFixture();
 editor.show();
 const panels=editor.all('kmGroup');
 assert.deepEqual(panels.map(panel=>panel.children.length),[7,8,4]);
 for(const index of [1,2,0]){
  editor.all('kmTab')[index].click();
  editor.all('kmGroup').forEach((panel,i)=>{
   assert.equal(panel,panels[i]);
   assert.equal(panel.inert,i!==index);
   assert.equal(panel['aria-hidden'],String(i!==index));
   assert.equal(editor.all('kmTab')[i]['aria-pressed'],String(i===index));
  });
 }
});

test('the visual editor keeps edits local until saved, across language and group changes',()=>{
 const editor=editorFixture();
 const cap=code=>editor.all('kmCap').find(el=>el.dataset.code===code);
 const role=name=>editor.all('kmRole').find(el=>el.dataset.role===name);
 editor.show();
 assert.ok(editor.isOpen);
 assert.equal(cap('KeyD')['aria-pressed'],'true');
 assert.match(cap('KeyD')['aria-label'],/^LK · .* · D$/);
 assert.equal(cap('Escape'),undefined);
 const codes=editor.all('kmCap').map(el=>el.dataset.code);
 assert.equal(new Set(codes).size,codes.length);
 for(const code of Object.values(defaultKeys))assert.ok(codes.includes(code));
 cap('KeyF').click();
 assert.equal(role('LK').lastElementChild.textContent,'F');
 assert.equal(role('RK').lastElementChild.textContent,'D');
 assert.deepEqual(editor.current,defaultKeys);
 editor.all('kmCancel')[0].click();
 assert.equal(editor.isOpen,false);
 editor.show();
 assert.equal(role('LK').lastElementChild.textContent,'D');
 editor.all('kmTab')[2].click();
 assert.equal(role('Pause'),undefined);
 role('Help').click();
 cap('NumpadEnter').click();
 for(const locale of ['ko','ja','en']){
  setLocale(locale);
  editor.refresh();
  assert.equal(role('Help').lastElementChild.textContent,'Num ↵');
  assert.equal(editor.all('kmGuide')[0].textContent,locales[locale].keymap.guide);
 }
 editor.all('kmSave')[0].click();
 assert.equal(editor.current.Help,'NumpadEnter');
 assert.equal(editor.isOpen,false);
 editor.show();
 editor.all('kmReset')[0].click();
 assert.equal(editor.current.Help,'NumpadEnter');
 editor.all('kmSave')[0].click();
 assert.deepEqual(editor.current,defaultKeys);
});

test('the current key legend routes both Shift keys unless the right one is reassigned',()=>{
 const manual=controlLegend();
 assert.equal(manual.roleOf('ShiftRight',false),'Turn');
 assert.equal(manual.roleOf('Comma',false),undefined);
 assert.equal(manual.roleOf('Comma',true),'Previous');
 const remapped=controlLegend({Jump:'ShiftRight',Turn:'KeyE'});
 assert.equal(remapped.roleOf('ShiftRight',false),'Jump');
 assert.equal(remapped.roleOf('KeyE',false),'Turn');
 assert.ok(remapped.actions().includes('R Shift'));
});

test('replay shortcuts release physical skating keys for native scrolling and button activation',()=>{
 const defaults=controlLegend();
 for(const [role,key] of Object.entries(defaultKeys)){
  const active=shortcutsFor(true).includes(role);
  assert.equal(defaults.roleOf(key,true),active?role:undefined);
 }
 const swapped=controlLegend({Previous:'KeyD',Jump:'Enter'});
 assert.equal(swapped.roleOf('KeyD',true),'Previous');
 assert.equal(swapped.roleOf('Enter',true),undefined);
 assert.equal(swapped.roleOf('Enter',false),'Jump');
});

test('the direction tab tries the unsaved map, cancels opposites and clears held keys on blur or edit',()=>{
 const editor=editorFixture();
 const {aim}=editor;
 const choose=(role,code)=>{
  editor.all('kmRole').find(el=>el.dataset.role===role).click();
  editor.all('kmCap').find(el=>el.dataset.code===code).click();
 };
 editor.show();
 assert.equal(editor.testKey('ArrowDown',true),false);
 editor.all('kmTab')[1].click();
 assert.equal(editor.all('kmProbe').length,0);
 choose('Down','KeyS');choose('Right','KeyD');
 assert.equal(editor.testKey('ArrowDown',true),false);
 for(const [code,down,arrow] of [
  ['KeyS',true,'↓'],['KeyD',true,'↘'],['KeyD',true,'↘'],['ArrowLeft',true,'↓'],
  ['KeyS',false,'·'],['ArrowLeft',false,'→']
 ]){
  assert.ok(editor.testKey(code,down));assert.equal(aim(),arrow);
 }
 editor.clearProbe();assert.equal(aim(),'·');
 editor.testKey('KeyS',true);
 choose('Down','Numpad2');assert.equal(aim(),'·');
 assert.equal(editor.testKey('KeyS',true),false);
 editor.testKey('Numpad2',true);editor.testKey('KeyD',true);
 assert.equal(aim(),'↘');
 assert.deepEqual(editor.held(),['Down','Right']);
 editor.all('kmTab')[0].click();
 assert.deepEqual(editor.held(),[]);
 assert.equal(aim(),'·');
 editor.all('kmCancel')[0].click();
 assert.deepEqual(editor.current,defaultKeys);
});

test('physical steps follow swapped keys, not the printed arrows',()=>{
 const map=controlLegend({Left:'KeyA',Up:'KeyW',Down:'KeyS',Right:'KeyD',Jump:'KeyJ'});
 assert.equal(map.hint('→↘↓+Jump'),'D › S + D › S › J');
 assert.equal(map.hint('↓↘→+Jump'),'S › S + D › D › J');
 assert.equal(map.hint('↓↘→+LK+RK+Jump'),'S › S + D › D › G + J');
 assert.equal(map.hint('↘+AK'),'S + D + G');
 assert.equal(map.hint('↗+Arm'),'W + D + ↓');
 assert.equal(map.hint('↘+Pose'),'S + D + ←');
 assert.equal(map.hint('↖+Arm / ↗+Arm'),'');
 assert.equal(map.hint('↙+Pose › ↖+Pose'),'');
 for(const [arrow,pair] of [['↖','WA'],['↗','WD'],['↙','SA'],['↘','SD']]){
  const [a,b]=pair;
  assert.deepEqual(map.keySteps(arrow),[[a,b]]);
 }
 const shifted=controlLegend({Down:'Slash',Right:'Numpad6',Jump:'Quote'});
 assert.deepEqual(shifted.keySteps('→↘↓+Jump'),[['Num 6'],['/','Num 6'],['/'],["'"]]);
});

test('diagonal roles are optional, distinct and never replace an occupied key with an empty slot',()=>{
 const raw={UpLeft:'Numpad7',UpRight:'Numpad9',DownLeft:'Numpad1',DownRight:'Numpad3'};
 const map=cleanKeys(raw);
 assert.deepEqual(map,{...defaultKeys,...raw});
 assert.deepEqual(cleanKeys({UpLeft:'KeyD',DownLeft:'Escape',DownRight:'Tab'}),defaultKeys);
 assert.deepEqual(cleanKeys({UpLeft:'Numpad7',DownLeft:'Numpad7'}),{...defaultKeys,UpLeft:'Numpad7'});
 assert.equal(assignKey(defaultKeys,'UpLeft','KeyA'),defaultKeys);
 assert.equal(assignKey(map,'Left',null),map);
 const swapped=assignKey(map,'DownRight','KeyD');
 assert.equal(swapped.DownRight,'KeyD');
 assert.equal(swapped.LK,'Numpad3');
 assert.deepEqual(cleanKeys(swapped),swapped);
 const controls=controlLegend(map);
 assert.equal(controls.directions(),controlLegend().directions());
 assert.equal(controls.hint('→↘↓+Jump'),'→ › Num 3 › ↓ › Space');
 assert.equal(controls.hint('↗+Arm'),'Num 9 + S');
 for(const [role,key] of Object.entries(raw)){
  assert.equal(controls.roleOf(key,false),role);
  assert.equal(controls.roleOf(key,true),undefined);
 }
 assert.equal(controlLegend(assignKey(map,'DownRight',null)).hint('↘+Pose'),'↓ + → + A');
});

test('all four diagonals start visible and empty, and support individual edits, preview and reset',()=>{
 const ui=editorFixture(),button=name=>ui.all(name)[0];
 const role=name=>ui.all('kmRole').find(el=>el.dataset.role===name);
 const cap=code=>ui.all('kmCap').find(el=>el.dataset.code===code);
 const open=()=>{ui.show();ui.all('kmTab')[1].click()};
 open();
 assert.equal(button('kmToggle'),undefined);
 assert.ok(button('kmUnbind').hidden);
 const directions=ui.all('kmGroup')[1].children;
 assert.deepEqual(directions.map(el=>el.dataset.role),
  ['Left','Up','Down','Right','UpLeft','UpRight','DownLeft','DownRight']);
 assert.deepEqual(directions.map(el=>el.lastElementChild.textContent),
  ['←','↑','↓','→','','','','']);
 role('DownRight').click();
 assert.equal(role('DownRight')['aria-label'],'↘');
 assert.ok(button('kmMessage').textContent.endsWith('↘'));
 assert.equal(button('kmUnbind').hidden,false);
 assert.equal(button('kmUnbind').disabled,true);
 assert.equal(cap('Space')['aria-disabled'],'true');
 cap('Space').click();
 assert.equal(role('DownRight').lastElementChild.textContent,'');
 cap('Numpad3').click();
 assert.equal(ui.testKey('Numpad3',true),true);
 assert.equal(button('kmUnbind').disabled,false);
 assert.equal(ui.aim(),'↘');
 assert.deepEqual(ui.held(),['DownRight']);
 ui.testKey('ArrowDown',true);ui.testKey('Numpad3',false);
 assert.equal(ui.aim(),'↓');
 ui.testKey('ArrowDown',false);
 button('kmSave').click();
 assert.deepEqual(ui.current,{...defaultKeys,DownRight:'Numpad3'});
 for(const action of ['kmCancel','kmSave']){
  open();
  assert.equal(role('DownRight').lastElementChild.textContent,'Num 3');
  role('DownRight').click();
  button('kmUnbind').click();
  assert.equal(role('DownRight').lastElementChild.textContent,'');
  assert.equal(role('DownRight')['aria-label'],'↘');
  assert.equal(ui.testKey('Numpad3',true),false);
  button(action).click();
  const expected=action==='kmSave'?defaultKeys:{...defaultKeys,DownRight:'Numpad3'};
  assert.deepEqual(ui.current,expected,action);
 }
 open();role('UpLeft').click();cap('KeyQ').click();
 button('kmReset').click();
 assert.equal(role('UpLeft').lastElementChild.textContent,'');
 assert.equal(ui.all('kmGroup')[1].children.length,8);
 button('kmSave').click();
 assert.deepEqual(ui.current,defaultKeys);
});
