import test from 'node:test';
import assert from 'node:assert/strict';
import {catalogue} from '../../client/plush-catalogue.mjs';
import {plushAlbum} from '../../client/plush-album.mjs';
import {toys,presentPlushes} from '../../client/ceremony.mjs';
import {documentFixture,StubElement,installGlobal} from '../support/browser.mjs';
import {setLocale} from '../../client/i18n.mjs';
import {isolateLocale} from '../support/locale.mjs';
import {finished,storage} from './fixtures.mjs';

test.beforeEach(isolateLocale);

test('boot prepares one sheet and changing views never redraws the thumbnails',async t=>{
 let tiles=0,decoded=0,labels=0,url;
 const context=new Proxy({},{get:(_,method)=>()=>{if(method==='setTransform')tiles++}});
 class Tile extends StubElement{
  setAttribute(key,value){
   if(this.type==='button'&&key==='aria-label')labels++;
   super.setAttribute(key,value);
  }
  getContext(){return context}
  toBlob(done){done(new Blob())}
 }
 installGlobal(t,'Image',class{async decode(){decoded++;url=this.src}});
 t.after(()=>URL.revokeObjectURL(url));
 const $=documentFixture(t,Tile),album=plushAlbum({$,...storage(),open(){}}),grid=$('plushGrid');
 await Promise.all([album.preload(),album.preload()]);
 assert.equal(tiles,100);assert.equal(decoded,1);
 assert.equal(grid.style['--plush-sheet'],'url("'+url+'")');
 assert.equal(labels,100);
 $('homePlush').onclick();
 assert.equal(labels,100);
 const original=grid.children.slice();
 const all=grid.children.map(button=>button.lastElementChild);
 assert.equal(new Set(all.map(node=>node.style.backgroundPosition)).size,100);
 // A title without a qualifier must clear the previous selection's detail.
 for(const id of ['spin-changeCombo','chain-2A-2A','arm-tanoL','jump-1T']){
  const item=catalogue.find(x=>x.id===id);
  const button=grid.children[catalogue.indexOf(item)];
  grid.onclick({target:{closest:()=>button}});
  assert.equal($('plushGoal').textContent,item.title());
  assert.equal($('plushGoalDetail').textContent,item.detail());
  assert.ok(button['aria-label'].endsWith(item.label()));
 }
 album.dismiss();
 const run=finished('three');
 album.finish(run,run.game);
 $('matchPlush').onclick();
 assert.equal(labels,102); // One step plus the completed short program.
 const slot=catalogue.findIndex(item=>item.id==='step-three');
 assert.equal(grid.children[0],original[slot]);
 assert.equal(grid.children[0].lastElementChild,all[slot]);
 assert.match(grid.children[0]['aria-label'],/New Plush/);
 assert.match(grid.children[0].className,/plushDot/);
 album.dismiss();
 $('homePlush').onclick();
 assert.equal(grid.children[slot],original[slot]);
 assert.doesNotMatch(grid.children[slot].className,/plushDot/);
 assert.match(grid.children[slot].className,/owned/);
 album.dismiss();
 setLocale('ko');album.refresh();$('homePlush').onclick();
 assert.match(grid.children[slot]['aria-label'],/수집 완료/);
 assert.equal(grid.children[slot],original[slot]);
 assert.equal(tiles,100);assert.equal(decoded,1);
});

test('the result and home album share the same progress and quiet one-time notification',async t=>{
 const context=new Proxy({},{get:()=>()=>{}});
 class Tile extends StubElement{
  getContext(){return context}
  closest(){return this}
  scrollIntoView(){}
 }
 const $=documentFixture(t,Tile),data=storage(),configure=()=>plushAlbum({$,...data,open:id=>assert.equal(id,'plushView')});
 const view=configure(),match=$('matchPlush'),home=$('homePlush'),grid=$('plushGrid'),tabs=$('plushTabs');
 await view.preload(); // Canvas fallback without toBlob.
 const run=finished('three','three');
 view.finish(run,run.game);
 assert.equal(match.hidden,false);
 assert.match(match.title,/New Plush/);
 match.onclick();
 assert.equal(grid.length,100);
 assert.equal(tabs.children[0]['aria-pressed'],'true');
 assert.match(grid.children[0].className,/plushDot/);
 assert.match(grid.children[1].className,/plushDot/);
 assert.doesNotMatch(grid.children[2].className,/plushDot/);
 assert.equal($('plushCount').textContent,'2 / 100');
 const choose=key=>tabs.onclick({target:tabs.children.find(b=>b.dataset.key===key)});
 choose('match');
 assert.equal(grid.length,2);
 assert.match(grid.children[0]['aria-label'],/Mouse/);
 assert.match(grid.children[1]['aria-label'],/Red Panda/);
 grid.onclick({target:grid.children[1]});
 assert.equal($('plushName').textContent,'Red Panda');
 for(const [category,count] of [['jump',40],['spin',28],['step',12],['other',20],['owned',2]]){
  choose(category);
  assert.equal(grid.length,count);
 }
 view.dismiss();view.reset();
 assert.equal(match.hidden,true);
 const reload=configure();
 assert.doesNotMatch(home.title,/New Plush/);
 home.onclick();
 assert.equal($('plushCount').textContent,'2 / 100');
 assert.ok(tabs.children.every(b=>b.dataset.key!=='match'));
 choose('owned');
 assert.ok(grid.children.every(b=>!b.className.includes('plushDot')));
 reload.dismiss();
 const again=finished('three');
 reload.finish(again,again.game);
 assert.doesNotMatch(match.title,/New Plush/);
 const newRun=finished('three','counter');
 reload.finish(newRun,newRun.game);
 reload.reset();
 assert.match(home.title,/New Plush/);
 home.onclick();
 assert.match(grid.children[0].className,/plushDot/);
 assert.doesNotMatch(grid.children[1].className,/plushDot/);
 reload.dismiss();
});

test('the two depth passes reuse one transparent tile per gift and keep its floor shadow separate',async t=>{
 const calls=[],shadows=[];
 const context=new Proxy({drawImage:(...args)=>calls.push(args),ellipse:(...args)=>shadows.push(args)},
  {get:(obj,key)=>obj[key]??(()=>{})});
 class Tile extends StubElement{
  getContext(){return context}
  toBlob(done){done(new Blob())}
 }
 installGlobal(t,'Image',class{async decode(){t.after(()=>URL.revokeObjectURL(this.src))}});
 const $=documentFixture(t,Tile),album=plushAlbum({$,...storage(),open(){}});
 await album.preload();
 const g={ceremony:215},stage={c:context,w:960,h:540,frame:{x:480,y:340,scale:1.5,C:{depth:.35}}};
 const items=catalogue.filter((_,i)=>i%9===0);
 const {throws:layout}=presentPlushes(g,items.map(a=>a.art),()=>.5);
 shadows.length=0;
 for(const layer of ['behind','front'])toys(stage,g,layer,album.drawGift);
 assert.equal(calls.length,12);
 assert.equal(shadows.length,12);
 const tile=calls[0][3];
 assert.deepEqual(calls.map(([,x,y])=>x/tile+10*y/tile),
   layout.map(gift=>catalogue.findIndex(a=>a.art===gift.kind)));
 assert.equal(new Set(calls.map(([image])=>image)).size,1);
});

test('a failed decode still renders ice gifts and the book, then releases the unusable URL',async t=>{
 let ellipses=0;
 const context=new Proxy({},{get:(_,key)=>()=>{if(key==='ellipse')ellipses++}});
 class Tile extends StubElement{
  getContext(){return context}
  toBlob(done){done(new Blob())}
 }
 const revoke=t.mock.method(URL,'revokeObjectURL');
 installGlobal(t,'Image',class{async decode(){throw Error('decode failed')}});
 const $=documentFixture(t,Tile),album=plushAlbum({$,...storage(),open(){}});
 await album.preload();
 assert.equal(revoke.mock.callCount(),1);
 $('homePlush').onclick();
 assert.equal($('plushGrid').length,100);
 ellipses=0;
 album.drawGift(context,0,0,1,0,'wolf-3');
 assert.ok(ellipses>0);
});
