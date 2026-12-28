import {timing} from './generated/session.mjs';
// One authored motion tick, input frame and nominal render frame all last 1/60 s.
// Physical time (incl. exact ballistic contact) is never rounded for display.
export const TICKS=60, FPS=TICKS, STEP=TICKS/FPS;
// Only user-authored seconds use the tenth grid. Convert once before
// scheduling events so 4.1 seconds is exactly 246 ticks.
export const durationTicks=seconds=>Math.round(seconds*10)*(TICKS/10);
export const frames=ticks=>ticks/STEP;
export const frameLabel=ticks=>ticks==null?'—':Math.round(frames(ticks))+'f';
export const quantize=ticks=>Math.round(frames(ticks))*STEP;
export const frameCount=w=>(w.maxOpen-w.minOpen)/STEP+1;
export class FrameClock{
 constructor(){this.budget=0}
 add(ms,rate=1){
  this.budget+=ms*rate*FPS/1000;
  const elapsed=Math.floor(this.budget+1e-8);
  this.budget-=elapsed;
  return elapsed*STEP;
 }
}

// The first cue covers decoding. Count only visible, unpaused time and
// never skip a numerical cue after a dropped frame or a slow request.
export class CountIn{
 constructor({count=true,waiting=false}={}){
  this.cue='Ready';this.remaining=timing.readyMs;this.count=count;this.waiting=waiting;
 }
 advance(ms){
  if(!this.cue)return 0;
  this.remaining=Math.max(0,this.remaining-Math.max(0,ms));
  if(!this.remaining&&!this.waiting){
   this.cue=this.cue==='Ready'?(this.count?timing.countFrom:0):this.cue-1;
   this.remaining=timing.countMs;
  }
  return this.cue;
 }
 seek(){
  this.count=false;this.remaining=0;
  if(!this.waiting)this.cue=0;
  return this.cue;
 }
}
