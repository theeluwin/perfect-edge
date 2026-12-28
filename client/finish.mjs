// A competition has an explicit closing phase after the music and any
// late landing. Program drafts use available open ice within the segment.
// Both are pure time functions for scrubbing and offline video.
export function finishWeight(g){
 if(g.finishWeight!=null)return g.finishWeight; // captured pre-input mark
 if(g.finishing){
  const {start,end}=g.finishing;
  const t=Math.min(1,Math.max(0,(g.now-start)/Math.max(1,end-start-12)));
  return t*t*(3-2*t);
 }
 const end=g.finishAt;
 if(!Number.isFinite(end)||g.now<=end-68||g.title||g.air||g.motion||
    g.spin||g.twizzle||g.pose!=='neutral')return 0;
 const prior=g.formMarks?.at(-1);
 const recovered=g.last?.jump?g.last.at+(g.last.fall?60:32):0;
 const start=Math.max(end-68,g.finishFrom??0,recovered,prior?prior.now+16:0);
 const span=end-start;
 if(span<38||g.now<=start)return 0;
 // An authored downbeat stays fixed even if the exit of a turn delays the check.
 const stop=g.freezeAt??(end-Math.min(16,span*.24));
 const t=Math.min(1,(g.now-start)/(stop-start));
 return t*t*(3-2*t);
}
