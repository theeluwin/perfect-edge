import {poseFloor,enoughSpeed,resourceUnits} from './rules.mjs';
import {initial,spin,jump} from './generated/balance.mjs';
import {practice} from './generated/session.mjs';
import {icon} from './ui.mjs';
import {monitor} from './practice-goals.mjs';
import {demonstration} from './practice-demo.mjs';
import {backflip} from './backflip.mjs';
import {badgeJumpSpeed} from './badge-goals.mjs';
import {condition,bladeChecks} from './entry-checks.mjs';
import {guide,drills,drillHint} from './guide.mjs';
import {position,arrows} from './game.mjs';
import {tricks,jumpsByCode as jumpByCode} from './physics.mjs';
import {commandLine,inputText,nextMove} from './inputs.mjs';
import {locales,language,t,msg,positionText,suffix} from './i18n.mjs';

export {drills,demonstration,monitor};
const defaultIndex=guide.findIndex(x=>x.code===practice.defaultJump);

const text=key=>locales[language].practice[key];
const $=id=>document.getElementById(id);
function node(tag,className,content){
 const el=document.createElement(tag);
 if(className)el.className=className;
 if(content)el.textContent=content;
 return el;
}
function route(d,cues,legend){
 const line=node('div','drillRoute');
 const steps=cues?cues.map(c=>t(c.cmd)):t(d.cmd).split(' › ');
 // Jumps accept any approach to their required take-off edge.
 if(!cues&&d.variant)steps.unshift(text('lift'));
 else if(!cues&&!d.code)steps.unshift(...d.pre.map(key=>t(key)));
 for(const [i,s] of steps.entries()){
  const token=node('span','drillKey');
  const chord=node('span','guideInputs');chord.innerHTML=commandLine(s,legend?.hint);token.append(chord);
  if(i){
   const step=node('span','inputStep');
   step.append(node('span','drillThen',nextMove),token);
   line.append(step);
  }else{
   line.append(token);
  }
 }
 return line;
}
// A live reading describes what the skater is doing. Badge progress
// belongs to the target card, independent of the athlete's current action.
export function liveMetric(g){
 if(g.air||g.spin)return null;
 if(g.twizzle)return [t('트위즐'),positionText(position(g),true),Math.abs(g.twizzle.turns).toFixed(1)+suffix('바퀴'),t('트위즐')];
 return [text('stance'),positionText(position(g)),'',msg(g.stateName)];
}
function metric(d,g,track){
 const live=liveMetric(g);
 if(!live||g.twizzle)return live;
 if(d.pose&&!d.spin){
  const floor=poseFloor(d.pose);
  const hint=enoughSpeed(g.speed,floor)?live[1]:t('속도')+' > '+floor;
  return [text('time'),(Math.floor(10*Math.min(1,track.progress))/10).toFixed(1)+' / 1.0'+suffix('초'),'',hint];
 }
 if(d.flying&&g.speed<spin.minimumFlyingSpeed)live[3]=t('속도')+' ≥ '+spin.minimumFlyingSpeed;
 else if(d.spin)live[3]=text('oneFoot')+' · '+(d.pre[0]||d.route[0]);
 return live;
}
function stateHint(d,g,track){
 if(track.win>=(g.practiceCueSince??-Infinity)&&g.now-track.win<practice.confirmationTicks)return '✓ '+text('done')+' · '+t(d.name);
 if(g.now<g.noteEnd&&g.note)return msg(g.note);
 if(g.spin)return msg(g.stateName)+' · '+text('out');
 if(g.twizzle)return t('트위즐')+' · '+Math.abs(g.twizzle.turns).toFixed(1)+suffix('바퀴');
 return positionText(position(g))+(d.code?'':' · '+t(d.name));
}
function readiness(d,g,track){
 const speed=(min,actual=g.speed)=>condition(t('속도')+' ≥ '+min,resourceUnits(actual)>=min);
 if(d.goal==='backflip')return condition(t('후진'),g.back)+speed(backflip.minimumSpeed);
 if(d.jumps&&!d.variant){
  // Only a solo drill specifies rotations. Linked drills accept any clean
  // rotation count, and a wildcard has no required take-off edge.
  const index=g.air?.combo??(g.link?g.chain.length:0);
  const code=d.jumps[index]||d.jumps[0];
  if(code==='*')return '';
  const turns=code==='Eu'?1:g.goal;
  const min=d.code?badgeJumpSpeed(code,turns):jump.minimumSpeed;
  return '<strong>'+(d.code?turns:'')+code+'</strong>'+bladeChecks(g,jumpByCode[code])+speed(min);
 }
 if(d.goal==='glide'||d.goal==='bothFeet'){
  const edge=d.edge&&(d.edge==='O'?'아웃':'인');
  return bladeChecks(g,{foot:d.foot??null,edge});
 }
 if(d.goal==='spin'||d.goal==='pose'){
  const support=d.twoFeet?condition(t('양발'),!g.foot):condition(t('한 발'),!!g.foot);
  // The game consumes glide speed when a spin begins.
  if(d.spin)return support+speed(d.flying?spin.minimumFlyingSpeed:spin.minimumSpeed,g.spin?.entrySpeed)
   +condition(text('rotate'),track.progress>=2);
  const floor=poseFloor(d.pose);
  return support+condition(t('속도')+' > '+floor,enoughSpeed(g.speed,floor))+condition(text('hold'),track.progress>=1);
 }
 return '';
}

// An explicit solo jump selection starts a fresh approach, even if the same
// row is chosen again. Keep the clock, path and score ledger. No simulated
// step should earn credit or carry a previous landing into the new attempt.
function prepareJump(g,{foot,back,edge}){
 g.clearKeys();
 Object.assign(g,{
  foot,back,edge,started:false,idle:0,speed:Math.max(g.speed,initial.practiceSpeed),
  motion:null,air:null,spin:null,twizzle:null,recovery:0,strokeEnd:-Infinity,
  stepRun:null,stepCredit:null,spinExit:null,formMarks:[],last:null,
  chain:[],linkEnd:-1,sequence:false,
  pose:'neutral',poseFrom:'neutral',poseAt:-100,choreoAt:g.now,glideCall:null,
  grip:null,handDir:null,lastGripDir:null,arms:{L:'free',R:'free'},
  events:[],note:'',noteAt:0,noteEnd:0,noteResource:null,shortage:null
 });
}

// Training follows the selected row in the searchable command list.
export function createTrainer({saved,save,game,refresh,controls,resetInputs}){
 const persisted=saved('drill',null);
 // Some saved IDs include the whole practice route, even repeated variations.
 const id=typeof persisted?.id==='string'?persisted.id.replaceAll('→↓↘+','→↘↓+'):persisted?.id;
 let current=drills.find(d=>d.id===id)||drills[defaultIndex];
 let goal=[1,2,3,4].includes(persisted?.goal)?persisted.goal:practice.defaultTurns;
 let watcher,trial,rendered,legend;
 const title=()=>text('target');
 const persist=()=>save('drill',{id:current.id,goal});
 const side=$('drill'),name=node('strong','drillTitle');
 const tag=node('span','drillGroup'),heading=node('div','drillHeading'),check=node('span','drillCheck');
 check.setAttribute('role','img');check.hidden=true;
 check.innerHTML=icon('checkMark');
 heading.setAttribute('aria-live','polite');heading.append(name,check);
 const command=node('div','drillCommand'),checks=node('div','entryChecks'),detail=node('p');
 let lastChecks;
 side.append(tag,heading,command,checks,detail);
 function pin(g){
  if(!current.jumps||g.air)return;
  const next=current.jumps[g.link?g.chain.length:0]||current.jumps[0];
  g.pinned=jumpByCode[next]||tricks[0];
 }
 function reset(g){
  g.goal=current.code==='Eu'?1:current.code?goal:2;
  if(current.code&&g.mode==='practice'){
   resetInputs?.();
   prepareJump(g,jumpByCode[current.code]);
   if(g.goal===4)g.speed=100;
  }
  pin(g);
  watcher=monitor(current,g,goal);
  rendered=null;
 }
 function select(index){
  const d=drills[Number(index)];
  if(!d)return;
  current=d;side.scrollTop=0;persist();reset(game());refresh();
 }
 function goals(n){
  if(current.code==='Eu')return;
  if(![1,2,3,4].includes(n))return;
  const g=game();
  goal=n;persist();g.goal=goal;
  // The standard practice glide only supports up to three rotations.
  if(current.code&&g.mode==='practice'&&!g.started&&goal===4)g.speed=100;
  watcher=monitor(current,g,goal);
 }
 function update(g){watcher?.update(g);pin(g)}
 function example(){
  const demo=demonstration(current,goal);
  rendered=null;
  trial=monitor(current,demo,goal);
  return demo;
 }
 function paint(g,demo=false){
  const watch=demo?trial:watcher;
  if(!watch)return false;
  const d=current,{track}=watch;
  if(demo)watch.update(g);
  const view=language+demo,layout=document.body?.classList.contains('phoneControls')?null:controls?.();
  if(rendered!==view||layout!==legend){
   rendered=view;legend=layout;
   tag.textContent=(demo?t('시범')+' · ':'')+t(d.group);name.textContent=t(d.name);
   check.setAttribute('aria-label',text('done'));
   command.replaceChildren(route(d,demo?g.practiceCues:null,legend));
   detail.innerHTML=inputText(d.goal==='spin'?t(d.hint):drillHint(d),d.hint);
  }
  const status=readiness(d,g,track);
  if(lastChecks!==status)checks.innerHTML=lastChecks=status;
  // Keep the mark until the target or goal changes. A demo never earns it.
  const hideCheck=demo||!track.count;
  if(check.hidden!==hideCheck)check.hidden=hideCheck;
  if(demo){
   const i=g.practiceCues.findLastIndex(c=>c.at<=g.now);
   const row=command.children[0];
   if(row.activeCue!==i){
    row.activeCue=i;
    row.querySelectorAll('.drillKey').forEach((key,j)=>key.classList.toggle('isCurrent',j===i));
   }
  }
  const queued=g.queue.find(evt=>evt.args[0]==='Jump');
  const hint=queued?t('예약')+' · '+[...(queued.args[2]||'')].map(n=>arrows[n]).join('')+'+Jump':
   demo?t('시범')+' · '+t(d.name):stateHint(d,g,track);
  // The drill only supplies the content that differs from playback. A live
  // jump or spin always takes precedence over the standing exercise.
  const measure=d.jumps||g.air||g.spin?null:metric(d,g,track);
  return {hint,measure};
 }
 return {title,reset,select,goals,update,paint,example,canSetGoal:()=>!!current.code&&current.code!=='Eu'};
}
