import {recordBadge} from './ui.mjs';
import {badgeTasks} from './generated/badges.mjs';
import {familyIcon,judgedIcon} from './families.mjs';
import {practiceLogLimit} from './game.mjs';
import {evaluatePCS} from './pcs.mjs';
import {clockTenths} from './plan.mjs';
import {language,msg,points,t} from './i18n.mjs';

const html=value=>value.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
const groups={jump:'Jumps',spin:'Spins',step:'Steps',choreo:'Choreo'};

// As in the second-half scoring ledger, a combination or sequence is
// one jump element. Each landing still gets its own call and points.
export function elementCounts(log){
 const counts={jump:0,spin:0,step:0,choreo:0};
 for(const row of log){
  if(row.kind==='jump'&&row.combo)continue;
  if(row.kind==='glide'||row.kind==='acro')counts.choreo++;
  else if(Object.hasOwn(counts,row.kind))counts[row.kind]++;
 }
 return counts;
}

export function scoreText(format,score){
 return '<small>'+html(format)+'</small> '+points(score,'<small>'+t('pts')+'</small>');
}
// The engine awards a spin only when it meets the rotation threshold.
// A routine completion stays neutral. Never infer quality from a translated call.
export const verdictTone=row=>row.quality==='good'&&row.kind!=='spin'&&row.verdict!=='Clean'?'neutral':row.quality;
function elementRow(row,index,rows){
 const jump=row.kind==='jump';
 const mark=judgedIcon(row,rows[index-1],rows[index+1]);
 const name=jump&&row.trick?row.label+' · '+t(row.trick.name):msg(row.label);
 const arm=row.arm?' · '+t(row.arm):'';
 const seq=jump&&row.chain?.endsWith(' + SEQ')?' · '+t('Jump Sequence'):'';
 const call=msg(row.verdict==='Low Landing Stamina'?'Unstable Landing':row.verdict);
 const repeat=row.rep?'<small class="factor" title="BV ×'+row.repeat+'">+REP</small>':
  row.repeat<1?'<small class="factor">×'+row.repeat+'</small>':'';
 const bonus=row.stepBonus?'<small class="bonus">StSq +'+row.stepBonus.toFixed(2)+'</small>':row.bonus?'<small class="bonus" title="'+t('Second-Half Bonus')+'">+'+row.bonus.toFixed(2)+'</small>':'';
 return '<tr><td>'+clockTenths(row.at)+'</td><td><span class="scoredElement">'+mark+'<span>'+html(name+arm+seq)+'</span></span></td>'+
  '<td class="'+verdictTone(row)+'">'+html(call)+'</td>'+
  '<td>'+repeat+row.score.toFixed(2)+bonus+'</td></tr>';
}

function breakdown(result){
 if(!result)return '';
 const cells=[['TES',result.tes],['PCS',result.pcs],['CO',result.CO],['PR',result.PR],['SS',result.SS]];
 return '<dl class="components" dir="ltr">'+cells.map(([label,value])=>
  '<div><dt>'+label+'</dt><dd>'+value.toFixed(2)+'</dd></div>').join('')+'</dl>';
}

// All four modes use the same final calls and the time of judgement. Reverse
// a copy to keep the original order of calls made during the same tick.
export function scoreSheet(game,best=false,result=null){
 const {log,mode,fixed,format,secondHalf}=game;
 const counts=elementCounts(log);
 const stats=Object.entries(groups).map(([key,label])=>{
  const name=t(label);
  return '<div><dt>'+familyIcon(label)+name+'</dt><dd>'+counts[key]+'</dd></div>';
 }).join('');
 const badge=best?recordBadge(t('New Personal Best')):'';
 // Practice is open-ended. Keep its sum and counts scoped to the same rows.
 const limited=mode==='practice'&&log.length===practiceLogLimit;
 const score=limited?log.reduce((sum,row)=>sum+row.score,0):result?.total??game.score;
 const title=game.rule?.kind==='free'?badgeTasks[game.exercise][language][0]:
  game.exercise?t('Tests'):mode==='practice'?t(fixed?'Demo':'Practice'):format;
 const note=limited?'<small class="recent">'+t('Last {n} Elements',{n:log.length})+'</small>':
  secondHalf.total?'<small class="bonus">'+t('Second-Half Bonus')+' +'+secondHalf.total.toFixed(2)+'</small>':'';
 const total='<div class="scoreTotal"><strong>'+scoreText(title,score)+'</strong>'+note+'</div>';
 const summary='<div class="totalLine">'+total+badge+'</div>'+breakdown(result)+'<dl>'+stats+'</dl>';
 if(!log.length)return summary+'<p class="emptySheet">'+t('No elements judged yet.')+'</p>';
 const headers=['Time','Element','Judgment','Score'].map(k=>'<th scope="col">'+t(k)+'</th>').join('');
 return summary+'<table class="ledger"><thead><tr>'+headers+'</tr></thead><tbody tabindex="0">'+
  log.slice().reverse().map(elementRow).join('')+'</tbody></table>';
}

// Use an independent end seek even at 0:00. Timeline rows may combine an
// entry turn and a jump, so only the judged log has the individual scores.
// Each preview/replay has an immutable timeline. Only retain its localized
// markup while that timeline is live, never the final game or its checkpoints.
const sheets=new WeakMap();
export function playbackSheet(plan){
 const cached=sheets.get(plan);
 if(cached?.language===language)return cached.markup;
 const markup=scoreSheet(plan.play(plan.end),false,evaluatePCS(plan));
 sheets.set(plan,{language,markup});
 return markup;
}

// The shared dialog owns dismissal and focus restoration in every mode.
// Only explicit footer actions leave the completed competition.
export function createScoreSheet({$,set,open,home,watch}){
 $('return').onclick=home;
 $('watchResult').onclick=watch;
 return (game,{plan,result,match,best,saved})=>{
  set('summary',plan?playbackSheet(plan):scoreSheet(game,match&&best,result));
  $('reportFooter').hidden=!match;
  if(match)paintReplayStatus($('saveStatus'),saved);
  open('scoreView');
  // Reused sheets can only reset their scroll offset after showModal.
  const rows=$('summary').querySelector('tbody');
  if(rows)rows.scrollTop=0;
 };
}

// Keep the same button and its focus when saving. Never redraw or scroll
// the score sheet in response to a save.
export function paintReplayStatus(status,saved){
 // Only a failed durable save needs a message, even on a re-opened sheet.
 status.hidden=saved!==false;
 status.textContent=status.hidden?'':t('Session Only');
 status.title=status.hidden?'':t('This replay is only available during this session.');
 status.classList.toggle('warn',!status.hidden);
}
