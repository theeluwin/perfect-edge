import test from 'node:test';
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import {utilityPanels} from '../../client/sound-panel.mjs';
import {StubElement,documentFixture,installGlobal} from '../support/browser.mjs';

function setup(t){
 class Element extends StubElement{
  listeners={};
  style={setProperty(key,value){this[key]=value},removeProperty(key){delete this[key]}};
  classList=new Set();
  offsetWidth=360;
  rect={left:780,width:40,bottom:53};
  hidden=true;
  open=false;
  addEventListener(key,fn){this.listeners[key]=fn}
  getBoundingClientRect(){return this.rect}
  querySelector(key){return get(key)}
  contains(node){return this===node||this.children.includes(node)}
  matches(){return true}
  focus(){document.activeElement=this}
  blur(){document.activeElement=null}
  show(){this.open=true;this.querySelector('.close').focus()}
  close(){this.open=false}
 }
 const get=documentFixture(t,Element),button=get('soundControls'),sound=get('soundView');
 sound.id='soundView';
 sound.classList.remove=key=>sound.classList.delete(key);
 sound.append(get('.close'),get('musicVolume'),get('iceVolume'));
 const stage=new Element();
 stage.innerWidth=920;
 installGlobal(t,'window',stage);
 let mode='home',sync=0;
 const modals=[];
 const panels=utilityPanels({mode:()=>mode,open:id=>modals.push(id),camera:{sync(){sync++}}});
 const click=(id,detail=1)=>get(id).onclick({detail});
 return {panels,get,sound,button,modals,click,sync:()=>sync,mode:m=>mode=m};
}

test('home keeps the modal while practice and playback use live volume controls',t=>{
 const {get,sound,button,modals,click,mode,panels}=setup(t);
 click('soundControls');
 assert.deepEqual(modals,['soundView']);
 assert.equal(sound.open,false);
 for(const m of ['practice','plan','badge']){
  mode(m);click('soundControls');
  assert.equal(sound.open,true);
  assert.ok(sound.classList.has('flyout'));
  assert.equal(button['aria-expanded'],'true');
  assert.equal(document.activeElement,null);
  const music=get('musicVolume');
  music.focus();sound.listeners.pointerup({target:music});
  assert.equal(document.activeElement,null);
  panels.close();
  assert.equal(button['aria-expanded'],'false');
  assert.equal(sound.open,false);
  assert.ok(!sound.classList.has('flyout'));
 }
 assert.equal(modals.length,1);
});

test('toolbar flyouts reposition, replace each other and consume Escape before gameplay',t=>{
 const {get,sound,button,sync,mode,click}=setup(t);
 mode('practice');click('soundControls',0);
 assert.equal(document.activeElement,get('musicVolume'));
 let captured=false;
 document.listeners.keydown({key:'ArrowRight',code:'ArrowRight',target:get('musicVolume'),stopPropagation(){captured=true}});
 assert.ok(captured);
 assert.equal(sound.style.left,'552px');
 assert.equal(sound.style['--panelTop'],'64px');
 window.innerWidth=320;sound.offsetWidth=304;
 window.listeners.resize();
 assert.equal(sound.style.left,'8px');
 document.listeners.pointerdown({target:get('iceVolume')});
 assert.ok(sound.open);
 click('camera');
 assert.equal(sound.open,false);
 assert.equal(sound.style.left,undefined);
 assert.equal(sync(),1);
 const camera=get('cameraPanel');
 assert.equal(camera.hidden,false);
 click('soundControls');
 assert.equal(camera.hidden,true);
 assert.equal(get('camera')['aria-expanded'],'false');
 let prevented=false,stopped=false;
 document.listeners.keydown({key:'Escape',preventDefault(){prevented=true},stopPropagation(){stopped=true}});
 assert.ok(prevented&&stopped);
 assert.equal(sound.open,false);
 assert.equal(document.activeElement,button);
 click('camera');document.listeners.pointerdown({target:get('canvas')});
 assert.equal(camera.hidden,true);
 click('soundControls');click('soundControls');
 assert.equal(sound.open,false);
});


test('volume uses independent integer sliders, visible readouts and rounded previous gains',async t=>{
 const {musicUI}=await import('../../client/music-ui.mjs');
 const get=documentFixture(t);
 let mix=0,saved;
 const sound={volume(){mix++}};
 function init(options){
  return musicUI(sound,{saved:()=>options,save:(key,v)=>{assert.equal(key,'audio');saved={...v}}});
 }
 const html=readFileSync(new URL('../../client/index.html',import.meta.url),'utf8');
 const buses=['musicVolume','iceVolume'];
 for(const id of buses){
  const input=html.match(new RegExp('<input id="'+id+'"[^>]*>'))[0];
  for(const attr of ['type="range"','min="0"','max="10"','step="1"'])assert.ok(input.includes(attr),id+' '+attr);
  assert.ok(html.includes('<label for="'+id+'">'));
  assert.ok(html.includes('<output id="'+id+'Out" for="'+id+'">'));
 }
 const values=()=>buses.map(id=>{
  assert.equal(get(id+'Out').value,get(id).value);
  return get(id).value;
 });
 await init({}).loaded;
 assert.deepEqual(values(),['8','7']);
 assert.equal(sound.level,.8);assert.equal(sound.foley,.7);
 await init({level:.47,foley:.93,muted:true}).loaded;
 assert.deepEqual(values(),['5','9']);
 for(const [id,n] of [['musicVolume',0],['iceVolume',10]]){
  const slider=get(id);slider.value=String(n);slider.oninput();
 }
 assert.deepEqual(values(),['0','10']);
 assert.equal(mix,2);
 assert.deepEqual(saved,{level:0,foley:1,muted:true});
});
