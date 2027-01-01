// Names refer to symbols declared in index.html. The adjacent caption or
// the containing button supplies the accessible name.
export const icon=id=>'<svg aria-hidden="true"><use href="#'+id+'"/></svg>';

export const recordBadge=label=>'<span class="personalRecord">'+icon('bestMedal')+label+'</span>';

// A scrollbar hit and a drag ending outside a dialog can both deliver a
// click to the dialog itself. Dismiss only a press and release on its backdrop.
export function backdropClicks(dialog){
 function outside(e){
  if(e.target!==dialog)return false;
  const {left,right,top,bottom}=dialog.getBoundingClientRect();
  return e.clientX<left||e.clientX>=right||e.clientY<top||e.clientY>=bottom;
 }
 let pressed=false;
 dialog.addEventListener('pointerdown',e=>{pressed=outside(e)},true);
 // Respect an explicit native dismissal policy even on touch browsers
 // without closedby support. Unmarked dialogs keep the app's default.
 return e=>e.target===dialog&&(!e.detail||pressed&&outside(e))&&
  !['closerequest','none'].includes(dialog.getAttribute('closedby'));
}

// Pair colour with a localized name or a notation code that includes I/O.
export function bladeTag(edge,label){
 const kind=edge==='Inside'?'in':edge==='Outside'?'out':'flat';
 return '<span class="bladeTag" data-edge="'+kind+'">'+label+'</span>';
}

// Use the input ID as the target: a closing phrase can have two steppers.
export function numberStepper({id,label,name=label,min,max,value,step=.1,titles}){
 const auto=value==='';
 const adjust=dir=>{
  const sign=dir<0?'−':'+',title=titles?.[dir]||name+' '+sign+step;
  const disabled=auto||(dir<0?value<=min:value>=max);
  return '<button type="button" data-nudge="'+dir+'" aria-controls="'+id+'" aria-label="'+title+'"'+
   (disabled?' disabled':'')+'>'+sign+'</button>';
 };
 return '<div class="valueTools"><label for="'+id+'">'+label+'</label>'+adjust(-1)+
  '<input id="'+id+'" type="number" aria-label="'+name+'" min="'+min+'" max="'+max+'" step="'+step+
  '" inputmode="'+(step===1?'numeric':'decimal')+'" value="'+value+'"'+
  (auto?' disabled placeholder="—"':'')+'>'+adjust(1)+'</div>';
}

// Keep major marks separate from native steps so browsers cannot snap
// past a tenth. Each mark is one whole second or one stroke.
export function valueScale(id,label,min,max,value,step=.1){
 if(max<=min)return '';
 const divisions=Math.max(1,Math.round(max-min));
 const ticks='<i>'+min+'</i>'+'<i></i>'.repeat(divisions-1)+'<i>'+max+'</i>';
 return '<input type="range" class="valueScale" id="'+id+'" aria-label="'+label+'" min="'+min+
  '" max="'+max+'" step="'+step+'" value="'+value+'"><div class="scaleTicks" aria-hidden="true">'+ticks+'</div>';
}
