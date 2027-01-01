import {markChoice} from './choices.mjs';
import {language,locales,t} from './i18n.mjs';
import {tokenClass} from './inputs.mjs';
import {dirs,heldDirection} from './command.mjs';

import {bindings} from './generated/interface.mjs';

export const defaultKeys=Object.freeze(bindings);
// Stable simulation inputs for old recordings. Physical controls may change.
export const canonicalKeys=Object.freeze({
 LK:'KeyD', RK:'KeyF', AK:'KeyG', Arm:'KeyS', Pose:'KeyA', Turn:'ShiftLeft', Jump:'Space',
 Up:'ArrowUp', Down:'ArrowDown', Left:'ArrowLeft', Right:'ArrowRight',
 UpLeft:'ArrowUpLeft', UpRight:'ArrowUpRight', DownLeft:'ArrowDownLeft', DownRight:'ArrowDownRight',
 Pause:'Escape', Help:'KeyH', Elements:'KeyC', Previous:'Comma', Next:'Period'
});

export const directionRoles={'←':['Left'],'↙':['Down','Left'],'↓':['Down'],'↘':['Down','Right'],
 '→':['Right'],'↗':['Up','Right'],'↑':['Up'],'↖':['Up','Left']};

// Keep foot combinations together and use the same order in the editor.
const skatingRows=[['Pose','Arm','Turn','Jump'],['LK','RK','AK']];
export const directionOrder=Object.freeze(['Left','Up','Down','Right']);
export const diagonalOrder=Object.freeze(['UpLeft','UpRight','DownLeft','DownRight']);
export const skatingRoles=Object.freeze(skatingRows.flat());
export const bindingRows=render=>skatingRows.map(row=>
 '<div class="bindingRow">'+row.map(render).join('')+'</div>'
).join('');
const groups=[
 skatingRoles,
 [...directionOrder,...diagonalOrder],
 ['Help','Elements','Previous','Next']
];
export const shortcutNames=Object.freeze({
 Pause:'Pause Playback',Help:'Help',Elements:'Element Guide',
 Previous:'Previous Frame',Next:'Next Frame'
});
// Keep the active bindings and the help shown on each screen in sync.
const skatingShortcuts=Object.freeze(['Pause','Help','Elements']);
const playbackShortcuts=Object.freeze(['Pause','Previous','Next','Help']);
export const shortcutsFor=playback=>playback?playbackShortcuts:skatingShortcuts;
const legend={
 Escape:'Esc',
 Backquote:'`',Minus:'-',Equal:'=',BracketLeft:'[',BracketRight:']',Backslash:'\\',
 Semicolon:';',Quote:"'",Comma:',',Period:'.',Slash:'/',ShiftLeft:'Shift',ShiftRight:'R Shift',
 ArrowUpLeft:'↖',ArrowUpRight:'↗',ArrowDownLeft:'↙',ArrowDownRight:'↘',
 ArrowLeft:'←',ArrowUp:'↑',ArrowRight:'→',ArrowDown:'↓',PageUp:'PgUp',PageDown:'PgDn',
 NumpadDivide:'Num /',NumpadMultiply:'Num *',NumpadSubtract:'Num −',NumpadAdd:'Num +',
 NumpadEnter:'Num ↵',NumpadDecimal:'Num .'
};
export function keyLabel(code){
 if(typeof code!=='string')return '';
 return Object.hasOwn(legend,code)?legend[code]:code.replace(/^(Key|Digit)/,'').replace(/^Numpad/,'Num ');
}

// Main section uses quarter-key units. Empty codes reserve positions for system keys.
const key=(code,width=1,height=1)=>({code,width,height});
const fixed=(label,width=1)=>({label,width,height:1});
const letters=row=>[...row].map(c=>key('Key'+c));
const layout=[
 [
  key('Backquote'),...[...'1234567890'].map(c=>key('Digit'+c)),key('Minus'),key('Equal'),key('Backspace',2),
  fixed('Tab',1.5),...letters('QWERTYUIOP'),key('BracketLeft'),key('BracketRight'),key('Backslash',1.5),
  fixed('Caps Lock',1.75),...letters('ASDFGHJKL'),key('Semicolon'),key('Quote'),key('Enter',2.25),
  key('ShiftLeft',2.25),...letters('ZXCVBNM'),key('Comma'),key('Period'),key('Slash'),key('ShiftRight',2.75),
  fixed('Ctrl',1.25),fixed('Win',1.25),fixed('Alt',1.25),key('Space',6.25),
  fixed('Alt',1.25),fixed('Win',1.25),fixed('Menu',1.25),fixed('Ctrl',1.25)
 ],
 [
  key('Insert'),key('Home'),key('PageUp'),key('Delete'),key('End'),key('PageDown'),
  fixed('',3),fixed(''),key('ArrowUp'),fixed(''),key('ArrowLeft'),key('ArrowDown'),key('ArrowRight')
 ],
 [
  fixed('Num'),key('NumpadDivide'),key('NumpadMultiply'),key('NumpadSubtract'),
  key('Numpad7'),key('Numpad8'),key('Numpad9'),key('NumpadAdd',1,2),
  key('Numpad4'),key('Numpad5'),key('Numpad6'),
  key('Numpad1'),key('Numpad2'),key('Numpad3'),key('NumpadEnter',1,2),
  key('Numpad0',2),key('NumpadDecimal')
 ]
];
const available=new Set(layout.flat().map(k=>k.code).filter(Boolean));
// Resolve required actions first so a corrupt optional binding cannot displace them.
const roles=[...Object.keys(defaultKeys),...diagonalOrder];
const owner=(map,code)=>roles.find(role=>map[role]===code);

// Only optional roles can be empty. Do not swap an empty slot with a required key.
export function assignKey(map,role,code){
 if(code===null&&diagonalOrder.includes(role)){
  const next={...map};
  delete next[role];
  return next;
 }
 if(!roles.includes(role)||!available.has(code))return map;
 const other=owner(map,code);
 if(other===role||other&&!map[role])return map;
 return other?{...map,[role]:code,[other]:map[role]}:{...map,[role]:code};
}
export function cleanKeys(saved){
 let map={...defaultKeys};
 if(!saved||typeof saved!=='object')return map;
 const used=new Set();
 for(const role of roles){
  if(!Object.hasOwn(saved,role))continue;
  const code=saved[role];
  if(!available.has(code)||used.has(code))continue;
  map=assignKey(map,role,code);
  used.add(code);
 }
 return map;
}

export function createKeyEditor({dialog,read,commit,open,close}){
 dialog.classList.add('keymapDialog');
 const root=dialog.querySelector('#keyEditor');
 const doc=root.ownerDocument;
 let draft=cleanKeys(),group=0,selected='LK';
 const copy=()=>locales[language].keymap;
 function roleName(role){
  if(groups[0].includes(role))return role;
  if(directionOrder.includes(role))return copy()[role.toLowerCase()];
  if(diagonalOrder.includes(role))return keyLabel(canonicalKeys[role]);
  return t(shortcutNames[role]);
 }
 const caption=role=>groups[0].includes(role)?role+' · '+copy()[role]:roleName(role);
 const node=(tag,cls,text='')=>{
  const el=doc.createElement(tag);
  el.className=cls;
  el.textContent=text;
  return el;
 };
 function button(cls,label,action){
  const el=node('button',cls,label);
  el.type='button';
  el.addEventListener('click',action);
  return el;
 }
 const guide=node('p','kmGuide'),tabs=node('div','kmTabs choiceTabs'),choices=node('div','kmRoles');
 const pressed=new Set();
 // Highlight both the actual keys held and their combined direction in place.
 function highlight(){
  const aim=heldDirection(pressed);
  for(const el of choices.children[1].children){
   const key=canonicalKeys[el.dataset.role];
   el.classList.toggle('kmDown',pressed.has(key));
   el.classList.toggle('kmAim',dirs[key]===aim);
  }
 }
 function clearProbe(){
  pressed.clear();
  highlight();
 }
 function testKey(code,down){
  if(group!==1)return false;
  const role=owner(draft,code);
  if(!groups[1].includes(role))return false;
  const key=canonicalKeys[role];
  if(down)pressed.add(key);else pressed.delete(key);
  highlight();
  return true;
 }
 const viewport=node('div','kmViewport'),board=node('div','kmBoard');
 const footer=node('div','kmFooter'),status=node('div','kmStatus'),message=node('span','kmMessage');
 const unbind=button('kmUnbind','',()=>{
  draft=assignKey(draft,selected,null);
  update();
 });
 const reset=button('kmReset','',()=>{
  draft={...defaultKeys};
  update(copy().reset);
  pan();
 });
 const cancel=button('kmCancel','',()=>close());
 const save=button('kmSave','',()=>{commit({...draft});close()});
 message.setAttribute('role','status');
 message.setAttribute('aria-live','polite');
 status.append(message,unbind);
 board.setAttribute('role','group');
 footer.append(reset,status,cancel,save);
 viewport.append(board);
 root.replaceChildren(guide,tabs,choices,viewport,footer);
 const caps=new Map();
 layout.forEach((section,index)=>{
  const sectionEl=node('div','kmBlock');
  for(const {code,label,width,height} of section){
   const el=code?button('kmCap','',()=>choose(code)):node('span',label?'kmFixed':'',label);
   el.style.gridColumn='span '+(index?width:4*width);
   el.style.gridRow='span '+height;
   if(code){
    el.dataset.code=code;
    const marker=node('span','kmMarker');
    el.append(node('span','kmLegend',keyLabel(code).replace(/^Num /,'')),marker);
    caps.set(code,{el,marker});
   }else el.setAttribute('aria-hidden','true');
   sectionEl.append(el);
  }
  board.append(sectionEl);
 });
 function pan(){
  if(!draft[selected])return;
  const active=caps.get(draft[selected]).el.getBoundingClientRect();
  const box=viewport.getBoundingClientRect();
  if(active.left<box.left||active.right>box.right){
   viewport.scrollLeft+=(active.left+active.right-box.left-box.right)/2;
  }
 }
 function choose(code){
  const other=owner(draft,code);
  if(other&&!draft[selected])return update(t('This key is already in use. Choose another key.'));
  draft=assignKey(draft,selected,code);
  update(other&&other!==selected?copy().swap+' · '+binding(selected)+'  ·  '+binding(other):binding(selected));
 }
 const value=role=>keyLabel(draft[role]);
 function binding(role){return roleName(role)+(draft[role]?' = '+value(role):'')}
 function update(feedback){
  clearProbe();
  unbind.hidden=!diagonalOrder.includes(selected);
  unbind.disabled=!draft[selected];
  for(const [i,tab] of [...tabs.children].entries()){
   markChoice(tab,i===group);
   const panel=choices.children[i];
   panel.inert=i!==group;
   panel.setAttribute('aria-hidden',String(i!==group));
  }
  for(const panel of choices.children)for(const el of panel.children){
   const role=el.dataset.role;
   el.setAttribute('aria-pressed',String(role===selected));
   el.lastElementChild.textContent=value(role);
   el.setAttribute('aria-label',caption(role)+(draft[role]?' · '+value(role):''));
  }
  for(const [code,{el,marker}] of caps){
   const role=owner(draft,code);
   const active=role===selected;
   el.setAttribute('aria-pressed',String(active));
   el.classList.toggle('kmBound',!!role);
   const name=(role?caption(role)+' · ':'')+keyLabel(code);
   const blocked=!!role&&!draft[selected];
   el.setAttribute('aria-disabled',String(blocked));
   el.title=name+(blocked?' · '+t('This key is already in use. Choose another key.'):
    role&&!active?' · '+copy().swap+' → '+keyLabel(draft[selected]):'');
   el.setAttribute('aria-label',el.title);
   marker.textContent=!role?'':groups[0].includes(role)?role:groups[1].includes(role)?keyLabel(canonicalKeys[role]):'●';
  }
  message.textContent=feedback||copy().saved+' · '+binding(selected);
 }
 // All panels share one grid cell. Even a hidden tab contributes its
 // natural height, including wrapped labels and remapped key captions.
 function rolePanel(label,index){
  const panel=node('div','kmGroup');
  panel.setAttribute('role','group');
  panel.setAttribute('aria-label',label);
  for(const role of groups[index]){
   const el=button('kmRole','',()=>{selected=role;update();pan()});
   el.dataset.role=role;
   el.title=caption(role);
   const name=index===1?keyLabel(canonicalKeys[role]):roleName(role);
   const cls=index===2?'kmName':'kmName moveToken '+tokenClass(name);
   el.append(node('span',cls,name),node('kbd','kmValue'));
   panel.append(el);
  }
  return panel;
 }
 function refresh(){
  const strings=copy();
  unbind.textContent=t('Unbind Key');
  guide.textContent=strings.guide;
  reset.textContent=strings.reset;
  save.textContent=t('Save');
  cancel.textContent=t('Cancel');
  board.setAttribute('aria-label',strings.layout);
  const labels=[strings.actions,t('Direction'),strings.shortcuts];
  choices.replaceChildren(...labels.map(rolePanel));
  tabs.replaceChildren(...labels.map((label,i)=>
   button('kmTab',label,()=>{
    if(i===group)return;
    group=i;
    selected=i===0?'LK':groups[i][0];
    update();
    pan();
   })));
  update();
 }
 function show(){
  draft=cleanKeys(read());
  group=0;
  selected='LK';
  refresh();
  open();
  viewport.scrollLeft=0;
  pan();
 }
 return {show,refresh,testKey,clearProbe};
}
