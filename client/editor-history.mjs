// The draft owns the full program, including any timings adjusted by a
// change. Keep the selection, music and these edits together in one step.
export function editorHistory({page,undo,redo,depth,read,restore}){
 const past=[],future=[];
 function sync(){
  undo.disabled=!past.length;
  redo.disabled=!future.length;
 }
 function checkpoint(){
  past.push(structuredClone(read()));
  if(past.length>depth)past.shift();
  future.length=0;
  sync();
 }
 function move(source,target){
  if(!source.length)return;
  target.push(structuredClone(read()));
  restore(source.pop());
  sync();
 }
 undo.onclick=()=>move(past,future);
 redo.onclick=()=>move(future,past);
 page.addEventListener('keydown',e=>{
  // Preserve native undo while editing a title, duration or search query.
  if(e.defaultPrevented||e.isComposing||e.altKey||!(e.ctrlKey||e.metaKey)||
     e.target.closest('dialog,input:not([type=checkbox],[type=radio],[type=range]),textarea,[contenteditable]'))return;
  const action=e.code==='KeyZ'?(e.shiftKey?redo:undo):e.ctrlKey&&e.code==='KeyY'?redo:null;
  if(!action)return;
  e.preventDefault();
  if(!e.repeat&&!action.disabled)action.click();
 });
 sync();
 checkpoint.clear=()=>{past.length=0;future.length=0;sync()};
 return checkpoint;
}
