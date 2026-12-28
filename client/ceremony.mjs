// Only the live competition owns this clock. Match replays end at the pose.
import {seated} from './seated.mjs';

const tau=Math.PI*2,lim=t=>Math.min(1,Math.max(0,t));
const ink='#213554',milk='#fffbee',pink='#ffaba7';
function draw(ctx){
 const oval=(x,y,rx,ry,color,a=0)=>{
  ctx.beginPath();ctx.ellipse(x,y,rx,ry,a,0,tau);ctx.fillStyle=color;ctx.fill();
 };
 const path=(points,color,width=0)=>{
  ctx.beginPath();
  for(let i=0;i<points.length;i+=2)ctx.lineTo(points[i],points[i+1]);
  if(width){ctx.strokeStyle=color;ctx.lineCap=ctx.lineJoin='round';ctx.lineWidth=width;ctx.stroke()}
  else{ctx.fillStyle=color;ctx.fill()}
 };
 const rect=(x,y,w,h,r,color)=>{
  ctx.fillStyle=color;ctx.beginPath();ctx.roundRect(x,y,w,h,r);ctx.fill();
 };
 const at=(x,y,size,angle,fn)=>{
  ctx.save();ctx.translate(x,y);ctx.rotate(angle);ctx.scale(size,size);fn();ctx.restore();
 };
 const plush=(x,y,size,angle,kind,flatten=0)=>at(x,y,size,angle,()=>{
  ctx.scale(1+.11*flatten,1-.1*flatten);
  const [fur,trim,scarf]=coats[kind];
  const tiger=kind==='tiger',panda=kind==='panda',cat=kind==='cat',bun=kind==='rabbit',seal=kind==='seal';
  const bird=kind==='penguin'||kind==='chick';
  const foot=bird?'#ffae4e':trim;
  if(tiger){
   path([10,14,19,13,24,6,23,1],fur,6);
   path([20,11,21,10],trim,6);
   oval(23,1,3,3,trim);
  }
  if(seal)oval(0,9,17,16,fur);
  else{
   oval(0,9,14,15,trim);oval(0,9,13,13,fur);
  }
  oval(0,11,9,11,milk);
  for(const s of [-1,1]){
   if(bun){
    oval(9*s,-25,5.4,13,fur,.25*s);oval(9*s,-25,2.5,10,trim,.25*s);
   }else if(cat){
    path([18*s,-8,15*s,-27,2*s,-18],fur);
    path([15*s,-13,14*s,-23,6*s,-17],trim);
   }else if(!bird&&!seal){
    oval(13*s,-18,6.6,6.8,trim);
    if(!panda)oval(13*s,-18,3.5,3.5,pink);
   }
   oval((bird?14:13)*s,8,5,bird?10:8,panda||seal?trim:fur,(bird?-.43:.68)*s);
   oval((bird?8:10)*s,20,6,bird?4:6,foot,-.1*s);
   if(!bird&&!panda)oval(10*s,19,3,3,milk);
  }
  rect(-13,0,26,6,3,scarf);path([6,3,10,12],scarf,4);
  oval(0,-9,17,14,fur);
  if(tiger){
   path([-2.5,-22,0,-14,2.5,-22],trim);
   for(const side of [-1,1]){
    path([4*side,-22,6*side,-16,9*side,-21],trim);
    path([16*side,-14,11*side,-11,17*side,-10],trim);
    path([17*side,-8,12*side,-7,16*side,-5],trim);
    oval(4*side,-4,5,4,milk);
   }
  }
  if(kind==='chick')oval(1,-23,2.2,5,trim,.5);
  for(const s of [-1,1]){
   if(panda)oval(8*s,-9,4.8,6.2,trim,-s*.48);
   if(kind==='penguin')oval(5*s,-8,9,10,milk,.28*s);
   oval(7*s,-10,panda?1.15:1.45,panda?1.5:2,panda?milk:ink);
   if(!panda)oval(11*s,-6,2.4,1.2,pink);
   if(cat||seal)for(const d of [-1,1])path([9*s,-4+d,16*s,-4+d*2],ink,.6);
  }
  if(bird)oval(0,-5.5,4,2.3,foot);
  else{
   oval(0,-5,5,4,milk);oval(0,-6,2.4,1.6,ink);
  }
 });
 return {oval,path,rect,at,plush};
}

const coats={
 tiger:['#ffad37','#482f37','#e94e58'],
 bear:['#efb771','#ce8958','#d95159'],
 rabbit:['#fff9ec','#ffb6af','#fc8271'],
 penguin:['#47648b','#2e4b69','#f56855'],
 panda:['#fff9ed','#283d55','#79cca3'],
 cat:['#8edbc8','#54b6ad','#4a79ab'],
 chick:['#ffe083','#f7b853','#f97e66'],
 seal:['#ebf9ff','#9ec9e0','#577bdd']
};
// A single draw per completed competition, shared by both depth passes and
// the bench. Randomness lives outside the simulation and its input tape.
const presents=new WeakMap();
export function giftsFor(game,random=Math.random){
 if(game.stoppedAt!=null)return null;
 if(presents.has(game))return presents.get(game);
 function shuffle(list){
  for(let i=list.length-1;i>0;i--){
   const j=Math.floor(random()*(i+1));
   [list[i],list[j]]=[list[j],list[i]];
  }
  return list;
 }
 // Reserve a spot near the skater and a prominent seat for the tiger.
 // Stagger each row, leaving the boots clear and the faces unobstructed.
 const side=random()<.5?-1:1;
 const spots=shuffle([[-51,-19],[-108,-30],[-166,-14],[51,-19],[108,-30],[166,-14],
  [-129,32],[129,32],[-side*70,38],[-188,23],[188,23]]);
 const types=shuffle(Object.keys(coats).filter(kind=>kind!=='tiger'));
 const bench=['tiger',...types.slice(0,3)];
 const count=10+Math.floor(random()*3);
 const order=shuffle([...types.slice(0,5),...shuffle(types.slice()).slice(0,count-6)]);
 const hero=Math.floor(random()*4);
 order.splice(hero,0,'tiger');
 spots.splice(hero,0,[side*70,38]);
 const throws=order.map((kind,i)=>{
  const [x,z]=spots[i];
  return {kind,x:x+random()*9-4.5,z:z+random()*7-3.5,
   start:2+132*i/(count-1)+random()*6,flight:46+random()*10,
   size:kind==='tiger'?.72:.50+random()*.13,tilt:(random()-.5)*.38,
   spin:random()<.5?1:-1};
 }).sort((a,b)=>a.z-b.z);
 const result={throws,bench};
 presents.set(game,result);
 return result;
}

export function toys(stage,g,layer){
 if(g.ceremony==null||g.stoppedAt!=null||stage.film)return;
 const {c,w,h,frame:{x,y,scale,C}}=stage;
 const {oval,plush}=draw(c);
 const size=Math.min(scale,w/450,h/270);
 for(const gift of giftsFor(g).throws){
  const {start,z,flight,kind,tilt,spin}=gift;
  if((z<0)!==(layer==='behind')||g.ceremony<start)continue;
  const age=g.ceremony-start,f=lim(age/flight),s=Math.sign(gift.x);
  const b=lim((age-flight)/14),b2=lim((age-flight-14)/6);
  // Flight under gravity, then two shorter rebounds with lateral friction.
  const lift=75*(1-f)+490.5*((flight/60)**2*f*(1-f)+(14/60)**2*b*(1-b)+(6/60)**2*b2*(1-b2));
  const launch=s*(w/2+30*size),target=size*gift.x;
  const dx=x+launch*(1-f)+target*f+s*size*(8*(1-b)+2*(1-b2));
  const dy=y+z*size*(C.depth+.45);
  const rotation=spin*((1-f)*tau+.45*b*(1-b)+.18*b2*(1-b2))+tilt;
  const k=size*gift.size;
  c.save();c.globalAlpha=Math.max(0,1-lift/50);
  oval(dx,dy,19*k,5*k,'#365a7a30');c.restore();
  const squash=lim(1-Math.abs(age-flight)/3)+.42*lim(1-Math.abs(age-flight-14)/2);
  plush(dx,dy-(24-2.4*squash)*k-lift*size,k,rotation,kind,squash);
 }
}

// The live score screen layers the stage canvas over the static artwork.
// An off-screen caller can still request a single composited canvas.
const portraits=new WeakMap();
export function bench(canvas,age,reduced=false,stage,game){
 const {clientWidth:w,clientHeight:h}=canvas;
 if(!w||!h)return;
 const d=Math.min(2,globalThis.devicePixelRatio||1,2880/w,2160/h);
 const prev=portraits.get(canvas);
 stage??=prev?.stage;
 const seats=giftsFor(game??canvas)?.bench;
 const layered=stage!=null&&canvas.nextElementSibling===stage.layer;
 const changed=!prev||age===0||prev.seats!==seats||prev.stage!==stage||prev.w!==w||prev.h!==h||
  prev.d!==d||prev.reduced!==reduced||prev.layered!==layered;
 if(!changed&&reduced)return;
 if(changed)portraits.set(canvas,{stage,w,h,d,reduced,seats,layered});
 if(canvas.width!==Math.round(w*d)||canvas.height!==Math.round(h*d)){
  canvas.width=Math.round(w*d);canvas.height=Math.round(h*d);
 }
 const c=canvas.getContext('2d');
 const tall=w/h<=1.02,k=tall?Math.min(w/630,h/945):Math.min(w/1120,h/684);
 const t=reduced?4.7:Math.max(0,age/1000);
 const x=w*(tall?.5:.315),y=h*(tall?.325:.495);
 if(changed||!layered)drawSeat(c,w,h,d,x,y,k,seats);
 if(stage)seated(stage,layered?null:c,t,w,h,x,y,k*.57);
}
function drawSeat(c,w,h,d,x,y,k,seats){
 const {oval,rect,path,plush,at}=draw(c);
 c.setTransform(d,0,0,d,0,0);
 c.fillStyle='#eaf8fe';c.fillRect(0,0,w,h);
 c.setTransform(k*d,0,0,k*d,x*d,y*d);
 const X=w/k,Y=h/k;
 // Upholstered bench, a curved arena wall and a few soft reflections.
 oval(-340,-320,621,550,'#d0edf9');oval(-415,-416,628,540,'#b8e4f5');
 for(let i=0;i<15;i++){
  const u=(i*139%690)-370,v=(i*117%167)-274;
  at(u,v,1,Math.sin(i)*.23,()=>{
   const r=3+(i%5);
   path([0,-r,r*.28,-r*.25,r*.8,0,r*.25,r*.3,0,r,-r*.25,r*.3,-r*.8,0,-r*.25,-r*.25],milk);
  });
 }
 rect(-X,159,X*2,Y,0,'#dbeef6');
 // Single-piece rounded back and a single seat, with flush armrests.
 oval(0,193,279,21,'#88abc333');
 for(const x of [-199,199])rect(x-11,120,22,76,9,'#527596');
 rect(-243,-115,486,240,51,'#89badd');
 rect(-251,27,502,119,32,'#629ac4');
 rect(-219,0,438,90,22,'#acd6eb');
 for(const x of [-230,230])rect(x-26,-22,52,112,22,'#78acd1');
 if(seats)for(const [dx,dy,size,angle,name] of [
  [-164,40,2.05,-.13,seats[0]],[163,40,2.18,.12,seats[1]],
  [-109,62,1.56,.10,seats[2]],[124,62,1.53,-.17,seats[3]]
 ]){
  oval(dx,dy,18*size,4*size,'#477ba14a');
  plush(dx,dy-24*size,size,angle,name);
 }
 oval(0,34,79,11,'#42678f4f');
 oval(44,251,77,10,'#799fbb36');
 c.setTransform(d,0,0,d,0,0);
}

// The final tally is already known. Only animate the display, never the score.
export function announcedScore(score,age,reduced=false){
 const u=reduced?1:lim((age-130)/880);
 const cents=Math.round(score*100);
 return u===1?score.toFixed(2):(Math.floor(cents*u*(2-u))/100).toFixed(2);
}
