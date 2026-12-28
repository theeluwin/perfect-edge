// One set of volume controls, including the mix and storage listeners in
// music-ui.mjs. Only the home screen opens a modal dialog.
const $=id=>document.getElementById(id);

export function utilityPanels({mode,open,camera}){
 const sound=$('soundView'),view=$('cameraPanel');
 const audioButton=$('soundControls'),viewButton=$('camera');
 const compact=()=>mode()==='practice'||mode()==='plan'||mode()==='badge';
 let active=null;
 audioButton.setAttribute('aria-controls',sound.id);
 audioButton.setAttribute('aria-haspopup','dialog');
 viewButton.setAttribute('aria-haspopup','dialog');
 view.setAttribute('role','dialog');
 view.setAttribute('aria-labelledby','cameraHeading');
 view.querySelector('h2').id='cameraHeading';

 function place(){
  if(!active)return;
  const {panel,button}=active;
  const rect=button.getBoundingClientRect();
  const left=rect.left+(rect.width-panel.offsetWidth)/2;
  panel.style.left=Math.max(8,Math.min(left,window.innerWidth-panel.offsetWidth-8))+'px';
  panel.style.setProperty('--panelTop',Math.ceil(rect.bottom+11)+'px');
 }
 function close(){
  if(!active)return;
  const {panel,button}=active;
  active=null;
  button.setAttribute('aria-expanded','false');
  if(panel===sound){
   sound.close();
   sound.classList.remove('flyout');
   sound.style.removeProperty('left');
   sound.style.removeProperty('--panelTop');
  }else view.hidden=true;
 }
 function toggle(button,panel,keyboard){
  const same=active?.panel===panel;
  close();
  if(same)return;
  if(!compact()){
   if(panel===sound)open('soundView');
   return;
  }
  active={button,panel};
  button.setAttribute('aria-expanded','true');
  if(panel===sound){
   sound.classList.add('flyout');
   sound.show();
  }else{
   camera.sync();
   view.hidden=false;
  }
  place();
  if(keyboard)(panel===sound?$('musicVolume'):$('autoView')).focus({preventScroll:true});
  // show() can focus the close button, which would turn the next jump
  // into a button press even when the player opened the panel by mouse.
  else if(panel.contains(document.activeElement))document.activeElement.blur();
 }
 audioButton.onclick=e=>toggle(audioButton,sound,e.detail===0);
 viewButton.onclick=e=>toggle(viewButton,view,e.detail===0);
 $('camClose').onclick=()=>{close();viewButton.focus({preventScroll:true})};
 sound.querySelector('.close').onclick=close;
 window.addEventListener('resize',place);
 document.addEventListener('pointerdown',e=>{
  if(active&&!active.panel.contains(e.target)&&!active.button.contains(e.target))close();
 });
 document.addEventListener('keydown',e=>{
  if(!active)return;
  if(e.key==='Escape'){
   const {button}=active;
   e.preventDefault();e.stopPropagation();
   close();button.focus({preventScroll:true});
  }else if(active.panel.contains(e.target)&&(
   (e.code==='Space'&&e.target.matches('button,input'))||
   (e.code.startsWith('Arrow')&&e.target.matches('input'))
  ))e.stopPropagation();
 });
 // Keep keyboard focus on a slider when navigating with keys.
 sound.addEventListener('click',e=>{
  if((e.detail||!document.documentElement.classList.contains('tabNav'))&&e.target.matches('input'))e.target.blur();
 });
 for(const panel of [view,sound])panel.addEventListener('pointerup',e=>{
  if(active&&e.target.matches('input,button'))e.target.blur();
 });
 return {close};
}
