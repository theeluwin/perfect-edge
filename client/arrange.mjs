// A drop points to one of N+1 gaps. Removing an existing row shifts
// every subsequent gap one place toward the start of the list.
export function insertionIndex(length,gap,source=null){
 if(!Number.isInteger(gap)||gap<0||gap>length)return -1;
 if(source==null)return gap;
 if(!Number.isInteger(source)||source<0||source>=length)return -1;
 const at=gap>source?gap-1:gap;
 return at===source?-1:at;
}
export function arrange({list,palette,insert,move,scrollArea,announce}){
 let drag=null,mark=null;
 const unmark=()=>{
  mark?.classList.remove('beforeDrop','afterDrop');
  mark=null;
 };
 function end(){
  if(drag?.keyboard)announce?.(null);
  unmark();drag?.node.classList.remove('heldRow');drag=null;
 }
 function start(e,node,source,element){
  if(!node)return;
  end();drag={node,source,element};
  e.dataTransfer.effectAllowed=source==null?'copy':'move';
  e.dataTransfer.setData('text/plain',node.textContent.trim());
  node.classList.add('heldRow');
 }
 if(palette){
  palette.ondragstart=e=>{
   const node=e.target.closest('[data-add]');
   start(e,node,null,node?.dataset.add);
  };
  palette.ondragend=end;
  // Keyboard drag has a separate pick-up and drop. A pointer click or tap
  // never changes the program, including a cancelled pointer drag.
  palette.onkeydown=e=>{
   const node=e.target.closest('[data-add]');
   if(!node||e.altKey||e.metaKey||e.ctrlKey)return;
   const press=e.key==='Enter'||e.key===' ';
   if(!drag&&!press)return;
   if(drag&&(!drag.keyboard||node!==drag.node))return;
   if(!press&&!['ArrowUp','ArrowDown','Home','End','Escape'].includes(e.key))return;
   e.preventDefault();
   if(press&&e.repeat)return;
   if(e.key==='Escape'){end();return}
   const rows=[...list.querySelectorAll('[data-row]')];
   if(!drag){
    const selected=rows.findIndex(row=>row.classList.contains('sel'));
    drag={node,keyboard:true,source:null,element:node.dataset.add,gap:selected<0?rows.length:selected+1};
    node.classList.add('heldRow');
   }else if(press){
    commit(rows,drag.gap);
    return;
   }else{
    const delta=e.key==='ArrowUp'?-1:1;
    drag.gap=e.key==='Home'?0:e.key==='End'?rows.length:Math.max(0,Math.min(rows.length,drag.gap+delta));
   }
   announce?.(drag.gap);
   showGap(rows,drag.gap);
   mark?.scrollIntoView({block:'nearest'});
  };
  palette.addEventListener('focusout',()=>{if(drag?.keyboard)end()});
 }
 list.ondragstart=e=>{
  const node=e.target.closest('[data-row]');
  start(e,node,Number(node?.dataset.row));
 };
 function find(e){
  // Row midpoints remain ordered even with wrapped labels.
  const rows=drag.rows??=Array.from(list.querySelectorAll('[data-row]'));
  let lo=0,hi=rows.length;
  while(lo<hi){
   const mid=(lo+hi)>>>1;
   const box=rows[mid].getBoundingClientRect();
   if(e.clientY<box.top+box.height/2)hi=mid;
   else lo=mid+1;
  }
  return {rows,gap:lo};
 }
 list.ondragover=e=>{
  if(!drag)return;
  e.preventDefault();e.dataTransfer.dropEffect=drag.source==null?'copy':'move';
  const box=list.getBoundingClientRect();
  const margin=Math.min(35,box.height/4);
  if(e.clientY<box.top+margin)list.scrollTop-=22;
  else if(e.clientY>box.bottom-margin)list.scrollTop+=22;
  const {rows,gap}=find(e);
  showGap(rows,gap);
 };
 function showGap(rows,gap){
  const anchor=rows[gap]||rows.at(-1)||list;
  const where=gap===rows.length?'afterDrop':'beforeDrop';
  if(anchor===mark&&mark.classList.contains(where))return;
  unmark();
  if(insertionIndex(rows.length,gap,drag.source)<0)return;
  mark=anchor;mark.classList.add(where);
 }
 list.ondragleave=e=>{if(!list.contains(e.relatedTarget))unmark()};
 list.ondragend=end;
 list.ondrop=e=>{
  if(!drag)return;
  e.preventDefault();
  const {rows,gap}=find(e);
  commit(rows,gap);
 };
 function commit(rows,gap){
  const {source,element}=drag;
  end();
  const at=insertionIndex(rows.length,gap,source);
  if(at===-1)return;
  if(source==null)insert(element,at);else move(source,at);
 }
 // Use captured pointer coordinates even when the browser does not
 // dispatch an HTML drop. Preserve ordinary taps on rows and actions.
 function pointer(root,selector){
  if(!root||!globalThis.PointerEvent)return;
  let start,ghost,scroll=0,moved=false;
  const clear=()=>{
   cancelAnimationFrame(scroll);scroll=0;
   ghost?.remove();ghost=null;
   if(start)start.node.draggable=true;
   start=null;end();
  };
  root.addEventListener('pointerdown',e=>{
   if(!e.isPrimary||e.button!==0)return;
   // A cancelled pan may never dispatch a click. Never suppress the next
   // tap on an action or a category after such a gesture.
   clear();moved=false;
   const node=e.target.closest(selector);
   if(!node||e.target.closest('[data-action]'))return;
   if(e.pointerType==='touch'&&root===list&&!e.target.closest('.grip,#stepList button>span'))return;
   start={node,x:e.clientX,y:e.clientY,id:e.pointerId};
   node.draggable=false;
   (e.target.closest('button')||node).setPointerCapture(e.pointerId);
  });
  const inside=(x,y)=>{
   const r=list.getBoundingClientRect();
   return x>=r.left&&x<r.right&&y>=r.top&&y<=r.bottom;
  };
  const preview=()=>{
   if(!start||!ghost)return;
   const {clientX:x,clientY:y}=start;
   // On short screens the target may start below the viewport. Pan the
   // editor only until the list is reachable, then scroll that list.
   if(scrollArea){
    const {top,bottom}=list.getBoundingClientRect(),was=scrollArea.scrollTop;
    if(y>innerHeight-40&&bottom>innerHeight)scrollArea.scrollTop+=Math.min(10,bottom-innerHeight);
    else if(y<55&&top<0)scrollArea.scrollTop-=Math.min(10,-top);
    if(was!==scrollArea.scrollTop){
     unmark();scroll=requestAnimationFrame(preview);return;
    }
   }
   if(!inside(x,y)){unmark();return}
   const top=list.scrollTop;
   list.ondragover({preventDefault(){},clientY:y,dataTransfer:{}});
   if(top!==list.scrollTop)scroll=requestAnimationFrame(preview);
  };
  root.addEventListener('pointermove',e=>{
   if(!start||start.id!==e.pointerId)return;
   const {node,x,y}=start;
   if(!moved&&Math.hypot(e.clientX-x,e.clientY-y)<6)return;
   if(!moved){
    moved=true;
    drag={node,source:root===palette?null:Number(node.dataset.row),element:node.dataset.add};
    node.classList.add('heldRow');
    ghost=document.createElement('div');ghost.className='dragCard';
    ghost.textContent=(node.querySelector('b')||node).textContent.trim();
    ghost.setAttribute('aria-hidden','true');
    (list.closest('dialog')||document.body).append(ghost);
    start.limitX=innerWidth-ghost.offsetWidth-8;
    start.limitY=innerHeight-ghost.offsetHeight-8;
   }
   start.clientX=e.clientX;start.clientY=e.clientY;
   ghost.style.left=Math.min(start.limitX,e.clientX+15)+'px';
   ghost.style.top=Math.min(start.limitY,e.clientY+12)+'px';
   cancelAnimationFrame(scroll);preview();
  });
  root.addEventListener('pointerup',e=>{
   if(!start||start.id!==e.pointerId)return;
   const commit=moved&&inside(e.clientX,e.clientY);
   if(commit)list.ondrop(e);
   clear();
  });
  for(const type of ['pointercancel','lostpointercapture'])root.addEventListener(type,e=>{
   if(start?.id===e.pointerId)clear();
  });
  root.addEventListener('click',e=>{
   if(moved&&e.detail){e.stopImmediatePropagation();e.preventDefault()}
   moved=false;
  },true);
 }
 pointer(palette,'[data-add]');pointer(list,'[data-row]');
}
