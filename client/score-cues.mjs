import {arrows} from './command.mjs';
import {input,recovery} from './generated/balance.mjs';

function command({key,d,seq,foot}){
 const path=seq?[...seq].map(n=>arrows[n]).join(''):d===5?'':arrows[d];
 const button=key==='Fly'?'AK+Jump':key+(foot?'+'+foot+'K':'');
 const hold=key==='Arm'||key==='Turn'&&seq;
 return (path?path+'+':'')+button+(hold?' Hold':'');
}

// A scripted passage has no physical inputs. In a match, holding Pose
// requests a moving passage. Renew only when the manual hold would expire.
function passageCues(rows,first,last,cues){
 const start=rows[first].start,end=rows[last].end;
 const count=Math.ceil((end-start)/recovery.choreography.durationTicks);
 let row=first;
 for(let i=0;i<count;i++){
  const at=start+Math.floor((end-start)*i/count);
  while(row<last&&rows[row].end<=at)row++;
  if(i)cues.push({at,cmd:'Pose Release',row});
  cues.push({at,cmd:'Pose Hold',row});
 }
 cues.push({at:end,cmd:'Pose Release',row:last});
}

// Read a simulate(..., {collectCues:true}) result in its execution order.
// Chords and direction rolls are one instruction, never individual arrows.
export function scoreCues({rows}){
 const cues=[];
 const passage=r=>r?.item.k==='gap'&&r.item.smooth&&r.end>r.start;
 for(let row=0;row<rows.length;row++){
  const r=rows[row];
  if(passage(r)){
   const first=row;
   while(rows[row].item.join!=='separate'&&passage(rows[row+1]))row++;
   if(rows[row].end-r.start>=input.choreographyHoldTicks)passageCues(rows,first,row,cues);
  }else{
   for(const action of r.inputs??[])cues.push({at:action.at,cmd:command(action),row});
  }
 }
 return cues;
}
