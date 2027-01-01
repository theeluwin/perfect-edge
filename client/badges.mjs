import {icon} from './ui.mjs';
import {condition,bladeChecks} from './entry-checks.mjs';
import {revealChoice} from './choices.mjs';
import {families} from './generated/interface.mjs';
import {engraving} from './families.mjs';
import {badgeSession,fields,inField,family} from './badge-session.mjs';
import {coach} from './badge-coach.mjs';
import {attemptFraction} from './badge-goals.mjs';
import {lessons,badgeTiming} from './generated/badges.mjs';
import {position} from './game.mjs';
import {liveMetric} from './training.mjs';
import {t,msg,points,positionText,suffix} from './i18n.mjs';
import {commandLine,moveToken,nextMove} from './inputs.mjs';
import {blade,lessonCards,taskDetails,goalText,taskNumber} from './badge-lessons.mjs';
import {jumps} from './generated/elements.mjs';
import {resourceUnits} from './rules.mjs';
import {wizard} from './catalog.mjs';

const $=id=>document.getElementById(id);
const control=(cmd,label,symbol='',cls='')=>'<button type="button" class="'+cls+'" data-badge="'+cmd+'">'+
 (symbol?icon(symbol):'')+'<span>'+t(label)+'</span></button>';
// A rotated dash on a closed circle can leave a second round cap at
// the seam. Draw one symmetric arc per task and a single complete ring
// when earned. The gaps include room for both round ends at phone size.
function ring(ids,passed,full){
 if(full||ids.length===1)return '<circle class="'+(full?'lit':'empty')+'" r="34"/>';
 const half=Math.PI/ids.length;
 const angle=half-Math.min(half*.24,.125);
 const x=(34*Math.sin(angle)).toFixed(4),y=(-34*Math.cos(angle)).toFixed(4);
 const arc='M-'+x+' '+y+' A34 34 0 0 1 '+x+' '+y;
 return ids.map((id,i)=>'<path class="'+(passed.has(id)?'lit':'empty')+
  '" transform="rotate('+(360*i/ids.length)+')" d="'+arc+'"/>').join('');
}
export function emblem(field,passed){
 const ids=inField(field),full=ids.every(id=>passed.has(id));
 return '<svg aria-hidden="true" viewBox="-40 -40 80 80" class="emblem'+(full?' earned':'')+'">'+
  '<g stroke-width="5" fill="none">'+ring(ids,passed,full)+'</g>'+
  '<circle class="enamel" r="27" stroke="none"/>'+engraving(field)+'</svg>';
}
const check=()=>'<span class="passDot" aria-hidden="true">'+icon('checkMark')+'</span>';
const cmd=word=>commandLine(t(word));
const token=word=>'<span class="drillKey">'+cmd(word)+'</span>';
const between='<span class="drillThen" aria-hidden="true">'+nextMove+'</span>';
const route=words=>words.map(token).join(between);
const free=run=>run.game.rule.kind==='free';
const countText=(n,total)=>n+' / '+total;
const targets=r=>r.kind==='entries'?r.jumps.length:r.required;

function instruction({game:g}){
 const r=g.rule;
 const hint=g.note&&g.noteEnd>g.now?msg(g.note):g.air||g.spin||g.twizzle?
  msg(g.stateName):positionText(position(g));
 const jump=r.kind==='jump'||r.kind==='jumpChain'||r.kind==='spinJump'&&g.trial.progress>0;
 return {hint,measure:jump&&!g.twizzle?null:liveMetric(g)};
}

function taskProgress(run){
 const r=run.game.rule,entries=r.kind==='entries';
 const total=targets(r);
 const n=run.successes===run.required?total:entries?Math.floor(run.state.progress/r.repetitions):run.successes;
 const circles=Array.from({length:total},(_,i)=>{
  const label=entries?r.jumps[i]:r.rotations?r.rotations[i]+r.jump:i+1;
  return (i?'<i></i>':'')+'<span class="'+(i<n?'filled':i===n?'next':'')+'">'+(i<n?icon('checkMark'):label)+'</span>';
 });
 return '<div class="taskProgress" aria-label="'+countText(n,total)+'"><div class="taskSeals" aria-hidden="true">'+circles.join('')+'</div></div>';
}

// A backflip is judged on takeoff, before its stamina cost is applied.
const hasEnergy=(g,energy)=>(g.air?.trick.code==='BF'?g.air.jump.stamina:g.stamina)+1e-9>=energy;
function liveRoute(g,info){
 const {entry,energy,minimum,words,stage,fix,code,hold}=info;
 const r=g.rule,checks=[];
 const glide=r.field==='glide',state=g.trial;
 let goal='';
 if(glide){
  const current='<div><small>'+t('Position')+'</small>'+blade(g)+'</div>';
  if(r.kind==='alternate'){
   const from=resourceUnits(state.startSpeed),to=resourceUnits(state.resetting?state.endSpeed:g.speed);
   goal='<div class="pushLesson"><div>'+t('Speed')+' <b>'+from+' → '+to+'</b></div>'+
    '<div class="pushMeter"><div style="width:'+to+'%"></div><i style="left:'+r.minSpeed+'%"></i></div>'+
    '<div>'+t('Build Speed')+' <b>'+countText(state.resetting?r.pushes:state.progress,r.pushes)+'</b></div></div>';
  }else{
   const title=code?t(jumps[code].name)+' <b>'+countText(state.progress%r.repetitions+1,r.repetitions)+'</b>':t('Target Position');
   const target=r.kind==='flat'&&!state.progress&&entry.foot?
    t(entry.foot==='L'?'Left Foot':'Right Foot')+' › '+t('Two Feet'):blade(entry);
   goal='<div class="stanceLesson"><div><small>'+title+'</small><strong>'+target+'</strong></div>'+current+'</div>';
   if(r.seconds)checks.push('<span class="condition holdTime"><i aria-hidden="true"></i>'+t('Hold')+' '+r.seconds+suffix('s')+'</span>');
  }
 }else if(code){
  checks.push('<strong>'+code+'</strong>');
  if(r.kind==='jumpChain'||r.kind==='axelSequence')goal='<div class="chainEntry"><b>'+t(jumps[code].name)+'</b>'+blade(entry)+'</div>';
 }
 if(entry&&(!glide||r.kind==='entries'))checks.push(bladeChecks(g,entry));
 if(r.kind==='recovery')checks.push(condition(t('Backward'),g.back));
 if(g.spin&&r.turns&&!g.spinMark?.invalid){
  const turns=(r.kind==='spinSpeed'||r.kind==='spinJump')?Math.abs(g.spin.turns):state.value;
  checks.push(condition(countText(Math.floor(turns+1e-6),t('{n} rev',{n:r.turns})),turns+1e-6>=r.turns));
 }
 if(minimum||r.aboveSpeed!=null)checks.push(condition(t('Speed')+(minimum?' ≥ '+minimum:' > '+r.aboveSpeed),!info.low));
 if(energy)checks.push(condition(t('Stamina')+' ≥ '+energy,hasEnergy(g,energy)));
 const header=goal+'<div class="entryChecks">'+checks.join('')+'</div>';
 if(state.resetting)return {header,inputs:''};
 const correction=fix.length?'<span class="entryFix"><span class="drillKey isCurrent" aria-current="step">'+cmd(fix[0])+'</span>'+
  (fix.length>1?between+route(fix.slice(1)):'')+'</span>':'';
 // Keep both physical input events in the preview and the simulator.
 // Only the live jump guide combines them into one stationary cue.
 const pair=(r.kind==='jump'||r.kind==='spinJump')&&words.at(-2)==='Arm Hold'&&words.at(-1)==='Arm Release';
 const steps=pair?words.slice(0,-1):words;
 const timed=pair&&stage>=steps.length-1;
 const cues=steps.map((word,index)=>{
  if(pair&&index===steps.length-1)return '<span class="drillKey armStep'+
    (timed?' isCurrent" aria-current="step':'')+'">'+moveToken('Arm')+'</span>';
  const done=index<stage;
  // Let the current spin segment settle before cueing the next key.
  const active=index===stage&&!fix.length&&!info.wait;
  return '<span class="drillKey'+(done?' checked':active?' isCurrent':'')+'"'+(active?' aria-current="step"':'')+'>'+
   (done?icon('checkMark'):'')+cmd(word)+(active&&hold&&!/ (Hold|Release)$/.test(word)?'<small>'+t('Hold Position')+'</small>':'')+'</span>';
 }).join(between);
 return {header,inputs:correction+cues,timed};
}

export function badgeDesk({saved,save,scene,home,chime=()=>{},now=()=>performance.now(),...options}){
 const progress=badgeSession({saved,save}),shelf=$('badgeShelf'),desk=$('badgeDesk'),trial=$('badgeTrial');
 let run=null,cue=null,statusKey='',routeKey='',lastInputs=null,lastFraction=-1,lastHold=-1,announced=0,showAt=null,hints=false;
 let timing=false,visibleCues=false;
 const cards=lessonCards({...options,emblem,progress,chime,begin:()=>start('live'),back,choose(id){
  progress.select(id);open();showLesson();
 }});
 function showLesson(){
  // Begin at the demonstration's first stroke even when the shelf has
  // been left open for a while. Only the Start action creates a live run.
  run=progress.attempt({kind:'demo'});cue=null;
  scene(run,null,true);cards.intro(run);updateDemo();
 }
 const gallery=()=>run?.kind==='demo';
 const competition=()=>run?.kind==='live'&&free(run);
 // Show the outcome of this skate, even when a previous run earned the badge.
 function revealResult(){
  if(!competition()||!run.finished)return;
  const verdict=$('freeVerdict'),pass=run.state.done;
  // Keep the bench and the score visible. This is the only finish
  // screen for a free skate, including the final badge in the set.
  const target=t('Target')+' '+points(run.game.rule.threshold);
  const label=run.award?t(families[field()].label)+' · '+t('Badge Earned'):t('Passed');
  verdict.dataset.effect=run.award?'award':pass?'pass':'retry';
  verdict.innerHTML=(pass?emblem(field(),progress.passed)+'<strong>'+label+'</strong>':target)+
   (progress.sessionOnly?'<small>'+t('Available only for this session.')+'</small>':'');
  verdict.hidden=false;
  if(pass&&!announced){announced=1;chime(run.award?'award':'pass')}
 }
 const field=()=>family(progress.selected);
 function tabs(){
  shelf.innerHTML='<div role="tablist" aria-label="'+t('Tests')+'" class="badgeStrip choiceTabs">'+fields.map(f=>{
   const name=t(families[f].label),active=f===field();
   return '<button role="tab" style="--inkBadge:'+families[f].color+'" aria-controls="badgeTasks" aria-selected="'+active+
    '" tabindex="'+(active?0:-1)+'" id="tab-'+f+'" data-field="'+f+'" aria-label="'+name+' · '+countText(progress.count(f),inField(f).length)+'">'+
    emblem(f,progress.passed)+'<strong>'+name+'</strong></button>';
  }).join('')+'</div>';
  revealChoice(shelf.querySelector('[aria-selected=true]'));
 }
 function list(){
  const rows=inField(field()).map(id=>{
   const [name,note]=taskDetails(id),done=progress.passed.has(id);
   return '<button data-task="'+id+'" aria-current="'+(id===run.id)+'">'+
    '<span class="taskNo">'+taskNumber(id)+'</span><span class="taskCopy"><b>'+name+'</b><small>'+note+'</small></span>'+
    (done?'<span class="taskCount" role="img" aria-label="'+t('Passed')+'">'+check()+'</span>':'')+'</button>';
  }).join('');
  desk.innerHTML='<div id="badgeTasks" role="tabpanel" aria-labelledby="tab-'+field()+'" class="taskMenu">'+rows+'</div>'+
   '<div class="sampleBar"><div class="sampleRoute drillRoute" id="badgeCues"></div></div>'+
   control('start','Start Challenge','play','mainAction');
  const menu=$('badgeTasks'),selected=menu.querySelector('[aria-current=true]');
  if(selected.offsetTop+selected.offsetHeight>menu.clientHeight)menu.scrollTop=selected.offsetTop;
 }
 function card(){
  const [name,note]=taskDetails(run.id),r=run.game.rule;
  const {live}=lessons[run.id];
  const explain=live===undefined?note:live?t(live,r):'';
  trial.innerHTML='<button type="button" class="trialRestart" data-badge="retry" title="'+t('Retry Challenge')+'" aria-label="'+t('Retry Challenge')+'">'+icon('reset')+'</button>'+
   '<span class="drillGroup">'+t(families[field()].label)+' '+taskNumber(run.id)+'</span>'+
   '<div class="drillHeading"><strong class="drillTitle">'+name+'</strong></div>'+
   (explain?'<div class="taskGoal">'+goalText(explain)+'</div>':'')+
   '<div id="taskStatus" role="status" aria-atomic="true"></div>'+
   '<div id="liveRoute"></div>'+
   '<div class="trialInputs"><button type="button" id="showHint" data-badge="hint" aria-controls="trialCues" title="'+t('Show Inputs')+'" aria-label="'+t('Show Inputs')+'" hidden>'+
    icon('keyboard')+'<span>'+t('Show Inputs')+'</span></button>'+
    '<div id="trialCues" class="sampleRoute drillRoute"></div></div>'+
   '<small id="taskStorage" hidden>'+t('Available only for this session.')+'</small>';
  $('drill').scrollTop=0;
  statusKey=routeKey='';lastInputs=null;timing=false;lastFraction=lastHold=-1;
 }
 function render(){
  if(!run)return;
  if(gallery()){tabs();list();cue=null}
  else if(!competition())card();
  update();
 }
 function start(kind,refresh=true){
  showAt=null;hints=false;delete document.body.dataset.finishing;
  run=progress.attempt({kind});announced=free(run)?0:run.successes;
  document.body.dataset.badge=gallery()?'shelf':competition()?'free':'trial';
  document.body.style.setProperty('--badgeInk',families[field()].color);
  shelf.hidden=desk.hidden=!gallery();
  trial.hidden=gallery()||competition();
  scene(run,free(run)?wizard.id:'');
  if(refresh)render();
  else{
   for(const b of desk.querySelectorAll('[data-task]'))b.setAttribute('aria-current',String(b.dataset.task===run.id));
   $('badgeCues').replaceChildren();cue=null;update();
  }
 }
 function open(){start('demo')}
 function back(){
  if(!gallery())return open();
  home();
 }
 function close(){
  run=null;showAt=null;timing=false;cards.restoreRink();delete document.body.dataset.finishing;
  for(const el of [shelf,desk,trial]){el.hidden=true;el.replaceChildren()}
  delete document.body.dataset.badge;
  document.body.style.removeProperty('--badgeInk');
 }
 function centerCue(box,current){
  const width=box.clientWidth,spare=current?width-current.offsetWidth:width;
  const fade=Math.max(0,Math.min(18,spare/2))+'px';
  box.scrollLeft=current?current.offsetLeft-spare/2:0;
  box.style.setProperty('--cueStart',box.scrollLeft>0?fade:'0px');
  box.style.setProperty('--cueEnd',box.scrollWidth>width+box.scrollLeft+1?fade:'0px');
 }
 function centerLiveCue(){
  if(trial.hidden)return;
  const box=$('trialCues');
  const current=box.querySelector('[aria-current]')||box.querySelector('.drillKey:not(.checked)')||box.lastElementChild;
  if(current)centerCue(box,current);
 }
 if(globalThis.ResizeObserver)new ResizeObserver(centerLiveCue).observe(trial);
 function updateDemo(){
  if(cards.active)cards.update(run);
  // Each demo has a monotone clock. A loop or selection starts with a
  // fresh cursor, so even a full program only visits each cue once.
  const {cues}=run.tape;
  let i=cue??-1;
  while(i+1<cues.length&&cues[i+1].at<=run.game.now)i++;
  if(i===cue)return;
  cue=i;
  // Keep the active command visible even on a phone and in a long routine.
  const box=cards.active?$('lessonCues'):$('badgeCues');
  if(!box.children.length)box.innerHTML=route(cues.map(c=>c.cmd));
  const prev=box.querySelector('.isCurrent');
  if(prev)prev.classList.remove('isCurrent');
  const current=box.children[2*i];
  if(current)current.classList.add('isCurrent');
  centerCue(box,current);
 }
 function finish(time=now()){
  if(showAt==null||time<showAt||!run?.finished)return;
  showAt=null;
  cards.complete(run);
 }
 function update(){
  if(!run)return;
  if(gallery())return updateDemo();
  if(competition())return;
  const {successes,game:g,state:s}=run,r=g.rule,entries=r.kind==='entries';
  const complete=successes===run.required;
  const achieved=entries?(complete?g.progressTotal:s.progress):successes;
  if(achieved>announced){
   chime(complete?'pass':'hit');
   hints=false;routeKey='';
  }
  announced=achieved;
  const fraction=complete?100:Math.max(0,Math.min(100,Math.floor(attemptFraction(run)*100)));
  if(fraction!==lastFraction){
   trial.style.setProperty('--fraction',fraction+'%');lastFraction=fraction;
  }
  if(g.family==='glide'&&r.seconds){
   const pct=complete?100:Math.min(100,Math.floor(s.value/r.seconds*100));
   if(lastHold!==pct){trial.style.setProperty('--held',pct+'%');lastHold=pct}
  }
  const key=[achieved,progress.sessionOnly].join('/');
  // Teach each distinct setup first. Hide only the cues, never the
  // target posture or the conditions, on the recall repetition.
  const recall=r.recall.includes(achieved);
  if(statusKey!==key){
   statusKey=key;
   $('taskStatus').innerHTML=taskProgress(run);
   $('taskStorage').hidden=!progress.sessionOnly;
   if(complete){
    // Do not collapse the remaining rows or move the seals on the last hit.
    $('drill').scrollTop=0;
    document.body.dataset.finishing='badge';
    showAt=now()+badgeTiming.passDelayMs;
   }else{
    $('showHint').hidden=!recall;
    setHints(!recall||hints);
   }
  }
  if(complete){timing=false;finish();return}
  // Foot transfers expose their destination before the move is judged.
  // Keep the original instruction until the same tick as the check.
  // In an Axel sequence the next takeoff can be buffered during the transfer.
  if(!g.motion||!routeKey||run.state.resetting||r.kind==='axelSequence'){
   const info=coach(run);
   const {entry,stage,code,minimum,energy,low,hold,words,fix}=info;
   const turns=g.spin&&r.turns?Math.floor(((r.kind==='spinSpeed'||r.kind==='spinJump')?Math.abs(g.spin.turns):s.value)+1e-6):null;
   const next=[turns,stage,info.wait,code,minimum,energy,hasEnergy(g,energy),low,hold,words.join('/'),fix.join('/'),
    run.state.progress,run.state.resetting,g.rule.kind==='alternate'?resourceUnits(run.state.resetting?run.state.endSpeed:g.speed):0,
    g.foot,g.edge,g.back,entry?.foot,entry?.edge,entry?.back].join('|');
   if(routeKey!==next){
    routeKey=next;
    const {header,inputs,timed=false}=liveRoute(g,info);
    timing=timed;
    $('liveRoute').innerHTML=header;
    // Updating the speed readout must not rebuild or scroll the strip.
    if(inputs!==lastInputs){
     lastInputs=inputs;
     const strip=$('trialCues');
     strip.innerHTML=inputs;
     centerLiveCue();
    }
   }
  }
 }
 function advance(ticks){
  run.advance(ticks);
  if(!run.finished||!gallery())return;
  // The canvas follows a fresh simulation. The user's selection, focus,
  // scroll position and progress are independent of the loop.
  run=progress.attempt({kind:'demo'});cue=null;
  scene(run,null,true);
 }
 // The cue strip keeps its size and scroll position. A recall hides the
 // commands from both sighted players and assistive technology.
 function setHints(visible){
  visibleCues=visible;
  $('showHint').setAttribute('aria-pressed',String(visible));
  $('trialCues').setAttribute('aria-hidden',String(!visible));
 }
 trial.onclick=e=>{
  const action=e.target.closest('[data-badge]')?.dataset.badge;
  if(!run||gallery()||competition()||run.game.outro)return;
  if(action==='hint'){hints=!hints;setHints(hints)}
  else if(action==='retry')start('live');
 };
 shelf.onclick=e=>{
  const button=e.target.closest('[data-field]');
  if(!button||!gallery())return;
  const f=button.dataset.field;
  if(f===field())return;
  const ids=inField(f);
  progress.select(ids.find(id=>!progress.passed.has(id))||ids[0]);
  open();shelf.querySelector('[aria-selected=true]').focus({preventScroll:true});
 };
 shelf.onkeydown=e=>{
  const i=fields.indexOf(field()),n=fields.length;
  const index={ArrowLeft:(i+n-1)%n,ArrowRight:(i+1)%n,Home:0,End:n-1}[e.key];
  if(index==null)return;
  e.preventDefault();
  shelf.querySelector('[data-field="'+fields[index]+'"]').click();
 };
 desk.onclick=e=>{
  const b=e.target.closest('button');
  if(!b||!gallery())return;
  if(b.dataset.task){
   if(b.dataset.task!==run.id){progress.select(b.dataset.task);start('demo',false)}
  }else if(b.dataset.badge==='start'){b.blur();showLesson()}
 };
 return {open,close,back,render,update,advance,finish,revealResult,showAward:cards.showAward,
  restoreRink(){cards.restoreRink();cue=null},
  get timing(){return timing&&visibleCues&&!gallery()&&!competition()},
  get closing(){return !!run&&!gallery()&&!competition()&&!!run.game.outro},
  retry(){if(competition()&&run.finished)start('live')},
  get competition(){return competition()},get name(){return taskDetails(run.id)[0]},
  get active(){return !!run},get onShelf(){return gallery()},
  get running(){return !!run&&!run.finished},get canPause(){return !!run&&!run.finished&&!gallery()&&!run.game.outro},
  instruction:()=>instruction(run),
  input(code,down){if(run&&!gallery()&&!run.finished)run.input(code,down)},
  release(){if(run&&!gallery())run.release()}
 };
}
