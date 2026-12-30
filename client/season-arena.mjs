// Anchor the boards and the pool of light to the actual podium, even in portrait.
import {TAU,ease} from './rig/motion.mjs';
const {min,sin,cos}=Math;
function randomSequence(){
 let seed=9725;
 return ()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
}
function paint(canvas,w,h){
 const d=min(2,devicePixelRatio||1,Math.sqrt(4000000/(w*h)));
 canvas.width=Math.round(w*d);canvas.height=Math.round(h*d);
 const c=canvas.getContext('2d');
 c.scale(d,d);
 return c;
}

function arena(c,w,h,base){
 const random=randomSequence(),u=min(h,w*1.25),mid=w/2;
 c.fillStyle='#143358';
 c.fillRect(0,0,w,h);
 // Only the light itself fades. Each truss directs three beams onto the ice.
 for(const side of [-1,1]){
  for(let i=0;i<3;i++){
   const x=mid+side*min(w*(.31+.073*i),u*(.52+.115*i));
   const y=.11*h-.04*u*i;
   const to=mid+side*min(w,u)*(.24*i-.17),aperture=u*(.126+.027*i);
   const beam=c.createLinearGradient(x,y,to,base);
   beam.addColorStop(0,'#dcf6ff73');
   beam.addColorStop(1,'#89cefa0a');
   c.fillStyle=beam;c.beginPath();c.moveTo(x-.015*u,y);c.lineTo(x+.015*u,y);
   c.lineTo(to+aperture,base);c.lineTo(to-aperture,base);c.fill();
   c.shadowColor='#c1eeff';c.shadowBlur=12;
   for(let j=-1;j<2;j++){
    c.fillStyle='#f1fbff';c.beginPath();
    c.arc(x+j*.012*u,y-side*j*.004*u,.004*u,0,TAU);c.fill();
   }
   c.shadowBlur=0;
  }
 }

 // The audience follows a shallow curve around the rink.
 const horizon=base-.202*u;
 const arc=x=>horizon-.1*u*(x/w*2-1)**2;
 function ring(offset,color){
  c.beginPath();c.moveTo(0,arc(0)+offset);
  c.quadraticCurveTo(mid,horizon+.1*u+offset,w,arc(w)+offset);
  c.lineTo(w,h);c.lineTo(0,h);c.fillStyle=color;c.fill();
 }
 ring(0,'#1c4168');
 for(let i=0;i<5;i++){
  const size=(.005+i*.0007)*u;
  for(let x=-size;x<w+size;x+=size*(2+random()*.6)){
   const y=arc(x)+u*(i*.017+random()*.007);
   c.fillStyle=['#112f53','#27537f','#17385d','#204870'][Math.floor(random()*4)];
   c.beginPath();c.arc(x,y,size,0,TAU);c.fill();c.fillRect(x-size*1.35,y+size*.85,2.7*size,size*2);
   if(random()<.25){
    c.strokeStyle=['#def8ff','#ffe495','#89c8f6'][Math.floor(random()*3)];
    c.lineWidth=.0026*u;c.beginPath();c.moveTo(x-size,y);
    c.lineTo(x-size*random()*2,y-size*(.5+1.4*random()));c.stroke();
   }
  }
 }
 ring(.077*u,'#b6dff3');
 ring(.082*u,'#336e9f');
 ring(.11*u,'#ebfaff');
 ring(.115*u,'#c6e4f3');
 c.fillStyle='#e3f3fa';c.beginPath();
 c.ellipse(mid,base+.01*u,min(w*.88,u*.83),u*.095,0,0,TAU);c.fill();
}

// The two jets settle into a quiet shower for the final photograph.
export function arenaLights(back,foil){
 const random=randomSequence();
 const pieces=Array.from({length:132},(_,i)=>({
  side:i%2?1:-1,delay:random()*.36,power:random(),rate:.3+random()*.7,
  phase:random()*TAU,width:.003+random()*.005,shower:i>=80
 }));
 let c,w,h,u,base;
 function resize(bottom){
  w=back.clientWidth||1;h=back.clientHeight||1;u=min(h,w*1.25);base=bottom;
  arena(paint(back,w,h),w,h,base);
  c=paint(foil,w,h);
 }
 function frame(t){
  c.clearRect(0,0,w,h);
  for(const p of pieces){
   const time=t-.99-p.delay;
   if(time<0)continue;
   const {side,phase,power,rate,shower}=p;
   const a=phase+time*(3+rate*4);
   const y=shower?h*(-.125+time*.33*rate):base*(.95-(1.36+.63*power)*time+.91*time*time);
   if(y<0||y>base)continue;
   const offset=shower?w*.53*power:min(u*.57,w*.468)-time*(.11+rate*.23)*min(w,h);
   const x=w*.5+side*offset+.024*u*sin(a*.53);
   if(Math.abs(x-w*.5)<u*.25&&y<h*.24)continue;
   const size=u*p.width;
   c.save();c.translate(x,y);c.rotate(phase+time*rate*2);
   c.globalAlpha=(1-ease((y-base+.06*u)/(.06*u)))*.88;
   c.fillStyle=rate>.68?'#e5f9ff':'#ffda85';
   c.fillRect(-size/2,-size,size*(.21+.8*Math.abs(cos(a))),size*1.95);
   c.restore();
  }
 }
 return {resize,frame};
}
