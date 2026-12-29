import {createReadouts} from '../../client/readouts.mjs';
import {documentFixture,installGlobal} from './browser.mjs';

// createReadouts captures meter parents and motion preferences at creation.
export function readoutsFixture(t,{reduced}={}){
 const get=documentFixture(t),writes=[];
 if(reduced!==undefined)installGlobal(t,'matchMedia',()=>({matches:reduced}));
 const tracks=['speed','energy'].map(id=>{
  const track=get(id+'Meter');
  track.classList.toggle=(key,value)=>{track[key]=value};
  get(id+'Bar').parentElement=track;
  return track;
 });
 const view=createReadouts(get,(id,html)=>{
  writes.push(id);
  get(id).innerHTML=html;
 },n=>n+'f');
 return {get,view,tracks,writes};
}
