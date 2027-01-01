import {grooves,drawSpray} from './spray.mjs';
import {Vector3} from 'three';
import {METRES} from './model.mjs';

// Project the key light's direction onto the rink. Camera-up and
// camera-forward both contribute to its height above the ice. Lay the
// soft cast along the resulting vector before applying foreshortening.
function castShadow(c,key,up,depth,x,y,height,radius,air){
 const vertical=up*key.y+depth*key.z;
 if(vertical<=0)return;
 const u=-key.x/vertical,v=(depth*key.y-up*key.z)/vertical;
 const reach=height*Math.hypot(u,v);
 c.save();c.translate(x+height*u,y+height*v*depth);
 c.scale(1,depth);c.rotate(Math.atan2(v,u));
 c.scale(radius+reach,radius*1.28);
 const cast=c.createRadialGradient(0,0,0,0,0,1);
 cast.addColorStop(0,'#293765');
 cast.addColorStop(.55,'#29376580');
 cast.addColorStop(.85,'#29376515');
 cast.addColorStop(1,'#29376500');
 c.fillStyle=cast;c.globalAlpha=.21-.12*air;c.fillRect(-1,-1,2,2);
 c.restore();
}

// Project the ice, shadows and chips with the same camera as the blades.
// The camera tracks the athlete, but the course and its grooves stay in
// world coordinates. No floor-sized translating geometry or horizon.
export function graphicRink(canvas,camera,bones,{path,plan,clock,point},key){
 const w=canvas.width,h=canvas.height,c=canvas.getContext('2d');
 const scale=h/(camera.top-camera.bottom),m=scale/METRES;
 const view=camera.matrixWorldInverse.elements;
 const a=m*view[0],b=-m*view[1],d=m*view[8],e=-m*view[9];
 const ox=-camera.left*scale,oy=camera.top*scale;
 const n=Math.max(0,Math.min(plan.rows.length-1,Math.floor(clock*60+1e-6)));
 const depth=Math.hypot(view[1],view[9]);
 if(depth>.001){
  c.save();
  c.globalAlpha=Math.min(1,depth/.12);
  c.transform(a,b,d,e,ox-a*path.x-d*path.z,oy-b*path.x-e*path.z);
  grooves(c,plan,n,1);
  c.restore();
 }

 // The broad shadow follows the projected body, while the sharp one
 // follows the exact length and orientation of each loaded blade.
 const lift=Math.max(0,Math.min(1,(point.h-.007)/.423));
 const air=lift*lift*(3-2*lift);
 const hip=new Vector3().setFromMatrixPosition(bones.Hips.matrixWorld);
 const height=scale*hip.y;
 hip.setY(0).multiplyScalar(.6).project(camera);
 const cx=(1+hip.x)*w*.5,cy=(1-hip.y)*h*.5;
 const radius=scale*(153+52*air);
 // Light changes the cast, not the geometry of the contact disc.
 // The camera alone foreshortens its radius, reaching a circle overhead.
 if(key)castShadow(c,key,view[5],depth,cx,cy,height,radius,air);
 c.save();c.translate(cx,cy);
 c.scale(radius,radius*depth);
 const shadow=c.createRadialGradient(0,0,.05,0,0,1);
 shadow.addColorStop(0,'#4184b1');
 shadow.addColorStop(.6,'#4d8fbaae');
 shadow.addColorStop(1,'#5a99c000');
 c.fillStyle=shadow;c.globalAlpha=.47-.25*air;c.fillRect(-1,-1,2,2);
 c.restore();
 for(const side of ['L','R']){
  const contact=point[side];
  if(!contact)continue;
  const [x,z,,angle,along]=contact;
  const X=x-path.x,Z=z-path.z,co=Math.cos(angle),si=Math.sin(angle);
  const dx=a*si+d*co,dy=b*si+e*co;
  const reach=Math.max(.25,1-Math.abs(along-14)/100);
  const offset=Math.max(-.024,Math.min(.024,(14-along)*METRES));
  c.save();
  c.translate(ox+a*X+d*Z+dx*offset,oy+b*X+e*Z+dy*offset);
  // Project length and width independently in the blade's local frame.
  const half=.112*reach;
  c.transform(dx*half,dy*half,(a*co-d*si)*.022,(b*co-e*si)*.022,0,0);
  const shade=c.createRadialGradient(0,0,.05,0,0,1);
  shade.addColorStop(0,'#22528062');shade.addColorStop(1,'#22528000');
  c.fillStyle=shade;c.fillRect(-1,-1,2,2);c.restore();
 }
 c.save();
 drawSpray(c,plan,clock,n,path,false,ox,oy,a,b,d,e,m,m*view[5]);
 c.restore();
}
