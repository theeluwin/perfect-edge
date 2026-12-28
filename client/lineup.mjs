import {backdropClicks} from './ui.mjs';

// Keep each unchanged row, including its native focus and scroll anchor.
// When the list length changes a single batched rebuild costs less than a
// series of insertions. Simple selection never re-runs the simulation.
export function lineup(list,{observe=true}={}){
 let previous=[],selected=-1;
 function update(markup,index,empty){
  const top=list.scrollTop;
  if(markup.length&&markup.length===previous.length&&list.children.length===markup.length){
   for(let i=0;i<markup.length;i++){
    if(markup[i]!==previous[i])list.children[i].outerHTML=markup[i];
   }
  }else list.innerHTML=markup.length?markup.join(''):empty;
  previous=markup;
  selected=index;
  list.scrollTop=top;
 }
 function select(index){
  if(index===selected)return;
  for(const i of [selected,index]){
   const row=list.children[i];if(!row)continue;
   // Sequence rows are buttons themselves. Program rows also contain
   // independent score and delete controls outside the selection button.
   const button=row.querySelector('[data-id]')||row;
   if(button!==row)row.classList.toggle('sel',i===index);
   button.setAttribute('aria-pressed',String(i===index));
   // Account for class & aria mutations on the next content diff.
   previous[i]=null;
  }
  selected=index;
 }
 function reveal(){
  const row=list.children[selected];if(!row||!list.clientHeight)return;
  const box=list.getBoundingClientRect(),item=row.getBoundingClientRect();
  if(item.top<box.top+3)list.scrollTop+=item.top-box.top-3;
  else if(item.bottom>box.bottom-3)list.scrollTop+=item.bottom-box.bottom+3;
 }
 // Orientation, font load and a taller detail panel all change the visible range.
 if(observe&&globalThis.ResizeObserver)new ResizeObserver(reveal).observe(list);
 return {update,select,reveal};
}

// A tap chooses an element. Only the subsequent position button inserts it.
// Mouse dragging and keyboard drag/drop stay available on larger screens.
export const compactEditor=()=>!!globalThis.matchMedia?.(
 '(any-pointer: coarse), (max-width: 730px), (max-width: 1024px) and (max-height: 540px)'
).matches;

export function insertionDialog({palette,dialog,selection,insert}){
 const backdrop=backdropClicks(dialog);
 let pending;
 palette.addEventListener('click',event=>{
  const button=event.target.closest('[data-add]');
  if(!button||event.defaultPrevented||dialog.open)return;
  const cursor=selection();
  if(!cursor)return;
  const {index,anchor}=cursor;
  pending={key:button.dataset.add,index};
  dialog.querySelector('[data-item]').textContent=button.textContent.trim();
  dialog.querySelector('[data-anchor]').textContent=anchor;
  for(const b of dialog.querySelectorAll('[data-place]')){
   b.hidden=(b.dataset.place==='first')===!!anchor;
  }
  dialog.showModal();
 });
 dialog.addEventListener('click',e=>{
  if(backdrop(e)||e.target.closest('.close'))return dialog.close();
  const place=e.target.closest('[data-place]')?.dataset.place;
  if(!pending||!place)return;
  const {key,index}=pending;
  pending=null;dialog.close();
  insert(key,place==='first'?0:index+Number(place==='after'));
 });
}
