import test from 'node:test';
import assert from 'node:assert/strict';
import {near} from '../support/assertions.mjs';
import {documentFixture} from '../support/browser.mjs';
import {framing} from '../../client/rink.mjs';
import {orbit as camera} from '../../client/orbit.mjs';
import {orbit} from '../../client/viewer.mjs';

test('default path moves up and right over a continuous ice sheet',()=>{
 const [x,y]=camera(-45).point(100,0,0);
 near(x,Math.SQRT1_2*100,1e-7);
 near(y,-Math.SQRT1_2*100*Math.sin(Math.PI/12),1e-7);
 for(const yaw of [-180,-90,-45,0,45,90,180]){
  const a=camera(yaw),b=camera(yaw+360);
  const p=a.point(214,36,-91),q=b.point(214,36,-91);
  for(let i=0;i<3;i++)near(p[i],q[i],1e-7);
  near(Math.hypot(...p),Math.hypot(214,36,91),1e-7);
 }
});
test('title and centered competition framing are independent',()=>{
 const g={mode:'practice',now:0,distance:0,speed:0};
 for(const [w,h] of [[1180,745],[740,360],[390,844]]){
  const home=framing(g,w,h,false,camera(145),'home');
  near(home.x,w*(w<=h?.50:.696),1e-7);near(home.y,h*(w<=h?.502:.79),1e-7);
  near(framing(g,w,h,false,camera(),'match').x,w/2,1e-7);
 }
});

test('right drag decreases yaw, elevation is bounded at 5 degrees and pinch cannot zoom below 1×',t=>{
 const get=documentFixture(t);
 const canvas=get('canvas'),stage={canvas};
 orbit(stage,()=>{},[-45,15]);
 const p=(pointerId,clientX,clientY)=>({button:0,pointerId,clientX,clientY:-clientY});
 canvas.onpointerdown(p(1,0,0));
 canvas.onpointermove(p(1,100,100));
 assert.equal(stage.yaw,-100);
 assert.equal(stage.pitch,5);
 canvas.onpointerdown(p(2,200,100));
 canvas.onpointermove(p(2,250,100));
 assert.equal(stage.magnification,1.5);
 assert.equal(stage.yaw,-100);
 canvas.onpointerup(p(2,250,100));
 canvas.onpointermove(p(1,400,100));
 assert.equal(stage.yaw,95);
 canvas.onpointermove(p(1,400,330));
 assert.equal(stage.pitch,5);assert.equal(stage.yaw,95);
 canvas.onpointerdown(p(2,100,330));
 canvas.onpointermove(p(2,390,330));
 assert.equal(stage.magnification,1);
 canvas.onpointerup(p(2,390,330));
 canvas.onpointermove(p(1,400,230));
 assert.equal(stage.pitch,31);
 canvas.onpointermove(p(1,400,-100));
 assert.equal(stage.pitch,90);
 canvas.onpointermove(p(1,400,400));
 assert.equal(stage.pitch,5);
 assert.equal(stage.yaw,95);
});
