import {createReadouts} from './readouts.mjs';
import {createTimingPanel} from './timing-panel.mjs';
import {createJumpOptions} from './jump-guide.mjs';
import {maxInputSlots} from './command.mjs';
import {frameLabel} from './time.mjs';
import {inputText} from './inputs.mjs';
import {canonicalKeys} from './keymap.mjs';
import {position} from './game.mjs';
import {msg,positionText,t} from './i18n.mjs';

export function keyActive(held,code){
 return held.has(code)||code==='ShiftLeft'&&held.has('ShiftRight')||
  (code===canonicalKeys.LK||code===canonicalKeys.RK)&&held.has(canonicalKeys.AK);
}

// The target card already names the selected drill. The live touch strip
// follows the actual motion, then the most recent call after landing.
function touchSkill(g){
 if(g.air)return t(g.air.trick.name);
 if(g.spin||g.twizzle||g.choreo?.manual||g.pose!=='neutral')return msg(g.stateName);
 const hit=g.log[0],since=g.practiceCueSince??-Infinity;
 // A meter-only warning must not erase the latest executed technique.
 if(g.note&&g.now<g.noteEnd&&g.noteAt>=since&&g.noteAt>(hit?.at??-1))return msg(g.note);
 if(!hit||hit.at<since)return positionText(position(g),true);
 if(hit.kind==='jump'&&hit.trick)return hit.label+' · '+t(hit.trick.name);
 return msg(hit.label);
}

// One mounted panel for practice, demonstrations, program previews and replays.
// Only the source of the cue and optional training controls changes.
export function createAnalysisPanel({$,set,seek,trainer,replayLabel,invalidate}){
 const timing=createTimingPanel($,set,seek);
 const options=createJumpOptions($);
 const readouts=createReadouts($,set,frameLabel);
 const demo=$('demo');
 let previousCue,slots=7;
 if(globalThis.ResizeObserver)new ResizeObserver(([box])=>{
  const w=box.contentRect.width;
  if(w>0){
   slots=Math.max(2,Math.min(maxInputSlots,Math.floor((w+5)/64)));
   invalidate();
  }
 }).observe($('records'));
 function reset(){
  previousCue=undefined;
  timing.reset();
 }
 function match(g){
  const meters=$('meters'),over=!!(g.outro||g.ended);
  if(meters.hidden!==over)meters.hidden=over;
  options(g,false);
  if(!over)readouts.meters(g);
 }
 function paint(g,plan,showingDemo,challenge=null){
  const row=plan?.rows[g.current]??null;
  readouts.meters(g);
  options(g,g.mode==='practice'&&!plan&&!showingDemo&&!challenge);
  if(plan?.format==='EX'){readouts.select(g.current);return}
  const compact=!plan&&!showingDemo&&globalThis.document?.body?.classList?.contains('touchPlay');
  let measure=null;
  if(plan){
   readouts.select(g.current);
   if(previousCue!==row){
    previousCue=row;
    set('hint',row?replayLabel(row):'');
   }
  }else{
   const instruction=challenge??trainer.paint(g,showingDemo);
   const live=compact&&!challenge;
   const hint=live?touchSkill(g):instruction.hint;
   if(hint!==previousCue){
    previousCue=hint;
    set('hint',inputText(hint,live?'':hint));
   }
   measure=instruction.measure;
   const disabled=!!g.air&&!showingDemo;
   if(demo.disabled!==disabled)demo.disabled=disabled;
  }
  readouts.history(g.events,compact?maxInputSlots:slots,compact);
  // Touch play hides the chart and verdict. Pause repaints both from the
  // current game, so speed changes need no launch preview while skating.
  if(compact)return;
  const practice=!plan&&!challenge;
  timing.paint(g,row,practice,practice&&trainer.canSetGoal(),measure);
  readouts.result(g.lastAction,!!challenge);
 }
 return {reset,paint,match};
}
