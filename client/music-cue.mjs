// Own the lifetime of a decoded track and its count-in. A dismissed screen
// can never publish an old buffer, even if the same song is selected again.
import {CountIn} from './time.mjs';
import {timing} from './generated/session.mjs';

export function createMusicCue({load,display,resetClock,failed}){
 let active=null,buffer=null,timer=null;
 function finish(){
  active=null;
  display('');
  resetClock();
 }
 function cancel(){
  clearTimeout(timer);timer=null;buffer=null;
  finish();
 }
 function advance(ms){
  if(!active||active.background||active.error)return;
  const before=active.cue,next=active.advance(ms);
  if(!next)finish();
  else if(before!==next)display(String(next));
 }
 function seek(){
  if(active&&!active.error&&!active.seek())finish();
 }
 async function start(id,{count=false,background=false}={}){
  cancel();
  if(!id&&!count)return;
  const cue=active=new CountIn({count,waiting:!!id});
  cue.background=background;
  if(!background)display(cue.cue);
  if(!id)return;
  let result;
  try{result=await load(id)}
  catch{
   if(active!==cue)return;
   if(background){active=null;failed();return}
   cue.error=true;
   display('',true);
   timer=setTimeout(()=>{
    if(active!==cue)return;
    timer=null;
    if(!cue.count){finish();return}
    cue.error=false;cue.waiting=false;cue.remaining=0;
    resetClock();advance(0);
   },timing.audioErrorMs);
   return;
  }
  if(active!==cue)return;
  buffer=result;
  if(background){active=null;return}
  cue.waiting=false;
  if(!cue.remaining&&!cue.count)finish();
 }
 return {start,cancel,seek,advance,
  get pending(){return !!active&&!active.background},
  get buffer(){return buffer}
 };
}
