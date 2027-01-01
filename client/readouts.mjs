import {verdictTone} from './result.mjs';
import {display} from './generated/interface.mjs';
import {resourceUnits,secondHalfMultiplier} from './rules.mjs';
import {inputSlots} from './command.mjs';
import {TICKS} from './time.mjs';
import {inputText,moveToken} from './inputs.mjs';
import {language,t,msg,suffix} from './i18n.mjs';

// Follow the simulation clock so pausing or seeking preserves the exact
// cue. The label and accessible notice outlive the two soft pulses.
const pulseTicks=.35*TICKS;
function shortageTint(age,reduced){
 if(age<0||age>=2*pulseTicks)return 0;
 if(reduced)return .18;
 return .34*Math.sin(Math.PI*(age%pulseTicks)/pulseTicks)**2;
}

// Keep frame-by-frame measurements independent of event-driven text.
// A seek can replace the entire game without changing the number of rows.
export function createReadouts($,set,f){
 const moves=$('moves'),meters=$('meters');
 const reduced=globalThis.matchMedia?.('(prefers-reduced-motion: reduce)');
 let selected,lastEvent,lastCount,lastCompact,historyLanguage,lastAction,resultLanguage,lastChallenge,lastDelta;
 function meter(id,key){
  const bar=$(id+'Bar'),track=bar.parentElement;
  let value,warning='',alpha=0;
  return (raw,limited,tint)=>{
   const next=limited?tint:0;
   if(alpha!==next){
    alpha=next;
    track.style.setProperty('--shortage-tint',String(alpha));
   }
   // A failed attempt can change the state while the gauge stays at zero.
   const units=resourceUnits(raw),hint=limited?t(key):'';
   if(value===units&&hint===warning)return;
   if(hint!==warning){
    warning=hint;
    track.classList.toggle('shortage',!!hint);
    if(!hint)track.removeAttribute('aria-valuetext');
   }
   if(hint)track.setAttribute('aria-valuetext',units+' · '+hint);
   value=units;
   set(id+'Val',String(value));
   track.setAttribute('aria-valuenow',value);
   bar.style.width=value+'%';
  };
 }
 const speed=meter('speed','Low Speed'),energy=meter('energy','Low Stamina');
 // A hidden sidebar has no layout. Reposition it when a phone rotates or
 // split view grows wide enough to show it at the current replay time.
 function follow(){
  if(!selected||!moves.clientHeight)return;
  // Leave context above the current row on desktop. On a short phone
  // screen the old fixed inset could put the row below the viewport.
  const inset=Math.min(80,Math.max(0,(moves.clientHeight-selected.offsetHeight)/2));
  moves.scrollTop=selected.offsetTop-moves.offsetTop-inset;
 }
 if(globalThis.ResizeObserver)new ResizeObserver(follow).observe(moves);
 function select(index){
  const row=moves.children[index];
  if(row===selected)return;
  selected?.removeAttribute('aria-current');
  selected=row;
  if(!row)return;
  row.setAttribute('aria-current','step');
  follow();
 }
 function history(log,n,compact=false){
  const event=log.at(-1);
  if(event===lastEvent&&n===lastCount&&compact===lastCompact&&language===historyLanguage)return;
  lastEvent=event;lastCount=n;lastCompact=compact;historyLanguage=language;
  if(compact){
   // Let the actual token widths determine which inputs fit. No empty
   // slots or frame counts are needed until the skater pauses.
   const tokens=inputSlots(log,n).map(e=>moveToken(e.key,msg(e.raw),e.released));
   return set('records','<div class="padInputs">'+tokens.join('')+'</div>');
  }
  // Retain the preceding timestamp for the first visible interval.
  const events=inputSlots(log,n+1),start=Math.max(0,events.length-n);
  let row='';
  for(let i=start;i<start+n;i++){
   const e=events[i],prev=events[i-1];
   if(!e)row+='<div class="slot blank" aria-hidden="true"><span>·</span><small>·</small></div>';
   else row+='<div class="slot">'+moveToken(e.key,msg(e.raw),e.released)+'<small>'+(prev?f(e.at-prev.at):'·')+'</small></div>';
  }
  set('records',row);
 }
 function result(r,challenge=false){
  // Recovery continues while holding a scored pose. Refresh only when
  // the displayed tenth changes, even if the score object is unchanged.
  const raw=challenge?0:r?.staminaDelta??0;
  const delta=Math.sign(raw)*Math.round(Math.abs(raw)*10+1e-9)/10;
  if(r===lastAction&&language===resultLanguage&&challenge===lastChallenge&&delta===lastDelta)return;
  lastDelta=delta;
  lastAction=r;resultLanguage=language;lastChallenge=challenge;
  if(!r){
   // Some tasks explicitly forbid pushing. Keep general practice advice out of their verdicts.
   if(challenge)return set('result','<small class="emptyVerdict">'+t('No elements judged yet.')+'</small>');
   const hint=t('Alternate LK and RK to gain speed.');
   set('result','<div><b>'+t('Ready')+'</b><span class="score">0.00</span></div><p>'+inputText(hint)+'</p>');
   return;
  }
  const measurements=r.kind==='jump'&&!r.aborted?t('Axis')+' '+f(r.close)+' · '+t('Open')+' '+f(r.open)+' · '+r.rotations.toFixed(2)+suffix('turns'):'';
  const clean=r.kind==='jump'&&(r.quality==='perfect'||r.quality==='good');
  const detail=[measurements,clean?'':msg(r.tip)].filter(Boolean).join('<br>');
  const bonus=r.bonus?'<small class="bonus">×'+secondHalfMultiplier+' </small>':'';
  const signed=(delta>0?'+':'−')+Math.abs(delta);
  const change=delta?'<span class="energyDelta'+(delta>0?' gain':'')+'" aria-live="off" title="'+t('Stamina')+'">'+
   '<svg role="img" aria-label="'+t('Stamina')+'"><use href="#bolt"/></svg>'+signed+'</span>':'';
  set('result','<div><b>'+msg(r.label)+(r.arm?' '+t(r.arm):'')+'</b>'+
   '<em class="'+verdictTone(r)+'">'+msg(r.verdict)+'</em><span class="score">'+bonus+r.score.toFixed(2)+'</span></div><p>'+change+detail+'</p>');
 }
 return {select,history,result,meters(g){
  const low=g.now<g.noteEnd&&g.noteResource;
  const tint=low?shortageTint(g.now-g.noteAt,reduced?.matches):0;
  speed(g.speed,low==='speed'||low==='both',tint);
  energy(g.stamina,low==='stamina'||low==='both',tint);
  meters.classList.toggle('lowEnergy',g.stamina<display.lowStamina);
 }};
}
