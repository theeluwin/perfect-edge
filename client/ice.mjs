// Effects use the same centimetres, ice distance and 60 Hz clock as the rig.
// The ice scrolls by the distance skated, even as the athlete slows on landing.
const {abs,sin,cos,min,max,PI}=Math;
const TAU=2*PI;
const fract=n=>n-Math.floor(n);
const hash=n=>fract(sin(n*36.67)*71922.59);
// Keep the camera-independent stroke shape in world coordinates.
const period=1600;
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
  // A horizontal orthographic lens sees the ice edge-on. Fade the tiled
  // markings before their inverse footprint becomes unbounded. The figure,
  // contact shadows and spray still use the true camera elevation.
  const fade=min(1,C.depth/.17);
  if(fade<=.01)return;
  c.save();c.globalAlpha=fade*fade*(3-2*fade);
  const depth=max(C.depth,.085);
  const left=-x/k,right=(w-x)/k,back=-y/(k*depth),front=(h-y)/(k*depth);
  const offset=(path?path.z*100:d*10)%(period*4);
  const lateral=path?(-path.x*100)%(period*4):0;
  // Inverse projection of the screen bounds gives the visible patch range.
  const bounds=(l,r,b,f,p,q,shift)=>[
    Math.floor((min(l*p,r*p)+min(b*q,f*q)+shift-90)/period),
    Math.floor((max(l*p,r*p)+max(b*q,f*q)+shift+90)/period)];
  const [first,last]=bounds(left,right,back,front,C.c,C.s,offset);
  const [low,high]=bounds(left,right,back,front,-C.s,C.c,lateral);
  c.save();c.translate(x,y);c.scale(k,k*depth);c.rotate(C.angle);
  c.translate(-offset,-lateral);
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
  c.stroke();c.restore();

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
  c.strokeStyle='#f7ffff83';c.lineWidth=.84;c.stroke();c.restore();
}
