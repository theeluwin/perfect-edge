// Feet are at y=24 on the ice, in the album and on the sofa. Each row
// keeps the four outfits in the same family of natural coat colours.
import {eyeColor} from './rig/simple-palette.mjs';
const coats={
 tiger:     ['ecaa56 835539','e5ba8a 91644a','ede7da 717984','d99349 764530'],
 bear:      ['d9a574 ab7452','f1dbb9 c59771','ad8369 815c47','c79361 926143'],
 rabbit:    ['f6ecda e7c0af','efd1c8 d5968c','ccd6de 98adbf','dec6af b28972'],
 penguin:   ['475c73 34495e','828fa5 596d87','5d8188 41636d','344960 253851'],
 panda:     ['fff9ee 415062','f5ebd9 775548','f0f4f6 516775','fffaf2 363b47'],
 cat:       ['a4baba 5f7e7c','e9b578 ab7140','b7b8bc 7c7881','f3e6ca bba381'],
 chick:     ['f9d676 e2a355','f4c28a d08852','f8e7a9 e4ac52','efc45f d8903a'],
 seal:      ['d5e2e8 94afbd','c5cbd2 8b9fad','a7bcca 6e8b9d','e1e5e2 9eb4bb'],
 fox:       ['d98249 874936','d99a73 915841','e8e5d9 7a8893','bd6438 743e2a'],
 puppy:     ['f1d9b1 b98358','d4a27a 89614a','e4e7e3 586875','d0a679 815033'],
 koala:     ['9caebb 6e8291','b5acaa 8e7e79','b9c7cf 8393a3','95a1a4 607279'],
 otter:     ['b68159 875c42','daa982 916747','99806f 775846','a67452 724632'],
 squirrel:  ['c98657 945032','d8a674 a86a40','a8a39e 77716e','b56840 874630'],
 raccoon:   ['a1adb1 485560','c8b6a0 776454','c4c9c8 566371','9b9ba1 494751'],
 hedgehog:  ['e5bc8f 875d48','e3c6b3 99745d','d3c9c0 73665f','ddaf83 744b35'],
 wolf:      ['899cb0 495b70','a7a69e 736960','b1beca 596b7e','6a7c93 41516b'],
 hamster:   ['e6b476 b77b48','edc3a8 c08772','c6bcb4 988983','f4ddae c6a06e'],
 mouse:     ['b5b8c6 858e9e','e3d2c6 b89c8d','a7b6bf 778a98','c3b4b5 90787e'],
 pig:       ['f0b2a6 d3867d','e9bcb4 c18881','e3b99f bd826d','f4ccc0 d38e81'],
 cow:       ['f9f1df 535662','f5e4c6 a26a49','f3efe8 7b8993','ffefdf 744832'],
 sheep:     ['f5eed6 c59c78','ecd8c4 bf9376','e1e7e7 8495a3','ebdebd a37d5f'],
 deer:      ['ce955d 865737','dfac81 9a654a','c8bbb0 807169','b2774c 75452e'],
 elephant:  ['a4b8c8 748fa7','b1abb3 92869a','bdcbcb 859da3','92a5b6 637d93'],
 lion:      ['edb86a ad6434','e7bd94 a57454','efe3c7 bca486','dca359 965130'],
 redpanda:  ['c2724e 784337','d48a66 8f5143','b38a70 6a4a42','b45a39 6b3b32']
};
export const species=Object.freeze(Object.keys(coats));
const ribbons=['#b85448','#426c8a','#538379','#b56664','#586583'];
const eyePatches=['#818b95','#ab9280','#8b9aa7','#7e7d86'];
const cream='#fff9ed',pink='#dc9e96',ink=eyeColor(),sides=[-1,1];
const styles=new Map();
for(const [i,animal] of species.entries()){
 coats[animal].forEach((colours,variant)=>{
  const [fur,trim]=colours.split(' ').map(hex=>'#'+hex);
  const accent=ribbons[(i+variant)%ribbons.length];
  styles.set(animal+'-'+variant,{animal,variant,fur,trim,accent});
 });
}

export function placePlush(ctx,x,y,size,angle,flatten){
 ctx.translate(x,y);ctx.rotate(angle);
 ctx.scale(size*(1+.11*flatten),size*(1-.1*flatten));
}

export function drawPlush(ctx,x,y,size,angle,id,flatten=0){
 const style=styles.get(id);
 if(!style)return;
 const {animal,variant,fur,trim,accent}=style;
 const bird=animal==='penguin'||animal==='chick',seal=animal==='seal';
 const mask=animal==='panda'||animal==='raccoon';
 const beak=animal==='chick'?trim:'#e3a24f';
 const cap=variant===2,sheep=animal==='sheep';
 ctx.save();
 placePlush(ctx,x,y,size,angle,flatten);
 ctx.lineCap=ctx.lineJoin='round';
 function fill(color){ctx.fillStyle=color;ctx.fill()}
 function stroke(color,width){ctx.lineWidth=width;ctx.strokeStyle=color;ctx.stroke()}
 function oval(x,y,rx,ry,color,tilt=0){
  ctx.beginPath();ctx.ellipse(x,y,rx,ry,tilt,0,Math.PI*2);fill(color);
 }
 function disc(x,y,r,color){oval(x,y,r,r,color)}
 function rect(x,y,w,h,r,color){
  ctx.beginPath();ctx.roundRect(x,y,w,h,r);fill(color);
 }
 function line(color,width,...points){
  ctx.beginPath();ctx.moveTo(points[0],points[1]);
  for(let i=2;i<points.length;i+=2)ctx.lineTo(points[i],points[i+1]);
  if(width)stroke(color,width);else fill(color);
 }
 function curve(color,width,x,y,cx,cy,tx,ty){
  ctx.beginPath();ctx.moveTo(x,y);ctx.quadraticCurveTo(cx,cy,tx,ty);
  stroke(color,width);
 }
 // Soft tapered stripes that finish inside the coat, even on a tiny icon.
 function stripe(x,y,tx,ty,width){
  const a=Math.atan2(ty-y,tx-x),u=Math.cos(a)*width,v=Math.sin(a)*width;
  ctx.beginPath();ctx.moveTo(x-v,y+u);
  ctx.quadraticCurveTo(x-1.85*u,y-1.85*v,x+v,y-u);
  ctx.quadraticCurveTo(tx+.33*v,ty-.33*u,tx,ty);
  ctx.quadraticCurveTo(tx-.33*v,ty+.33*u,x-v,y+u);
  fill(trim);
 }
 // A few large silhouettes still read when the gift is in flight.
 switch(animal){
  case 'squirrel':
   oval(16,3,9,15,trim,.18);oval(15,2,8,13,fur,.18);
   curve(trim,1.8,13,-6,23,-10,20,4);break;
  case 'wolf':
   oval(17,7,6.2,12.5,fur,.58);oval(21,-.8,4.7,5.5,trim,.58);break;
  case 'fox':
   oval(16,7,6,13,fur,.53);oval(20,-1,4.7,6.3,cream,.53);break;
  case 'otter':curve(fur,6.5,8,15,23,19,21.5,4);break;
  case 'cat':case 'tiger':case 'raccoon':case 'redpanda':
   ctx.beginPath();ctx.moveTo(9,15);ctx.quadraticCurveTo(21.5,18,21.5,8);
   ctx.lineTo(21.5,2);stroke(fur,7);
   rect(18,6,7,2.6,.85,trim);
   disc(21.5,2,3.5,animal==='redpanda'?'#f7e1c8':trim);
   break;
  case 'mouse':curve(pink,2.1,8,17,23,18,21,8);break;
  case 'pig':
   ctx.beginPath();ctx.moveTo(12,15);
   ctx.bezierCurveTo(25,20,23,7,18.7,10);
   ctx.quadraticCurveTo(16.7,11.8,19,13);stroke(trim,2.1);break;
 }
 const darkFeet=mask||animal==='redpanda'||animal==='cow'||animal==='hedgehog'||animal==='wolf';
 oval(0,9,seal?16:13,13.8,fur);
 oval(0,12,9.3,10,cream);
 for(const s of sides){
  const wing=bird||seal;
  oval((wing?14:11.8)*s,7.4,5,wing?9:7.9,darkFeet||wing?trim:fur,(wing?-.46:.31)*s);
  if(wing)oval(8*s,20,6.4,4,bird?beak:trim,-.1*s);
  else if(sheep){
   disc(9.7*s,16.6,6.1,fur);
   oval(9.7*s,19.6,4.9,4.4,trim);
  }
  else{
   oval(10*s,18,6.5,6,darkFeet?trim:fur,-s*.1);
   oval(10*s,18.7,3.1,2.6,darkFeet?fur:trim);
  }
 }
 if(variant===0){
  line(accent,5.6,6,4,9,12);
  rect(-13,.4,26,6.2,3,accent);
 }else if(variant===1){
  for(const s of sides)oval(5.4*s,6.3,4.7,4.2,accent,-.23*s);
  disc(0,6.3,2.6,accent);
 }else if(!cap){
  for(const s of sides)line('#416b94',3.6,8*s,1,0,10);
  disc(0,12,5.3,'#efb449');
  const star=[];
  for(let i=0;i<10;i++){
   const a=i*Math.PI/5,r=i%2?1.8:4.2;
   star.push(Math.sin(a)*r,12-Math.cos(a)*r);
  }
  line(cream,0,...star);
 }
 // Pointy ears share one continuous contour with the cheeks.
 const pointy=animal==='cat'||animal==='fox'||animal==='wolf';
 const w=sheep?13:animal==='lion'||animal==='puppy'?15:
  seal||animal==='hamster'?18.6:17.5;
 if(animal==='lion'){
  oval(0,-11,21,15,trim);
  for(let i=0;i<=8;i++){
   const u=Math.PI*i/8;
   disc(Math.cos(u)*16,-9-Math.sin(u)*13,6.2,trim);
  }
 }
 if(animal==='hedgehog'){
  // A fan of soft quills around the cheeks stays visible under a hat.
  ctx.beginPath();ctx.moveTo(0,2);
  for(let i=-5;i<=5;i++){
   const a=i*.36,dx=Math.sin(a),dy=-Math.cos(a);
   ctx.lineTo(19*dx+3*dy,-9+17*dy-3*dx);
   ctx.quadraticCurveTo(26*dx,-9+24*dy,19*dx-3*dy,-9+17*dy+3*dx);
  }
  fill(trim);
 }
 if(sheep){
  oval(0,-11,18,15,fur);
  for(const s of sides){
   disc(11.5*s,-15,7.4,fur);
   disc(13*s,-7.5,6.9,fur);
   disc(9*s,-2.4,6.3,fur);
  }
 }
 for(const s of sides){
  switch(animal){
   case 'rabbit':
    oval(9*s,-23,5.4,13,fur,.22*s);oval(9*s,-24,2.6,8.6,pink,.22*s);
    break;
   case 'deer':
    line(trim,3,9*s,-19,10*s,-28,8*s,-32);
    line(trim,3,10*s,-26,15*s,-30,15*s,-33);
    oval(16*s,-18,4,7,fur,.94*s);oval(16*s,-18,2,5,cream,.94*s);
    break;
   case 'cow':
    line('#d7ab6e',3,10*s,-20,14*s,-25,14*s,-27);
    oval(17*s,-17,4,6,trim,1.1*s);
    break;
   case 'puppy':oval(16*s,-11,5.9,10.8,trim,-.33*s);break;
   case 'sheep':oval(18*s,-13.6,6.9,3.65,trim,.51*s);break;
   case 'pig':oval(13*s,-21,6.5,4.8,trim,.53*s);break;
   case 'mouse':case 'koala':case 'elephant':{
    const big=animal==='elephant',ey=big?-10:-19;
    const ex=(big?16:14)*s,r=big?9:8.8;
    oval(ex,ey,r,big?11:r,fur);
    oval(ex,ey,r-2.6,big?8:r-2.6,big?trim:animal==='mouse'?pink:cream);
    break;
   }
   case 'redpanda':
    oval(13*s,-20,6,7,cream,.52*s);oval(13*s,-20,4,4.9,trim,.52*s);break;
   case 'bear':case 'panda':case 'tiger':case 'lion':case 'otter':
   case 'hamster':case 'squirrel':case 'raccoon':case 'hedgehog':{
    const r=animal==='otter'?4.2:animal==='hamster'||animal==='hedgehog'?5:6;
    const ex=(animal==='otter'?14:12.5)*s,ey=animal==='otter'?-17:-20;
    disc(ex,ey,r,mask||animal==='tiger'?trim:fur);
    if(!mask)disc(ex,ey,r*.52,animal==='tiger'?cream:animal==='otter'?trim:pink);
    break;
   }
  }
 }
 ctx.beginPath();ctx.moveTo(-w,-9);
 if(pointy){
  const tip=animal==='cat'?-28:animal==='wolf'?-31:-30;
  ctx.bezierCurveTo(-w,-16,-16,-21,-15.5,tip+1.2);
  ctx.quadraticCurveTo(-15,tip-1.5,-13,tip);
  ctx.lineTo(-7,-23);
  ctx.quadraticCurveTo(0,-25,7,-23);
  ctx.lineTo(13,tip);
  ctx.quadraticCurveTo(15,tip-1.5,15.5,tip+1.2);
  ctx.bezierCurveTo(16,-21,w,-16,w,-9);
 }else{
  ctx.bezierCurveTo(-w,-16,-w*.7,-24,0,-24);
  ctx.bezierCurveTo(w*.7,-24,w,-16,w,-9);
 }
 ctx.bezierCurveTo(w,0,w*.52,3.4,0,3.4);
 ctx.bezierCurveTo(-w*.52,3.4,-w,0,-w,-9);
 fill(sheep?trim:fur);
 if(sheep){
  disc(0,-21.6,7.1,fur);
  for(const s of sides)disc(8*s,-20.8,6,fur);
 }
 // The hat takes the place of the forehead details. Ears, cheeks and
 // eyes keep the same positions in every outfit.
 if(!cap){
  if(animal==='cow')oval(-8.8,-17.2,4.9,3.9,trim,-.39);
  if(animal==='chick')oval(0,-24,2,4.5,fur,.42);
  if(animal==='tiger')stripe(0,-21,0,-15.4,1.85);
  for(const s of sides){
   if(pointy){
    ctx.beginPath();ctx.moveTo(9*s,-21);
    ctx.quadraticCurveTo(14*s,animal==='cat'?-28:-30,14.2*s,-18.5);
    fill(animal==='cat'?pink:trim);
   }
   switch(animal){
    case 'tiger':stripe(6.8*s,-20,5.5*s,-16,1.52);break;
    case 'cat':stripe(3.5*s,-21,3*s,-17.4,1.35);break;
    case 'redpanda':oval(8*s,-16.2,3.6,1.7,cream,.32*s);break;
    case 'squirrel':line(trim,1.8,4*s,-21,3*s,-17);break;
    case 'deer':disc(5*s,-18,1.5,cream);break;
    case 'seal':for(const i of [7,10,13])disc(s*i,-16+(i-9)*.25,1.1,trim);break;
   }
  }
 }
 if(animal==='otter')oval(0,-3.6,12.8,4.6,'#efd4ad');
 if(animal==='raccoon')oval(0,-6,16,8.4,cream);
 if(animal==='hamster')oval(0,-11,4.6,12.8,cream);
 if(animal==='wolf'){
  ctx.beginPath();ctx.moveTo(0,-7);
  ctx.quadraticCurveTo(7,-18,16.5,-12.3);
  ctx.bezierCurveTo(13,-8.5,21,-5.3,9,0);
  ctx.bezierCurveTo(4,2.7,-4,2.7,-9,0);
  ctx.bezierCurveTo(-21,-5.3,-13,-8.5,-16.5,-12.3);
  ctx.quadraticCurveTo(-7,-18,0,-7);fill(cream);
 }
 for(const s of sides){
  switch(animal){
   case 'tiger':
    stripe(14.7*s,-11.4,10.5*s,-10,1.58);
    stripe(14.2*s,-5.7,10.6*s,-6,1.44);
    break;
   case 'penguin':oval(5.7*s,-8.2,9.2,10.3,cream,.32*s);break;
   case 'hamster':case 'squirrel':case 'fox':case 'redpanda':case 'hedgehog':
    oval(7*s,-3,8.45,4.4,cream,-.23*s);break;
   case 'panda':case 'raccoon':
    oval(7.6*s,-9.4,animal==='panda'?5:7.4,animal==='panda'?6:5.2,eyePatches[variant],-s*.45);break;
  }
 }
 if(animal==='wolf')oval(0,-5.4,3.1,2,ink);
 else if(bird)oval(0,-5.4,3.9,2.15,beak);
 else if(animal==='pig'||animal==='cow'){
  oval(0,-3.1,7.4,4.6,animal==='cow'?pink:trim);
  for(const s of sides)oval(2.6*s,-4,1,1.5,'#814d48');
 }else if(animal==='elephant')curve(trim,5.6,0,-7,0,6,5,1);
 else if(animal==='koala')oval(0,-7,3.4,4.5,ink);
 else{
  if(['bear','tiger','lion','puppy','mouse','rabbit','cat','seal','deer'].includes(animal))
   oval(0,-5.1,5.5,4,cream);
  oval(0,-5.8,2.15,1.55,animal==='rabbit'||animal==='hamster'?'#ac716c':ink);
 }
 // Same dark, vertical dot eyes as the skater. No catchlights or blink.
 for(const s of sides){
  oval(6.9*s,-10.5,1.48,2.22,ink);
  if(seal||animal==='cat')for(const d of sides)line(ink,.68,10*s,-4+d,16*s,-4+2*d);
 }
 if(cap){
  disc(0,-33,3.7,cream);
  oval(0,-24.2,12.6,7.3,accent);
  rect(-14,-22,28,5.6,2.8,accent);
  rect(-13,-19.9,26,1.35,.67,cream);
 }
 ctx.restore();
}
