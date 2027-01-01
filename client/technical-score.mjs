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
  if(g.format==='EX')return;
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

// A second solo may turn out to open a combination or sequence. Wait for
// an actual listed jump, not an input, an Euler or a planned connection.
function confirmLink(g,lead){
 const before=lead.score;
 lead.repeat=1;
 delete lead.rep;
 lead.score=round(lead.raw+(lead.bonus||0));
 if(lead.bonus!=null)g.secondHalf.updateBonus(lead);
 const restored=round(lead.score-before);
 g.score=round(g.score+restored);
 // The zero-value Euler between these landings shares the corrected total.
 for(const call of g.log){
  call.total=round(call.total+restored);
  if(call===lead)break;
 }
}

// ISU singles 2026/27, rules 611–612. Keep the game's partial credit
// for excess jumps. A restriction applies only to the offending member.
function jumpFactor(g,r,previous){
 const book=g.jumpHistory??={first:new Map(),families:new Map(),pass:[],repeats:0,quad:false};
 if(!r.combo)book.pass=[];
 if(r.label==='Eu')return 1;
 const {pass,first,families}=book;
 if(pass[0]?.rep)confirmLink(g,pass[0]);
 pass.push(r);
 // Store a reference to the whole pass: a later link may also establish
 // that the *first* execution of a repeated jump was not a solo.
 if(!previous)first.set(r.label,pass);
 const original=first.get(r.label);
 if(g.format==='SP')return previous===1&&original===pass?1:repeatFactor(previous);

 // The judge's code includes the rotations actually called (e.g. 3Lz).
 const family=r.trick?.code??r.label.slice(1),turns=r.turns??Number(r.label[0]);
 const count=(families.get(family)??0)+1;
 families.set(family,count);
 if(count>3)return repeatFactor(Math.max(previous,count-3));
 if(!previous||turns===1)return 1;
 if(previous>1)return repeatFactor(previous);
 if(turns===2)return 1;
 if(book.repeats>=2||(turns===4&&book.quad))return repeatFactor(previous);
 book.repeats++;
 if(turns===4)book.quad=true;
 if(original.length>1||pass.length>1)return 1;
 r.rep=true;
 return scoring.soloRepeat;
}

export function postScore(g,r){
 // A checked takeoff is feedback for the skater and replay timeline.
 // It never enters the score sheet, PCS, repetition or bonus ledgers.
 if(r.aborted){r.at=g.now;g.lastAction=r;return}
 // Exhibitions keep the motion, its timing and landing verdict for the
 // director. No judge, repetition history or bonus slots participate.
 if(g.format==='EX'){
  r.score=r.raw=r.total=0;r.repeat=1;
  return logCall(g,r);
 }
 const id=r.id||r.label;
 const three=r.stepKey==='three';
 const n=Object.hasOwn(g.counts,id)?g.counts[id]:0;
 const mult=g.mode==='practice'||three?1:r.kind==='jump'?jumpFactor(g,r,n):repeatFactor(n);
 if(three)r.score=0;
 if(r.kind!=='step')g.stepCredit=null;
 r.repeat=mult;r.raw=round(r.score);
 // +REP keeps positive GOE intact. On a stumble or fall, apply the same
 // factor to negative GOE so a second fall never earns less than a third.
 const positiveGOE=r.rep?Math.max(0,round(r.raw-r.base)):0;
 r.score=round((r.score-positiveGOE)*mult+positiveGOE);
 // Keep the credit outside both repetition loss and the second-half ledger.
 if(r.stepBonus){
  r.raw=round(r.raw+r.stepBonus);r.score=round(r.score+r.stepBonus);
 }
 const removed=g.mode!=='practice'&&r.kind==='jump'?g.secondHalf.include(r):0;
 if(!three)g.counts[id]=n+1;
 g.score=round(g.score+r.score-removed);r.total=g.score;
 logCall(g,r);
}

function logCall(g,r){
 r.at=g.now;r.speed=g.speed;r.stamina=g.stamina;
 g.log.unshift(r);
 // Only open-ended practice needs a rolling history.
 if(g.mode==='practice'&&g.log.length>practiceLogLimit)g.log.pop();
 g.lastAction=r;
}

export function recordRow(g,r,firstCall){
 // Keep each call with its own row until links and bonus slots are final.
 r.calls=g.log.slice(0,g.log.length-firstCall);
 Object.assign(r,{end:g.now,speed:g.speed,stamina:g.stamina});
}

export function settleRows(rows){
 let total=0;
 for(const r of rows){
  let score=0,deduction=0;
  for(const call of r.calls??[]){
   score+=call.score;
   if(call.repeat<1)deduction+=call.raw-call.score+(call.bonus||0);
   if(call.kind==='jump'){
    r.jumpScore=call.score;
    r.bonus=call.bonus||0;
   }
  }
  delete r.calls;
  if(deduction>.005)r.repeatLoss=round(deduction);
  r.score=round(score);
  total=round(total+r.score);r.total=total;
 }
}
