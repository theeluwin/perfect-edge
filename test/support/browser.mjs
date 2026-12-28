// Restore any previous environment, even when a test fails midway.
export function installGlobal(t,name,value){
 const previous=Object.getOwnPropertyDescriptor(globalThis,name);
 Object.defineProperty(globalThis,name,{configurable:true,writable:true,value});
 t.after(()=>{
  if(previous)Object.defineProperty(globalThis,name,previous);
  else delete globalThis[name];
 });
}

export class StubElement {
 constructor(dataset={}){
  this.dataset=dataset;
  this.children=[];
  this.value=this.textContent='';
  this.style={setProperty(key,value){this[key]=value}};
  this.classList={toggle(){},add(){},remove(){},contains(){return false}};
 }
 get lastElementChild(){return this.children.at(-1)}
 get length(){return this.children.length}
 append(...items){this.children.push(...items)}
 replaceChildren(...items){this.children=items}
 addEventListener(){}
 setAttribute(key,value){this[key]=value}
 getAttribute(key){return this[key]}
 removeAttribute(key){delete this[key]}
 querySelectorAll(){return []}
 setPointerCapture(){}
 blur(){}
}

// Only provide the elements a test requests. Specialized hit testing and
// event behavior belong to the suite that exercises those interactions.
export function documentFixture(t,Element=StubElement){
 const nodes=new Map();
 const get=id=>{
  if(!nodes.has(id))nodes.set(id,new Element());
  return nodes.get(id);
 };
 installGlobal(t,'document',Object.assign(new Element(),{
  getElementById:get,createElement:()=>new Element()
 }));
 installGlobal(t,'Option',class{
  constructor(text,value){this.text=this.textContent=text;this.value=value}
 });
 return get;
}

export function memoryStorage(){
 const values=new Map();
 return {
  get length(){return values.size},
  key:i=>[...values.keys()][i],
  getItem:key=>values.get(key)??null,
  setItem:(key,value)=>values.set(key,value),
  removeItem:key=>values.delete(key)
 };
}
