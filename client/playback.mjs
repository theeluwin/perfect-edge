import {TICKS} from './time.mjs';
import {tricks} from './physics.mjs';

// Keep one private, deterministic simulation for the seek index. A caller
// may mutate its own player (rendering, audio, analysis) without affecting it.
// The only state with methods is Game and its second-half scoring ledger.
const interval=10*TICKS;
export function playback({create,end,events,apply,after}){
 const checkpoints=[];
 let indexer;
 function player(snapshot){
  const game=create();
  let index=0;
  if(snapshot){
   const ledger=game.secondHalf;
   Object.assign(game,structuredClone(snapshot.state));
   game.secondHalf=Object.assign(ledger,game.secondHalf);
   game.pinned=tricks.find(t=>t.code===game.pinned.code);
   index=snapshot.index;
  }
  const advance=game.advance.bind(game);
  game.advance=dt=>{
   const to=Math.min(end,game.now+Math.max(0,dt));
   while(index<events.length&&events[index][0]<=to+1e-6){
    const event=events[index++];
    advance(event[0]-game.now);
    apply(game,event);
   }
   advance(to-game.now);
   after?.(game);
  };
  return {game,snapshot(){
   const {advance,...state}=game;
   return {index,state:structuredClone(state)};
  }};
 }
 return (at=0)=>{
  const to=Math.min(end,Math.max(0,at)),slot=Math.floor(to/interval);
  if(slot>checkpoints.length){
   indexer??=player();
   while(checkpoints.length<slot){
    indexer.game.advance(interval);
    checkpoints.push(indexer.snapshot());
   }
  }
  const {game}=player(checkpoints[slot-1]);
  game.advance(to-game.now);
  return game;
 };
}
