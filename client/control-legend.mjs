// Resolve a physical keyboard layout once per edit. HTML, command feedback
// and event routing then share the same canonical role.
import {moveToken} from './inputs.mjs';
import {t} from './i18n.mjs';
import {canonicalKeys,cleanKeys,keyLabel,shortcutNames,shortcutsFor} from './keymap.mjs';

const directions={Left:'←',Up:'↑',Down:'↓',Right:'→'};
const actions=['Pose','Arm','LK','RK','AK','Turn','Jump'];

export function controlLegend(saved){
 const bindings=cleanKeys(saved);
 const physical=new Map(Object.entries(bindings).map(([role,code])=>[code,role]));
 if(bindings.Turn==='ShiftLeft'&&!physical.has('ShiftRight'))physical.set('ShiftRight','Turn');
 const label=role=>keyLabel(bindings[role]??canonicalKeys[role]);
 const shortcut=role=>' ('+label(role)+')';
 function binding(role){
  const title=shortcutNames[role];
  const name=title?t(title):moveToken(directions[role]||role);
  return '<span><kbd data-code="'+canonicalKeys[role]+'">'+label(role)+'</kbd>'+name+'</span>';
 }
 function roleOf(code,playback){
  const role=physical.get(code);
  // In playback the input tape owns the skater. Leave navigation and
  // scrolling keys to the focused controls, even after a key reassignment.
  if((playback||shortcutNames[role])&&!shortcutsFor(playback).includes(role))return undefined;
  return role;
 }
 return {bindings,binding,roleOf,shortcut,
  actions:()=>actions.map(binding).join(''),
  directions:()=>Object.keys(directions).map(binding).join(''),
  shortcuts:playback=>shortcutsFor(playback).map(binding).join('')
 };
}
