import {programs} from './generated/catalog.mjs';
import {authored,durationValue,simulate} from './plan.mjs';
import {musicLimit,trackOf} from './catalog.mjs';
import {fitClosingGap} from './retime.mjs';
import {TICKS} from './time.mjs';

// Editor changes must not mutate the shared program definitions.
export const showcases=Object.fromEntries(Object.entries(programs).map(
 ([id,items])=>[id,items.map(authored)]
));

// Fresh legs reach a spin's target turns sooner. Give that time to the
// following dance passage, keeping the next accents and final hit on cue.
// Cache both normalized versions so a round trip restores the exact sample.
const editions=new Map();
function sampleEditions(id){
 if(editions.has(id))return editions.get(id);
 const track=trackOf(id),limit=musicLimit(id,'EX');
 // An original show already uses exhibition stamina and its own clock.
 // Only competition music has a second edition to adapt or restore.
 if(track.program==='EX')return {EX:showcases[id]};
 const original=simulate(showcases[id],{format:track.program,limit});
 const clock={format:'EX',limit};
 const show=simulate(original.items,clock);
 const items=show.items;
 let shift=0;
 for(const [i,row] of show.rows.entries()){
  const {k}=items[i];
  if(!['gap','connect'].includes(k)||i===items.length-1)continue;
  const delta=original.rows[i].end-row.end-shift;
  const n=durationValue(k,items[i].n+delta/TICKS);
  shift+=Math.round((n-items[i].n)*TICKS);
  items[i]={...items[i],n};
 }
 const ending=fitClosingGap(simulate(items,clock));
 if(ending!=null)items[items.length-1]={...items.at(-1),n:ending};
 const versions={[track.program]:original.items,EX:items};
 editions.set(id,versions);
 return versions;
}
export const galaSample=id=>sampleEditions(id).EX;
export function switchSample(run,id,next){
 if(!showcases[id]||showcases[id].length!==run.items.length)return;
 if(run.format!=='EX'&&next!=='EX')return;
 // Never retime even a slightly modified user composition.
 const versions=sampleEditions(id);
 if(JSON.stringify(run.items)===JSON.stringify(versions[run.format]))return versions[next];
}
