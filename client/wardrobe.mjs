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
 const still=Object.assign(new Game(),{fixed:true,fitting:true,speed:0,foot:null,edge:'Flat'});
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

const colors=['Ivory','Navy','Lavender','Sky Blue','Jade Green','Apricot Gold','Cherry Blossom Pink','Cherry Red'];
const categories={hair:'Hair',clothes:'Outfit',extras:'Accessories'};
const poses={still:'Default',spiral:'Spiral',spin:'Spins'};
const label={hair:'Hairstyle',hairColor:'Hair Color',skinColor:'Skin Tone',
 top:'Top',bottom:'Bottoms',topColor:'Top Color',bottomColor:'Bottoms Color',skirtColor:'Skirt Color',
 bracelet:'Bracelet',legBand:'Anklet',emblem:'Chest Emblem',accentColor:'Accent Color',bootColor:'Skating Boots'};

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
function garment(value){
 const cut={
  shirt:'M23 8 13 12Q10 14 9 20L5 48 14 50 19 30 17 55Q32 60 47 55L45 30 50 50 59 48 55 20Q54 14 51 12L41 8 32 16Z',
  skating:'M24 9Q32 16 40 9L51 13 60 52 53 54 45 26Q41 38 45 55H19Q23 38 19 26L11 54 4 52 13 13Z',
  sleeveless:'M25 7H39Q47 15 47 22Q43 40 45 55H19Q21 40 17 22Q17 15 25 7Z',
  royal:'M24 5H40V10L52 14 60 51 52 53 45 27Q42 38 47 54L34 57 32 52 30 57 17 54Q22 38 19 27L12 53 4 51 12 14 24 10Z'
 };
 const trim={
  shirt:'<path d="M23 7 32 15 24 21 19 11ZM41 7 32 15 40 21 45 11Z" fill="var(--upper)"/>'+
   '<path d="M32 16V56M6 43 15 45M58 43 49 45" fill="none"/>',
  skating:'<path d="'+emblemPath('star')+'" transform="translate(38 23) scale(.27)"/>',
  sleeveless:'<path d="M25 8H39M20 32Q32 40 44 41" fill="none" stroke="var(--tie)" stroke-width="3.5"/>'+
   '<path d="M20 37Q32 45 44 46" fill="none" stroke="var(--tie)" stroke-width="1.8"/>'+
   '<path d="M32 15 35.5 21 32 27 28.5 21ZM24 25l2.5 4-2.5 4-2.5-4ZM40 29l2.5 4-2.5 4-2.5-4Z"/>',
  royal:'<path fill="#17254e" opacity=".44" d="M24 10H40L45 15 39 48H25L19 15Z"/>'+
   '<path fill="none" stroke="var(--tie)" stroke-width="2.4" d="M25 48 19 15 24 10H40L45 15 39 48M23 25Q32 31 41 25M25 32Q32 38 39 32M27 39Q32 44 37 39M18 48H46M5 46 13 48M59 46 51 48"/>'+
   '<path d="M32 12 35 17 32 22 29 17Z"/>'
 };
 return '<svg aria-hidden="true" viewBox="0 0 64 64"><path d="'+cut[value]+'" fill="var(--upper)"/>'+trim[value]+'</svg>';
}
function options(field,names){
 return Object.entries(names).map(([value,key])=>{
  const symbol=field==='hair'?portrait(value):field==='top'?garment(value):field==='emblem'?emblem(value):'';
  return '<button data-field="'+field+'" data-value="'+value+'"'+
   (symbol?' title="'+t(key)+'" aria-label="'+t(key)+'"':'')+'>'+(symbol||t(key))+'</button>';
 }).join('');
}
function section(field,content,kind){
 const title=t(label[field]);
 return '<div class="fitGroup" data-group="'+field+'" role="group" aria-labelledby="fit-'+field+'">'+
  '<div class="fitLabel"><span id="fit-'+field+'">'+title+'</span>'+
  (field==='hair'||field==='top'||field==='emblem'?'<strong></strong>':'')+'</div>'+
  '<div class="'+kind+'">'+content+'</div></div>';
}
const select=field=>section(field,options(field,styles[field]),field==='hair'?'fitHair':field==='top'?'fitTops':'fitBar');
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
 return '<div class="fitPresets" role="group" aria-label="'+t('Skater Presets')+'">'+
  ['Skater 1','Skater 2'].map((name,i)=>'<button data-field="preset" data-value="'+i+'" title="'+t(name)+
   '" aria-label="'+t(name)+'">'+shirt+(i+1)+'</button>').join('')+'</div>';
}
function panel(){
 return '<div class="fitPane"><div class="fitHeading"><h2 id="fitTitle">'+t('Customize Skater')+'</h2>'+presets()+'</div>'+
  '<div class="fitNav">'+options('category',categories)+'</div>'+
  '<div class="fitScroll">'+
  '<div data-page="hair">'+select('hair')+palette('hairColor')+palette('skinColor')+'</div>'+
  '<div data-page="clothes">'+select('top')+palette('topColor')+select('bottom')+palette('skirtColor')+palette('bottomColor')+'</div>'+
  '<div data-page="extras">'+section('emblem',options('emblem',styles.emblem),'fitBar fitEmblems')+
  toggle('bracelet')+toggle('legBand')+palette('accentColor')+palette('bootColor')+'</div></div>'+
  '<div class="fitActions"><button data-action="reset">'+icon('reset')+t('Defaults')+'</button>'+
  '<button data-action="cancel">'+t('Cancel')+'</button><button data-action="save">'+t('Save')+'</button></div></div>'+
  '<div class="fitView"><div class="fitDrag" role="slider" tabindex="0" aria-label="'+t('Azimuth')+'" aria-valuemin="-180" aria-valuemax="180"></div>'+
  '<div class="fitTip">'+icon('orbit')+t('Drag to rotate the skater.')+'</div>'+
  '<div class="fitBar fitPoses" role="group" aria-label="'+t('Preview')+'">'+options('pose',poses)+'</div></div>';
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
  screen.style.setProperty('--upper',look.topColor);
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
  find('[data-group="top"] strong').textContent=t(styles.top[look.top]);
  find('[data-group="emblem"] strong').textContent=t(styles.emblem[look.emblem]);
  find('[data-group="emblem"]').hidden=look.top==='shirt';
  const skirt=look.bottom==='skirt';
  find('[data-group="skirtColor"]').hidden=!skirt;
  find('#fit-bottomColor').textContent=skirt?t('Leggings Color'):t('Bottoms Color');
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
    notice.textContent=t('Available only for this session.');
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
