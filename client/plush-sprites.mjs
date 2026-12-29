import {catalogue} from './plush-catalogue.mjs';
import {drawPlush,placePlush} from './plush.mjs';

// Share one transparent atlas between CSS tiles and both ice layers. Shadows
// stay on the ground when a gift spins in mid-air. The portrait stays vector.
const edge=68,origin=.565*edge,tile=152,columns=Math.ceil(Math.sqrt(catalogue.length));
const cells=new Map(catalogue.map(({art},i)=>[art,{x:i%columns,y:Math.floor(i/columns)}]));

function preview(ctx,size,item){
 drawPlush(ctx,size*.5,size*origin/edge,size/edge,0,item.art);
}
export function paintPortrait(canvas,item){
 const ctx=canvas.getContext('2d'),size=canvas.width;
 ctx.clearRect(0,0,size,canvas.height);
 ctx.beginPath();
 ctx.ellipse(size*.5,size*.91,size*.27,size*.041,0,0,Math.PI*2);
 ctx.fillStyle='#36689924';ctx.fill();
 preview(ctx,size,item);
}

async function makeSheet(){
 const canvas=document.createElement('canvas');
 if(!canvas.toBlob)return null;
 canvas.width=canvas.height=tile*columns;
 const ctx=canvas.getContext('2d');
 for(const item of catalogue){
  const {x,y}=cells.get(item.art);
  ctx.setTransform(1,0,0,1,x*tile,y*tile);
  preview(ctx,tile,item);
 }
 const blob=await new Promise(resolve=>canvas.toBlob(resolve));
 canvas.width=0;
 if(!blob)return null;
 const image=new Image(),url=URL.createObjectURL(blob);
 try{image.src=url;await image.decode();return image}
 catch{URL.revokeObjectURL(url);return null}
}

export function plushSprites(grid){
 let sheet,loading;
 async function prepare(){
  sheet=await makeSheet().catch(()=>null);
  if(!sheet)return;
  grid.style.setProperty('--plush-sheet','url("'+sheet.src+'")');
  grid.style.setProperty('--plush-size',columns*100+'%');
 }
 function thumbnail(item){
  const node=document.createElement(sheet?'span':'canvas');
  node.className='plushThumb';
  node.setAttribute('aria-hidden','true');
  if(sheet){
   const {x,y}=cells.get(item.art),step=100/(columns-1);
   node.style.backgroundPosition=x*step+'% '+y*step+'%,center';
  }else{
   node.width=node.height=tile;
   preview(node.getContext('2d'),tile,item);
  }
  return node;
 }
 function drawGift(ctx,x,y,size,angle,id,flatten=0){
  const cell=cells.get(id);
  if(!sheet||!cell||size*edge>tile)return drawPlush(ctx,x,y,size,angle,id,flatten);
  ctx.save();
  placePlush(ctx,x,y,size,angle,flatten);
  ctx.drawImage(sheet,cell.x*tile,cell.y*tile,tile,tile,-edge*.5,-origin,edge,edge);
  ctx.restore();
 }
 return {preload:()=>loading??=prepare(),thumbnail,drawGift};
}
