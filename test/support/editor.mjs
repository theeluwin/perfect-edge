import assert from 'node:assert/strict';
import {documentFixture,StubElement} from './browser.mjs';
import {planner} from '../../client/builder.mjs';

export function editorFixture(t,draft){
 const snapshots=[],previews=[],chimes=[];
 let chooseMusic;
 class Fake extends StubElement {
  listeners={};
  addEventListener(type,fn){this.listeners[type]=fn}
  querySelector(sel){
   if(sel==='.close'||sel==='.editBar b'||sel==='.warn')return new Fake();
   return null;
  }
  querySelectorAll(){return this.children}
  getBoundingClientRect(){return {height:40,top:this.dataset.row*40,bottom:(this.dataset.row+1)*40}}
  close(){}
  scrollIntoView(){}
  closest(){return this}
 }
 const node=documentFixture(t,Fake);
 const hooks={
  open(id){assert.equal(id,'planner')},
  chime:kind=>chimes.push(kind),
  soundPanel:{
   attach(target,change){chooseMusic=change;return (_,id)=>node(target).value=id},
   silence(){},suspend(){}
  },
  saved:key=>key==='program'?draft:null,
  save(key,state){assert.equal(key,'program');snapshots.push(structuredClone(state));return true},
  start(...args){previews.push(args)}
 };
 const studio=planner(hooks);
 studio.open();
 const event=(target,y)=>({target,clientY:y,dataTransfer:{setData(){}},preventDefault(){}});
 return {studio,node,previews,chimes,chooseMusic,soundPanel:hooks.soundPanel,snap:()=>snapshots.at(-1),Fake,event};
}
