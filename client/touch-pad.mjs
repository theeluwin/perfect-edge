import {arrows,dirs} from './command.mjs';
import {canonicalKeys} from './keymap.mjs';
import {moveToken} from './inputs.mjs';

// Normalized displacement from the centre. The eight directions are real
// keys, including diagonals. A roll must never create an extra arrow when
// one axis is released, even if the finger goes past the edge of the pad.
const compass=['ArrowRight','ArrowDownRight','ArrowDown','ArrowDownLeft',
 'ArrowLeft','ArrowUpLeft','ArrowUp','ArrowUpRight'];

// Keep the same help when a tablet is rotated or its window is narrowed.
export function phoneHelp({screen,innerWidth,innerHeight}){
 const side=!screen?.width||!screen.height?
  Math.min(innerWidth,innerHeight):Math.min(screen.width,screen.height);
 return side<600;
}

// Use the real pad's layout without creating a second set of input buttons.
const arrowIcon='<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 12h16M13 5l7 7-7 7"/></svg>';
export function padGuide(roles){
 const ring=compass.map((code,i)=>'<span style="--turn:'+i*45+'deg" role="img" aria-label="'+arrows[dirs[code]]+'">'+arrowIcon+'</span>');
 return '<div class="padDisc">'+ring.join('')+'</div>'+
  '<div class="padActions">'+roles.map(role=>moveToken(role)).join('')+'</div>';
}

export function directionAt(x,y,previous=null){
 const radius=x*x+y*y;
 if(radius<(previous ? .04 : .0625))return null;
 const angle=Math.atan2(y,x)*4/Math.PI;
 const prior=compass.indexOf(previous);
 if(prior>=0){
  const delta=Math.abs(prior-angle);
  if(Math.min(delta,8-delta)<.59)return previous;
 }
 return compass[(Math.round(angle)+8)%8];
}

// Keyboard codes and pointer ids are independent owners. Releasing one
// source must not lift a button that another finger still holds.
export function createPadInput(emit){
 const sources=new Map(),counts=new Map();
 function set(source,code,time){
  const old=sources.get(source);
  if(old===code)return;
  if(old){
   sources.delete(source);
   const remaining=counts.get(old)-1;
   if(remaining)counts.set(old,remaining);
   else{counts.delete(old);emit(old,false,time)}
  }
  if(code){
   sources.set(source,code);
   const count=counts.get(code)??0;
   counts.set(code,count+1);
   if(!count)emit(code,true,time);
  }
 }
 function clear(time){
  for(const source of sources.keys())set(source,null,time);
 }
 function reset(){sources.clear();counts.clear()}
 return {set,clear,reset};
}

// The press belongs to the original action until lift, even if a thumb
// strays out of the key. Only the direction disc follows a moving contact.
export function trackContacts(root,send){
 const contacts=new Set();
 let stick=null;
 function move(id,point){
  if(!stick||stick.id!==id)return;
  const {cx,cy,r}=stick;
  const code=directionAt((point.clientX-cx)/r,(point.clientY-cy)/r,stick.code);
  if(code===stick.code)return;
  stick.code=code;
  send(id,code,point.timeStamp);
 }
 function release(id,time){
  if(!contacts.delete(id))return;
  if(stick?.id===id)stick=null;
  send(id,null,time);
 }
 root.onpointerdown=e=>{
  if(e.button!==0||contacts.has(e.pointerId))return;
  const disc=e.target.closest('.padDisc'),key=e.target.closest('[data-pad]');
  if(!disc&&!key)return;
  e.preventDefault();
  if(disc&&stick)return;
  const id=e.pointerId;
  root.setPointerCapture(id);
  contacts.add(id);
  if(!disc){send(id,key.dataset.pad,e.timeStamp);return}
  const {left,top,width,height}=disc.getBoundingClientRect();
  stick={id,cx:left+width/2,cy:top+height/2,r:width/2,code:null};
  move(id,e);
 };
 root.onpointermove=e=>{
  if(stick?.id!==e.pointerId)return;
  // Fast rolls can cross several sectors in one rendered frame.
  const samples=e.getCoalescedEvents?.();
  if(samples)for(const sample of samples)move(e.pointerId,sample);
  move(e.pointerId,e);
 };
 root.onpointerup=root.onpointercancel=root.onlostpointercapture=e=>release(e.pointerId,e.timeStamp);
 root.oncontextmenu=e=>e.preventDefault();
 root.onclick=e=>{
  // Only assistive activation needs a click fallback. A physical tap was
  // already recorded at pointerdown/up, without waiting for a click.
  if(e.detail!==0||e.pointerType)return;
  const code=e.target.closest('[data-pad]')?.dataset.pad;
  if(code){send('activate',code,e.timeStamp);send('activate',null,e.timeStamp)}
 };
 return {
  release(){for(const id of contacts)release(id)},
  reset(){contacts.clear();stick=null}
 };
}

export function touchPad(root,send){
 const disc=root.querySelector('.padDisc');
 for(const [i,code] of compass.entries()){
  const button=document.createElement('button');
  button.dataset.pad=code;
  button.setAttribute('aria-label',arrows[dirs[code]]);
  button.style.setProperty('--turn',i*45+'deg');
  button.innerHTML=arrowIcon;
  disc.append(button);
 }
 const buttons=new Map();
 for(const b of root.querySelectorAll('button')){
  if(b.dataset.role)b.dataset.pad=canonicalKeys[b.dataset.role];
  buttons.set(b.dataset.pad,b);
 }
 const contacts=trackContacts(root,send);
 function mark(code,down){
  const b=buttons.get(code);
  if(b)b.setAttribute('aria-pressed',String(down));
 }
 return {...contacts,mark,reset(){
  contacts.reset();
  for(const key of buttons.keys())mark(key,false);
 }};
}
