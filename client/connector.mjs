import {connector} from './generated/balance.mjs';
const {turns,quick,arc,glide}=connector;

// A connector is a timed passage of skating, not an energy refill.
// Arcs, changes of edge and the approach run use the normal commands.
export function connect(ticks,pattern,{g,act,body,turn,wait}){
 const transfer=d=>act(g.foot==='R'?'LK':'RK',d);
 const end=g.now+ticks;
 let sign=g.foot==='R'?4:6,pass=0;
 const remain=()=>end-g.now;
 // Interleaved edge holds, checks and pushes have the same commands
 // and energy costs as live skating. The exit run keeps its full time.
 if(pattern==='turns'&&!g.ended&&remain()>=turns.minTicks){
  transfer(sign);wait(turns.stroke);
  turn('three');wait(turns.afterThree);turn('bracket');wait(turns.afterBracket);
  sign=10-sign;
 }else if(pattern==='quick'){
  for(let i=0;i<quick.count&&remain()>=quick.minTicks;i++){
   transfer(sign);wait(i%2?quick.second:quick.first);sign=10-sign;
  }
 }else if(pattern==='arc'){
  while(!g.ended&&remain()>=arc.minTicks){
   transfer(sign);wait(arc.stroke);body(2);wait(arc.pose);body(5);wait(arc.release);
   act(g.foot+'K',10-sign);wait(arc.return);sign=10-sign;
  }
 }
 while(!g.ended&&remain()>=glide.minTicks){
  transfer(sign);wait(18);
  if(pass%glide.doubleEvery===0){transfer(sign);wait(18)}
  wait(glide.coast);
  act(g.foot+'K',10-sign);wait(glide.return);
  sign=10-sign;pass++;
 }
 // Finish with alternating strokes into the entry. Leave no pending
 // motion at a normal boundary, even for sub-second passages.
 while(!g.ended&&remain()>=18){
  if(remain()<36)wait(remain()-18);
  transfer(sign);wait(18);sign=10-sign;
 }
 if(remain()>0)wait(remain());
}
