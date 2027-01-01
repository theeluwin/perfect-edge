import {chapters,createSeason,pointsOf,isChampion as champion} from './season.mjs';
import {seasonField,portrait} from './season-cast.mjs';
import {podium} from './season-podium.mjs';
import {trackOf,trackName,artist} from './catalog.mjs';
import {language,t,points} from './i18n.mjs';
import {icon,recordBadge} from './ui.mjs';

const final=chapters.length;
const esc=s=>String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
const stat=(label,value)=>'<div><small>'+t(label)+'</small><strong>'+value+'</strong></div>';
function song({music,format}){
 const track=trackOf(music),seconds=Math.floor(track.durationSec);
 return '<div class="seasonSong"><span>'+icon('musicNote')+t('Assigned Music')+'</span><b>'+format+'</b><div>'+
  esc(trackName(track,language))+' <small>'+esc(artist(track,language))+'</small></div>'+
  '<time>'+Math.floor(seconds/60)+':'+String(seconds%60).padStart(2,'0')+'</time></div>';
}
function identity({look,name,code}){
 return '<div class="seasonPerson">'+portrait(look)+'<div><bdi>'+esc(name)+'</bdi>'+
  (code?' <small>'+code+'</small>':'')+'</div></div>';
}
function standingsTable(rows,format){
 return '<div class="seasonRows" tabindex="0" role="region" aria-label="'+esc(t('Standings'))+'"><table class="seasonTable"><thead><tr><th>'+t('Rank')+'</th><th>'+t('Skater')+
  '</th><th>'+format+'</th></tr></thead><tbody>'+
  rows.map(p=>'<tr'+(p.id==='you'?' class="seasonMe"':'')+'><td>'+p.rank+'</td><th scope="row">'+
   identity(p)+'</th><td>'+pointsOf(p.total)+'</td></tr>').join('')+'</tbody></table></div>';
}
function action(parent,label,run,primary=false){
 const b=document.createElement('button');
 b.textContent=t(label);b.onclick=run;
 if(primary)b.className='accent';
 parent.append(b);
 return b;
}

export function seasonDesk({$,open,look,silence,launch,back,saved,save,onSelection,onReplays}){
 const model=createSeason({save,saved});
 const body=$('seasonBody'),actions=$('seasonActions'),panel=$('seasonContent'),controls=$('seasonControls');
 const warning=()=>model.persistent?'':'<p class="seasonNote" role="status">'+t('Season progress could not be saved.')+'</p>';
 let selected=model.state.chapter;
 function chapterButtons(no){
  const nav=document.createElement('div');
  nav.className='seasonChapters';
  nav.setAttribute('role','group');nav.setAttribute('aria-label',t('Select Chapter'));
  for(const item of chapters){
   const label=t('Chapter {n}',{n:item.no});
   const b=action(nav,label,()=>{
    render(item.no);
    body.querySelector('[aria-pressed=true]').focus({preventScroll:true});
   });
   b.disabled=!model.canSelect(item.no);
   b.setAttribute('aria-pressed',String(item.no===no));
   b.title=t(item.title);
   b.setAttribute('aria-label',label+' · '+b.title);
   const cleared=item.no<model.state.unlocked||model.state.complete;
   if(b.disabled||cleared)b.insertAdjacentHTML('afterbegin',icon(b.disabled?'plushLock':'checkMark'));
  }
  body.prepend(nav);
 }
 function play(no){
  const attempt=model.begin(no);
  selected=no;
  launch(attempt);
 }
 function render(no=selected){
  selected=no;
  const {best}=model.state,item=chapters[no-1];
  const rival=item.focus&&seasonField(no,language).find(p=>p.id===item.focus);
  const badge=no===final&&model.state.champion?recordBadge(t('Champion')):'';
  body.innerHTML='<div class="seasonBanner"><div><h3>'+t(item.title)+badge+'</h3>'+
   '<p>'+esc(t(item.story,{name:rival?.name}))+'</p></div>'+portrait(rival?.look??look())+'</div>'+
   '<div class="seasonStats">'+stat('Target Score',points(item.target/100))+
   stat(language==='ko'?'New Personal Best':'Personal Best',best[no]==null?'—':points(best[no]/100))+
   '</div>'+song(item)+warning();
  chapterButtons(no);
  actions.replaceChildren();
  action(actions,'Start Performance',()=>play(no),true);
  onSelection?.(item);
  $('matchPanels').scrollTop=0;
 }
 function finish(attempt,score){
  const result=model.finish(attempt,score);
  if(result)selected=model.state.chapter;
  return result;
 }
 function show(on,no=selected){
  silence();
  $('standardTab').setAttribute('aria-pressed',String(!on));
  const replay=on==='replay',season=on===true;
  $('seasonTab').setAttribute('aria-pressed',String(season));
  $('replayTab').setAttribute('aria-pressed',String(replay));
  $('matchPanels').hidden=replay;
  $('replayList').hidden=$('replayStatus').hidden=$('replayActions').hidden=!replay;
  $('standardBody').hidden=$('standardActions').hidden=!!on;
  body.hidden=actions.hidden=!season;
  $('matchPanels').scrollTop=0;
  if(replay)onReplays?.();
  else if(season)render(no);
  else onSelection?.(null);
 }
 $('replayTab').onclick=()=>show('replay');
 $('seasonTab').onclick=()=>show(true);
 $('standardTab').onclick=()=>show(false);
 function ranked({no,rows}){
  const field=[{id:'you',name:t('You'),look:look()},...seasonField(no,language)];
  return rows.map(r=>({...r,...field.find(p=>p.id===r.id)}));
 }
 function results(result){
  const {no,total,pass}=result,item=chapters[no-1];
  const rows=ranked(result),place=rows.find(r=>r.id==='you').rank;
  const won=champion(result);
  const status=won?'Champion':pass?'Target Reached':'Below Target';
  const scores='<div class="seasonStats">'+stat(status,points(total/100))+
   stat('Target Score',points(item.target/100))+stat('Rank',place+' / '+rows.length)+'</div>';
  $('seasonHeading').textContent=t(item.title)+' · '+t('Standings');
  panel.innerHTML=podium(rows.slice(0,3).map(r=>({...r,total:r.total/100})))+
   scores+warning()+standingsTable(rows,item.format);
  controls.replaceChildren();
  if(!pass)action(controls,'Back to Season',()=>back(no));
  const retry=action(controls,'Retry Challenge',()=>play(no),!pass);
  const next=pass?action(controls,no===final?'Select Chapter':'Next Chapter',
   ()=>back(Math.min(no+1,final)),true):retry;
  open('seasonView');
  next.focus({preventScroll:true});
 }
 return {show,results,champion,ranked,finish,cancel:model.cancel};
}
