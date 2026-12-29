import {catalogue} from './plush-catalogue.mjs';
import {earnedGoals} from './plush-goals.mjs';

export function plushCollection({saved,save}){
 const key='plushes',entries=new Map(),results=new WeakMap();
 let persistent=true;
 function load(){
  const data=saved(key,{});
  for(const {id} of catalogue){
   const value=data?.[id];
   if(Number.isSafeInteger(value?.at)&&value.at>0&&value.at<=8640000000000000){
    entries.set(id,{at:value.at,unseen:value.unseen===true});
   }
  }
 }
 load();
 function write(){
  persistent=save(key,Object.fromEntries(entries));
 }
 function finish(session,game,now=Date.now()){
  // Streamed matches also simulate a Game('match'). Only the recorder of
  // this very game can book a gift. No record file contains a grant.
  if(!session||session.game!==game||game.mode!=='match'||!game.ended||game.stoppedAt!=null)return null;
  if(results.has(game))return results.get(game);
  if(persistent)load();
  const fresh=[],repeat=[];
  for(const item of earnedGoals(game)){
   if(entries.has(item.id))repeat.push(item);
   else{
    entries.set(item.id,{at:now,unseen:true});
    fresh.push(item);
   }
  }
  if(fresh.length)write();
  const result={fresh,items:[...fresh,...repeat]};
  results.set(game,result);
  return result;
 }
 function unread(){
  return catalogue.filter(item=>entries.get(item.id)?.unseen)
   .sort((a,b)=>entries.get(b.id).at-entries.get(a.id).at||b.priority-a.priority);
 }
 function seen(items){
  // Another tab may have finished a program while this album was open.
  if(persistent)load();
  let changed=false;
  for(const {id} of items){
   const record=entries.get(id);
   if(record?.unseen){record.unseen=false;changed=true}
  }
  if(changed)write();
 }
 return {finish,unread,seen,get persistent(){return persistent},
  get count(){return entries.size},date:item=>entries.get(item.id)?.at};
}
