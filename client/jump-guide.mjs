// Read the resolved blade and the actual command table. These cues do not
// change which jump fires, even when several takeoffs share one motion.
import {tricks} from './physics.mjs';
import {canJump} from './rules.mjs';
import {onEdge} from './badge-goals.mjs';
import {language,t} from './i18n.mjs';

const ready=g=>!g.air&&!g.spin&&!g.twizzle&&g.recovery<=g.now&&canJump(g.speed);
export const availableJumps=g=>ready(g)?tricks.filter(trick=>onEdge(g,trick)):[];

// Fit the translated names first. Only fall back to the codes from the
// technique table on a narrow readout. Re-measure on resize or a new list.
export function createJumpOptions($){
 const box=$('jumpOptions'),caption=$('jumpCaption'),names=$('jumpNames');
 let previous,full,short;
 function fit(){
  if(box.hidden||!full)return;
  caption.textContent=t('Available Jumps');
  names.textContent=full;
  if(caption.scrollWidth>caption.clientWidth)caption.textContent=t('Jumps');
  if(names.scrollWidth>names.clientWidth)names.textContent=short;
  box.setAttribute('aria-label',t('Available Jumps')+' · '+full);
 }
 if(globalThis.ResizeObserver)new ResizeObserver(fit).observe(box);
 return (g,show)=>{
  if(!show){if(!box.hidden)box.hidden=true;previous=null;return}
  const key=language+(ready(g)?g.foot+(g.back?'B':'F')+g.edge:'');
  if(previous===key)return;
  previous=key;box.hidden=false;
  const list=availableJumps(g);
  full=list.map(j=>t(j.name)).join(' · ')||'—';
  short=list.map(j=>j.code).join(' · ')||'—';
  fit();
 };
}
