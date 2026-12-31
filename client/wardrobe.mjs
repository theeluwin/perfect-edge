import {Game} from './game.mjs';
import {t} from './i18n.mjs';
import {icon} from './ui.mjs';
import {SkaterPresets,styles,swatches} from './appearance.mjs';
import {TICKS} from './time.mjs';
import {eyeColor} from './rig/simple-palette.mjs';
import {emblemPath} from './rig/emblems.mjs';

// Preview poses have their own state, driven by the title clock. They never
// advance a practice, consume controls or enter a recorded command stream.
export function fittingRoom(reduceMotion={matches:false}){
 const still=Object.assign(new Game(),{fixed:true,fitting:true,speed:0,foot:null,edge:'플랫'});
 const turn=Object.assign(new Game(),{fixed:true,speed:0,pose:'up',poseFrom:'up',
  spin:{start:-100,sign:1,rpm:1.65,turns:0,entryRate:0,segments:[]}});
 let stopAt=0;
 return {
  pose:'still',yaw:115,pitch:8,
  selectPose(pose){
   this.pose=pose;
   this.pitch=pose==='spiral'?15:8;
   // With autoplay disabled, each explicit press requests one slow revolution.
   stopAt=pose==='spin'&&reduceMotion.matches?turn.now+TICKS:0;
  },
  advanceSpin(ms){
   if(this.pose!=='spin'||!reduceMotion.matches||turn.now>=stopAt||ms<=0)return false;
   turn.now=Math.min(stopAt,turn.now+ms*TICKS/1000);
   return true;
  },
  frame(title){
   if(this.pose==='spiral')return title;
   const g=this.pose==='spin'?turn:still;
   if(!g.spin||!reduceMotion.matches)g.now=title.now;
   if(g.spin){
    g.spin.rpm=reduceMotion.matches?1:1.65;
    g.spin.turns=g.now*g.spin.rpm/TICKS;
   }
   return g;
  },
  framing(w,h){
   const wide=this.pose==='spiral';
   const space=Math.min(.76*h,Math.max(1,h-99));
   const scale=wide?Math.min(w*.00386,space/145):Math.min(w*.0058,space/171);
   return {scale,x:w*.5,y:h*.5-13+scale*(wide?66:83)};
  }
 };
}

const colors=['아이보리','남색','연보라','하늘색','비취색','살구 골드','벚꽃 핑크','체리 레드'];
const categories={hair:'헤어',clothes:'의상',extras:'장식'};
const poses={still:'기본',spiral:'스파이럴',spin:'스핀'};
const label={hair:'헤어스타일',hairColor:'머리색',skinColor:'피부색',
 top:'상의',bottom:'하의',topColor:'상의 색상',bottomColor:'하의 색상',skirtColor:'치마 색상',
 bracelet:'팔찌',legBand:'발찌',emblem:'가슴 장식',accentColor:'장식 색상',bootColor:'스케이트 부츠'};

// Five small silhouettes echo the shapes in the rig, including the hair ties.
function portrait(style){
 const bob=style==='bob',pony=style==='pony';
 // Continue each tail under the crown so its tie crosses a solid root.
 const tail='<path d="M24 21C17 10 5 10 4 25C3 35 9 42 4 53C17 49 13 34 13 27Q13 18 21 28Z"/>'+
  '<path stroke="var(--tie)" stroke-width="3.6" d="M15 22L20 16"/>';
 const backing={
  bun:'<circle cx="34" cy="13" r="9"/>',
  bob:'<path d="M13 30Q12 13 32 13T51 30L52 50Q33 56 12 50Z"/>',
  pony:'<path d="M40 19Q57 2 56 33Q54 47 59 53Q43 52 45 25Z"/><path stroke="var(--tie)" stroke-width="4" d="m42 14 5 8"/>',
  twins:tail+'<g transform="translate(64 0) scale(-1 1)">'+tail+'</g>'
 };
 return '<svg aria-hidden="true" viewBox="0 0 64 64">'+(backing[style]||'')+
  '<circle cx="32" cy="32" r="17.8"/><circle cx="32" cy="35" r="16.2" fill="var(--skin)"/>'+
  '<path d="'+(bob?'M13 34C12 5 52 4 51 34L46 29L45 33H33L31 30L30 33H17L15 30Z':
  'M14 36C11 5 53 5 50 36L46 29Q39 34 32 28L34 33Q26 33 22 28L18 32Z')+'"/>'+
  '<g fill="var(--eyes)" transform="translate('+(pony?-5:0)+' 0)"><ellipse cx="26" cy="38" rx="1.6" ry="2.3"/><ellipse cx="38" cy="38" rx="1.6" ry="2.3"/></g></svg>';
}
function emblem(value){
 const path=value==='none'?'<g fill="none" stroke="currentColor" stroke-width="4"><circle r="17"/><path d="M-12-12 12 12"/></g>':
  '<path d="'+emblemPath(value)+'"/>';
 return '<svg aria-hidden="true" viewBox="-26 -26 52 52">'+path+'</svg>';
}
function options(field,names){
 return Object.entries(names).map(([value,key])=>{
  const symbol=field==='hair'?portrait(value):field==='emblem'?emblem(value):'';
  return '<button data-field="'+field+'" data-value="'+value+'"'+
   (symbol?' title="'+t(key)+'" aria-label="'+t(key)+'"':'')+'>'+(symbol||t(key))+'</button>';
 }).join('');
}
function section(field,content,kind){
 const title=t(label[field]);
 return '<div class="fitGroup" data-group="'+field+'" role="group" aria-labelledby="fit-'+field+'">'+
  '<div class="fitLabel"><span id="fit-'+field+'">'+title+'</span>'+
  (field==='hair'||field==='emblem'?'<strong></strong>':'')+'</div>'+
  '<div class="'+kind+'">'+content+'</div></div>';
}
const select=field=>section(field,options(field,styles[field]),field==='hair'?'fitHair':'fitBar');
function palette(field){
 const row=swatches[field].map((c,i)=>{
  const name=field==='hairColor'||field==='skinColor'?t(label[field])+' '+(i+1):t(colors[i]);
  const rgb=[1,3,5].map(p=>parseInt(c.slice(p,p+2),16));
  const check=rgb[0]*.299+rgb[1]*.587+rgb[2]*.114>156?'#152e4b':'white';
  return '<button style="--dye:'+c+';--mark:'+check+'" data-field="'+field+'" data-value="'+c+
   '" title="'+name+'" aria-label="'+name+'">'+icon('checkMark')+'</button>';
 }).join('');
 return section(field,row,'fitSwatches');
}
const toggle=k=>'<button role="switch" class="fitSwitch" data-field="'+k+'">'+t(label[k])+'<span></span></button>';
function presets(){
 const shirt='<svg viewBox="0 0 32 32" aria-hidden="true">'+
  '<path fill="var(--upper)" d="M11 3Q16 10 21 3L26 5L31 13L25 16L24 14V28H8V14L7 16L1 13L6 5Z"/>'+
  '<path fill="var(--lower)" d="M8 21H24V28H8Z"/></svg>';
 return '<div class="fitPresets" role="group" aria-label="'+t('선수 프리셋')+'">'+
  ['선수 1','선수 2'].map((name,i)=>'<button data-field="preset" data-value="'+i+'" title="'+t(name)+
   '" aria-label="'+t(name)+'">'+shirt+(i+1)+'</button>').join('')+'</div>';
}
function panel(){
 return '<div class="fitPane"><div class="fitHeading"><h2 id="fitTitle">'+t('선수 꾸미기')+'</h2>'+presets()+'</div>'+
  '<div class="fitNav">'+options('category',categories)+'</div>'+
  '<div class="fitScroll">'+
  '<div data-page="hair">'+select('hair')+palette('hairColor')+palette('skinColor')+'</div>'+
  '<div data-page="clothes">'+select('top')+palette('topColor')+select('bottom')+palette('skirtColor')+palette('bottomColor')+'</div>'+
  '<div data-page="extras">'+section('emblem',options('emblem',styles.emblem),'fitBar fitEmblems')+
  toggle('bracelet')+toggle('legBand')+palette('accentColor')+palette('bootColor')+'</div></div>'+
  '<div class="fitActions"><button data-action="reset">'+icon('reset')+t('기본값')+'</button>'+
  '<button data-action="cancel">'+t('취소')+'</button><button data-action="save">'+t('저장')+'</button></div></div>'+
  '<div class="fitView"><div class="fitDrag" role="slider" tabindex="0" aria-label="'+t('수평각')+'" aria-valuemin="-180" aria-valuemax="180"></div>'+
  '<div class="fitTip">'+icon('orbit')+t('선수를 드래그해 회전하세요.')+'</div>'+
  '<div class="fitBar fitPoses" role="group" aria-label="'+t('미리보기')+'">'+options('pose',poses)+'</div></div>';
}

export function wardrobe({stage,skaters,screen,trigger,save,redraw,invalidate,reduceMotion}){
 let draft,category,drag,preview;
 const find=selector=>screen.querySelector(selector);
 function paint(){
  const look=draft.look;
  screen.style.setProperty('--hair',look.hairColor);
  screen.style.setProperty('--skin',look.skinColor);
  screen.style.setProperty('--eyes',eyeColor(look.skinColor));
  screen.style.setProperty('--tie',look.accentColor);
  for(const page of screen.querySelectorAll('[data-page]'))page.hidden=page.dataset.page!==category;
  for(const b of screen.querySelectorAll('button[data-field]')){
   const {field,value}=b.dataset;
   if(field==='preset'){
    const slot=draft.slots[+value];
    b.style.setProperty('--upper',slot.topColor);
    b.style.setProperty('--lower',slot.bottom==='skirt'?slot.skirtColor:slot.bottomColor);
    b.setAttribute('aria-pressed',String(draft.active===+value));
   }else if(typeof look[field]==='boolean')b.setAttribute('aria-checked',String(look[field]));
   else b.setAttribute('aria-pressed',String(value===(field==='category'?category:field==='pose'?preview.pose:look[field])));
  }
  find('[data-group="hair"] strong').textContent=t(styles.hair[look.hair]);
  find('[data-group="emblem"] strong').textContent=t(styles.emblem[look.emblem]);
  find('[data-group="emblem"]').hidden=look.top==='shirt';
  const skirt=look.bottom==='skirt';
  find('[data-group="skirtColor"]').hidden=!skirt;
  find('#fit-bottomColor').textContent=skirt?t('레깅스 색상'):t('하의 색상');
 }
 function rotate(yaw){
  preview.yaw=yaw===180?180:((yaw+180)%360+360)%360-180;
  find('.fitDrag').setAttribute('aria-valuenow',String(Math.round(preview.yaw)));
  invalidate();
 }
 function show(){
  draft=new SkaterPresets(skaters);category='hair';
  stage.preview=preview=fittingRoom(reduceMotion);
  screen.innerHTML=panel();screen.hidden=false;
  document.body.classList.add('fitting');
  paint();rotate(preview.yaw);
  const view=find('.fitDrag');
  const tip=find('.fitTip');
  view.onpointerdown=e=>{
   if(e.button!==0||!e.isPrimary)return;
   view.setPointerCapture(e.pointerId);
   drag={id:e.pointerId,x:e.clientX,yaw:preview.yaw};
  };
  view.onpointermove=e=>{
   if(drag?.id!==e.pointerId)return;
   if(Math.abs(e.clientX-drag.x)>3)tip.style.visibility='hidden';
   rotate(drag.yaw-(e.clientX-drag.x)*360/view.clientWidth);
  };
  view.onlostpointercapture=view.onpointerup=view.onpointercancel=()=>{drag=null};
  view.onkeydown=e=>{
   const next={ArrowLeft:preview.yaw-15,ArrowRight:preview.yaw+15,Home:-180,End:180}[e.key];
   if(typeof next==='number'){e.preventDefault();tip.style.visibility='hidden';rotate(next)}
  };
  find('[data-field="category"]').focus({preventScroll:true});
  redraw();
 }
 function leave(commit){
  if(commit){
   // Season portraits read the same presets object after the wardrobe closes.
   Object.assign(skaters,draft);
   if(!save('appearance',skaters)){
    // The selected skater remains available for this session.
    const notice=document.createElement('div');
    notice.className='fitNotice';notice.role='status';
    notice.textContent=t('현재 세션에서만 사용할 수 있습니다.');
    document.body.append(notice);setTimeout(()=>notice.remove(),3200);
   }
  }else if(skaters.look!==stage.look)stage.setLook(skaters.look);
  stage.preview=drag=preview=draft=null;
  document.body.classList.remove('fitting');
  screen.hidden=true;screen.replaceChildren();
  trigger.focus({preventScroll:true});redraw();
 }
 screen.onclick=e=>{
  const btn=e.target.closest('button');
  if(!btn||!preview)return;
  const {field,value,action}=btn.dataset;
  if(action==='save'||action==='cancel')return leave(action==='save');
  if(btn.getAttribute('aria-pressed')==='true'){
   if(field==='pose'&&value==='spin'&&reduceMotion.matches)preview.selectPose(value);
   return;
  }
  if(field==='category'){
   category=value;find('.fitScroll').scrollTop=0;
  }else if(field==='pose'){
   preview.selectPose(value);
   rotate(value==='spiral'?134:115);
  }else{
   if(action==='reset')draft.reset();
   else if(field==='preset')draft.active=+value;
   else draft.look={...draft.look,[field]:value??!draft.look[field]};
   stage.setLook(draft.look);
  }
  paint();invalidate();
 };
 return {show,cancel:()=>leave(false)};
}
