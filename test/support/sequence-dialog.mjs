import {documentFixture,StubElement} from './browser.mjs';

export function sequenceFixture(t,edit,source){
 class Element extends StubElement{
  addEventListener(type,handler){this[type]=handler}
  querySelector(selector){return get(selector)}
  focus(){}
  before(node){this.previous=node}
  close(){this.open=false}
  showModal(){this.open=true}
 }
 const get=documentFixture(t,Element),commits=[];
 document.body=get('body');
 edit([source],0,{},item=>commits.push(item));
 const dialog=document.body.children[0];
 const control=op=>get('[data-step-op="'+op+'"]');
 function click(dataset){
  const button={dataset,closest:()=>button};
  dialog.onclick({target:button});
 }
 function type(selector,value){
  const target=get(selector);
  target.value=String(value);
  dialog.input({target});
  dialog.focusout({target});
  return String(target.value);
 }
 return {dialog,get,control,click,type,commits};
}
