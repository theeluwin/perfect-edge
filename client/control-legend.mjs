// Resolve a physical keyboard layout once per edit. HTML, command feedback
// and event routing then share the same canonical role.
import {compactFeet,moveToken} from './inputs.mjs';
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
 // A diagonal may still require two physical keys. Keep these together,
 // but give the button its own step after a completed direction roll.
 function keySteps(chord){
  const path=chord.match(/[↖↑↗←→↙↓↘]+/)?.[0];
  if(!path||chord.includes(' › ')||chord.includes(' / '))return [];
  const buttons=compactFeet(chord).match(/\b(?:LK|RK|AK|Arm|Pose|Turn|Jump)\b/g)??[];
  const steps=[...path].map(arrow=>{
   const direct=shortcutsByArrow.get(arrow);
   const roles=direct?[direct]:directionRoles[arrow];
   return roles.map(label);
  });
  if(buttons.length){
   if(path.length===1)steps[0].push(...buttons.map(label));
   else steps.push(buttons.map(label));
  }
  return steps;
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
