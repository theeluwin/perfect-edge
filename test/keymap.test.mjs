import {controlLegend} from '../client/control-legend.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {StubElement} from './support/browser.mjs';
import {assignKey,bindingRows,canonicalKeys,cleanKeys,createKeyEditor,defaultKeys,keyLabel,shortcutNames,shortcutsFor} from '../client/keymap.mjs';
import {locales,setLocale} from '../client/i18n.mjs';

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

test('key panels share the layout while only the selected panel is interactive',()=>{
 const editor=editorFixture();
 editor.show();
 const panels=editor.all('kmGroup');
 assert.deepEqual(panels.map(panel=>panel.children.length),[7,4,4]);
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
