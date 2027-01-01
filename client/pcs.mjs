// Perfect Edge • program components, separate from the technical ledger.
// Public API: evaluatePCS(simulate(items,opts)) or evaluatePCS(stream(record)).
// No dependence on editor rows, player identity, music, marks, difficulty or TES.
import {pcs} from './generated/balance.mjs';
import {features} from './pcs-features.mjs';
export {features};

const u=x=>Math.max(0,Math.min(1,x));
const round=x=>Math.round(x*100+1e-8)/100;
const {CO:composition,PR:presentation,SS:skills,penalties}=pcs;
const noComponents=Object.freeze({CO:0,PR:0,SS:0,mean:0,factor:0,pcs:0});
const exhibition=Object.freeze({...noComponents,tes:0,total:0,features:Object.freeze({})});
// Each saturating term is bounded by one. Parameters are global for all formats.
// Partial performance, prolonged inactivity and looping are independent of TES.
export function scoreFeatures(f,format){
 if(format==='EX')return noComponents;
 const {T,completion,active,largeGap,first,tail,link,bridges,families,
  shapes,changes,shapeSeconds,attack,quiet,edges,turns,feet,directions,sides,
  flow,falls,breaks,novelty,phrases}=f;
 const richness=u(families/4.5);
 const involvement=u(active/.24)*(.32+.68*u(families/3));
 const finish=.5*u(1-(first-3)/23)+.5*u(1-(tail-4)/14);
 const continuity=1-u((largeGap-6)/36);
 const sustained=Math.sqrt(u(shapeSeconds/(T*.16)));
 const variation=.35*u((shapes-1)/6)+.65*u(((phrases||shapes)-1)/4);
 const motif=.6*variation+.4*u(f.reprises/1.5);
 const distribution=1-u((f.anchorGap/T-.30)/.45);
 const pace=Math.sqrt(u(attack/.20)*u(quiet/.23));
 const mix=Math.sqrt(u(changes/(T*.40)));
 const disruptions=falls+penalties.stumble*breaks;
 // Cap cyclical routines even when the same short loop spans several families.
 const gate=(.50+.50*f.sustainedControl)*involvement*completion*(.72+.28*u(novelty/.75));
 const co=composition.activity*Math.sqrt(u(active/.75))+composition.continuity*continuity+
  composition.links*Math.sqrt(link*u(bridges/(T/31)))+composition.range*richness+
  composition.novelty*novelty+composition.changes*mix+composition.distribution*distribution;
 const pr=presentation.finish*finish+presentation.sustained*sustained+
  (presentation.variation*variation+presentation.motif*motif)*sustained+
  presentation.contrast*pace+presentation.changes*mix+presentation.novelty*novelty;
 const ss=skills.edges*edges/8+skills.edgeDiversity*u(f.edgeD/8)+
  skills.turns*u((turns+f.mixed)/11)+skills.turnDiversity*u(f.turnD/10)+
  skills.feet*feet+skills.directions*directions+skills.sides*sides+
  skills.flow*flow+skills.skating*u(f.skating/.7);
 const scale=(v,p)=>round(10*u((v*.88+.60*u(v/5)+.60*u(v-9)**3-disruptions*p)/10)*gate);
 const CO=scale(co,penalties.CO),PR=scale(pr,penalties.PR),SS=scale(ss,penalties.SS);
 const factor=format==='FS'?pcs.factor.FS:pcs.factor.SP;
 return {CO,PR,SS,mean:round((CO+PR+SS)/3),factor,pcs:round((CO+PR+SS)*factor)};
}
// Plan and replay timelines are immutable snapshots. Seek indexes, draw
// calls and UI language changes must not trigger another full evaluation.
const cache=new WeakMap();
export function evaluatePCS(run,{stride=3}={}){
 if(run.format==='EX')return exhibition;
 if(stride===3&&cache.has(run))return cache.get(run);
 const f=features(run,stride),s=scoreFeatures(f,run.format);
 const result=Object.freeze({...s,tes:run.score,total:round(s.pcs+run.score),features:Object.freeze(f)});
 if(stride===3)cache.set(run,result);
 return result;
}
