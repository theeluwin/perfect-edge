// Exercise the public keyboard path, including the original order of releases.
export const down=(game,key)=>game.input(key,true);
export const up=(game,key)=>game.input(key,false);
export function chord(game,keys){
 for(const key of keys)down(game,key);
 for(const key of [...keys].reverse())up(game,key);
}
export function tap(game,key){
 down(game,key);up(game,key);
}

// ↓↘→ (or ↓↙←). Most tests enter the whole command on the same tick.
// Combination tests advance between direction changes to test buffering.
export function roll(game,{code='Space',side='ArrowRight',hold=false,interval=0}={}){
 down(game,'ArrowDown');if(interval)game.advance(interval);
 down(game,side);if(interval)game.advance(interval);
 up(game,'ArrowDown');if(interval)game.advance(interval);
 down(game,code);if(!hold)up(game,code);
 up(game,side);
}
