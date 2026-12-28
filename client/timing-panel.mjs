import {canJump,resourceUnits} from './rules.mjs';
import {markChoice} from './choices.mjs';
import {PRE,currentSpinSegment} from './game.mjs';
import {targets,windowFor} from './physics.mjs';
import {frameLabel as f,frames,frameCount,STEP,TICKS} from './time.mjs';
import {t,msg,positionText,suffix} from './i18n.mjs';
import {inputText} from './inputs.mjs';
import {stepName} from './step-editor.mjs';

const pct=(el,x)=>el.style.left=100*x+'%';
const ranges=(x,y)=>x==null?'—':(x===y?frames(x):frames(x)+'–'+frames(y))+'f';

// The timing window is fixed between takeoff and a change in arm position.
// Only the cursor, actual interval and elapsed frame count change every tick.
export function createTimingPanel($,set,seek){
 let layout,guide,lastMeasure;
 const rail=$('stepTrack');
 let trackedParts=null,trackedStep=-1;
 rail.onclick=event=>{
  const b=event.target.closest('button[data-part]');
  const part=b&&trackedParts?.[Number(b.dataset.part)];
  if(part)seek(part.start);
 };
 function showSteps(parts,row,now){
  if(parts!==trackedParts){
   trackedParts=parts;trackedStep=-1;
   rail.replaceChildren(...parts.map(({spec,inCode,outCode},i)=>{
    const b=document.createElement('button');
    b.dataset.part=i;
    b.textContent=(i+1)+'  '+stepName(spec)+(spec.k==='twizzle'?' ×'+spec.revs:'');
    b.title=inCode+' → '+outCode;
    return b;
   }));
  }
  const i=Math.max(0,parts.findLastIndex(part=>part.start<=now));
  if(i===trackedStep)return;
  rail.children[trackedStep]?.removeAttribute('aria-current');
  trackedStep=i;
  const b=rail.children[i],part=parts[i];
  b.setAttribute('aria-current','step');
  rail.scrollLeft=b.offsetLeft+(b.offsetWidth-rail.clientWidth)/2;
  set('timingName',t(row.item?.k==='choreo'?'안무 시퀀스':'스텝 시퀀스')+' · '+(i+1)+' / '+parts.length);
  set('info','<strong>'+part.inCode+' → '+part.outCode+'</strong> · '+positionText(part.from)+' → '+positionText(part.to));
 }
 function reset(){
  layout=guide=trackedParts=lastMeasure=null;
 }
 function updateGuide(j,tr,goal,air,close){
  set('timingName',t('점프 타이밍'));
  const slow=!air&&!canJump(j.speed);
  $('lift').hidden=$('land').hidden=slow;
  const ts=slow?[]:targets(j),tg=ts.find(x=>x.turns===goal),max=ts.at(-1)?.turns??0;
  const c=close??tg?.close,w=c==null?null:windowFor(j,goal,c),duration=j.frames+PRE;
  const mark=t=>(PRE+t)/duration;
  pct($('lift'),mark(0));pct($('land'),1);
  set('land','<span>'+t('착지')+' '+f(j.frames)+'</span>');
  for(const id of ['window','lock','release'])$(id).hidden=!w;
  if(w){
   pct($('window'),mark(w.minOpen-STEP/2));$('window').style.width=frameCount(w)*STEP*100/duration+'%';
   pct($('lock'),mark(c));pct($('release'),mark((w.maxOpen+w.minOpen)/2));
   set('lock','<span>'+t('축')+' '+(close==null&&tg?.minClose!=null?ranges(tg.minClose,tg.maxClose):f(c))+'</span>');set('release','<span>'+t('해제')+' '+ranges(w.minOpen,w.maxOpen)+'</span>');
  }
  $('actual').hidden=close==null;$('cursor').hidden=!air;
  const limitedByStamina=!slow&&!tg&&(!max||targets({...j,stamina:100}).some(candidate=>candidate.turns===goal));
  const timingLabel=limitedByStamina?t('착지 체력 부족'):
   goal===1?t('팔을 펼친 채 착지'):!tg?t('최대 {n}회전 · 가속 필요',{n:max}):
   !w?t('축 형성 시점 이탈'):t('해제 허용 {n}f',{n:frameCount(w)});
  for(const b of $('goals').children){
   markChoice(b,+b.dataset.goal===goal);
   const code=b.dataset.goal+tr.code;
   if(b.dataset.jump!==code)b.dataset.jump=code;
  }
  const prefix='<strong>'+(tr.code==='Eu'?'Eu':goal+tr.code)+' '+t(tr.name)+'</strong> · ';
  const timingSuffix=' · '+(j.frames/TICKS).toFixed(2)+suffix('초')+' · '+timingLabel;
  if(!air)set('info',prefix+(slow?t('속도 부족'):j.apex.toFixed(1)+' cm'+timingSuffix));
  return {j,goal,air,close,mark,duration,prefix,timingSuffix};
 }
 function showJump(g){
  const a=g.air,j=g.preview,tr=a?.trick||g.pinned,goal=tr.code==='Eu'?1:(a?.goal||g.goal);
  const before=guide?.j;
  // Ground previews are recreated by Game. Compare the exact launch inputs,
  // never rounded display values. An airborne change replaces the jump.
  const same=before&&(a?before===j:
   before.code===j.code&&before.speed===j.speed&&before.stamina===j.stamina&&
   before.comboIndex===j.comboIndex&&before.variant===j.variant);
  if(!same||guide.air!==!!a||guide.goal!==goal||guide.close!==a?.close)
   guide=updateGuide(j,tr,goal,!!a,a?.close);
  if(!a)return;
  const {mark,duration,prefix,timingSuffix}=guide;
  const curr=Math.min(g.now-a.lift,j.frames);
  pct($('cursor'),mark(curr));
  if(a.close!=null){
   pct($('actual'),mark(a.close));
   $('actual').style.width=Math.max(0,(a.open??curr)-a.close)*100/duration+'%';
  }
  set('info',prefix+f(curr)+timingSuffix);
 }
 function paint(g,row,practice,canSetGoal,measure=null){
  const next=row?.parts?.length?'steps':g.air?.trick.family==='acro'?'acro':g.spin?'spin':measure?'exercise':'jump';
  if(layout!==next){
   reset();layout=next;
   rail.hidden=next!=='steps';
   $('spinData').hidden=next==='jump'||next==='steps';
   $('chart').hidden=next!=='jump';
   $('demo').hidden=!practice;
   $('goals').hidden=!practice||!canSetGoal||next!=='jump';
  }
  if(next==='exercise'){
   if(lastMeasure&&measure.every((value,i)=>value===lastMeasure[i]))return;
   lastMeasure=measure;
   const [label,value,extra,info]=measure;
   set('timingName',label);
   set('spinData','<strong class="drillMetric">'+value+'</strong>'+(extra?'<span class="drillExtra">'+extra+'</span>':''));
   set('info',inputText(info));
   return;
  }
  if(next==='steps')return showSteps(row.parts,row,g.now);
  if(next==='acro'){
   const {jump,trick,lift}=g.air;
   set('timingName',t(trick.name));
   set('spinData','<strong>'+f(Math.max(0,g.now-lift))+'</strong><span>/ '+f(jump.frames)+'</span>');
   set('info',msg(g.stateName)+' · '+t('높이')+' '+jump.apex.toFixed(1)+' cm');
   return;
  }
  const spin=g.spin;
  if(spin){
   // Truncate the fraction: 1.99 turns must never look like a completed pair.
   const turns=currentSpinSegment(g)?.turns??0;
   const held=(Math.floor((turns+1e-6)*10)/10).toFixed(1);
   const total=Math.floor(Math.abs(spin.turns)+1e-6);
   const foot=t(g.foot==='L'?'왼발':'오른발');
   set('timingName',msg(g.stateName)+' <span class="spinFoot">'+foot+'</span>');
   set('spinData','<strong class="spinRevs">'+held+'<small>'+t('바퀴')+'</small></strong>'+
    '<span class="spinTotals"><b>'+t('총 {n}회전',{n:total})+'</b><span>'+Math.round(spin.rpm*60)+' rpm</span></span>');
   const stage=row?.spinParts?.findIndex(p=>p.start<=g.now&&g.now<p.end)??-1;
   if(stage>=0){
    const stages=row.item.spin.stages,part=row.spinParts[stage];
    const target=g.now<part.poseStart?t('진입 준비'):t('목표 회전수')+' '+stages[stage].turns;
    set('info',(stage+1)+' / '+stages.length+' · '+target);
   }else set('info',t('진입 속도')+' '+resourceUnits(spin.entrySpeed??g.speed)+' · '+t('이탈 속도')+' '+resourceUnits(spin.exitSpeed??g.speed));
   return;
  }
  showJump(g);
 }
 return {reset,paint};
}
