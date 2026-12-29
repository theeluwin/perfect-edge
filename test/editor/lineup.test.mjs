import test from 'node:test';
import assert from 'node:assert/strict';
import {StubElement,installGlobal,documentFixture} from '../support/browser.mjs';
import {lineup,insertionDialog} from '../../client/lineup.mjs';
import {families} from '../../client/generated/interface.mjs';
import {familyIcon} from '../../client/families.mjs';
import {emblem} from '../../client/badges.mjs';
import {createReadouts} from '../../client/readouts.mjs';

test('all six badge engravings use the same paths as program controls',()=>{
 const paths=new Set();
 for(const [id,{label,path}] of Object.entries(families)){
  assert.ok(familyIcon(label).includes('d="'+path+'"'));
  assert.ok(emblem(id,new Set()).includes('d="'+path+'"'));
  paths.add(path);
 }
 assert.equal(paths.size,6);
});

test('selection keeps the rows and updates both accessibility states, a data change redraws only affected rows',()=>{
 const changes=[],toggles=[];
 const list={scrollTop:32,clientHeight:100,getBoundingClientRect:()=>({top:10,bottom:110}),
  set innerHTML(value){
   changes.push('all');
   this.children=Array.from(value,(_,i)=>({
    set outerHTML(html){changes.push([i,html])},
    classList:{toggle:(cls,on)=>toggles.push([i,cls,on])},
    button:new StubElement(),querySelector(){return this.button},
    getBoundingClientRect:()=>({top:10+i*40,bottom:50+i*40})
   }));
  }
 };
 const rows=lineup(list);
 rows.update(['a','b','c','d'],0);
 rows.update(['a','b','c','e'],0);
 assert.deepEqual(changes,['all',[3,'e']]);
 assert.equal(list.scrollTop,32);
 rows.select(2);rows.select(2);rows.reveal();
 assert.equal(list.scrollTop,55);
 assert.deepEqual(toggles,[[0,'sel',false],[2,'sel',true]]);
 assert.equal(list.children[0].button['aria-pressed'],'false');
 assert.equal(list.children[2].button['aria-pressed'],'true');
 assert.equal(changes.length,2);
 rows.update(['a','b','c','e'],2);
 assert.deepEqual(changes.slice(2),[[0,'a'],[2,'c']]);
});

test('mouse, touch and pen insertion is explicit, supports an empty program and both sides of an anchor',t=>{
 installGlobal(t,'matchMedia',()=>({matches:false}));
 const add=[],item={dataset:{add:'Lz'},textContent:'Lutz'};
 let state={index:0,anchor:''};
 const places=['first','before','after'].map(place=>new StubElement({place}));
 const palette={addEventListener(_,fn){this.tap=fn}};
 const dialog=Object.assign(new StubElement(),palette,{showModal(){this.open=true},close(){this.open=false},
  querySelector:()=>({}),querySelectorAll:()=>places});
 insertionDialog({palette,dialog,selection:()=>state,insert:(...args)=>add.push(args)});
 const pick=pointerType=>palette.tap({pointerType,target:{closest:()=>item}});
 const click=place=>dialog.tap({target:{closest:s=>s==='[data-place]'&&places[place]}});
 pick('mouse');assert.ok(dialog.open);dialog.tap({target:dialog});assert.deepEqual(add,[]);
 pick('touch');assert.ok(dialog.open);assert.deepEqual(places.map(b=>b.hidden),[false,true,true]);
 dialog.tap({target:dialog});assert.ok(!dialog.open);assert.deepEqual(add,[]);
 pick('pen');click(0);
 state={index:3,anchor:'0:32 · 3T'};
 pick('touch');assert.deepEqual(places.map(b=>b.hidden),[true,false,false]);
 click(1);pick('touch');click(2);
 assert.deepEqual(add,[['Lz',0],['Lz',3],['Lz',4]]);
});

test('the playback sidebar follows a seek made while the list was hidden',t=>{
 const get=documentFixture(t),moves=get('moves');
 let resize;
 installGlobal(t,'ResizeObserver',class{constructor(fn){resize=fn}observe(el){assert.equal(el,moves)}});
 moves.clientHeight=0;moves.offsetTop=50;moves.scrollTop=0;
 moves.children=[410,500].map(offsetTop=>Object.assign(new StubElement(),{offsetTop,offsetHeight:40}));
 const view=createReadouts(get,()=>{});
 view.select(0);
 assert.equal(moves.scrollTop,0);
 moves.clientHeight=200;resize();
 assert.equal(moves.scrollTop,280);
 moves.clientHeight=66;resize();
 assert.equal(moves.scrollTop,347);
 moves.clientHeight=35;resize();
 assert.equal(moves.scrollTop,360);
 const highlights=()=>moves.children.filter(row=>row.getAttribute('aria-current')==='step');
 assert.deepEqual(highlights(),[moves.children[0]]);
 view.select(1);
 assert.deepEqual(highlights(),[moves.children[1]]);
 view.select(-1);
 assert.deepEqual(highlights(),[]);
});

test('a sequence row is a selectable button and only its changed neighbors need new markup',()=>{
 const list=new StubElement(),changed=[];
 const rows=lineup(list,{observe:false});
 rows.update(['a','b','c','d'],0);
 list.children=Array.from('abcd',(_,i)=>{
  const row=new StubElement();
  row.querySelector=()=>null;
  Object.defineProperty(row,'outerHTML',{set:()=>changed.push(i)});
  return row;
 });
 rows.select(1);
 assert.equal(list.children[0].getAttribute('aria-pressed'),'false');
 assert.equal(list.children[1].getAttribute('aria-pressed'),'true');
 rows.update(['a','b','c!','d'],1);
 assert.deepEqual(changed,[0,1,2]);
});
