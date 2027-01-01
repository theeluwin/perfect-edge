import {defaultTracks,workspace} from './generated/session.mjs';
import {revealChoice} from './choices.mjs';
import {patternOf,bases} from './patterns.mjs';
import {lineup,insertionDialog,compactEditor} from './lineup.mjs';
import {byLabel,familyIcon} from './families.mjs';
import {editor as defaults} from './generated/interface.mjs';
import {initial} from './generated/balance.mjs';
import {evaluatePCS} from './pcs.mjs';
import {bindYmlImport,downloadYml} from './yaml-files.mjs';
import {editorHistory} from './editor-history.mjs';
import {arrange} from './arrange.mjs';
import {balanceEdit,fitClosingGap} from './retime.mjs';
import {trackOf,musicLimit,resolveMusic,defaultTrackFor} from './catalog.mjs';
import {musicName} from './music-ui.mjs';
import {showcases,switchSample} from './showcase.mjs';
import {entry,clockTenths,durationValue,minDuration,maxDuration,gapItem,phrases,simulate,groups,byCode} from './plan.mjs';
import {maxFreeze,freezeSeconds} from './phrases.mjs';
import {language,t,msg,points,locales} from './i18n.mjs';
import {TICKS} from './time.mjs';
import {isSpin,spinIssue} from './spins.mjs';
import {editSpin} from './spin-editor.mjs';
import {editSequence,sequenceEditButton,stepSummary} from './step-editor.mjs';
import {resourceUnits} from './rules.mjs';
import {readSnapshot,adjacentJumps,canEditLink,maxElements} from './draft.mjs';
import {elementIcon,rowLabel,elementName,renderRow} from './program-labels.mjs';
import {phraseControls,durationControls,elementControls,telemetry,increment,displayLength} from './element-fields.mjs';
import {samplePicker} from './sample-picker.mjs';
import {icon} from './ui.mjs';
export {rowLabel,elementIcon};

const $=id=>document.getElementById(id);
const copy=x=>structuredClone(x);
// Both actions occupy a timed gap, but a glide never becomes free choreography.
const glideKey='gap:glide';
const paletteGroups={...groups,Skating:[...groups.Skating,glideKey],Choreo:['gap',...groups.Choreo]};
const tips={
 drag:'Drag an element into place. To reorder it, drag its handle.',
 phrase:'Free choreo between elements restores stamina faster than a simple glide. Choose how to link consecutive moves and set a finishing pose for the last one.'
};
const help=tip=>'<button class="planHelp" aria-expanded="false" data-tip="'+tip+'" aria-label="'+t('Help')+'">?</button>';
function bindTips(){
 const pop=$('planTip'),page=$('planner');
 let anchor;
 function hide(){
  pop.hidden=true;
  if(anchor){
   anchor.setAttribute('aria-expanded','false');
   anchor.removeAttribute('aria-describedby');
   anchor=null;
  }
 }
 page.addEventListener('click',ev=>{
  const b=ev.target.closest('[data-tip]');
  if(!b||b===anchor){hide();return}
  hide();anchor=b;
  b.setAttribute('aria-expanded','true');b.setAttribute('aria-describedby','planTip');
  pop.textContent=t(b.dataset.tip==='drag'&&compactEditor()?
   'Tap an element to insert it before or after the selected row. Drag a handle to reorder.':tips[b.dataset.tip]);pop.hidden=false;
  const box=b.getBoundingClientRect();
  pop.style.left=Math.max(10,Math.min(innerWidth-10-pop.offsetWidth,box.x+box.width/2-pop.offsetWidth/2))+'px';
  pop.style.top=(box.y>pop.offsetHeight+12?box.top-pop.offsetHeight-6:box.bottom+6)+'px';
 });
 page.addEventListener('keydown',ev=>{
  if(ev.key==='Escape'&&anchor){ev.preventDefault();ev.stopPropagation();hide()}
 });
 page.addEventListener('scroll',hide,true);
 page.addEventListener('focusin',e=>{if(anchor!==e.target)hide()});
 return hide;
}
export function planner({open,save,saved,start,soundPanel,importMatch,chime,workspaceDraft}){
 let items=copy(showcases[defaultTracks.SP]),index=0,analysis;
 let format='SP',defaultName=defaultTracks.SP,music=defaultName;
 $('planName').maxLength=workspace.titleLength;
 const programMusic=(format,id)=>soundPanel.resolve?.(format,id)||resolveMusic(id)||defaultTrackFor(format);
 const previous=workspaceDraft?null:readSnapshot(saved('program',null));
 if(previous){
  ({items,index,format,defaultName,music}=previous);
  music=programMusic(format,music);
  $('planName').value=previous.name;
 }
 const hideTip=bindTips();
 // Late file reads must not apply to the next program, even with the same music.
 let documentVersion=0;
 const guard=()=>{
  const version=documentVersion;
  return ()=>documentVersion===version&&!$('planner').hidden;
 };
 const setMusic=soundPanel.attach('planAudio',id=>{
  if(id===music)return;
  const limit=musicLimit(music,format);
  back();music=id;
  if(trackOf(defaultName)||defaultName==='My Program')defaultName=trackOf(id)?id:'My Program';
  // Only tracks with a different clock can change the simulation.
  if(!analysis||limit!==musicLimit(music,format))recalculate();
  else {resetForm();graph();edit();persist()}
 },guard);
 function title(){
  if(defaultName!=='My Program'&&!trackOf(defaultName))return t(defaultName);
  const track=resolveMusic(music)||trackOf(defaultName)?.id;
  return track?musicName(track):t(defaultName);
 }
 const getName=()=>$('planName').value.trim()||title();
 const settings=()=>({format,limit:musicLimit(music,format)});
 const cues=()=>trackOf(music)?.cues??[];
 const state=()=>({items,index,music,format,defaultName,name:$('planName').value});
 // The draft is a single editable workspace. Previewing it never writes a replay.
 function persist(){
  const ok=workspaceDraft?workspaceDraft.checkpoint(state()):save('program',state());
  if(!ok)show('This browser cannot save your data.');
  if(workspaceDraft)$('saveProgram').disabled=!workspaceDraft.dirty||$('playPlan').disabled;
 }
 const resetForm=()=>{
  setMusic(format,resolveMusic(music));
  $('planSP').checked=format==='SP';
  $('planFS').checked=format==='FS';
  $('planEX').checked=format==='EX';
  $('planner').classList.toggle('exhibition',format==='EX');
  const duration=format==='FS'&&musicLimit(music,format);
  $('freeTime').textContent=duration?clockTenths(duration):'4:00';
  $('planName').placeholder=t('e.g. {name}',{name:title()});
 };
 let notice='',noticeCount;
 function show(key='',n=maxElements(format)){
  notice=key;
  noticeCount=n;
  $('saved').classList.toggle('good',key==='Program imported.');
  $('saved').classList.toggle('quiet',key==='Saved');
  $('saved').textContent=key?t(key,{n}):'';
 }
 samplePicker({format:()=>format,replaceable:()=>!items.length,
  apply(data){back();restore({...data,name:$('planName').value})}
 });
 // Small screens share the desktop palette, exposing one category at a time.
 const narrow=globalThis.matchMedia?.('(max-width: 999px)');
 narrow?.addEventListener?.('change',()=>{if(!$('planner').hidden)palette()});
 let category=0;
 function palette(){
  const library=$('library');
  const tabs=narrow?.matches?'<div class="picker choiceTabs" role="tablist" aria-label="'+t('Move Type')+'">'+
   Object.keys(paletteGroups).map((name,i)=>
    '<button type="button" role="tab" id="family-tab-'+i+'" aria-controls="palette-'+i+'" style="--accent:'+byLabel[name].color+
    '" aria-selected="'+(i===category)+'" tabindex="'+(i===category?0:-1)+'">'+familyIcon(name,true)+t(name)+'</button>'
   ).join('')+'</div>':'';
  library.innerHTML=tabs+Object.entries(paletteGroups).map(([group,list],i)=>{
   const panel=tabs?' role="tabpanel" aria-labelledby="family-tab-'+i+'"':'';
   const keys=bases([...byLabel[group].first,...list]);
   const buttons=keys.map(k=>{
    const full=k==='gap'?t('Free Choreo'):k===glideKey?t('Simple Glide'):elementName(k);
    const pattern=patternOf(k);
    const label=pattern?t(pattern.label):locales[language].palette[k]||full;
    const detail=pattern?pattern.keys.map(elementName).join(' · '):full;
    const hint=(detail!==label?detail+' · ':'')+t('Tap to choose where to insert.');
    const editable=isSpin(k)||k==='steps'||k==='choreo';
    const sequence=editable?' data-sequence="'+byLabel[group].id+'"':'';
    return '<button type="button" draggable="true" data-add="'+k+'" aria-keyshortcuts="Enter" title="'+hint+'"'+sequence+'>'+
     label+(editable?icon('edit'):'')+'</button>';
   }).join('');
   return '<div id="palette-'+i+'"'+panel+' class="paletteGroup'+(i===category?' active':'')+'"><h3>'+familyIcon(group,true)+t(group)+'</h3><div class="tags">'+buttons+'</div></div>';
  }).join('');
  if(!tabs)return;
  const buttons=library.querySelectorAll('.picker button');
  revealChoice(buttons[category]);
  function selectTab(i){
   category=i;
   buttons.forEach((button,j)=>{
    button.setAttribute('aria-selected',i===j);
    button.tabIndex=i===j?0:-1;
    $(button.getAttribute('aria-controls')).classList.toggle('active',i===j);
   });
   revealChoice(buttons[i]);
  }
  buttons.forEach((tab,i)=>{
   tab.onclick=()=>selectTab(i);
   tab.onkeydown=e=>{
    const n=buttons.length;
    const next={ArrowLeft:(i+n-1)%n,ArrowRight:(i+1)%n,Home:0,End:n-1}[e.key];
    if(!Number.isInteger(next))return;
    e.preventDefault();e.stopPropagation();
    selectTab(next);buttons[next].focus();
   };
  });
 }
 function closingFit(){
  const n=fitClosingGap(analysis);
  return n==null?'':'<button type="button" data-op="fit">'+t('Fit to End Time')+'</button>';
 }
 function edit(){
  const r=analysis.rows[index],e=items[index],panel=$('editor');
  panel.hidden=false;
  const scroll=panel.dataset.selection===String(index)&&panel.dataset.kind===e?.k?
   panel.querySelector('.editBody')?.scrollTop:0;
  panel.dataset.kind=e?.k||'';
  panel.dataset.selection=String(index);
  if(!e){
   panel.innerHTML='<div class="editBar">'+icon('edit')+'<b id="editTitle">'+t('Details')+'</b></div>';
   return;
  }
  const phrase=e.k==='gap',last=phrase&&index===items.length-1;
  const unavailable=r.start>=analysis.end||analysis.invalidSpin;
  const tools='<button type="button" data-op="cue"'+(unavailable?' disabled':'')+'>'+icon('play')+'<span>'+t('Play from Here')+'</span></button>';
  const params=sequenceEditButton(e.k)+(phrase?durationControls(e):'')+
   elementControls(e,r,items[index+1],canEditLink(analysis.rows,index))+
   (last?'<div class="endFit">'+closingFit()+'</div>':'');
  const title=byCode[e.k]&&e.k!=='Eu'?e.n+e.k+' · '+elementName(e.k):rowLabel(r,phrase);
  const bar='<div class="editBar">'+elementIcon(e)+'<b id="editTitle">'+title+'</b>'+(phrase&&e.smooth&&format!=='EX'?help('phrase'):'')+'</div>';
  panel.innerHTML=bar+'<div class="editBody"><div class="fields">'+params+'</div>'+
   '<div class="warn" role="status">'+msg(r.issue)+'</div><div class="telemetry">'+telemetry(r,format)+'</div></div>'+
   '<div class="editTools">'+tools+'</div>';
  if(scroll)panel.querySelector('.editBody').scrollTop=scroll;
 }
 const scaleTime=at=>at*620/Math.max(1,analysis.end);
 function markGraph(){
  const el=$('graph'),item=analysis.rows[index],rect=el.querySelector('rect');
  el.tabIndex=item?0:-1;
  el.setAttribute('aria-valuemax',String(Math.max(1,analysis.rows.length)));
  el.setAttribute('aria-valuenow',String(index+1));
  el.setAttribute('aria-valuetext',item?clockTenths(item.start)+' · '+rowLabel(item,true):'');
  if(!item||!rect)return;
  rect.setAttribute('x',scaleTime(item.start));
  rect.setAttribute('width',Math.max(2,scaleTime(item.end-item.start)));
 }
 function graph(){
  const x=scaleTime,h=64,half=analysis.limit/2;
  const selected='<rect y="1" height="68" rx="3" fill="#bddeee"/>';
  const marker=format!=='EX'&&analysis.end>half?'<path d="M'+x(half)+' 4V66" stroke="#c28334" stroke-dasharray="3 3"/>':'';
  const accents=cues().filter(sec=>sec*TICKS<=analysis.end);
  const ticks=accents.length?'<path class="musicTicks" d="'+accents.map(sec=>'M'+x(sec*TICKS)+' 56v13').join('')+'"><title>'+t('Music Accents')+'</title></path>':'';
  const path=(key,start)=>'M0 '+(h-start*.58)+' '+analysis.rows.map(r=>{
   const spin=key==='speed'&&r.spinStart!=null?'L'+x(r.spinStart)+' '+(h-r.before*.58)+'V'+h+'H'+x(r.spinEnd)+'V'+(h-r.speed*.58):'';
   return spin+'L'+x(r.end)+' '+(h-r[key]*.58);
  }).join(' ');
  const curves=format==='EX'?['speed']:['speed','stamina'];
  $('graph').innerHTML='<svg viewBox="0 0 620 70" preserveAspectRatio="none" aria-label="'+t(format==='EX'?'Speed':'Speed and Stamina over Time')+'"><path d="M0 6H620M0 35H620M0 64H620" stroke="#adc8d8"/>'+selected+marker+ticks+curves.map((k,i)=>'<path d="'+path(k,i?initial.stamina:initial.matchSpeed)+'" stroke="'+(i?'#ca6808':'#007cb1')+'"/>').join('')+'</svg>';
  markGraph();
 }
 const list=$('lineItems');
 const view=lineup(list);
 function recalculate({focus=false,keepEditor=false,keepTime=false}={}){
  // Imports, deletion and dragging may separate a pair. Never leave a hidden
  // link in the saved draft. The undo snapshot retains the original pair.
  for(const [i,item] of items.entries())if(item.link&&!adjacentJumps(items,i))item.link=false;
  const before=analysis;
  analysis=simulate(items,settings());
  if(keepTime){
   const fit=balanceEdit(items,index,before,analysis);
   if(fit){items=fit.items;analysis=fit.run}
  }
  // Preserve a locally saved, unfinished combination for repair. Imported
  // files and the Apply button enforce this constraint before committing.
  for(const row of analysis.rows){
   const issue=spinIssue(row.item.k,row.item.spin,format);
   if(!issue)continue;
   analysis.invalidSpin=true;
   if(!row.issue)analysis.issues++;
   row.issue=issue;
  }
  renderAnalysis(focus,keepEditor);
  persist();
 }
 function renderAnalysis(focus,keepEditor=false){
  const {rows,end,speed,stamina,issues}=analysis;
  const remaining=analysis.limit-end;
  const status=issues?'<button class="warn" title="'+t('Next Warning')+'">'+t('{n} to Review',{n:issues})+' ↓</button>':
   remaining>=TICKS/10?'<span class="remaining">'+t('{time} Left',{time:clockTenths(remaining)})+'</span>':
   '<span class="good">'+t('Feasible')+'</span>';
  const bonus='<small class="bonus" aria-hidden="'+!analysis.bonus+'"><span>'+t('Second-Half Bonus')+'</span>'+
   '<span>'+t('2nd-Half Bonus')+'</span> +'+analysis.bonus.toFixed(2)+'</small>';
  const gala=format==='EX';
  const summary=gala?'<b>'+t('Gala')+'</b><span class="showInfo">'+t('Free Layout')+'</span>':
   '<b>'+points(evaluatePCS(analysis).total)+'</b>'+bonus;
  const resources='<span class="resources"><strong>'+t('Speed')+' '+resourceUnits(speed)+'</strong>'+
   (gala?'':'<em>'+t('Stamina')+' '+resourceUnits(stamina)+'</em>')+'</span>';
  const clock='<span class="clock">'+clockTenths(end)+' / '+clockTenths(analysis.limit)+'</span>';
  $('totals').innerHTML='<div>'+summary+resources+'</div><div>'+clock+status+'</div>';
  graph();
  $('empty').disabled=!rows.length;
  $('exportPlan').disabled=$('playPlan').disabled=!rows.length||!!analysis.invalidSpin;
  resetForm();
  view.update(rows.map((row,i)=>renderRow(row,i,items,index)),index,'<p>'+t(compactEditor()?'Choose an element to add it.':'Drop an element here.')+'</p>');
  if(!keepEditor)edit();
  else{
   const r=rows[index];
   const panel=$('editor');
   panel.querySelector('.editBar b').textContent=rowLabel(r,r.item.k==='gap');
   panel.querySelector('.warn').textContent=msg(r.issue);
   const output=panel.querySelector('.telemetry');
   if(output)output.innerHTML=telemetry(r,format);
   const summary=panel.querySelector('.stepCount');
   if(summary)summary.outerHTML=stepSummary(r);
   const fit=panel.querySelector('.endFit');
   if(fit)fit.innerHTML=closingFit();
   for(const b of panel.querySelectorAll('[data-nudge]')){
    const field=$(b.getAttribute('aria-controls'));
    const value=field.id==='freezeTime'?freezeSeconds(r.item):r.item.n;
    b.disabled=field.disabled||(+b.dataset.nudge<0?value<=+field.min:value>=+field.max);
   }
  }
  if(focus)view.reveal();
 }
 const checkpoint=editorHistory({
  page:$('planner'),undo:$('undo'),redo:$('redo'),depth:workspace.undoDepth,
  read:state,restore:data=>{show();restore(data)}
 });
 const back=()=>{checkpoint();show()};
 function restore(data,openEditor=false){
  // Ordinary undo/redo leaves the excerpt alone. resetForm checks whether
  // the restored program actually changes the track or segment.
  if(openEditor)soundPanel.silence();
  ({items,format}=copy(data));music=programMusic(format,data.music);
  index=data.index??0;
  defaultName=data.defaultName||'My Program';
  $('planName').value=data.name||'';
  analysis=null;
  if(openEditor)display();else recalculate({focus:true});
 }
 function revealEditor(){
  const panel=$('editor'),box=panel.getBoundingClientRect();
  // On phones the fields follow the list in the document. Reveal the
  // controls without taking the selected row off screen when both fit.
  if(box.top>innerHeight*.75||box.bottom>innerHeight){
   const header=$('planner').querySelector('.planTop')?.getBoundingClientRect().height||0;
   panel.scrollIntoView({block:box.height+header>innerHeight?'start':'nearest'});
  }
 }
 function fits(count,target=format){
  if(count<=maxElements(target))return true;
  show('Limit of {n} elements.',maxElements(target));
  chime?.('reject');
  return false;
 }
 function insert(k,at){
  if(!fits(items.length+1))return;
  const e=k===glideKey?{...entry('gap'),smooth:false}:
   entry(k,byCode[k]?defaults.defaultJump:k==='steps'?defaults.stepSeconds:undefined);
  chime?.('confirm');
  back();items.splice(at,0,e);index=at;recalculate({focus:true});
  if(narrow?.matches)revealEditor();
 }
 function move(from,to){
  if(from===to||!items[from]||!items[to])return;
  back();items.splice(to,0,items.splice(from,1)[0]);index=to;recalculate({focus:true});
 }
 // Keep the browser's text undo during typing. The whole rename becomes
 // one program edit, and starting it invalidates a pending redo.
 const nameField=$('planName');
 nameField.onbeforeinput=()=>{
  if(!nameField.dataset.editing){back();nameField.dataset.editing='1'}
 };
 nameField.onblur=()=>{delete nameField.dataset.editing};
 nameField.oninput=()=>{show();persist()};
 $('planFormat').onchange=e=>{
  const next=e.target.value;
  if(next===format)return;
  // Returning from an extended exhibition must never truncate its draft.
  if(!fits(items.length,next)){resetForm();return}
  // A brand new program starts with SP's placeholder track. Offer the
  // first gala song here, but preserve an actual song choice or draft.
  const untouched=!items.length&&!nameField.value&&defaultName==='My Program'&&music===defaultTracks[format];
  back();soundPanel.silence();format=next;
  const sample=switchSample(analysis,music,next);
  if(sample)items=copy(sample);
  const track=trackOf(music);
  if(untouched||track&&format!=='EX'&&track.program!==format){
   music=defaultTracks[format];defaultName=untouched?'My Program':music;
  }
  recalculate();
 };
 function openSteps(){
  const open=isSpin(items[index].k)?editSpin:editSequence;
  open(items,index,settings(),draft=>{
   back();items[index]=draft;recalculate({focus:true,keepTime:true});
   $('editor').querySelector('[data-edit-steps]')?.focus({preventScroll:true});
  });
 }
 function remove(at){
  back();items.splice(at,1);
  index=Math.max(0,Math.min(index>at?index-1:index,items.length-1));
  recalculate();
 }
 function selectRow(at,scroll=true){
  if(!items[at])return;
  if(index!==at){
   index=at;
   view.select(at);
   edit();markGraph();persist();
  }
  view.reveal();
  if(scroll)revealEditor();
 }
 list.onclick=ev=>{
  const target=ev.target.closest('[data-row]');if(!target)return;
  const at=Number(target.dataset.row);
  if(ev.target.closest('[data-action]')?.dataset.action==='delete')remove(at);
  else selectRow(at);
 };
 $('totals').onclick=ev=>{
  if(!ev.target.closest('button.warn'))return;
  const rows=analysis.rows;
  const next=rows.find(r=>r.index>index&&r.issue)??rows.find(r=>r.issue);
  if(next)selectRow(next.index);
 };
 $('graph').onclick=ev=>{
  const {left,width}=$('graph').getBoundingClientRect();
  const tick=Math.max(0,Math.min(analysis.end-1e-6,(ev.clientX-left)/width*analysis.end));
  selectRow(analysis.rows.findIndex(row=>row.end>tick));
 };
 $('graph').onkeydown=ev=>{
  const dest={ArrowLeft:index-1,ArrowRight:index+1,ArrowUp:index+1,ArrowDown:index-1,Home:0,End:items.length-1};
  if(Object.hasOwn(dest,ev.key)){ev.preventDefault();selectRow(dest[ev.key],false)}
 };
 insertionDialog({palette:$('library'),dialog:$('insertDialog'),insert,
  selection(){
   if(!fits(items.length+1))return;
   chime?.('tap');
   return {index,anchor:items.length?
    clockTenths(analysis.rows[index].start)+' · '+rowLabel(analysis.rows[index],true):''};
  }
 });
 arrange({list,palette:$('library'),insert,move,
  scrollArea:$('planner'),announce:gap=>{
   if(gap==null)show(notice,noticeCount);
   else{
    $('saved').classList.remove('quiet');
    $('saved').textContent=t('Position {n} · Enter to Drop · Esc to Cancel',{n:gap+1});
   }
  }
 });
 // During a drag, update the readout only. Commit the final value once,
 // so a single undo restores both the duration and any balanced gap.
 const loose=k=>k==='gap'||k==='connect';
 function setAmount(value,field){
  const item=items[index],n=durationValue(item.k,Math.max(minDuration(item.k),value));
  if(!Number.isFinite(value)||item.n===n)return;
  const before=maxFreeze(item.n);
  // Typing "1.8" passes through "1", too short for a held ending.
  // Keep the initial intent throughout this edit and clamp the saved item.
  if(!field?.dataset.editing){
   back();
   if(field){
    field.dataset.editing='1';
    if(item.ending==='beat')field.dataset.freeze=freezeSeconds(item);
   }
  }
  item.n=n;
  if(item.k==='gap'&&item.smooth){
   if(field?.dataset.freeze)Object.assign(item,{ending:'beat',freeze:+field.dataset.freeze});
   items[index]=gapItem(item);
   if(index===items.length-1&&before!==maxFreeze(n)){
    const fields=$('editor').querySelector('.phraseControls');
    if(fields)fields.outerHTML=phraseControls(items[index],null);
   }
  }
  recalculate({keepEditor:true,keepTime:!loose(item.k)});
 }
 function setFreeze(value){
  const item=items[index];
  if(item.ending!=='beat'||index!==items.length-1||!Number.isFinite(value))return;
  const freeze=freezeSeconds({...item,freeze:Math.max(.3,value)});
  if(freeze===item.freeze)return;
  back();item.freeze=freeze;
  recalculate({keepEditor:true});
 }
 function syncValue(){
  const item=items[index];
  if(!item)return;
  const field=$('elementValue'),range=$('holdScale');
  if(field&&!field.disabled)field.value=displayLength(item.k,item.n);
  if(range)range.value=item.n;
  const stop=$('freezeTime');
  if(stop&&item.ending==='beat')stop.value=freezeSeconds(item).toFixed(1);
 }
 $('editor').oninput=({target})=>{
  const item=items[index];
  if(target.id==='holdScale')$('elementValue').value=displayLength(item.k,+target.value);
  else if(target.id==='elementValue'&&target.value&&loose(item.k))setAmount(+target.value,target);
 };
 $('editor').addEventListener('focusout',({target})=>{
  if(target.id==='elementValue'||target.id==='holdScale'||target.id==='freezeTime'){
   delete target.dataset.editing;
   delete target.dataset.freeze;
   syncValue();
  }
 });
 $('editor').onchange=e=>{
  const control=e.target;
  if(control.id==='freezeTime'){
   if(control.value)setFreeze(+control.value);
   syncValue();return;
  }
  if(control.id==='holdScale'||control.id==='elementValue'){
   if(control.value)setAmount(+control.value);
   syncValue();return;
  }
  const k=e.target.dataset.edit;if(!k)return;
  const item=items[index],field=e.target,value=field.value;
  if(k==='autoDuration'&&item.k==='steps'&&!item.steps){
   back();item.n=field.checked?0:defaults.stepSeconds;
  }else if(k==='pattern'){
   if(item.spin||item.k===value||!patternOf(item.k)?.keys.includes(value))return;
   // Only the recipe changes. Clamp the original slot to its new limits.
   back();items[index]=entry(value,item.n);
  }else if(item.k==='gap'){
   if(!item.smooth||!['phrase','gesture','gaze','lead','accent','join','ending'].includes(k))return;
   if(k==='phrase'&&value!=='auto'&&!Object.hasOwn(phrases,value))return;
   back();items[index]=gapItem({...item,[k]:value});
  }else{
   if(!['link','n','path','variant'].includes(k)||k==='link'&&!canEditLink(analysis.rows,index))return;
   back();item[k]=field.type==='checkbox'?field.checked:k==='n'?+value:value;
  }
  recalculate({keepTime:!loose(item.k)});
  // A redraw recreates the group. Restore focus to its new selection so
  // the next arrow key moves one value from there, not from the first radio.
  const selected=field.type==='radio'?':checked':'';
  $('editor').querySelector('[data-edit="'+k+'"]'+selected)?.focus({preventScroll:true});
 };
 // Preserve the originating control and the phone's document position.
 // A regular visit from Home still opens at the program title.
 let previewOrigin;
 function preview(at){
  previewOrigin={top:$('planner').scrollTop,cue:at!=null,restoreAudio:soundPanel.suspend()};
  hideTip();start(analysis,getName(),resolveMusic(music),at);
 }
 function resume(pausedRow){
  // Playing or at the end: go back to the invoking action. A paused
  // review instead selects the exact element highlighted in the viewer.
  const review=Number.isInteger(pausedRow)&&!!items[pausedRow];
  if(review&&index!==pausedRow){index=pausedRow;persist()}
  display();
  if(!previewOrigin)return;
  const {top,cue,restoreAudio}=previewOrigin;previewOrigin=null;
  restoreAudio?.();
  $('planner').scrollTop=top;
  if(review)revealEditor();
  const source=cue||review?$('editor').querySelector('[data-op="cue"]'):$('playPlan');
  source?.focus({preventScroll:true});
 }
 $('editor').onclick=ev=>{
  if(ev.target.closest('[data-edit-steps]'))return openSteps();
  const button=ev.target.closest('button')||ev.target;
  const {op,nudge}=button.dataset;if(!op&&!nudge)return;
  if(op==='cue'){
   if(analysis.invalidSpin||analysis.rows[index].start>=analysis.end)return;
   preview(analysis.rows[index].start);return;
  }
  if(op==='fit'){
   const n=fitClosingGap(analysis);
   if(n==null||index!==items.length-1)return;
   back();items[index]=gapItem({...items[index],n});recalculate({focus:true});return;
  }
  if(!nudge)return;
  const item=items[index];
  if(button.getAttribute?.('aria-controls')==='freezeTime')setFreeze(freezeSeconds(item)+Number(nudge)/10);
  else setAmount(item.n+Number(nudge)*increment(item.k));
  syncValue();
 };
 bindYmlImport($('importPlan'),$('planFile'),{
  format:()=>format,notice:show,importMatch,guard,
  accept(data,warning){
   back();restore(data);
   if(!notice)show(warning||'Program imported.');
  }
 });
 $('exportPlan').onclick=()=>{
  try{downloadYml(state(),getName());show()}
  catch{show('Unable to export this file.')}
 };
 $('empty').onclick=()=>{back();restore({items:[],format,music})};
 $('playPlan').onclick=()=>preview();
 // Restoring the editor after preview or changing the UI language only
 // redraws the presentation. Content edits always go through recalculate().
 function refresh(){
  hideTip();palette();show(notice,noticeCount);
  if(analysis)renderAnalysis(true);else recalculate({focus:true});
 }
 function display(){music=programMusic(format,music);open('planner');refresh()}
 function load(items,format,name,music=''){
  const data=readSnapshot({items,format,name,music});
  if(!data)return false;
  back();restore(data,true);return true;
 }
 function openProgram(data){
  documentVersion++;checkpoint.clear();show();previewOrigin=null;delete nameField.dataset.editing;
  restore(data,true);
 }
 return {open:display,resume,refresh,load,openProgram,show,
  document:()=>({analysis,name:getName(),music:resolveMusic(music),data:state()})};
}
