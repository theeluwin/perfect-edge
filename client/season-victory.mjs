import {OrthographicCamera,Scene} from 'three';
import {createCharacter} from './rig/model.mjs';
import {assemble} from './rig/assemble.mjs';
import {HairPhysics} from './rig/physics.mjs';
import {SoftwareRenderer} from './rig/software.mjs';
import {ease} from './rig/motion.mjs';
import {podiumPose,addMedal} from './season-pose.mjs';
import {arenaLights} from './season-arena.mjs';
import {pointsOf} from './season.mjs';
import {t} from './i18n.mjs';

const duration=4.2;

function skater(stage,row,slot,camera){
 const place=document.createElement('li');
 place.dataset.rank=row.rank;
 place.innerHTML='<canvas aria-hidden="true"></canvas><div class="victoryBlock">'+
  '<strong>'+row.rank+'</strong></div><div class="victoryCaption"><bdi></bdi>'+
  '<span>'+pointsOf(row.total)+'</span></div>';
 place.querySelector('bdi').textContent=row.name;
 stage.append(place);
 const canvas=place.firstChild,model=assemble(createCharacter({look:row.look}));
 addMedal(model,row.rank);
 // Separate small transparent surfaces avoid allocating another WebGL
 // context, or disturbing the live skater in the rink.
 const scene=new Scene(),renderer=new SoftwareRenderer(canvas),hair=new HairPhysics(model.bones);
 scene.add(model.root);
 let last=-1,high=null;
 function draw(t){
  const still=t===duration;
  if(still!==high){
   const size=still?Math.max(430,Math.min(920,Math.round(canvas.clientHeight*devicePixelRatio*1.5))):350;
   renderer.setSize(Math.round(size*1020/1240),size);
   high=still;
  }
  podiumPose(model,slot,t);
  if(last<0||t<=last||t-last>.15)hair.reset();
  else hair.update(t-last);
  last=t;
  model.root.updateMatrixWorld(true);
  renderer.render(scene,camera);
 }
 function dispose(){
  model.skeleton.dispose();
  for(const part of model.parts){part.geometry.dispose();part.material.dispose()}
  canvas.width=canvas.height=0;
 }
 return {draw,dispose};
}

export function mountVictory(panel,ranked,chime){
 panel.innerHTML='<canvas aria-hidden="true"></canvas><canvas aria-hidden="true"></canvas>'+
  '<div class="victoryTitle"><small></small><strong></strong></div>'+
  '<ol class="victoryStage"></ol>';
 const [back,foil,title,stage]=panel.children;
 title.querySelector('small').textContent=t('International Final');
 const headline=title.querySelector('strong');
 headline.textContent=t('Champion');
 const camera=new OrthographicCamera(-510,510,1220,-20,1,15000);
 camera.position.set(0,180,4000);camera.lookAt(0,0,0);camera.updateMatrixWorld();
 const lights=arenaLights(back,foil);
 const skaters=ranked.slice(0,3).map((row,i)=>skater(stage,row,i,camera));
 const reduced=matchMedia('(prefers-reduced-motion: reduce)');
 let clock=-1,cued=false;
 function layout(){
  lights.resize(stage.offsetTop+stage.offsetHeight);
  lights.frame(Math.max(0,clock));
  const fit=Math.min(1,.94*panel.clientWidth/headline.scrollWidth);
  headline.style.setProperty('--fit',fit);
  for(const label of stage.querySelectorAll('bdi')){
   const ratio=Math.min(1,(label.parentNode.clientWidth-6)/label.scrollWidth);
   label.style.transform='scale('+ratio+')';
  }
 }
 // Use the same visible-time clock as the ordinary results. Opening a
 // sheet pauses the presentation without restarting the scene on close.
 function draw(age){
  const next=reduced.matches?duration:Math.min(duration,age/1000);
  if(next===clock)return;
  clock=next;
  const reveal=ease((clock-.76)/.59);
  stage.style.transform='scale('+(.92+.08*ease(clock/2.2))+')';
  headline.style.opacity=reveal;
  headline.style.setProperty('--rise',.15*(1-reveal)+'em');
  if(!cued&&clock>=1.07){cued=true;chime()}
  lights.frame(clock);
  for(const skater of skaters)skater.draw(clock);
 }
 function dispose(){
  watcher.disconnect();
  for(const skater of skaters)skater.dispose();
  for(const layer of [back,foil])layer.width=layer.height=0;
 }
 const watcher=new ResizeObserver(layout);
 layout();watcher.observe(panel);
 draw(0);
 return {dispose,draw,get durationMs(){return reduced.matches?0:duration*1000}};
}
