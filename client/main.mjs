import {flightDisplay} from './badge-arm.mjs';
import {backdropClicks,icon} from './ui.mjs';
import {SkaterPresets} from './appearance.mjs';
import {wardrobe} from './wardrobe.mjs';
import {controlLegend} from './control-legend.mjs';
import {createPadInput,touchPad,phoneHelp,padGuide} from './touch-pad.mjs';
import {createMusicCue} from './music-cue.mjs';
import {defaultTracks,timing} from './generated/session.mjs';
import {markChoice} from './choices.mjs';
import {badgeDesk} from './badges.mjs';
import {shortcutNames as shortcuts,canonicalKeys,createKeyEditor,bindingRows} from './keymap.mjs';
import {orbit,transport,orderPanel} from './viewer.mjs';
import {utilityPanels} from './sound-panel.mjs';
import {toys,bench,announcedScore,presentPlushes} from './ceremony.mjs';
import {plushAlbum} from './plush-album.mjs';
import {judgedIcon} from './families.mjs';
import {createScoreSheet,scoreText} from './result.mjs';
import {lobby} from './lobby.mjs';
import {createTrainer} from './training.mjs';
import {coachRecord,recordGame,recordComponents,stream,stamp} from './replay.mjs';
import {evaluatePCS} from './pcs.mjs';
import {recordsPanel,matchSnapshot,playbackTitle} from './records.mjs';
import {matchPrograms} from './match-program.mjs';
import {matchGuide} from './match-guide.mjs';
import {seasonDesk} from './season-view.mjs';
import {mountVictory} from './season-victory.mjs';
import {musicLimit,trackOf} from './catalog.mjs';
import {createAnalysisPanel,keyActive} from './analysis-panel.mjs';
import {Game,keys,dirs} from './game.mjs';
import {Stage,defaultAngle} from './stage.mjs';
import {Soundtrack} from './sound.mjs';
import {musicUI,credits} from './music-ui.mjs';
import {film,cancelFilm} from './film.mjs';
import {createGuidePanel} from './guide-panel.mjs';
import {moveToken} from './inputs.mjs';
import {FrameClock,STEP,TICKS} from './time.mjs';
import {initialLanguage,language,t,setLocale,bindStatic,suffix,locales} from './i18n.mjs';
import {bindPage,routeLanguage} from './site.mjs';
import {planner,rowLabel,elementIcon} from './builder.mjs';

const $=id=>document.getElementById(id),all=s=>[...document.querySelectorAll(s)];
const set=(id,html)=>{const el=$(id);if(el._old!==html)el.innerHTML=el._old=html};
const saved=(k,d)=>{try{return JSON.parse(localStorage.getItem('if.'+k))??d}catch{return d}};
const save=(k,v)=>{try{localStorage.setItem('if.'+k,JSON.stringify(v));return true}catch{return false}};
// Never compare combined totals with personal bests from the TES-only rules.
const bestKey=format=>'best.pcs.'+format;
const clock60=new FrameClock();
window.addEventListener('pointerdown',()=>document.documentElement.classList.remove('tabNav'),true);
window.addEventListener('keydown',e=>{if(e.key==='Tab')document.documentElement.classList.add('tabNav')},true);
const initialRoute=routeLanguage(location.href,locales);
const updatePage=bindPage(document,languageChange,initialRoute);
const updateText=bindStatic(document.documentElement,languageChange);
function renderLocale(manual=false){
 updateText();
 updatePage(language,t('Perfect Edge'),locales[language].search,manual);
}
setLocale(initialRoute||initialLanguage(saved('language',null)));renderLocale();
const skaters=new SkaterPresets(saved('appearance',null));
const rink=$('rink'),stage=new Stage(rink.querySelector('canvas'),{look:skaters.look});
stage.mount(rink);
const sound=new Soundtrack(),soundPanel=musicUI(sound,{save,saved});
soundPanel.onPreview=()=>refreshMusic();
const selections={...defaultTracks};
const {menuMusic,badgeChime,editorChime}=lobby(sound);
const setSong=soundPanel.attach('matchAudio',id=>{selections[format]=id;matchLength()});
function matchLength(track=selections.FS){
 const special=musicLimit(track,'FS');
 const card=document.querySelector('[data-format="FS"] em');
 card.hidden=!!special;
}
let editing=false,benchAge=null,victory=null;
const returnDialogs=[];
// Taking a draft to preview (or back) can cross the home state inside a
// single event. Only the final screen decides whether the menu track plays.
let refreshQueued=false,booting=true;
function refreshMusic(){
 if(refreshQueued)return;
 refreshQueued=true;
 queueMicrotask(()=>{
  refreshQueued=false;
  menuMusic(booting?'':mode(),soundPanel.previewing);
 });
}
const musicCue=createMusicCue({
 load:id=>sound.get(id),
 resetClock(){clock60.budget=0;last=performance.now();dirty=true},
 failed:()=>g.notify('Unable to load this audio file.'),
 display(value,error=false){
  const label=$('loadingSong');
  label.classList.toggle('notice',error);
  label.hidden=!value&&!error;
  label.textContent=error?t('Unable to load this audio file.'):value;
  if(+value&&!reduceMotion.matches)label.animate([
   {opacity:.3,transform:'translate(-50%,-45%) scale(.91)'},
   {opacity:1,transform:'translate(-50%,-50%)'}
  ],{duration:130});
 }
});
function prepareSound(id,fromHere=false){
 sound.stop();soundPanel.silence();refreshMusic();
 if(mode()==='home'||(!plan&&g.ended))return musicCue.cancel();
 sound.unlock();
 return musicCue.start(id,{count:mode()==='match'||(origin==='coach'&&!fromHere),background:mode()==='badge'});
}
let g=new Game(),rate=1,paused=false,modal=null,last=performance.now(),dirty=true,previous=null,plan=null,prevRate=1;
let wasPaused=false,session=null,record=null,origin='',format='SP',latest=null,persisted=false;
stage.galaLights=saved('galaLights',true)!==false;
const camera=orbit(stage,scene,defaultAngle,showPauseMenu,on=>save('galaLights',on));
let scrubbing=false;
const deck=transport({scrub:on=>{scrubbing=on;last=performance.now();return !!plan&&!paused},seek,toggle:()=>togglePause(),jump:step});
let home=true;
let seasonRun=null,seasonResult=null,seasonReveal=false;
const mode=()=>plan?'plan':home?'home':badges.active&&!badges.competition?'badge':g.mode;
const utilities=utilityPanels({mode,open,camera});
const plushes=plushAlbum({$,saved,save,open});
const season=seasonDesk({$,saved,save,open,look:()=>skaters.look,
 silence:()=>soundPanel.silence(),back:returnSeason,
 onSelection:item=>{library.cancelChoice();programs.show(format,item)},
 onReplays:()=>library.replays(),
 launch(attempt){close();reset('match',attempt)}
});
stage.decoration=(view,game,layer)=>toys(view,game,layer,plushes.drawGift);
const reduceMotion=matchMedia('(prefers-reduced-motion: reduce)');
const dressing=wardrobe({stage,skaters,screen:$('wardrobe'),trigger:$('customize'),save,redraw,invalidate:scene,reduceMotion});
$('customize').onclick=()=>{
 if(mode()!=='home'||modal||stage.preview||editing)return;
 utilities.close();dressing.show();
};
// The simulation and replay stream receive canonical controls. A physical
// keyboard layout is local to this browser and is never baked into a replay.
const trainer=createTrainer({saved,save,open,close,resetInputs,refresh:()=>refreshMode(),game:()=>g,controls:()=>legend});
function trainingProgress(){
 if(mode()==='practice'&&!previous)trainer.update(g);
}
let legend=controlLegend(saved('keyboard',null)),bind=[],phoneControls=false;
const shortcut=role=>phoneControls?'':legend.shortcut(role);
function updatePauseTitle(){
 $('freeze').title=$('timelinePlay').title=t(paused?'Resume':'Pause Playback')+shortcut('Pause');
}
function updateShortcuts(){
 $('shortcuts').innerHTML=legend.shortcuts(!!plan);
 updatePauseTitle();
 for(const [id,role] of Object.entries({manual:'Help',prevTick:'Previous',nextTick:'Next'}))
  $(id).title=t(shortcuts[role])+shortcut(role);
 document.querySelector('.guideOpen').title=t('Element Guide')+shortcut('Elements');
}
function updateKeys(){
 $('keys').innerHTML=legend.actions()+icon('keyboard');
 $('directions').innerHTML=legend.directions();
 $('bindings').innerHTML=bindingRows(legend.binding);
 updateShortcuts();
 bind=all('#keys kbd');
}
const keyEditor=createKeyEditor({dialog:$('keyView'),read:()=>legend.bindings,
 open:()=>open('keyView'),close:dismiss,commit:map=>{
  resetInputs();
  if(badges.active)badges.release();else if(!previous)g.clearKeys();
  legend=controlLegend(map);const ok=save('keyboard',legend.bindings);
  updateKeys();if(badges.active)badges.render();scene();pause(paused);
  if(!ok)g.notify('This replay is only available during this session.');
  return ok;
 }});
const badges=badgeDesk({saved,save,home:goHome,chime:badgeChime,
 openDialog:open,closeDialog:close,canvas:rink,binding:role=>legend.binding(role),
 scene(run,music,loop){
  g=run.game;clock60.budget=0;dirty=true;
  if(loop)return;
  home=false;previous=plan=session=record=null;origin='';stopCeremony();
  isBest=false;matchResult=latest=persisted=null;
  changeRate(run.rate);refreshMode();pause(false);prepareSound(music);
 }
});
const showFlight=flightDisplay($('flight'));
$('padPause').onclick=showPauseMenu;
// A laptop with a touch screen can still have a mouse as its primary
// pointer. Choose at the menu, never in the middle of a performance.
const fine=matchMedia('(pointer: fine)').matches;
let usePad;
function syncHelp(){
 const phone=usePad&&phoneHelp(window);
 if(phone===phoneControls)return;
 phoneControls=phone;
 document.body.classList.toggle('phoneControls',phone);
 updateShortcuts();
 if(phone&&!$('padGuide').childElementCount){
  $('padGuide').innerHTML=padGuide(all('#touchPad [data-role]').map(b=>b.dataset.role));
 }
}
function selectControls(touch){
 usePad=touch;
 document.body.classList.toggle('touchDevice',usePad);
 syncHelp();
 stage.touchControls=usePad;
}
selectControls(!fine&&(navigator.maxTouchPoints>0||matchMedia('(any-pointer: coarse)').matches));
window.addEventListener('resize',syncHelp);
if(fine&&navigator.maxTouchPoints>0)window.addEventListener('pointerdown',e=>{
 if(home||badges.onShelf)selectControls(e.pointerType==='touch'||e.pointerType==='pen');
},true);
const pad=touchPad($('touchPad'),(id,code,time)=>{
 if(!padVisible||modal||paused||editing||musicCue.pending||document.hidden||g.outro||g.ended)return;
 if(time!=null)tick(time>1e12?performance.now():time);
 if(!padVisible||modal||g.outro||g.ended)return;
 inputs.set(id,code,time);
});
matchMedia('(orientation: landscape)').addEventListener('change',()=>pad.release());
const inputs=createPadInput((code,down)=>{
 if(usePad)pad.mark(code,down);
 if(badges.active)badges.input(code,down);
 else if(!previous)g.input(code,down);
 trainingProgress();dirty=true;
});
let padVisible=false,inputGame=null;
function resetInputs(){
 inputs.reset();
 if(usePad)pad.reset();
}
// On short screens the badge title, next input and progress must all fit
// above the action keys. Move the existing guide button into the free header.
const shortRink=matchMedia('(orientation: landscape) and (max-height: 460px)');
const guideButton=document.querySelector('.guideOpen'),guideSlot=guideButton.parentElement;
function placeGuide(){
 if(shortRink.matches&&padVisible&&document.body.dataset.badge==='trial'){
  $('backView').after(guideButton);
 }else if(guideButton.parentElement!==guideSlot)guideSlot.append(guideButton);
}
shortRink.addEventListener('change',placeGuide);
function syncPad(){
 if(g!==inputGame){inputGame=g;resetInputs()}
 if(!usePad)return;
 const show=!home&&!previous&&!plan&&!badges.onShelf&&(!paused||badges.active)&&!editing&&
  (badges.closing||!g.outro&&!g.ended);
 // Preserve the guided rink and pad geometry while paused.
 $('touchPad').inert=paused;
 if(show===padVisible)return;
 padVisible=show;
 if(!show)pad.release();
 $('touchPad').hidden=!show;
 document.body.classList.toggle('touchPlay',show);
 placeGuide();
}
$('footAlias').innerHTML=moveToken('AK')+'<span>=</span>'+moveToken('LK')+'<span>+</span>'+moveToken('RK');
$('keys').onclick=$('keySettings').onclick=()=>keyEditor.show();
updateKeys();
function scene(){dirty=true}
// The test card, shelf and full rink reuse the same canvas. ResizeObserver
// runs after animation callbacks, before paint. Fit the new projection
// and draw it here so the previous bitmap never spans the new viewport.
new ResizeObserver(()=>{
 if(!stage.resize())return;
 if(editing||benchAge!=null)dirty=true;
 else stage.draw(g);
}).observe(stage.canvas);
// Keep the same headroom when a short score ends before the run, or the
// HUD fades for the closing pose. Only a new layout needs a measurement.
const rinkHud=$('rinkHud');
function fitMatchHud(){
 if(mode()!=='match'||g.outro||g.ended||guide.active&&$('matchScore').hidden)return;
 const across=guide.active||$('meters').offsetWidth>rinkHud.offsetWidth/2;
 const inset=across?rinkHud.offsetHeight:0;
 if(inset!==stage.hudInset){stage.hudInset=inset;dirty=true}
}
new ResizeObserver(fitMatchHud).observe(rinkHud);
function changeRate(n){rate=n;$('rates').value=String(n)}
$('rates').onchange=e=>{tick(performance.now());changeRate(+e.target.value);e.target.blur()};
function pause(next){
 if(next)pad.release();
 if(!next)order.reset();
 paused=next;last=performance.now();dirty=true;
 syncPad();
 $('resume').setAttribute('aria-label',t('Resume'));
 $('paused').hidden=!paused||!!plan||mode()==='match';$('freeze').innerHTML=icon(paused?'play':'pause');
 $('freeze').setAttribute('aria-label',t(paused?'Resume':'Pause Playback'));
 updatePauseTitle();
}
function editor(on){
 editing=on;
 $('planner').hidden=!on;
 document.body.classList.toggle('editing',on);
 for(const el of all('body>header,body>main,#home,body>footer,#transport'))el.inert=on;
 if(on)$('planner').scrollTop=0;
 last=performance.now();dirty=true;
}
function open(id){
 pad.release();
 utilities.close();
 if(id==='planner'){
  close();sound.stop();soundPanel.silence();editor(true);refreshMusic();return;
 }
 if(modal===$(id))return;
 sound.stop();
 // Confirming an editor exit may be cancelled. Keep the current excerpt
 // (including an explicit pause) until the editor actually closes.
 if(!editing)soundPanel.silence();
 // Keep a parent dialog in the native top layer, including focus and scroll.
 // Only the topmost dialog can receive input.
 if(modal){
  if(['helpView','book','keyView','soundView','confirmEnd','matchOrderView'].includes(id)){
   returnDialogs.push(modal);
  }else close();
 }
 modal=$(id);
 const nested=returnDialogs.length>0;
 dialogNavigation(modal,nested);
 modal.showModal();last=performance.now();
 document.body.dataset.dialog=id;refreshMusic();
}
function dialogNavigation(dialog,nested){
 dialog.classList.toggle('nested',nested);
 const first=dialog.querySelector('h2 button.close');
 if(first&&!first.hidden){
  first.autofocus=true;
  first.innerHTML=icon(nested?'back':'x');
  first.title=t(nested?'Back':'Close');
  first.setAttribute('aria-label',first.title);
 }
}
function popDialog(){
 const top=modal;
 if(top.id==='plushView')plushes.dismiss();
 if(top.id==='badgeLesson')badges.restoreRink();
 if(top.id==='videoView')cancelFilm();
 modal=returnDialogs.pop()??null;
 top.close();
 if(modal){
  dialogNavigation(top,false);
  document.body.dataset.dialog=modal.id;
 }else delete document.body.dataset.dialog;
 last=performance.now();dirty=true;
}
function close(){
 if(editing){editor(false);soundPanel.silence();refreshMusic()}
 if(!modal)return;
 soundPanel.silence();
 while(modal)popDialog();
 refreshMusic();
}
function dismiss(){
 const from=modal?.id;
 if(from==='badgeComplete'&&badges.showAward())return;
 if(returnDialogs.length||from==='confirmProgram'){popDialog();return}
 close();
 if(from==='badgeComplete'){badges.back();return}
 if(mode()==='match'&&from!=='gameMenu'&&!g.ended)showPauseMenu();
}
for(const dialog of all('dialog')){
 if(dialog.id==='insertDialog'||dialog.id==='presetDialog')continue;
 const backdrop=backdropClicks(dialog);
 function back(){
  if((dialog.id==='archiveView'||dialog.id==='matchView')&&library.cancelChoice())return;
  dismiss();
 }
 // Cancelling a file picker also bubbles a cancel event through its dialog.
 dialog.addEventListener('cancel',e=>{
  if(e.target!==dialog||dialog!==modal)return;
  e.preventDefault();back();
 });
 dialog.addEventListener('close',()=>{if(dialog===modal&&!dialog.open)popDialog()});
 dialog.addEventListener('click',e=>{
  if(dialog!==modal)return;
  if(backdrop(e))back();
  else if(e.target.closest('.close'))dismiss();
 });
}
// A match pin can have a label from an imported recording.
const replayLabel=(row,compact)=>(rowLabel(row,compact)+(row.arm?' · '+t(row.arm):'')).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
function replayList(){
 return plan.rows.map((r,i)=>{
  const duration=(r.end??r.at)-r.start;
  const time=duration>0?Math.max(.1,duration/TICKS).toFixed(1)+suffix('s'):'';
  const prev=plan.rows[i-1],next=plan.rows[i+1];
  const mark=r.kind?judgedIcon(r,prev,next):elementIcon(r.item,prev?.item,next?.item);
  const points=r.score==null||(!r.kind&&!r.score)?'':(r.score>0?'+':'')+r.score.toFixed(2);
  return '<button data-seek="'+i+'"><small>'+stamp(r.start).slice(0,-3)+'</small><span class="elementName">'+mark+'<span>'+replayLabel(r,true)+
   (time?' <small>'+time+'</small>':'')+'</span></span><strong class="'+(r.issue?'warn':'')+'">'+points+'</strong></button>';
 }).join('')||'<p>'+t('No elements judged yet.')+'</p>';
}
function refreshMode(){
 analysisPanel.reset();
 utilities.close();
 const current=mode();
 const title=current==='home';
 const coach=!!plan&&origin==='coach',practice=current==='practice';
 $('pageName').textContent=practice?t('Practice'):current==='badge'?t('Tests'):'';
 const challenge=current==='badge'&&!badges.onShelf;
 const gala=plan?.format==='EX';
 const layout=challenge?'practice':current;
 if(stage.layout!==layout||stage.plan!==plan){
  stage.layout=layout;camera.start(current,plan);
  if(title)stage.yaw=122;
 }

 document.body.classList.toggle('directing',coach);
 document.body.classList.toggle('exhibition',gala);
 document.body.classList.toggle('details',!!plan);

 updateShortcuts();
 $('camera').hidden=badges.active;
 $('exportFilm').hidden=!plan;
 $('manual').hidden=!!plan;
 $('freeze').disabled=false;
 $('freeze').hidden=current==='match'||current==='badge'&&badges.onShelf;
 const backToList=challenge||!!plan&&origin!=='result';
 $('backView').hidden=!backToList;
 $('goHome').hidden=backToList;
 if(backToList){
  const text=t(challenge?'Task List':coach?'Edit Program':'Replay');
  $('backView').querySelector('span').textContent=text;
  $('backView').setAttribute('aria-label',text);
  $('backView').title=text;
 }
 document.body.dataset.mode=layout;
 document.body.classList.toggle('playback',!!plan);
 $('meters').hidden=!(plan||practice||challenge||current==='match');
 $('board').hidden=!plan||gala;
 if(practice){
  const demo=$('demo'),playing=!!previous;
  demo.setAttribute('aria-pressed',String(playing));
  demo.title=t(playing?'End Demo':'Demo');
  demo.setAttribute('aria-label',demo.title);
  demo.querySelector('use').setAttribute('href',playing?'#stop':'#play');
 }
 $('listName').textContent=plan?t('Element Order'):challenge?t('Tests'):trainer.title();
 $('keys').hidden=!!plan;
 order.reset();
 $('moves').innerHTML=plan?replayList():'';
 $('moves').hidden=!plan;
 $('drill').hidden=!(practice||challenge);
 $('mobileList').hidden=!plan;
 $('replayTitle').hidden=!plan;
 if(plan){
  if(!gala)set('board',scoreText(plan.format,evaluatePCS(plan).total));
  $('replayTitle').title=$('replayTitle').textContent=playbackTitle(record);
 }
 deck.configure(!!plan);
 syncPad();
 if(current==='match')fitMatchHud();
 dirty=true;
}
function reset(which='practice',attempt=null){
 if(!attempt)season.cancel();
 seasonRun=attempt;seasonResult=null;seasonReveal=false;
 if(badges.active)badges.close();
 home=which==='home';stopCeremony();
 clock60.budget=0;previous=null;plan=null;record=null;origin='';
 session=which==='match'?recordGame(attempt?.format??format):null;
 const source=session?programs.selection(attempt,format):null;
 if(session){
  session.music=attempt?.music??source?.music??selections[format];
  session.game.setMusicLimit(musicLimit(session.music,session.game.format));
 }
 guide.start(source);
 g=session?.game??new Game();
 if(home){
  // The title skater glides independently of training and competition.
  Object.assign(g,{title:true,fixed:true,speed:34,foot:'L',pose:'camel',poseFrom:'camel',poseAt:-100,started:true});
  changeRate(1);
 }else if(which==='practice'){g.startPractice();trainer.reset(g)}
 else {changeRate(1);isBest=false;matchResult=latest=null}
 refreshMode();pause(false);prepareSound(attempt?.music??session?.music);
 redraw();
}
function redraw(){
 if(editing)return;
 stage.resize();stage.draw(g);
 if(mode()!=='home')hud();
 dirty=false;
}
function preview(next,data=null){
 if(previous)return;
 wasPaused=paused;previous=g;
 previous.clearKeys();
 prevRate=rate;plan=data;g=next;clock60.budget=0;refreshMode();pause(false);
}
function restore(){
 if(!previous)return;
 g=previous;previous=null;plan=null;record=null;origin='';
 clock60.budget=0;changeRate(prevRate);refreshMode();pause(wasPaused);prepareSound(session?.music);
}
function leave(){
 const dest=origin;
 if(dest==='result')return seasonRun?returnSeason():reset('home');
 const review=dest==='coach'&&paused&&g.now<plan.end-1e-5?g.current:undefined;
 restore();
 if(dest==='coach'){build.resume(review);return}
 redraw();
 if(dest==='archive')showMatch('replay');
}
function runRecord(rec,from='archive',prepared=null,at){
 const source=prepared||stream(rec);
 // Only a new draft picks a replacement song. Playback and video must
 // honour a silent import, including a personal file missing on this device.
 rec={...rec,music:soundPanel.resolve(rec.format,rec.music,'')};
 if(source.format==='EX')source.accents=trackOf(rec.music)?.cues;
 stopCeremony();
 close();restore();
 if(session&&from!=='result')reset('home');
 origin=from;record=rec;
 preview(source.play(at),source);prepareSound(rec.music,at!=null);
 redraw();
}
const library=recordsPanel({open,edit:editProgram,play:r=>switchAway(()=>runRecord(r))});
const build=planner({open,close,save,saved,soundPanel,chime:editorChime,importMatch:library.importMatch,
 workspaceDraft:library.drafts,
 start:(a,n,m,at)=>switchAway(()=>{
  const rec=coachRecord(a,n);rec.music=m;
  runRecord(rec,'coach',a,at);
 })
});
function editProgram(source,draft){
 const data=library.drafts.begin(source,draft);
 if(data)build.openProgram(data);
}
function saveProgram(){
 const {analysis,name,music,data}=build.document();
 const {rec,ok}=library.savePlan(analysis,name,music,library.drafts.id);
 library.drafts.saved(rec,data,ok);
 if(rec.format!=='EX'){format=rec.format;programs.prefer(rec)}
 $('saveProgram').disabled=true;
 build.show(ok?'Saved':'This replay is only available during this session.');
}
function programList(){
 close();reset('home');library.open();
}
$('backView').onclick=()=>badges.active?badges.back():leave();
$('newProgram').onclick=()=>editProgram();
$('saveProgram').onclick=saveProgram;
$('exitPlanner').onclick=()=>{
 if(!library.drafts.dirty)return programList();
 $('commitProgram').disabled=$('saveProgram').disabled;
 open('confirmProgram');
};
$('discardProgram').onclick=()=>{library.drafts.discard();programList()};
$('commitProgram').onclick=()=>{saveProgram();programList()};
$('creditsOpen').onclick=()=>{
 credits();
 open('creditsView');
 $('creditScroll').scrollTop=0;
};
$('exportFilm').onclick=()=>{
 if(!plan||$('exportFilm').hidden||$('exportFilm').disabled)return;
 open('videoView');film(plan,record,stage,sound);
};
// A shared collapsible list for narrow screens.
const order=orderPanel($('mobileList'),$('moves'),{
 playing:()=>!paused,pause,seek:index=>seek(plan.rows[index].start)
});
function seek(ticks,keepPlaying=!!plan&&!paused){
 sound.stop();
 if(!plan)return;
 musicCue.seek();
 const to=Math.max(0,Math.min(plan.end,Math.round(ticks)));
 if(to<g.now)g=plan.play(to);else g.advance(to-g.now);
 clock60.budget=0;pause(!keepPlaying||to>=plan.end);
}
function step(d){
 if(plan)seek(g.now+d*STEP,false);
}
function togglePause(){
 if(badges.active&&!badges.canPause)return;
 if(mode()==='match'&&!g.ended){showPauseMenu();return}
 if(plan&&g.now>=plan.end-1e-5){g=plan.play();pause(false);return}
 if(g.ended)return;
 pause(!paused);
}
$('demo').onclick=()=>{
 if(previous)return leave();
 if(g.air)return;
 const d=trainer.example(g);
 if(!d){g.notify('Check your speed and stamina or aim for fewer rotations.');return}
 preview(d)
};
for(const b of $('goals').children)b.onclick=()=>{if(previous)leave();g.goal=+b.dataset.goal;trainer.goals(g.goal);dirty=true};
$('freeze').onclick=$('resume').onclick=togglePause;
$('manual').onclick=$('liveHelp').onclick=()=>{open('helpView');$('controlsPane').scrollTop=0};
$('liveGuide').onclick=openGuide;
const guide=matchGuide($('matchScore'));
const programs=matchPrograms({$,records:library.programs,
 available:id=>soundPanel.ready()&&!!soundPanel.resolve(format,id,''),
 change(chapter,data){
  soundPanel.silence();
  $('matchAudio').hidden=!!chapter;
  if(chapter)return;
  const track=data?.music??selections[format];
  setSong(format,track);
  $('matchAudio').querySelector('select').disabled=!!data;
  matchLength(format==='FS'?track:selections.FS);
 }
});
function selectFormat(id,update=true){
 format=id;
 if(update)programs.show(format,null);
 for(const b of all('[data-format]')){
  const f=b.dataset.format,selected=f===format;
  markChoice(b,selected);
  b.querySelector('small').textContent=t('Personal Best')+'  '+Number(saved(bestKey(f),0)).toFixed(2);
 }
}
for(const b of all('[data-format]'))b.onclick=()=>selectFormat(b.dataset.format);
function showMatch(inSeason=false,chapter){
 programs.refresh();selectFormat(format,false);
 season.show(inSeason,chapter);open('matchView');
}
function returnSeason(chapter){
 close();reset('home');showMatch(true,chapter);
}
let afterEnd=null;
function switchAway(run){
 if(!session||session.game.ended||!session.game.now){close();run();return}
 afterEnd=run;open('confirmEnd')
}
function endAndGo(saveReplay){
 const run=afterEnd;afterEnd=null;
 if(saveReplay&&session?.game.now)library.save(matchSnapshot(session,seasonRun?.no));
 close();run();
}
$('confirmContinue').onclick=()=>endAndGo(false);
$('confirmSave').onclick=()=>endAndGo(true);
$('mode').onclick=e=>{
 const m=e.target.closest('button')?.dataset.mode;if(!m)return;
 if(m==='practice'){close();reset()}
 if(m==='match')showMatch();
 if(m==='badge'){close();badges.open()}
 if(m==='plan')library.open();
};
$('start').onclick=()=>switchAway(()=>{close();reset('match')});
function goHome(){
 if(seasonRun)return returnSeason();
 switchAway(()=>{close();reset('home')});
}
$('goHome').onclick=goHome;
function showPauseMenu(){
 if(modal||mode()!=='match'||g.ended||g.outro)return;
 tick(performance.now());if(g.ended||g.outro)return;
 $('liveOrder').hidden=!guide.active;
 open('gameMenu');$('continueMatch').focus();
}
$('liveOrder').onclick=()=>{
 if(!guide.active)return;
 open('matchOrderView');guide.renderList($('matchOrder'),g.now);
};
$('continueMatch').onclick=()=>{close();pause(false)};
$('endMatch').onclick=()=>{
 if(mode()!=='match'||g.outro)return;
 if(badges.competition){close();badges.back();return}
 if(seasonRun)return returnSeason();
 if(!session)return;
 close();musicCue.cancel();sound.stop();
 session.stopEarly();pause(false);$('freeze').hidden=true;
};
let isBest=false,matchResult=null;
const presentSheet=createScoreSheet({$,set,open,home:goHome,watch:()=>runRecord(latest,'result')});
function showScoreSheet(){
 presentSheet(g,{plan,result:mode()==='match'?matchResult:null,match:!!session&&g.ended&&!plan,
  best:isBest,saved:persisted});
}
$('sheetButton').onclick=showScoreSheet;
function stopCeremony(){
 benchAge=null;
 if(victory){
  victory.dispose();victory=null;
  $('victory').replaceChildren();
  $('victory').hidden=true;
  $('bench').hidden=false;
  $('kiss').classList.remove('champion');
 }
 plushes.reset();
 stage.mount(rink);
 $('seasonResult').hidden=$('skipBow').hidden=$('kiss').hidden=true;
 $('freeActions').hidden=$('freeVerdict').hidden=true;
 document.body.classList.remove('ceremony');
}
function showBench(){
 $('skipBow').hidden=true;
 $('kiss').hidden=false;
 $('seasonResult').hidden=!seasonResult;
 seasonReveal=!!seasonResult;
 const champion=season.champion(seasonResult);
 if(champion){
  $('kiss').classList.add('champion');
  $('victory').hidden=false;
  $('bench').hidden=$('matchPlush').hidden=true;
  victory=mountVictory($('victory'),season.ranked(seasonResult),()=>badgeChime('award'));
 }else{
  // Keep the skater on its original transparent drawing surface.
  $('bench').after(stage.layer);
  stage.layer.hidden=false;
  bench($('bench'),0,reduceMotion.matches,stage,g);
 }
 const reveal=$('tally');
 const total=matchResult?.total??g.score;
 $('reveal').dataset.final=total.toFixed(2);
 reveal.textContent=announcedScore(total,0,reduceMotion.matches);
 $('personalBest').hidden=!isBest||!reduceMotion.matches;
 $('segment').textContent=badges.competition?badges.name:g.format;
 $('freeActions').hidden=!badges.competition;
 if(badges.competition&&(reduceMotion.matches||!total))badges.revealResult();
 benchAge=0;last=performance.now();
 $(seasonResult?'seasonResult':'showReport').focus({preventScroll:true});
}
$('skipBow').onclick=showBench;
function showSeasonResult(){
 if(!seasonResult)return;
 seasonReveal=false;
 $('tally').textContent=$('reveal').dataset.final;
 season.results(seasonResult);
}
$('seasonResult').onclick=showSeasonResult;
$('showReport').onclick=()=>{
 seasonReveal=false;
 // An early look at the sheet completes the score reveal on the bench.
 $('tally').textContent=$('reveal').dataset.final;
 if(badges.competition)badges.revealResult();
 else $('personalBest').hidden=!isBest;
 showScoreSheet();
};
$('freeList').onclick=badges.back;
$('freeRetry').onclick=badges.retry;
function saveMatchResult(){
 const gifts=plushes.finish(session,g);
 if(gifts)presentPlushes(g,gifts.items.map(item=>item.art));
 latest=matchSnapshot(session,seasonRun?.no);
 persisted=library.save(latest);
 matchResult=recordComponents(latest);
 if(seasonRun){
  if(g.stoppedAt==null)seasonResult=season.finish(seasonRun,matchResult.total);
  return;
 }
 const k=bestKey(latest.format);
 if(g.stoppedAt==null&&matchResult.total>saved(k,0)){isBest=true;save(k,matchResult.total)}
}
function openGuide(){open('book');renderGuide()}
const renderGuide=createGuidePanel({
 tabs:$('cats'),entries:$('entries'),search:$('find'),
 controls:()=>legend,
 practice:()=>mode()==='practice',
 select(index){
  close();
  if(previous){changeRate(prevRate);reset('practice')}
  trainer.select(index);
 }
});
document.querySelector('.guideOpen').onclick=openGuide;

function languageChange(id){
 setLocale(id);save('language',language);renderLocale(true);soundPanel.refresh();
 plushes.refresh();
 updateKeys();scene();refreshMode();pause(paused);
 if(modal)dialogNavigation(modal,returnDialogs.length>0);
 if(modal?.id==='book')renderGuide();
 if(modal?.id==='creditsView')credits();
 if(modal?.id==='scoreView')showScoreSheet();
 if(modal?.id==='matchView'){
  if(!$('replayList').hidden)library.render();
  else {selectFormat(format,false);season.show(!$('seasonBody').hidden)}
 }
 if(modal?.id==='archiveView')library.render();
 if(editing)build.refresh();
 if(badges.active)badges.render();
 if(mode()!=='home')hud();
}
const analysisPanel=createAnalysisPanel({$,set,seek,trainer,replayLabel,invalidate:scene});
function hud(){
 if(mode()==='match'){
  analysisPanel.match(g);
  guide.paint(g.now,g.outro||g.ended);
  return;
 }
 if(badges.active){
  const freeze=$('freeze');
  if(freeze.disabled!==!badges.canPause)freeze.disabled=!badges.canPause;
  badges.update();if(badges.onShelf)return;
 }
 if(plan)deck.update(g.now,plan.end,plan.rows,paused);
 else for(const k of bind)k.classList.toggle('active',keyActive(g.held,k.dataset.code));
 analysisPanel.paint(g,plan,!!previous&&!plan,badges.active?badges.instruction():null);
}
function tick(t){
 if(musicCue.pending&&!modal&&!paused&&!document.hidden)musicCue.advance(t-last);
 if(editing){last=t;return}
 if(g.ended&&!modal&&badges.closing){
  // A slow draw can cover the whole closing pose in one simulation step.
  // Always give the final checkmarks their own visible dwell time.
  badges.finish(t);last=t;return;
 }
 if(mode()==='match'&&g.ceremony!=null&&!modal){
  const elapsed=Math.max(0,t-last);last=t;
  if(document.hidden)return;
  if(benchAge!=null){
   // Advance only visible time. Closing a modal resumes the same pose.
   const before=benchAge;
   benchAge+=elapsed;
   if(!dirty&&Math.floor(benchAge*TICKS/1000)===Math.floor(before*TICKS/1000))return;
   dirty=false;
   if(victory){
    victory.draw(benchAge);
    if(seasonReveal&&benchAge>=victory.durationMs+2300)showSeasonResult();
    return;
   }
   bench($('bench'),benchAge,reduceMotion.matches,stage,g);
   const reveal=$('tally');
   if(reveal.textContent!==$('reveal').dataset.final){
    const value=announcedScore(matchResult?.total??g.score,benchAge,reduceMotion.matches);
    if(reveal.textContent!==value)reveal.textContent=value;
    if(value===$('reveal').dataset.final){
     if(badges.competition)badges.revealResult();
     else $('personalBest').hidden=!isBest;
    }
   }
   // Let the announcement settle once. Closing the table returns to the
   // bench without starting a second result reveal.
   if(seasonReveal&&benchAge>=2300)showSeasonResult();
   return;
  }
  const before=g.ceremony;
  g.ceremony+=elapsed*TICKS/1000;
  if(Math.floor(before)!==Math.floor(g.ceremony))dirty=true;
  if(g.ceremony>=timing.bowTicks)showBench();
  return;
 }
 const dt=Math.max(0,t-last);last=Math.max(t,last);
 if(mode()==='home'){
  if(!modal&&!reduceMotion.matches){
   const ticks=clock60.add(Math.min(dt,100),timing.lobbyRate);
   if(ticks){g.now+=ticks;g.distance+=ticks*g.speed/100;dirty=true}
  }else if(!modal&&stage.preview?.advanceSpin(Math.min(dt,100)))dirty=true;
  return;
 }
 // The instruction card borrows the looping demonstration, never a live trial.
 const showingCard=modal?.id==='badgeLesson'&&badges.onShelf;
 if(!musicCue.pending&&!scrubbing&&(!modal||showingCard)&&!paused&&!g.ended){
  if(badges.active&&(document.hidden||!badges.running))return;
  const ticks=clock60.add(dt,rate);if(!ticks)return;
  dirty=true;
  if(badges.active){
   badges.advance(ticks);
   if(!badges.competition)return;
  }else{g.advance(ticks);trainingProgress()}
  if(mode()==='match'&&g.outro)$('freeze').hidden=true;
  if(plan&&g.now>=plan.end-1e-5)pause(true);
  else if(previous&&!plan&&g.now>=g.demoEnd)leave();
  else if(g.ended&&!plan){
   if(session&&!latest)saveMatchResult();
   else if(badges.competition)matchResult=g.result;
   g.ceremony=0;document.body.classList.add('ceremony');
   $('skipBow').hidden=false;
  }
 }
}
function frame(now){
 // Simulated motion already advances on a 60 Hz clock. A second independent
 // clock can hide a freshly advanced tick on 90/120/144 Hz displays.
 tick(now);
 if(padVisible&&g.outro&&!badges.closing)syncPad();
 const playing=!g.ended&&mode()!=='home'&&
  (!badges.active||badges.running&&!badges.onShelf)&&!musicCue.pending&&!scrubbing&&!modal&&!paused&&!document.hidden;
 sound.sync(g,g.stoppedAt==null?musicCue.buffer:null,rate,playing);
 if(!editing&&dirty&&benchAge==null){
  stage.draw(g);
  if(mode()!=='home')hud();
  showFlight(g,badges.active&&badges.timing);
  dirty=false;
 }
 requestAnimationFrame(frame);
}
function handle(e,down){
 if(document.body.inert||e.defaultPrevented)return;
 // A held Escape may close at most one layer, including editor dialogs.
 if(down&&e.key==='Escape'&&e.repeat){e.preventDefault();return}
 if(stage.preview){
  if(down&&e.key==='Escape'){e.preventDefault();dressing.cancel()}
  return;
 }
 if(editing){
  if(down&&e.key==='Escape'&&!document.querySelector('dialog[open]')){
   e.preventDefault();$('exitPlanner').click();
  }
  return;
 }
 if(modal?.id==='keyView'&&(!down||!(e.ctrlKey||e.altKey||e.metaKey))){
  // Keyboard navigation still needs Space and Enter to activate the focused button.
  const activate=['Space','Enter','NumpadEnter'].includes(e.code)&&document.documentElement.classList.contains('tabNav');
  if((!down||!activate)&&keyEditor.testKey(e.code,down)&&down){e.preventDefault();return}
  // Let a release reach the game if the key was already held on opening.
 }
 if(!modal&&badges.closing){if(down)e.preventDefault();return}
 if(!modal&&mode()==='match'&&g.outro){
  if(down&&!e.repeat&&['Escape','Enter','Space'].includes(e.code)){
   e.preventDefault();
   if(benchAge!=null&&badges.competition){
    if(e.code==='Escape')badges.back();
    else (e.target.closest?.('#kiss button')??$('showReport')).click();
   }else if(benchAge!=null){
    const action=e.code==='Escape'?null:e.target.closest?.('#kiss button');
    (action??$(seasonResult?'seasonResult':'showReport')).click();
   }
   else if(g.ceremony!=null)showBench();
  }
  return;
 }
 const role=legend.roleOf(e.code,!!plan);
 if(!modal&&mode()==='home'){
  if(!down||e.target.matches('select')||e.altKey||e.metaKey||e.ctrlKey)return;
  const buttons=all('#mode button:enabled'),i=buttons.findIndex(x=>x.classList.contains('picked'));
  if(['ArrowUp','ArrowDown'].includes(e.code)){
   e.preventDefault();
   buttons[(i<0?(e.code==='ArrowUp'?buttons.length-1:0):(i+buttons.length+(e.code==='ArrowUp'?-1:1))%buttons.length)].focus();
  }else if(e.code==='Enter'&&e.target===document.body){e.preventDefault();buttons[Math.max(0,i)].click()}
  return;
 }
 if(e.key===canonicalKeys.Pause){
  if(!down||modal)return;
  e.preventDefault();
  if(plan&&order.expanded){order.close();return}
  if(badges.active&&!badges.canPause)badges.back();
  else togglePause();
  return;
 }
 if(!role)return;
 const code=role==='Turn'&&e.code==='ShiftRight'?'ShiftRight':canonicalKeys[role],isKey=dirs[code]||keys[code];
 // Space activates a focused button on keyup. Keep both halves native
 // for keyboard navigation, but a mouse-focused button must not steal Jump.
 if(['Space','Enter','NumpadEnter'].includes(e.code)&&e.target.matches('button')&&
    (badges.onShelf||paused||plan||document.documentElement.classList.contains('tabNav'))&&
    (down||!g.held.has(code)))return;
 if(musicCue.pending&&isKey)return;
 if(down&&(e.ctrlKey||e.altKey||e.metaKey||e.target.matches?.('select')))return;
 if(down&&e.target.matches?.('input[type=range]')&&dirs[e.code])return;
 if(down&&e.target.matches?.('input[type=radio],input[type=checkbox]'))return;
 if(modal){
  if(!down&&isKey)inputs.set(e.code,null);
  return;
 }
 e.preventDefault();if(e.repeat)return;
 tick(e.timeStamp>1e12?performance.now():e.timeStamp);
 if(isKey){
  // Browsing a paused input trace must not buffer fresh skating actions.
  // Still release keys that were held before the pause.
  if(paused&&down)return;
  inputs.set(e.code,down?code:null);
 }else if(down){
  if(role==='Previous'||role==='Next')return step(role==='Previous'?-1:1);
  if(mode()==='match'&&(role==='Help'||role==='Elements')){
   showPauseMenu();
   if(modal?.id==='gameMenu')$(role==='Help'?'liveHelp':'liveGuide').click();
   return;
  }
  if(role==='Help')$('manual').click();
  else if(role==='Elements')document.querySelector('.guideOpen').click();
 }
}
window.addEventListener('keydown',e=>handle(e,true));window.addEventListener('keyup',e=>handle(e,false));
function blur(){
 if(modal?.id==='keyView')keyEditor.clearProbe();
 resetInputs();
 sound.stop();
 if(editing)soundPanel.pause();else soundPanel.silence();
 if(plan){deck.release();if(!modal&&!musicCue.pending)pause(true);return}
 if(mode()==='home'||badges.onShelf||g.ended||g.outro)return;
 if(badges.active)badges.release();
 else if(!previous)g.clearKeys();
 if(modal)return;
 if(mode()==='match')showPauseMenu();
 else if(!musicCue.pending)pause(true);
}
window.addEventListener('blur',blur);document.addEventListener('visibilitychange',()=>{if(document.hidden)blur();else if(musicCue.pending)last=performance.now()});
// Prepare the UI before the first interaction. Track audio is fetched on demand.
async function start(){
 reset('home');
 const fonts=document.fonts;
 const regionFont={ja:'EdgeJP','zh-Hans':'EdgeSC','zh-Hant':'EdgeTC'}[language];
 const assets=[
  fonts?.load('700 16px Pretendard',t('Perfect Edge')),
  fonts?.load('700 16px RateMark','1×'),
  regionFont&&fonts?.load('400 16px '+regionFont,'冰'),
  // Only music is deferred. A broken audio device or a blocked local store
  // must not prevent the user from entering the rink.
  Promise.race([Promise.allSettled([sound.loadBank(),soundPanel.loaded]),new Promise(done=>setTimeout(done,12000))]),
  import('mp4-muxer'),import('webm-muxer'),plushes.preload()
 ];
 await Promise.allSettled(assets);
 await fonts?.ready;
 redraw();
 await new Promise(requestAnimationFrame);
 last=performance.now();
 document.body.inert=false;document.documentElement.classList.remove('boot');
 booting=false;refreshMusic();
 requestAnimationFrame(frame);
}
start();
