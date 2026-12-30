// Match replays and short badge exhibitions share a canonical input clock.
import {Game,keys,dirs} from './game.mjs';
import {tricks} from './physics.mjs';
import {playback} from './playback.mjs';

// Persist raw transitions in a common clock, never screen coordinates or
// video. Equal-frame events preserve the order in which the keys arrived.
export function recordInputs(game){
 const events=[];
 const input=game.input.bind(game),clear=game.clearKeys.bind(game);
 game.input=(code,down)=>{
  if(!game.ended&&!game.outro&&game.held.has(code)!==down&&(Object.hasOwn(keys,code)||Object.hasOwn(dirs,code)))
   events.push([game.now,code,Number(down)]);
  input(code,down);
 };
 game.clearKeys=()=>{
  if(!game.ended&&!game.outro&&(game.held.size||game.pending||game.moves.length||game.queue.length||game.twizzle))events.push([game.now,'clear']);
  clear();
 };
 return events;
}

export function applyEvent(g,[,code,val]){
 if(code==='clear')g.clearKeys();
 else if(code==='stop')g.stopEarly();
 else if(code==='pin'){g.pinned=tricks[val];g.noteEnd=0}
 else g.input(code,Boolean(val));
}

export function replayGame({v,format,limit},analysisOnly=false){
 const g=new Game('match',format,{analysisOnly});
 g.replayVersion=v;
 g.setMusicLimit(limit);
 return g;
}

// start is an authored exercise setup, never part of imported data.
export function matchPlayer(record,{start,after}={}){
 const {events,end}=record;
 return playback({
  events:events.map(event=>event.slice()),end,apply:applyEvent,
  create(){
   const g=replayGame(record);
   if(start)Object.assign(g,start);
   return g;
  },
  after
 });
}
