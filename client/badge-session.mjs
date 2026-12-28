import {createTrial} from './badge-engine.mjs';
import {demoPlayback} from './badge-demo.mjs';
import {badgeRules,badgeVersion} from './generated/badges.mjs';

export const tasks=Object.freeze(Object.keys(badgeRules));
export const family=id=>badgeRules[id]?.field;
const grouped=new Map();
for(const id of tasks){
 const field=family(id);
 if(!grouped.has(field))grouped.set(field,[]);
 grouped.get(field).push(id);
}
for(const list of grouped.values())Object.freeze(list);
export const fields=Object.freeze([...grouped.keys()]);
export const inField=field=>grouped.get(field);
const required=id=>badgeRules[id].required;

// Persist finished tasks only. A new syllabus starts from the first task.
export {badgeVersion};
export function badgeSession({saved,save}){
 const stored=saved('badges',null);
 const current=stored?.v===badgeVersion;
 const foreignVersion=v=>v!=null&&(!Number.isInteger(v)||v<1||v>badgeVersion);
 const foreign=foreignVersion(stored?.v);
 const completed=current&&Array.isArray(stored.passed)?stored.passed:[];
 const passed=new Set(tasks.filter(id=>completed.includes(id)));
 const successes=id=>passed.has(id)?required(id):0;
 let selected=current&&tasks.includes(stored.last)?stored.last:tasks[0];
 let sessionOnly=foreign,active=null;
 const persist=()=>{
  const latest=saved('badges',null);
  if(foreignVersion(latest?.v)){sessionOnly=true;return}
  sessionOnly=!save('badges',{v:badgeVersion,last:selected,passed:[...passed]});
 };
 if(stored!=null&&!foreign&&!current)persist();
 const count=field=>inField(field).reduce((n,id)=>n+Number(passed.has(id)),0);
 const next=()=>{
  const start=tasks.indexOf(selected);
  for(let i=1;i<tasks.length;i++){
   const id=tasks[(start+i)%tasks.length];
   if(!passed.has(id))return id;
  }
 };
 function select(id){
  if(!tasks.includes(id))throw Error('Unknown task');
  active=null;selected=id;persist();
 }
 function attempt({kind='live',rate=1}={}){
  if(kind!=='live'&&kind!=='demo')throw Error('Unknown trial mode');
  const id=selected,target=required(id);
  const live=kind==='live'&&rate===1;
  const {game,state}=createTrial(id,{finishOnPass:live,demo:kind==='demo'});
  const demo=kind==='demo'?demoPlayback(id,game):null;
  let finished=false,award=false,hits=0;
  active=live?game:null;
  function observe(){
   finished=game.ended;
   if(active!==game||hits===target)return;
   hits=Math.min(target,state.successes);
   if(hits!==target)return;
   if(!passed.has(id)){
    passed.add(id);
    award=count(family(id))===inField(family(id)).length;
    persist();
   }
   // A spin can pass on key-up between ticks. Begin its check immediately.
   if(game.mode==='practice'&&!finished)game.settle();
  }
  function input(code,down){
   if(demo||finished||game.outro)return;
   game.input(code,down);observe();
  }
  function release(){
   if(!demo&&!finished)game.clearKeys();
  }
  function advance(frames){
   if(finished||frames<=0)return;
   if(demo)finished=demo.advance(frames);
   else{game.advance(frames);observe()}
  }
  return {id,kind,rate,game,state,tape:demo?.tape??null,input,advance,release,started:true,
   get successes(){return hits},required:target,
   get finished(){return finished},get award(){return award}};
 }
 return {passed,count,next,select,attempt,successes,required,get selected(){return selected},
  get sessionOnly(){return sessionOnly}};
}
