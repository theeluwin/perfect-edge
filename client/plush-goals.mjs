import {awardOrder,spinTurns,glideSeconds} from './plush-catalogue.mjs';
import {TICKS} from './time.mjs';
import {cleanLanding} from './rules.mjs';
import {hasSpinCombo} from './spins.mjs';

// A tap while entering a variation is not a held pose. A foot change
// also restarts the rotation count, even in the same position.
function creditSpin(result,ids){
 const held=result.segments.filter(s=>s.turns+1e-6>=spinTurns);
 if(!held.length)return;
 const poses=held.map(s=>s.pose==='neutral'?'up':s.pose);
 for(const pose of poses)ids.add('spin-'+pose);
 if(result.flying&&result.segments[0]===held[0]){
  if(poses[0]==='low')ids.add('spin-flySit');
  if(poses[0]==='camel')ids.add('spin-flyCamel');
 }
 const camelFeet=new Set(held.filter(s=>s.pose==='camel').map(s=>s.foot));
 if(camelFeet.size>1)ids.add('spin-changeCamel');
 if(hasSpinCombo(poses)){
  ids.add('spin-combo');
  if(held.some(s=>s.foot!==held[0].foot))ids.add('spin-changeCombo');
 }
}

// Live completion is the caller's responsibility: match replays simulate
// the same game. This function is a pure projection, never a storage write.
export function earnedGoals(game){
 if(game.mode!=='match'||!game.ended||game.stoppedAt!=null)return [];
 const ids=new Set(['finish-'+game.format]),chain=[];
 // The ledger is newest first. A broken chain cannot qualify through a
 // later clean landing, though that individual jump still earns its gift.
 for(let i=game.log.length-1;i>=0;i--){
  const call=game.log[i];
  const valid=!call.aborted&&!call.fall&&cleanLanding(call);
  if(!valid||call.kind!=='jump'||call.combo===0)chain.length=0;
  if(!valid)continue;
  if(call.kind==='jump'){
   const token=call.turns+call.trick.code;
   ids.add('jump-'+token);
   if(call.turns>=2&&call.close!=null&&call.open!=null)ids.add('arm-'+call.variant);
   if(chain.length===call.combo){
    chain.push(token);
    if(chain.length>1)ids.add('chain-'+chain.join('-'));
   }
  }else if(call.kind==='spin')creditSpin(call,ids);
  else if(call.kind==='step')ids.add('step-'+call.stepKey);
  else if(call.kind==='acro')ids.add('acro-'+call.trick.code);
  else if(call.kind==='glide'&&call.heldTicks+1e-6>=glideSeconds*TICKS){
   const pose=call.pose;
   ids.add('glide-'+(pose==='bauerLayL'||pose==='bauerLayR'?'bauerLay':pose));
  }
 }
 return awardOrder.filter(g=>ids.has(g.id));
}
