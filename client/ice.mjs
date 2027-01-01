// Effects use the same centimetres, ice distance and 60 Hz clock as the rig.
// The ice scrolls by the distance skated, even as the athlete slows on landing.
const {abs,sin,cos,min,max,PI}=Math;
const TAU=2*PI;
const fract=n=>n-Math.floor(n);
const hash=n=>fract(sin(n*36.67)*71922.59);
// Keep the camera-independent stroke shape in world coordinates.
const period=1600;
const span=period/4;
function scratch(i){
  const angle=hash(i+512)*PI,len=20+54*hash(i+875);
  const dx=len*cos(angle),dz=len*sin(angle);
  return {x:hash(i)*period,z:hash(i+181)*period,dx,dz,bendX:dx*.5+dz*.1,bendZ:dz*.5-dx*.1};
}
const scratches=Array.from({length:16},(_,i)=>Array.from({length:134},(_,j)=>scratch(j+181+i*529)));

// The figure, the soft rink markings and all the blade scratches share
// a single orthographic camera. Wrap a 16 m patch in both directions.
export function surface(c,w,h,x,y,k,d,C,path){
  const blue=c.createLinearGradient(0,0,0,h);
  blue.addColorStop(0,'#d8eff8');
  blue.addColorStop(.46,'#c4e6f1');
  blue.addColorStop(1,'#afd9e9');
  c.fillStyle=blue;c.fillRect(0,0,w,h);
  iceDetail(c,w,h,x,y,k,d,C,path,false);
}

// At a shallow pitch the visible ice is a long diagonal strip. The bounding
// box may contain hundreds of cells even on a small phone. Cull complete
// motifs in the uncompressed camera plane, retaining the full stroke width.
function galaInlay(c,{u0,u1,v0,v1,offset,lateral,C,left,right,back,front}){
  const first=Math.floor(u0/span),last=Math.floor(u1/span);
  const low=Math.floor(v0/span),high=Math.floor(v1/span);
  const visible=(u,v,rx,ry=rx)=>{
    const a=u-offset,b=v-lateral,x=C.c*a-C.s*b,y=C.s*a+C.c*b;
    return x+rx>=left&&x-rx<=right&&y+ry>=back&&y-ry<=front;
  };
  // A paired ribbon reaches 157/2 cm beyond the row, with the second
  // curve offset by 11. The shared half-height is (157/2 + 11) / 2.
  const bend=157,gap=11,halfHeight=bend/4+gap/2;
  const rx=abs(C.c)*span/2+abs(C.s)*halfHeight+2;
  const ry=abs(C.s)*span/2+abs(C.c)*halfHeight+2;
  for(const inset of [0,gap]){
    c.beginPath();
    for(let j=low;j<=high;j++){
      const z=j*span+inset;
      for(let i=first;i<=last;i++){
        const u=i*span,sign=(i+j)&1?1:-1;
        if(!visible(u+span/2,j*span+gap/2+sign*bend/4,rx,ry))continue;
        c.moveTo(u,z);c.quadraticCurveTo(u+span/2,z+sign*bend,u+span,z);
      }
    }
    c.lineWidth=inset?1.2:3.4;
    c.strokeStyle=inset?'#c5f5ff56':'#80c7f84b';c.stroke();
  }
  c.beginPath();
  for(let j=low;j<=high;j++)for(let i=first;i<=last;i++){
    const u=i*span+((i+j)&1?112:280),v=j*span+193;
    const r=(i-j)&1?80:53;
    // Allow the tips' miter joins (ten half-line widths).
    if(!visible(u,v,r+7))continue;
    c.moveTo(u+r,v);c.arc(u,v,r,0,TAU);
    c.moveTo(u+r-6,v);c.arc(u,v,r-6,0,TAU);
    for(let n=0;n<8;n++){
      const a=n*PI/4,dx=cos(a),dz=sin(a),tip=n%2?.57:.93;
      c.moveTo(u+r*(.12*dx+.08*dz),v+r*(.12*dz-.08*dx));
      c.lineTo(u+r*tip*dx,v+r*tip*dz);
      c.lineTo(u+r*(.12*dx-.08*dz),v+r*(.12*dz+.08*dx));
    }
  }
  c.lineWidth=1.35;c.strokeStyle='#bfedff3a';c.stroke();
  c.fillStyle='#e4fdff70';
  c.beginPath();
  for(let j=low;j<=high;j++)for(let i=first;i<=last;i++){
    const u=i*span,v=j*span;
    for(let n=0;n<4;n++){
      const x=u+n*100,y=v+((i+j)&1?74:323),s=n===2?6:3;
      if(!visible(x,y,s))continue;
      c.moveTo(x-s,y);c.lineTo(x,y-s);c.lineTo(x+s,y);c.lineTo(x,y+s);c.closePath();
    }
  }
  c.fill();
}

// The light wash sits below the surface detail. Samples come from the
// actual path in metres, even when there is no blade contact in mid-air.
export function iceDetail(c,w,h,x,y,k,d,C,path,gala){
  // A horizontal orthographic lens sees the ice edge-on. Fade the tiled
  // markings before their inverse footprint becomes unbounded. The figure,
  // contact shadows and spray still use the true camera elevation.
  const fade=min(1,C.depth/(gala?.105:.17));
  if(fade<=.01)return;
  c.save();c.globalAlpha=fade*fade*(3-2*fade);
  const depth=max(C.depth,.085);
  const left=-x/k,right=(w-x)/k,back=-y/(k*depth),front=(h-y)/(k*depth);
  const offset=(path?path.z*100:d*10)%(period*4);
  const lateral=path?(-path.x*100)%(period*4):0;
  // Invert the viewport once. Keep the bounds in cm until each layer
  // selects its cells (4 m inlays, 16 m scratches). The paired ribbon
  // reaches 157/2 + 11 cm beyond its row, plus half a stroke.
  const margin=92;
  const bounds=(p,q,shift)=>[
    min(left*p,right*p)+min(back*q,front*q)+shift-margin,
    max(left*p,right*p)+max(back*q,front*q)+shift+margin];
  const [u0,u1]=bounds(C.c,C.s,offset);
  const [v0,v1]=bounds(-C.s,C.c,lateral);
  const first=Math.floor(u0/period),last=Math.floor(u1/period);
  const low=Math.floor(v0/period),high=Math.floor(v1/period);
  c.save();c.translate(x,y);c.scale(k,k*depth);c.rotate(C.angle);
  c.translate(-offset,-lateral);
  if(gala){
    // Include one screen pixel of antialiasing at the viewport boundary.
    const dx=1/k,dy=dx/depth;
    galaInlay(c,{u0,u1,v0,v1,offset,lateral,C,left:left-dx,right:right+dx,back:back-dy,front:front+dy});
  }
  else{
    c.strokeStyle='#75b6d064';c.lineWidth=2.3;
    c.beginPath();
    for(let iz=low;iz<=high;iz++){
      const z=iz*period;
      c.fillStyle=iz%2?'#e7a29b42':'#75bed54d';
      c.fillRect(period*first,z+546,period*(last-first+1),10.6);
      c.fillStyle='#75b6d07b';
      for(let ix=first;ix<=last;ix++)for(let i=0;i<2;i++){
        const u=period*ix+218+i*800,v=z+223+i*800;
        c.moveTo(u+153,v);c.arc(u,v,153,0,TAU);
        c.fillRect(u-5,v-5,10,10);
      }
    }
    c.stroke();
  }
  c.restore();

  // Project to screen before stroking to keep cuts hairline-thin at every pitch.
  const a=k*C.c,b=k*C.s,m=a*depth,n=b*depth;
  c.beginPath();
  for(let iz=low;iz<=high;iz++)for(let ix=first;ix<=last;ix++){
    const cx=ix*period-offset,cy=iz*period-lateral;
    for(const mark of scratches[(ix&3)+4*(iz&3)]){
      const u=cx+mark.x,v=cy+mark.z;
      const X=x+a*u-b*v,Y=y+n*u+m*v;
      if(X< -90*k||X>w+90*k||Y< -90*k*depth||Y>h+90*k*depth)continue;
      const {dx,dz,bendX,bendZ}=mark;
      c.moveTo(X,Y);
      c.quadraticCurveTo(X+a*bendX-b*bendZ,
        Y+n*bendX+m*bendZ,X+a*dx-b*dz,Y+n*dx+m*dz);
    }
  }
  c.strokeStyle=gala?'#ddf6ff31':'#f7ffff83';c.lineWidth=gala?1.05:.84;c.stroke();
  if(gala&&C.up>.001){
    // At a grazing angle soften the distant ice, leaving the foreground
    // at full contrast for takeoffs, landings and sustained glides.
    const haze=c.createLinearGradient(0,0,0,y);
    haze.addColorStop(0,'#151e51a8');haze.addColorStop(.6,'#23306021');haze.addColorStop(1,'#23306000');
    c.fillStyle=haze;c.globalAlpha=C.up*C.up;c.fillRect(0,0,w,h);
  }
  c.restore();
}
