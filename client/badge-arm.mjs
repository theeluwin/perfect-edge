import {PRE} from './game.mjs';
import {windowFor} from './physics.mjs';
import {quantize,STEP} from './time.mjs';
import {t} from './i18n.mjs';
import {commandLine,moveToken} from './inputs.mjs';
import {icon} from './ui.mjs';

// Both verbs occupy the same grid cell. The command never changes width
// when the player closes the axis, releases it or gets a check.
function armCue(){
 const step=phase=>commandLine(t('Arm '+phase));
 return '<span class="drillKey armCue" role="img"><span class="armVerb">'+
  '<span class="hold">'+step('Hold')+'</span><span class="release">'+step('Release')+'</span>'+
  '<span class="hit">'+moveToken('Arm')+icon('checkMark')+'</span>'+
  '<span class="miss">'+moveToken('Arm')+icon('x')+'</span></span></span>';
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
   if(!band){
    el.style.setProperty('--from','100%');
    el.style.setProperty('--to','100%');
   }else{
    el.style.setProperty('--from',(PRE+band.minOpen-STEP/2)*scale+'%');
    el.style.setProperty('--to',(PRE+band.maxOpen+STEP/2)*scale+'%');
   }
  }
  const missed=!band||frame>band.maxOpen||(!locked&&frame>band.maxClose);
  const inside=!missed&&locked&&frame>=band.minOpen;
  const next=missed?'miss':a.open!=null?(inside?'hit':'miss'):inside?'release':'hold';
  if(phase!==next){
   phase=el.dataset.phase=next;
   el.setAttribute('aria-label',next==='hit'?'Arm ✓':next==='miss'?'Arm ×':
    t(next==='release'?'Arm Release':'Arm Hold'));
  }
  if(next==='hit'||next==='miss')return;
  const percent=held?(frame+PRE)*scale:0;
  if(position!==percent){
   position=percent;
   el.style.setProperty('--fill',percent+'%');
  }
 };
}

// The command strip and the ice have different lifetimes. A new jump
// always resets its band.
export function flightDisplay(root){
 let flight,paint;
 return (g,enabled)=>{
  const next=enabled&&g.air?.trick.code===g.rule?.jump?g.air:null;
  if(!next){
   if(flight){root.hidden=true;flight=paint=null}
   return;
  }
  if(next!==flight){
   flight=next;
   root.innerHTML=armCue();
   root.hidden=false;
   paint=armMeter(root.firstElementChild);
  }
  paint(g);
 };
}
