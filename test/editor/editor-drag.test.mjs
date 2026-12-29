import test from 'node:test';
import assert from 'node:assert/strict';
import {documentFixture,StubElement,installGlobal} from '../support/browser.mjs';
import {arrange,insertionIndex} from '../../client/arrange.mjs';
import {entry} from '../../client/plan.mjs';
import {workspace} from '../../client/generated/session.mjs';
import {editorFixture as fixture} from '../support/editor.mjs';

test('every gap in the routine accepts new items and reorder accounts for the removed row',()=>{
 for(const n of [0,1,5,80])for(let gap=0;gap<=n;gap++){
  assert.equal(insertionIndex(n,gap),gap);
  for(let i=0;i<n;i++){
   const at=insertionIndex(n,gap,i);
   const all=Array.from({length:n},(_,j)=>j);
   const a=all.slice(0,gap).filter(j=>j!==i), b=all.slice(gap).filter(j=>j!==i);
   if(at<0)assert.deepEqual(all,[...a,i,...b]);
   else {
    all.splice(at,0,all.splice(i,1)[0]);
    assert.deepEqual(all,[...a,i,...b]);
   }
  }
 }
 for(const gap of [-1,9,1.5])assert.equal(insertionIndex(4,gap),-1);
});

test('palette drops insert at selected boundaries, clicks never append, undo covers both insertion and reorder',t=>{
 const {node,snap,Fake,event,previews}=fixture(t,{items:[entry('push'),entry('bauer')]});
 const library=node('library'),list=node('lineItems');
 const rows=n=>list.children=Array.from({length:n},(_,row)=>new Fake({row}));
 rows(2);
 library.ondragstart(event(new Fake({add:'gap'})));
 list.ondrop(event(list,39));
 const order=()=>snap().items.map(e=>e.k);
 assert.deepEqual(order(),['push','gap','bauer']);
 assert.equal(snap().index,1);
 const steps=new Fake({add:'steps'});
 library.onclick?.(event(steps));
 assert.deepEqual(order(),['push','gap','bauer']);
 rows(3);
 library.ondragstart(event(steps));
 library.ondragend();
 list.ondrop(event(list,130));
 assert.deepEqual(order(),['push','gap','bauer']);
 library.ondragstart(event(steps));
 list.ondrop(event(list,130));
 assert.deepEqual(order(),['push','gap','bauer','steps']);
 rows(4);
 list.ondragstart(event(list.children[3]));
 list.ondrop(event(list,0));
 assert.deepEqual(order(),['steps','push','gap','bauer']);
 assert.equal(snap().index,0);
 assert.match(node('editor').innerHTML,/data-edit-steps/);
 list.onclick(event(new Fake({row:3,action:'delete'})));
 assert.deepEqual(order(),['steps','push','gap']);
 node('undo').onclick();node('undo').onclick();node('undo').onclick();
 assert.deepEqual(order(),['push','gap','bauer']);
 node('undo').onclick();
 assert.deepEqual(order(),['push','bauer']);
 assert.equal(previews.length,0);
 node('playPlan').onclick();assert.equal(previews.length,1);
 assert.deepEqual(previews[0][0].items,snap().items);
});

test('a full program rejects each insertion once, still allows reordering and accepts new elements after deletion',t=>{
 const items=Array.from({length:workspace.maxElements},(_,i)=>entry(i?'gap':'push',1));
 const {node,Fake,event,snap,chimes}=fixture(t,{items});
 const library=node('library'),list=node('lineItems'),dialog=node('insertDialog');
 const target=new Fake({add:'T'}),before=snap();
 const rows=()=>list.children=snap().items.map((_,row)=>new Fake({row}));
 rows();
 const click=()=>library.listeners.click(event(target));
 const key=key=>library.onkeydown({...event(target),key});
 const drop=()=>{library.ondragstart(event(target));list.ondrop(event(list,0))};
 dialog.showModal=()=>dialog.open=true;
 dialog.querySelector=()=>new Fake();
 click();
 assert.ok(!dialog.open);
 assert.match(node('saved').textContent,new RegExp(String(workspace.maxElements)));
 drop();
 key('Enter');key('Enter');
 key('Enter');key('Escape');
 assert.match(node('saved').textContent,new RegExp(String(workspace.maxElements)));
 assert.deepEqual(chimes,['reject','reject','reject']);
 assert.equal(snap(),before);
 assert.equal(node('undo').disabled,true);
 list.ondragstart(event(list.children[0]));
 list.ondrop(event(list,90));
 assert.equal(snap().items[1].k,'push');
 assert.equal(chimes.length,3);
 list.onclick(event(new Fake({row:1,action:'delete'})));
 rows();
 click();
 assert.equal(dialog.open,true);
 const place=new Fake({place:'after'});
 place.closest=sel=>sel==='[data-place]'?place:null;
 dialog.listeners.click(event(place));
 assert.deepEqual(chimes.slice(3),['tap','confirm']);
 assert.equal(snap().items.length,workspace.maxElements);
 assert.equal(snap().items[snap().index].k,'T');
 assert.equal(node('saved').textContent,'');
});

test('dropping a spin reveals its offscreen controls on a narrow editor',t=>{
 installGlobal(t,'matchMedia',()=>({matches:true}));
 installGlobal(t,'innerHeight',568);
 const {node,snap,Fake,event}=fixture(t,{items:[]});
 node('editor').getBoundingClientRect=()=>({top:630});
 let revealed=false;
 node('editor').scrollIntoView=opts=>revealed=opts.block==='nearest';
 node('library').ondragstart(event(new Fake({add:'camel'})));
 const list=node('lineItems');
 list.ondrop(event(list,20));
 assert.deepEqual(snap().items,[entry('camel')]);
 assert.match(node('editor').innerHTML,/data-edit="pattern"/);
 assert.equal(revealed,true);
});

test('Alt plus an arrow leaves the existing sequence in place',()=>{
 const list=new StubElement(),handlers={};
 list.addEventListener=(type,fn)=>{handlers[type]=fn};
 const row=new StubElement({row:1});
 row.closest=()=>row;
 list.querySelector=()=>row;
 arrange({list,move(){assert.fail('unexpected keyboard reorder')}});
 for(const key of ['ArrowUp','ArrowDown']){
  handlers.keydown?.({key,target:row,altKey:true,preventDefault(){assert.fail('unexpected key capture')}});
 }
});

test('keyboard dragging requires an explicit pick-up and drop, and Escape cancels',t=>{
 const {node,snap,Fake}=fixture(t,{items:[entry('push',3),entry('gap',2)]});
 const list=node('lineItems'),palette=node('library'),target=new Fake({add:'Lz'});
 list.children=snap().items.map((e,row)=>new Fake({row}));
 const press=key=>palette.onkeydown({target,key,preventDefault(){}});
 const before=snap();
 press('Enter');press('ArrowUp');press('Escape');
 assert.equal(snap(),before);
 assert.equal(node('saved').textContent,'');
 press('Enter');press('Home');press('ArrowDown');
 assert.equal(snap(),before);
 press('Enter');
 assert.deepEqual(snap().items,[entry('push',3),entry('Lz',3),entry('gap',2)]);
 assert.equal(snap().index,1);
});

test('a touch drag reveals an offscreen drop zone, short taps and cancelled moves do nothing',t=>{
 let frame=null,posted=null;
 const scrollArea={scrollTop:0};
 class TouchElement extends StubElement{
  addEventListener(key,job){this[key]=job}
  closest(key){return key==='[data-add]'||key==='button'?this:null}
  querySelector(){return null}
  remove(){}
  getBoundingClientRect(){
   const top=600-scrollArea.scrollTop;
   return {left:12,right:308,top,height:180,bottom:top+180};
  }
 }
 installGlobal(t,'PointerEvent',class{});
 installGlobal(t,'innerHeight',568);installGlobal(t,'innerWidth',320);
 installGlobal(t,'requestAnimationFrame',fn=>{frame=fn;return 1});
 installGlobal(t,'cancelAnimationFrame',()=>{frame=null});
 const node=documentFixture(t,TouchElement);
 document.body=new TouchElement();
 const list=node('lineItems'),palette=node('library'),target=new TouchElement({add:'backflip'});
 arrange({list,palette,scrollArea,insert:(k,at)=>posted=[k,at]});
 const point=y=>({clientX:135,clientY:y,target,pointerId:1,button:0,isPrimary:true,pointerType:'touch',preventDefault(){}});
 palette.pointerdown(point(360));palette.pointermove(point(364));palette.pointerup(point(364));
 assert.equal(posted,null);
 palette.pointerdown(point(360));palette.pointermove(point(408));palette.pointercancel(point(408));palette.pointerup(point(544));
 assert.equal(posted,null);
 assert.equal(target.draggable,true);
 palette.pointerdown(point(360));palette.pointermove(point(544));
 for(let i=0;frame&&i<30;i++){const tick=frame;frame=null;tick()}
 assert.equal(list.getBoundingClientRect().bottom,568);
 assert.equal(posted,null);
 palette.pointerup(point(544));
 assert.deepEqual(posted,['backflip',0]);
 assert.equal(frame,null);
});
