import {PRE} from './game.mjs';
import {windowFor} from './physics.mjs';
import {quantize,STEP} from './time.mjs';
import {t} from './i18n.mjs';
import {moveToken} from './inputs.mjs';
import {icon} from './ui.mjs';

// Both verbs occupy the same grid cell. The command never changes width
// when the player closes the axis, releases it or gets a check.
export function armCue(active){
 const attrs=active?'class="drillKey armCue isCurrent" aria-current="step" role="img"':'class="drillKey armCue"';
 return '<span '+attrs+'>'+
  moveToken('Arm')+'<span class="armVerb"><span class="keep">'+t('유지')+'</span>'+
  '<span class="letGo">'+t('놓기')+'</span>'+icon('checkMark')+icon('x')+'</span></span>';
}

// One flight, one clock. A buffered hold starts during the approach. The
// target is visible before the press and uses the actual lock once known.
export function armMeter(el){
 let jump,close,band,phase,position;
 return g=>{
  const a=g.air;
  if(!a||a.trick.code!==g.rule.jump)return;
  const locked=a.close!=null,held=locked||g.armBuffer===a;
  const frame=a.open??quantize(g.now-a.lift);
  const scale=100/(PRE+a.jump.frames);
  if(jump!==a.jump||close!==a.close){
   jump=a.jump;close=a.close;
   band=locked?windowFor(jump,a.goal,close):a.target;
   // The judge rounds to the nearest frame and includes both endpoints.
   if(band){
    el.style.setProperty('--from',(PRE+band.minOpen-STEP/2)*scale+'%');
    el.style.setProperty('--to',(PRE+band.maxOpen+STEP/2)*scale+'%');
   }
  }
  const missed=!band||frame>band.maxOpen||(!locked&&frame>band.maxClose);
  const inside=!missed&&locked&&frame>=band.minOpen;
  let next=inside?'release':'hold';
  if(missed)next='miss';
  else if(a.open!=null)next=inside?'hit':'miss';
  if(phase!==next){
   phase=el.dataset.phase=next;
   el.setAttribute('aria-label',next==='hit'?'Arm ✓':next==='miss'?'Arm ×':
    t(next==='release'?'Arm 해제':'Arm 홀드'));
  }
  if(next==='hit'||next==='miss')return;
  const percent=held?(frame+PRE)*scale:0;
  if(position!==percent){
   position=percent;
   el.style.setProperty('--fill',percent+'%');
  }
 };
}
