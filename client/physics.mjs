// In-game timing and input use 60 ticks/s. Do not round ballistic contact.
// Stance and terminal button are independent of the direction recognizer.
// The same motion can be reused for other ground actions.
import {lockDeadline,checkLoss} from './rules.mjs';
import {TICKS as hz,STEP as step} from './time.mjs';
import {jumps} from './generated/elements.mjs';
import {jump as tuning,scoring} from './generated/balance.mjs';
export const tricks=Object.entries(jumps).map(([code,{name,seq,back,foot,edge,pick,exitFoot,rig}])=>({
  code,name,seq,back,foot,edge,pick,exitFoot,rig,button:'Space',family:'jump'
}));
// Keyboard recognition and the program compiler consume the same jump table.
export const jumpsByCode=Object.fromEntries(tricks.map(t=>[t.code,t]));
const byMotion=new Map();
for(const t of tricks){
  if(!byMotion.has(t.seq))byMotion.set(t.seq,[]);
  byMotion.get(t.seq).push(t);
}
const noMatch=[];
export const jumpsByMotion=seq=>byMotion.get(seq)??noMatch;

const clamp = (x,lo,hi) => Math.max(lo,Math.min(hi,x));
const round2 = x => Math.round(x*100)/100;
export const gravity = 981; // cm/s²
// Physical arm transition times are rig ticks, independent of user input precision.
const closeTime = 8, openTime = 4, sweet = 2, eps = 1e-9;
const onClock = tick => Number.isInteger(tick)&&tick%step===0;
const armsUp = variant => variant==='rippon' ? 2 :
  variant==='tanoL'||variant==='tanoR' ? 1 : 0;

// A short entry after landing leaves less time for the knee drive. Height
// and airtime are fixed at takeoff, even if the arm choice changes in flight.
export function launch(code,speed,stamina,comboIndex=0,variant='normal') {
  speed = clamp(speed,0,100);
  stamina = clamp(stamina,0,100);
  comboIndex = Math.max(0,Math.floor(comboIndex));
  // Exhibition chains can outlast the calibrated three-jump approach.
  // Keep the real index, but don't shrink successive lifts toward zero.
  const load = Math.min(comboIndex,scoring.maxJumpChain-1);
  // Stamina affects axis formation and landing control only.
  const v=speed/100;
  const {efficiency,liftBoost=0,launch:t=tuning}=jumps[code];
  const push = Math.sqrt(t.standing**2+v*v*(t.full**2-t.standing**2))+liftBoost;
  const velocity = push/Math.sqrt(1+tuning.combinationLiftLoss*load);
  const min=tuning.standingFraction;
  return {
    code,speed,stamina,comboIndex,variant,velocity,
    half:code==='A'?.5:0,
    apex:velocity**2/(2*gravity),
    frames:2*velocity/gravity*hz,
    rate:tuning.rotationRate*(min+(1-min)*v)*efficiency/Math.sqrt(1+tuning.combinationTurnLoss*load)
  };
}
export function heightAt(jump,frame) {
  const t = clamp(frame/jump.frames,0,1);
  return 4*jump.apex*t*(1-t);
}

function ramp(t,span) {
  const x = clamp(t/span,0,1);
  return x*x*(3-2*x);
}
function integral(t,span) {
  const x = clamp(t/span,0,1);
  return span*x*x*x*(1-x/2)+Math.max(0,t-span);
}
function noLock(jump,close) {
  return jump.code==='Eu'||jump.code==='BF'||close==null||close<0||close>=jump.frames;
}
// The first two airborne inputs are buffered until the skates clear the
// ice. This changes input latitude, never the maximum time in a tight axis.
function lockStart(close){
  return onClock(close)&&close>=0 ? Math.max(sweet,close) : close;
}
// At the very bottom of triple-jump range the last safe check can be
// just inside a quarter turn short. Queue an early release for at most
// two ticks here, rather than treating an under-rotated landing as clean.
// A jump that cannot reach the triple at the last safe tick gets no help.
function releaseStart(jump,close,open,rate){
  if(!onClock(open)||!onClock(close)||close<sweet||open<=close)return open;
  const last=Math.floor(jump.frames-openTime+eps);
  if(open>=last||open<last-2*step)return open;
  rate??=tuckRate(jump,close);
  const ideal=close+(closeTime-openTime)/2+2/rate;
  if(ideal<=last||(last-ideal)*rate < -tolerance(jump,3,rate)-eps)return open;
  const first=Math.floor(ideal-(.25-eps)/rate)+1;
  return Math.max(first,open);
}
function tuckRate(jump,close) {
  const loss = tuning.axis.delayLoss*Math.max(0,close-tuning.axis.graceTicks);
  return jump.rate*Math.exp(-loss)*(1-tuning.axis.armLoss*armsUp(jump.variant));
}
// A brief tap never reaches a fully compact position. Opening starts from
// the exact compactness at release. angleAt integrates the same motion.
export function tuckAt(jump,close,open,frame) {
  close=lockStart(close);
  if(noLock(jump,close)||frame<=close||open!=null&&open<close)return 0;
  open=releaseStart(jump,close,open);
  if(open==null||frame<=open)return ramp(frame-close,closeTime);
  return ramp(open-close,closeTime)*(1-ramp(frame-open,openTime));
}
export function angleAt(jump,close,open,frame) {
  const t = clamp(frame,0,jump.frames), x = t/jump.frames;
  const base = (1+jump.half)*x*(1+.35*(1-x)*(2*x-1));
  close=lockStart(close);
  if(noLock(jump,close))return base;
  return base+axisTurns(jump,close,open,t,tuckRate(jump,close));
}
// Reuse the same integral in the renderer and judge. The coach solves
// many releases for one lock and can reuse that lock's angular velocity.
function axisTurns(jump,close,open,t,rate){
  if(t<=close||open!=null&&open<close)return 0;
  open=releaseStart(jump,close,open,rate);
  const end = open==null ? t : Math.min(open,t);
  const held = end-close, out = t-end;
  const area = integral(held,closeTime)+ramp(held,closeTime)*(out-integral(out,openTime));
  return rate*area;
}

// Angular reach determines whether the turn count can be achieved at all.
// Input forgiveness must not create additional rotation or time in the air.
function tolerance(jump,turns,rate) {
  if(turns===1)return Math.min(.32,6.5*rate);
  if(turns===2)return Math.min(.34,4.5*rate);
  if(turns===4)return .8*step*rate;
  const capacity = (jump.frames-openTime-sweet-(closeTime-openTime)/2)*jump.rate;
  const margin = jump.comboIndex>0 ? Math.min(clamp((jump.speed-87)/3,0,1),clamp((capacity-2.27)/.15,0,1)) : 1;
  return (.5+2.5*margin)*step*rate;
}
function validLock(turns,close,jump) {
  if(turns===1)return true;
  if(turns===2)return close<=tuning.lock.double;
  return close>=sweet&&close<=lockDeadline(turns,jump.stamina);
}
function landing(jump,close,open,rate) {
  // At contact the unassisted rotation is exactly one turn (+ Axel half).
  // Callers use a validated lock; Euler cannot form an axis.
  close=lockStart(close);
  rate??=close==null?jump.rate:tuckRate(jump,close);
  const rotations=1+jump.half+(close==null?0:axisTurns(jump,close,open,jump.frames,rate));
  const turns = clamp(Math.round(rotations-jump.half),1,4);
  const error = rotations-jump.half-turns;
  const lead = close==null ? jump.frames : open==null ? 0 : jump.frames-open;
  // Never grade a quarter turn short as a clean landing, even on doubles.
  const limit = Math.min(.25,tolerance(jump,turns,rate));
  const aligned = close==null||(onClock(close)&&onClock(open)&&validLock(turns,close,jump));
  const fall = lead<2-eps||Math.abs(error)>.37;
  const viable=!fall&&aligned&&lead>=openTime-eps&&error>-.25+eps&&error<.25-eps;
  // In the fully tucked part of the flight, angle at touchdown is linear
  // in release time. First require an attainable release under the physical
  // budget. Give that release two adjacent ticks, shifting the group earlier
  // at the end of flight instead of accepting a dangerously late opening.
  let forgiving=false;
  if(viable&&turns>=3&&close!=null){
    const last=Math.floor(jump.frames-openTime+eps);
    const ideal=close+(closeTime-openTime)/2+(turns-1)/rate;
    const nearest=Math.min(last,Math.floor(ideal+.5-eps));
    const reachable=(nearest-ideal)*rate>=-limit-eps;
    const center=Math.min(last-1,nearest);
    forgiving=reachable&&Math.abs(open-center)<=step;
  }
  const clean=viable&&(forgiving||(error>=-limit-eps&&error<limit-eps));
  const centered = close==null||close===sweet;
  const perfect = clean&&centered&&(forgiving||(error>=-.5*step*rate-eps&&error<.5*step*rate-eps));
  return {rotations,turns,error,lead,rate,limit,aligned,fall,clean,perfect};
}

// The approach feeds both vertical impulse and rotation. Subtract their
// kinetic energy per unit mass, then apply the landing skid. One unit of
// game speed is 6 cm/s. Only rotation beyond the natural single is charged
// as extra tuck energy. Stamina is debited once, after landing.
function jumpCost(jump,rotations,usedAxis,turns) {
  const baseCost=jumps[jump.code].cost,p=tuning.cost;
  const extra = Math.max(0,rotations-1-jump.half);
  const armCost = usedAxis ? armsUp(jump.variant) : 0;
  const effort=p.difficulty*Math.max(0,turns-2);
  return round2(p.scale*(baseCost+p.linear*extra+p.quadratic*extra**2+p.raisedArm*armCost)+effort);
}
function expenditure(jump,rotations,quality,turns) {
  const {efficiency,launch:t=tuning}=jumps[jump.code];
  const extra = Math.max(0,rotations-1-jump.half);
  const approach = jump.speed*6;
  const standing=t.standing;
  const {lift,inefficiency,radiusCm}=tuning.energy;
  const converted = (lift+inefficiency*(1-efficiency))*Math.max(0,jump.velocity**2-standing**2);
  const angular = radiusCm*2*Math.PI*hz*extra/jump.frames;
  const coast = Math.sqrt(Math.max(0,approach**2-converted-angular**2))/6;
  const skid=tuning.skid[quality];
  const fatigueLoss=checkLoss(turns,jump.stamina,quality);
  return {exitSpeed:round2(Math.max(0,coast-skid-fatigueLoss)),fatigueLoss};
}
export function evaluate(jump,close=null,open=null) {
  if(noLock(jump,close))close=null;
  if(close==null||open==null||open<close||open>jump.frames)open=null;
  const r = landing(jump,close,open);
  const {rotations,turns,error,lead,rate,aligned,fall,clean,perfect} = r;
  // Pay for the rotation actually completed, once, from the takeoff reserve.
  const cost=jumpCost(jump,rotations,close!=null,turns);
  const exhausted=jump.stamina+eps<cost;
  const quality = fall?'bad':exhausted?'warn':clean?(perfect?'perfect':'good'):'warn';
  const verdict = fall?'Fall':exhausted?'Low Landing Stamina':clean?'Clean':Math.abs(error+.25)<=eps?'Landed on the Quarter (q)':error < -.25-eps?'Under-Rotated':
    error < -r.limit-eps ? 'Rotation Error':'Unstable Landing';
  let tip;
  if(exhausted&&!fall)tip='Slow down and recover stamina with choreo before takeoff.';
  else if(jump.code==='Eu')tip='Land on the left back inside edge to link a Salchow or Flip.';
  else if(lead<openTime-eps)tip='Open at least 4f before landing.';
  else if(turns===1)tip=clean?'Keep your arms open for singles.':'Keep your arms open for a single. For a double, keep them pulled in longer.';
  else if(!aligned)tip='Pull in 2f after takeoff.';
  else if(clean)tip=perfect?'Rotation and opening on target.':'Controlled release and landing.';
  else {
    const diff = Math.max(1,Math.round(Math.abs(error)/(step*rate)));
    tip = error<0&&diff*step>lead-openTime+eps ? 'Build speed to stay in the air longer.' :
      `Open ${diff}f ${error<0?'later':'earlier'}.`;
  }
  const base=jumps[jump.code].base[turns-1];
  const goe=round2(base*scoring.grade[quality]);
  return {rotations,turns,label:jump.code==='Eu'?'Eu':turns+jump.code,score:round2(base+goe),base,goe,verdict,
    tip,fall,exhausted,quality,cost,...expenditure(jump,rotations,quality,turns)};
}

// The coach uses the actual judge in the forward direction. Enumerate only
// discrete release frames and cache the result across identical HUD previews.
// Neither takeoff nor landing ever consults these recommendations.
const cache = new Map();
function solve(jump) {
  // Costs use hundredths. The most expensive clean landing cannot
  // exceed a quad plus a quarter turn. Derive the cache cutoff from
  // the configured costs and keep triple and quad deadlines independent.
  const maxCost=jump.code==='BF'?0:jumpCost(jump,4.25+jump.half,true,4);
  const reserve=jump.stamina<maxCost?Math.floor((jump.stamina+eps)*100):'full';
  const key = [jump.code,jump.frames,jump.rate,jump.comboIndex,jump.variant,reserve,
    lockDeadline(3,jump.stamina),lockDeadline(4,jump.stamina)].join('|');
  const hit = cache.get(key);
  if(hit)return hit;
  const windows = [null,[],[],[],[]];
  const targets = [];
  if(jump.code==='BF'||jumpCost(jump,1+jump.half,false,1)<=jump.stamina+eps)
   targets.push({turns:1,close:null,open:null,minOpen:null,maxOpen:null,minClose:null,maxClose:null});
  const best = [];
  const last = step*Math.floor((jump.frames-openTime+eps)/step);
  if(jump.code!=='Eu'&&jump.code!=='BF'){
    for(let close=0;close<last;close+=step){
      // After the final double lock frame only short singles remain.
      const end = close>tuning.lock.double?Math.min(close+closeTime,last):last;
      const rate=tuckRate(jump,lockStart(close));
      for(let open=close+step;open<=end;open+=step){
        const {clean,perfect,turns,error,rotations} = landing(jump,close,open,rate);
        if(!clean||jumpCost(jump,rotations,true,turns)>jump.stamina+eps)continue;
        const row = windows[turns];
        if(!row[close])row[close]={minOpen:open,maxOpen:open};
        else row[close].maxOpen=open;
        if(turns===1)continue;
        const rank = (perfect?0:100)+Math.abs(close-sweet)+Math.abs(error);
        if(!best[turns]||rank<best[turns].rank)best[turns]={rank,close,open};
      }
    }
    for(let turns=2;turns<=4;turns++){
      if(!best[turns])continue;
      const {close} = best[turns], row = windows[turns];
      const {minOpen,maxOpen}=row[close];
      // Aim the guide at the middle even when contact truncates one side.
      const open=turns>=3&&maxOpen-minOpen===2*step?minOpen+step:best[turns].open;
      targets.push({turns,close,open,...row[close],minClose:row.findIndex(Boolean),maxClose:row.length-1});
    }
  }
  const result = {targets,windows};
  if(cache.size>=64)cache.delete(cache.keys().next().value);
  cache.set(key,result);
  return result;
}
export function targets(jump) {
  return solve(jump).targets;
}
export function windowFor(jump,turns,close) {
  if(!onClock(close)||close<0||close>=jump.frames)return null;
  return solve(jump).windows[turns]?.[close]??null;
}
