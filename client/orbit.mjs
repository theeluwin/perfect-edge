// One orthographic view across play, preview, replay and video.
// Skating coordinates for point() are along the rink, up, across the rink.
// The model uses +Z along the rink and +X toward the athlete's left.
import {camera} from './generated/interface.mjs';
export const defaultAngle=Object.freeze([camera.yaw,camera.pitch]);
export const magnify=n=>Math.max(1,Math.min(camera.maxZoom,n));
export const elevate=n=>Math.max(camera.minPitch,Math.min(camera.maxPitch,n));
const rad=Math.PI/180;
export function orbit(yaw=0,magnification=1,pitch=defaultAngle[1]){
  const angle=(yaw%360)*rad,elevation=elevate(pitch)*rad;
  const c=Math.cos(angle),s=Math.sin(angle);
  const up=Math.cos(elevation),depth=Math.sin(elevation);
  return {
    angle,c,s,elevation,up,depth,mag:magnify(magnification),
    point(x,y,z){const d=x*s+z*c;return [x*c-z*s,d*depth-y*up,d*up+y*depth]}
  };
}
export const side=orbit();
