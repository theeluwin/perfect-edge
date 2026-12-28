// Coordinates shared by the animation layers. Angles are radians at runtime.
import {Vector3} from 'three';
import {info,flip} from './rig-poses.mjs';

const {PI,cos,sin,min,max}=Math;
export const TAU=2*PI;
export const mix=(a,b,t)=>a+(b-a)*t;
export const sat=x=>min(1,max(0,x));
export const ease=x=>{x=sat(x);return x*x*(3-2*x)};
export const shortest=x=>Math.atan2(sin(x),cos(x));
export const vec=(x=0,y=0,z=0)=>new Vector3(x,y,z);
export const sideKey=(name,foot)=>info(name)?.support===foot?name:flip(name);
export const sideSign=foot=>foot==='L'?1:-1;
export const upperArmChain=/^(Shoulder|UpperArm|Forearm|Hand|Thumb|Index|Middle|Ring|Little)/;
