import {finishWeight} from './finish.mjs';
// The skater must start an interrupted action at the exact input tick, even
// when the renderer skipped that frame or we're seeking through an old take.
// Marks retain only animation channels. No render objects or scoring history.
export function rememberForm(g,now=g.now){
 if(g.analysisOnly)return;
 const list=g.formMarks??=[];
 if(list.at(-1)?.now===now)return list.at(-1);
 const s=g.spin,t=g.twizzle;
 list.push({
  now,finishWeight:finishWeight(g),finishFrom:g.finishFrom,foot:g.foot,back:g.back,edge:g.edge,speed:g.speed,
  distance:g.distance,track:g.track&&{heading:g.track.heading},
  spinExit:g.spinExit,pose:g.pose,poseAt:g.poseAt,arms:{...g.arms},
  spin:s&&{start:s.start,turns:s.turns,entryRate:s.entryRate,rpm:s.rpm,hop:s.hop,flying:s.flying,sign:s.sign},
  twizzle:t&&{start:t.start,turns:t.turns,sign:t.sign,single:t.single},
  shortage:g.shortage,last:g.last,strokeEnd:g.strokeEnd,motion:g.motion,choreo:g.choreo,stepRun:g.stepRun,current:g.current,
 });
 // A delayed wrist can still carry a fraction of the previous push.
 // Retain 24 back-to-back 18-frame strokes to put the remaining
 // contribution below the precision of a recorded bone transform.
 while(list.length>64||list.length>1&&list[1].now<now-24*18)list.shift();
 return list.at(-1);
}
