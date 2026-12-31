import {byCode,simulate,clock,clockTenths} from './plan.mjs';
import {musicLimit} from './catalog.mjs';
import {rowLabel,elementIcon} from './program-labels.mjs';
import {scoreCues} from './score-cues.mjs';
import {inputText} from './inputs.mjs';
import {edgeCode} from './steps.mjs';
import {bladeTag} from './ui.mjs';
import {isSpin} from './spins.mjs';
import {language,suffix} from './i18n.mjs';
import {TICKS} from './time.mjs';

const seconds=ticks=>Math.max(.1,ticks/TICKS).toFixed(1)+suffix('초');
const escape=text=>text.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');

// Only the defining input belongs on the card. A change of edge, an Arm
// release or a later variation is not a new element or a new countdown.
function hint(row,cues){
 const {k,smooth}=row.item;
 if(k==='gap')return smooth?'Pose':'';
 // The planned command survives even if the music cuts off the approach.
 if(byCode[k]||k==='backflip')return row.cmd.find(cmd=>cmd.endsWith('+Jump'));
 if(isSpin(k))return row.cmd.find(cmd=>cmd.includes('+AK'));
 // Skip the transfer onto one foot and show the actual first step or pose.
 if(k==='steps')return cues.find(c=>c.at===row.parts?.[0]?.start)?.cmd;
 if(k==='connect')return cues[0]?.cmd;
 if(k==='choreo')return cues.find(c=>c.cmd.endsWith('+Pose')||c.cmd.endsWith('+AK'))?.cmd;
 if(k==='push')return cues.slice(0,2).map(c=>c.cmd).join(' › ');
 return (cues.find(c=>c.cmd.includes('Turn')||c.cmd.endsWith('+Pose')||c.cmd.endsWith('+AK'))??cues[0])?.cmd;
}

export function schedule({items,format,music}){
 const plan=simulate(items,{format,limit:musicLimit(music),collectCues:true});
 const inputs=plan.rows.map(()=>[]);
 for(const {at,cmd,row} of scoreCues(plan)){
  if(!cmd.includes('Arm')&&!cmd.endsWith(' 해제'))inputs[row].push({at,cmd:cmd.replace(/ 홀드$/,'')});
 }
 const rows=plan.rows.filter(r=>r.end>r.start);
 for(const row of rows)row.hint=hint(row,inputs[row.index])||'';
 return {rows,order:plan.rows,end:plan.end};
}

function card(row,time){
 const jump=byCode[row.item.k];
 const edge=jump?bladeTag(jump.edge,edgeCode(jump)):'';
 const command=row.hint?inputText(row.hint,row.hint,false,true):'—';
 return '<div class="scoreHead"><strong>'+escape(rowLabel(row,true))+'</strong>'+
  '<time>'+time+'</time></div><div class="scoreKeys">'+command+'</div>'+edge;
}

export function matchGuide(panel){
 const now=panel.querySelector('.scoreNow'),ahead=panel.querySelector('.scoreAhead');
 let score,row,locale,time;
 function start(source){
  score=source?schedule(source):null;
  row=-1;locale=time=null;
  panel.hidden=!score;
  now.replaceChildren();ahead.replaceChildren();
 }
 function paint(tick,over){
  if(!score)return;
  if(over){start(null);return}
  // A short draft can finish early. The player may still open its list.
  if(tick>=score.end||!score.rows.length){panel.hidden=true;return}
  const {rows}=score,oldRow=row;
  while(rows[row+1]?.start<=tick)row++;
  const stamp=clock(tick),current=rows[row];
  if(locale!==language||row!==oldRow){
   ahead.innerHTML=rows.slice(row+1,row+4).map(r=>
    '<div class="scoreStep">'+card(r,clockTenths(r.start))+'</div>').join('');
   now.innerHTML=card(current,stamp);
   time=panel.querySelector('time');
   locale=language;
  }
  if(time.textContent!==stamp)time.textContent=stamp;
  now.style.setProperty('--remaining',String((current.end-tick)/(current.end-current.start)));
 }
 function renderList(container,tick){
  // Use the pause tick directly. The last frame painted may precede it.
  const order=score?.order??[];
  const current=order.findIndex(r=>r.start<=tick&&tick<r.end);
  container.innerHTML=order.map((r,i)=>{
   const mark=elementIcon(r.item,order[i-1]?.item,order[i+1]?.item);
   const duration=r.end>r.start?seconds(r.end-r.start):'—';
   return '<li'+(i===current?' aria-current="step"':'')+'><time>'+clockTenths(r.start)+'</time>'+
    mark+'<span class="elementName">'+escape(rowLabel(r,true))+'</span><small>'+duration+'</small></li>';
  }).join('');
  const selected=container.querySelector('[aria-current]');
  container.scrollTop=selected?Math.max(0,selected.offsetTop+(selected.offsetHeight-container.clientHeight)/2):container.scrollHeight;
 }
 return {start,paint,renderList,get active(){return !!score}};
}
