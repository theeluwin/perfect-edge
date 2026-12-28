import {createReadouts} from './readouts.mjs';
import {createTimingPanel} from './timing-panel.mjs';
import {maxInputSlots} from './command.mjs';
import {frameLabel} from './time.mjs';
import {inputText} from './inputs.mjs';
import {canonicalKeys} from './keymap.mjs';

export function keyActive(held,code){
 return held.has(code)||code==='ShiftLeft'&&held.has('ShiftRight')||
  (code===canonicalKeys.LK||code===canonicalKeys.RK)&&held.has(canonicalKeys.AK);
}

// One mounted panel for practice, demonstrations, program previews and replays.
// Only the source of the cue and optional training controls changes.
export function createAnalysisPanel({$,set,seek,trainer,replayLabel,invalidate}){
 const timing=createTimingPanel($,set,seek);
 const readouts=createReadouts($,set,frameLabel);
 const demo=$('demo');
 let previousCue,slots=7;
 if(globalThis.ResizeObserver)new ResizeObserver(([box])=>{
  const w=box.contentRect.width;
  if(w>0){slots=Math.max(2,Math.min(maxInputSlots,Math.floor((w+5)/64)));invalidate()}
 }).observe($('records'));
 function reset(){
  previousCue=undefined;
  timing.reset();
 }
 function paint(g,plan,showingDemo,challenge=null){
  const row=plan?.rows[g.current]??null;
  let measure=null;
  readouts.meters(g);
  if(plan){
   readouts.select(g.current);
   if(previousCue!==row){
    previousCue=row;
    set('hint',row?replayLabel(row):'');
   }
  }else{
   const instruction=challenge??trainer.paint(g,showingDemo);
   if(instruction.hint!==previousCue){
    previousCue=instruction.hint;
    set('hint',inputText(instruction.hint));
   }
   measure=instruction.measure;
   const disabled=!!g.air&&!showingDemo;
   if(demo.disabled!==disabled)demo.disabled=disabled;
  }
  readouts.history(g.events,slots);
  const practice=!plan&&!challenge;
  timing.paint(g,row,practice,practice&&trainer.canSetGoal(),measure);
  readouts.result(g.lastAction,!!challenge);
 }
 return {reset,paint};
}
