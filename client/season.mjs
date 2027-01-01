// One program per chapter. Scores and targets are in hundredths.
export const chapters=[
 {no:1,title:'Prologue',format:'SP',music:'SP04',target:1500,
  story:'Earn a place in the national qualifier with your first short program.'},
 {no:2,title:'National Qualifier',format:'SP',music:'SP03',target:2000,focus:'a',
  story:'{name}, known for steady landings, is also in the qualifier.'},
 {no:3,title:'National Final',format:'FS',music:'FS05',target:4500,focus:'b',
  story:'A place on the national team is at stake. {name} specializes in difficult jumps.'},
 {no:4,title:'International Qualifier',format:'SP',music:'SP08',target:4000,focus:'c',
  story:'Your first international event. Defending champion {name} is competing too.'},
 {no:5,title:'International Final',format:'FS',music:'FS10',target:7500,
  story:'The season finale is here. The free skate decides the champion.'}
];
// Each rival keeps their strengths across competitions. A rematch varies
// each opponent's score by up to 7% without moving the qualifying target.
const marks={
 1:{d1:1657,d2:1462,d3:1579,d4:1085},
 2:{a:2653,d1:2126,d2:1683,d3:1926,d4:1274,d5:1456,d6:1018},
 3:{a:5127,b:6608,d1:4142,d2:3921,d3:4648,d4:3569,d5:4363,d6:3015,d7:4847},
 4:{a:3916,b:3511,c:4804,i1:4156,i2:4398,i3:3185,i4:3224,i5:2819,i6:3708,i7:3465,i8:2539},
 5:{a:6924,b:8502,c:8364,i1:7277,i2:7544,i3:5888,i4:6183,i5:5361,i6:6890,i7:6482,i8:5769}
};
export const pointsOf=cents=>(cents/100).toFixed(2);
const validScore=x=>Number.isSafeInteger(x)&&x>=0&&x<=999999;
const validChapter=n=>Number.isInteger(n)&&n>=1&&n<=chapters.length;

export function standings(no,total,random=Math.random){
 // A stable sort seats the player first within a shared place on the podium.
 const rows=[{id:'you',total}];
 for(const [id,base] of Object.entries(marks[no])){
  rows.push({id,total:Math.round(base*(1+.07*(2*random()-1)))});
 }
 rows.sort((a,b)=>b.total-a.total);
 for(const [i,row] of rows.entries()){
  const prev=rows[i-1];
  row.rank=prev?.total===row.total?prev.rank:i+1;
 }
 return rows;
}

export function isChampion(result){
 return result?.no===chapters.length&&result.pass&&result.rows.some(r=>r.id==='you'&&r.rank===1);
}

function restore(data){
 const blank={version:2,chapter:1,unlocked:1,complete:false,champion:false,best:{}};
 if(data?.version===1&&data.started===true){
  // A v1 checkpoint at the former epilogue already cleared the final.
  const chapter=data.chapter===6?chapters.length:data.chapter;
  if(!validChapter(chapter))return blank;
  const complete=data.complete===true||data.chapter===6;
  // Only the prologue saved a single-program best. An unfinished pair
  // also kept its actual SP score, on the same music as today's qualifiers.
  const best=validScore(data.best?.[1])?{1:data.best[1]}:{};
  if((chapter===2||chapter===4)&&validScore(data.sp))best[chapter]=data.sp;
  return {...blank,chapter,unlocked:complete?chapters.length:chapter,complete,best};
 }
 if(data?.version!==2)return blank;
 const {chapter,unlocked}=data;
 if(!validChapter(chapter)||!validChapter(unlocked)||chapter>unlocked)return blank;
 const best={};
 for(let no=1;no<=unlocked;no++){
  if(validScore(data.best?.[no]))best[no]=data.best[no];
 }
 const complete=data.complete===true&&unlocked===chapters.length;
 // Early v2 saves kept no ranks. Only a tie or better against the highest
 // possible rival (85.02 + 7%) proves a win from the score alone.
 const won=data.champion===true||(data.champion===undefined&&best[5]>=Math.round(8502*1.07));
 const champion=complete&&won&&best[5]>=chapters[4].target;
 return {...blank,chapter,unlocked,complete,champion,best};
}

export function createSeason({saved,save,random=Math.random}){
 const key='season';
 let state=restore(saved(key,null)),persistent=true,active=null;
 function commit(next){
  state=next;
  persistent=save(key,state);
 }
 function canSelect(no){
  return validChapter(no)&&no<=state.unlocked;
 }
 function begin(no){
  if(!canSelect(no))throw RangeError('Unavailable chapter');
  const {format,music}=chapters[no-1];
  commit({...state,chapter:no});
  return active=Object.freeze({no,format,music});
 }
 function finish(attempt,score){
  if(!attempt||attempt!==active||!Number.isFinite(score)||score<0)return null;
  const total=Math.round(score*100);
  if(!validScore(total))return null;
  active=null;
  const {no}=attempt,pass=total>=chapters[no-1].target;
  const best={...state.best,[no]:Math.max(total,state.best[no]??0)};
  // Replaying an earlier event keeps it selected without relocking later ones.
  const advance=pass&&no===state.unlocked&&no<chapters.length;
  const complete=state.complete||(pass&&no===chapters.length);
  // The save, ceremony and table must refer to the very same draw.
  const result={no,total,pass,rows:standings(no,total,random)};
  const champion=state.champion||isChampion(result);
  commit({...state,chapter:advance?no+1:no,unlocked:advance?no+1:state.unlocked,complete,champion,best});
  return result;
 }
 return {get state(){return state},get persistent(){return persistent},
  canSelect,begin,finish,cancel(){active=null}};
}
