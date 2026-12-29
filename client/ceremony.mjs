// Only the live competition owns this clock. Match replays end at the pose.
import {seated} from './seated.mjs';
import {drawPlush} from './plush.mjs';

const tau=Math.PI*2,lim=t=>Math.min(1,Math.max(0,t));
const milk='#fffbee';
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
 return {oval,path,rect,at};
}

// The score, replay and video never receive gift data. Draw both depth passes
// and the bench from the same layout, including after a skip or resize.
const presents=new WeakMap();
export function presentPlushes(game,ids,random=Math.random){
 if(game.stoppedAt!=null)return null;
 if(presents.has(game))return presents.get(game);
 const order=ids.slice(0,12),count=order.length;
 const side=random()<.5?-1:1;
 const spots=[[side*70,38],[-side*70,38],[129,32],[-129,32],[-51,-19],[51,-19],
  [-108,-30],[108,-30],[-188,23],[188,23],[-166,-14],[166,-14]];
 // Mirror the first two gifts, then alternate the outer rows. Keep the
 // first gift near the skater and the first four in the foreground.
 const bench=order.slice(0,4);
 const throws=order.map((kind,i)=>{
  const [x,z]=spots[i];
  return {kind,x:x+random()*9-4.5,z:z+random()*7-3.5,
   start:2+Math.min(22,132/Math.max(1,count-1))*i+random()*3,flight:46+random()*8,
   size:i===0?.72:.50+random()*.13,tilt:(random()-.5)*.38,
   spin:random()<.5?1:-1};
 }).sort((a,b)=>a.z-b.z);
 const result={throws,bench};
 presents.set(game,result);
 return result;
}

// The badge exhibition has a decorative ceremony, never collection rewards.
export function giftsFor(game,random=Math.random){
 if(game.stoppedAt!=null)return null;
 if(presents.has(game))return presents.get(game);
 const types=['bear','rabbit','penguin','panda','cat','chick','seal'];
 for(let i=types.length-1;i>0;i--){
  const j=Math.floor(random()*(i+1));
  [types[i],types[j]]=[types[j],types[i]];
 }
 return presentPlushes(game,['tiger',...types,...types.slice(0,2+Math.floor(random()*3))],random);
}

// Unnumbered exhibition mascots wear the original scarves.
const costume=id=>id.includes('-')?id:id+'-0';

export function toys(stage,g,layer,drawGift=drawPlush){
 if(g.ceremony==null||g.stoppedAt!=null||stage.film)return;
 const {c,w,h,frame:{x,y,scale,C}}=stage;
 const {oval}=draw(c);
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
  drawGift(c,dx,dy-(24-2.4*squash)*k-lift*size,k,rotation,costume(kind),squash);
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
 const {oval,rect,path,at}=draw(c);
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
  if(!name)continue;
  oval(dx,dy,18*size,4*size,'#477ba14a');
  drawPlush(c,dx,dy-24*size,size,angle,costume(name));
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
