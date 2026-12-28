// Shared TES ledger. Only calls made by the simulation count. Program
// rows project those calls after all second-half eligibility is settled.
import {scoring} from './generated/balance.mjs';
import {repeatFactor} from './rules.mjs';

export const practiceLogLimit=300;
export const mixedStepBonus=scoring.mixedStepBonus;
const round=x=>Math.round(x*100)/100;

// A three is a direction change. Only linking it with two other step
// families qualifies. A timed performance has one credit.
export function creditStep(g,r){
 // Only the motion being judged can contribute. A held reference to
 // an earlier turn, or a pose using a single twizzle, is not a new step.
 const key=g.twizzle?.complete&&!g.twizzle.single?'twizzle':g.motion?.stepKey;
 if(key&&key!=='turn'){
  r.stepKey=key;
  if(g.stepRun.count===1||!g.stepCredit)g.stepCredit={types:new Set(),paid:false};
  const run=g.stepCredit;
  run.types.add(key==='reverseCurve'?'curve':key);
  // Require subsequent footwork so an automatic turn into a jump
  // cannot cash in a previous pair or rewrite a settled row.
  if(key!=='three'&&!run.paid&&!g.mixedStepCredited&&run.types.has('three')&&run.types.size>=3){
   r.stepBonus=mixedStepBonus;run.paid=true;
   if(g.mode!=='practice')g.mixedStepCredited=true;
  }
 }else g.stepCredit=null;
}

export function postScore(g,r){
 // A checked takeoff is feedback for the skater and replay timeline.
 // It never enters the score sheet, PCS, repetition or bonus ledgers.
 if(r.aborted){r.at=g.now;g.lastAction=r;return}
 const id=r.id||r.label;
 const three=r.stepKey==='three';
 const n=Object.hasOwn(g.counts,id)?g.counts[id]:0;
 const mult=g.mode==='practice'||three?1:repeatFactor(n);
 if(three)r.score=0;
 if(r.kind!=='step')g.stepCredit=null;
 r.repeat=mult;r.raw=round(r.score);r.score=round(r.score*mult);
 // Keep the credit outside both repetition loss and the second-half ledger.
 if(r.stepBonus){
  r.raw=round(r.raw+r.stepBonus);r.score=round(r.score+r.stepBonus);
 }
 const removed=g.mode!=='practice'&&r.kind==='jump'?g.secondHalf.include(r):0;
 if(!three)g.counts[id]=n+1;
 g.score=round(g.score+r.score-removed);r.total=g.score;
 r.at=g.now;r.speed=g.speed;r.stamina=g.stamina;
 g.log.unshift(r);
 // Only open-ended practice needs a rolling history.
 if(g.mode==='practice'&&g.log.length>practiceLogLimit)g.log.pop();
 g.lastAction=r;
}

export function recordRow(g,r,firstCall,before,bonusBefore){
 // Preserve row-level effects, including penalties on the individual
 // turns inside StSq. A single multiplier would misstate a mixed row.
 let deduction=0;
 for(let j=0;j<g.log.length-firstCall;j++){
  const call=g.log[j];
  if(call.repeat<1)deduction+=call.raw-(call.score-(call.bonus||0));
 }
 if(deduction>.005)r.repeatLoss=round(deduction);
 Object.assign(r,{end:g.now,speed:g.speed,stamina:g.stamina,score:round(g.score-before-g.secondHalf.total+bonusBefore)});
}

export function settleRows(rows){
 // A later element can displace an earlier second-half bonus. Attribute
 // the change to the original jump, never to the one that displaced it.
 let total=0;
 for(const r of rows){
  if(r.judged){
   r.jumpScore=r.judged.score;
   r.bonus=r.judged.bonus||0;
   // Preserve points for the entry turn or step on this same row.
   r.score=round(r.score+r.bonus);
   delete r.judged;
  }
  total=round(total+r.score);r.total=total;
 }
}
