// Resolve a physical keyboard layout once per edit. HTML, command feedback
// and event routing then share the same canonical role.
import {moveToken} from './inputs.mjs';
import {t} from './i18n.mjs';
import {canonicalKeys,cleanKeys,directionRoles,directionOrder,diagonalOrder,keyLabel,shortcutNames,shortcutsFor} from './keymap.mjs';

const actions=['Pose','Arm','LK','RK','AK','Turn','Jump'];

export function controlLegend(saved){
 const bindings=cleanKeys(saved);
 const physical=new Map(Object.entries(bindings).map(([role,code])=>[code,role]));
 if(bindings.Turn==='ShiftLeft'&&!physical.has('ShiftRight'))physical.set('ShiftRight','Turn');
 const shortcutsByArrow=new Map(diagonalOrder.filter(role=>bindings[role]).map(role=>[keyLabel(canonicalKeys[role]),role]));
 const label=role=>keyLabel(bindings[role]??canonicalKeys[role]);
 const shortcut=role=>' ('+label(role)+')';
 function binding(role){
  const title=shortcutNames[role];
  const name=title?t(title):moveToken((directionOrder.includes(role)||diagonalOrder.includes(role))?keyLabel(canonicalKeys[role]):role);
  return '<span>'+name+' <kbd data-code="'+canonicalKeys[role]+'">'+label(role)+'</kbd></span>';
 }
 // Each step is the complete set of keys to hold. Only the final step
 // includes the action, whether the last direction is diagonal or straight.
 function keySteps(chord){
  const path=chord.match(/[↖↑↗←→↙↓↘]+/)?.[0];
  if(!path||chord.includes(' › ')||chord.includes(' / '))return [];
  const buttons=chord.match(/\b(?:LK|RK|AK|Arm|Pose|Turn|Jump)\b/g)??[];
  return [...path].map((arrow,i)=>{
   const direct=shortcutsByArrow.get(arrow);
   const roles=direct?[direct]:directionRoles[arrow];
   return (i===path.length-1?roles.concat(buttons):roles).map(label);
  });
 }
 const hint=part=>keySteps(part).map(keys=>keys.join(' + ')).join(' › ');
 function roleOf(code,playback){
  const role=physical.get(code);
  // In playback the input tape owns the skater. Leave navigation and
  // scrolling keys to the focused controls, even after a key reassignment.
  if((playback||shortcutNames[role])&&!shortcutsFor(playback).includes(role))return undefined;
  return role;
 }
 return {bindings,binding,roleOf,shortcut,keySteps,hint,
  actions:()=>actions.map(binding).join(''),
  directions:()=>directionOrder.map(binding).join(''),
  shortcuts:playback=>shortcutsFor(playback).map(binding).join('')
 };
}
