// The editable intervals use tenths of a second. The simulation can end
// a technical element on any frame, including a fractional landing.
import {TICKS} from './time.mjs';
import {durationValue,simulate} from './plan.mjs';
import {freezeSeconds} from './phrases.mjs';

const quantum=TICKS/10;
export function fitClosingGap(run){
 const last=run.rows.at(-1);
 if(last?.item.k!=='gap'||last.start>=run.limit)return null;
 const n=Math.ceil((run.limit-last.start-1e-6)/quantum)/10;
 return n!==last.item.n&&durationValue('gap',n)===n?n:null;
}

function compatible(run,trial){
 return trial.falls<=run.falls&&trial.rows.every((r,i)=>{
  const before=run.rows[i];
  return (!r.issue||r.issue===before.issue)&&(!before.link||r.link)&&
   (before.quality!=='perfect'||r.quality==='perfect');
 });
}

// A changed technical element may take more or fewer frames. Preserve
// the next entrance by paying that difference from its adjoining glide
// or free passage. This uses the skater's clock even for uploaded music.
// A linked jump belongs to the same element. Never insert a gap into it.
export function balanceEdit(items,index,before,run){
 if(!before||before.limit!==run.limit||before.rows.length!==items.length)return;
 let i=index+1;
 while(items[i]?.link)i++;
 const slot=items[i],original=before.rows[i],now=run.rows[i];
 if(!slot||!['gap','connect'].includes(slot.k)||original.issue||now.start>=run.limit)return;
 const closing=i===items.length-1;
 // No later entrance and no score ending to preserve in a partial draft.
 if(closing&&before.end!==before.limit)return;
 const offset=original.start-now.start;
 if(Math.abs(offset)<=quantum/2)return;
 const n=closing?Math.ceil((run.limit-now.start-1e-6)/quantum)/10:
  (Math.round(slot.n*10)+Math.round(offset/quantum))/10;
 if(n===slot.n||durationValue(slot.k,n)!==n)return;
 const replacement={...slot,n};
 if(slot.ending==='beat'&&freezeSeconds(replacement)!==freezeSeconds(slot))return;
 if(slot.ending==='hold'&&n*TICKS<48)return;
 const draft=items.slice();draft[i]=replacement;
 const clock={format:run.format,limit:run.limit};
 let trial=simulate(draft,clock);
 // Rounding and a slightly different entry speed can leave the closing
 // pose a few frames short. Only a final free hold can cover that tail.
 if(before.end===before.limit&&trial.end!==trial.limit){
  if(trial.limit-trial.end>quantum||closing)return;
  const end=fitClosingGap(trial);
  if(end==null)return;
  draft[draft.length-1]={...draft.at(-1),n:end};
  trial=simulate(draft,clock);
  if(trial.end!==trial.limit)return;
 }
 // A shorter approach can cost an edge, a clean landing or the ending
 // itself. In those cases keep the user's unadjusted edit.
 if(Math.abs(trial.rows[i].end-original.end)>quantum/2+1e-6||!compatible(run,trial))return;
 return {items:draft,run:trial};
}
