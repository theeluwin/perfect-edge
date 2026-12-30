import test from 'node:test';
import assert from 'node:assert/strict';
import {chapters,createSeason,standings} from '../../client/season.mjs';
import {seasonField} from '../../client/season-cast.mjs';
import {locales} from '../../client/i18n.mjs';
import {trackOf,musicLimit} from '../../client/catalog.mjs';
import {showcases} from '../../client/showcase.mjs';
import {simulate} from '../../client/plan.mjs';
import {evaluatePCS} from '../../client/pcs.mjs';
import {recordGame,recordComponents} from '../../client/replay.mjs';

const midpoint=()=>.5;
function slot(initial,random=midpoint){
 let data=initial;
 return ()=>createSeason({random,saved:()=>structuredClone(data),save(key,value){
  assert.equal(key,'season');data=structuredClone(value);return true;
 }});
}

test('each target unlocks exactly one new chapter after a single skate of the correct format',()=>{
 const load=slot();
 assert.deepEqual(chapters.map(x=>x.format),['SP','SP','FS','SP','FS']);
 assert.deepEqual(chapters.map(x=>x.music),['SP04','SP03','FS05','SP08','FS10']);
 for(const {no,format,music,target} of chapters){
  const s=load();
  assert.equal(s.state.chapter,no);
  assert.equal(s.state.unlocked,no);
  assert.equal(s.state.complete,false);
  for(const c of chapters)assert.equal(s.canSelect(c.no),c.no<=no);
  assert.throws(()=>s.begin(no+1),RangeError);
  const a=s.begin(no);
  assert.deepEqual(a,{no,format,music});
  const fail=s.finish(a,(target-1)/100);
  assert.equal(fail.pass,false);
  assert.equal(fail.total,target-1);
  const retry=load();
  assert.equal(retry.state.chapter,no);
  assert.equal(retry.state.best[no],target-1);
  assert.ok(!retry.canSelect(no+1));
  const next=retry.begin(no);
  assert.deepEqual(next,a);
  const result=retry.finish(next,target/100);
  assert.ok(result.pass);
  assert.equal(result.total,target);
  assert.equal(result.rows.find(r=>r.id==='you').total,target);
  assert.ok(result.rows[0].id!=='you','rank does not gate qualification');
  assert.equal(load().state.best[no],target);
 }
 assert.deepEqual(load().state,{version:2,chapter:5,unlocked:5,complete:true,champion:false,
  best:Object.fromEntries(chapters.map(c=>[c.no,c.target]))});
});

test('the title follows the actual final draw, independently of the personal best',()=>{
 let luck=1;
 const load=slot({version:2,chapter:5,unlocked:5},()=>luck);
 function skate(no,score){
  const s=load();
  return s.finish(s.begin(no),score).rows.find(r=>r.id==='you').rank;
 }
 assert.equal(skate(4,95),1);
 assert.equal(load().state.champion,false);
 assert.ok(skate(5,90)>1);
 assert.equal(load().state.complete,true);
 assert.equal(load().state.champion,false);
 luck=.5;
 assert.equal(skate(5,85.02),1); // joint first, below the best
 assert.equal(load().state.champion,true);
 luck=1;
 assert.ok(skate(5,90.5)>1);
 skate(5,20);skate(1,10);
 assert.equal(load().state.best[5],9050);
 assert.equal(load().state.champion,true);
});

test('only a guaranteed first can recover an unrecorded v2 title',()=>{
 const saved={version:2,chapter:2,unlocked:5,complete:true};
 for(const [score,won] of [[7500,false],[9096,false],[9097,true],[9330,true]]){
  assert.equal(slot({...saved,best:{5:score}})().state.champion,won);
 }
 assert.equal(slot({...saved,champion:true,complete:false,best:{5:9500}})().state.champion,false);
});

test('no skipping, stale, interrupted or duplicate submissions',()=>{
 const load=slot(),s=load();
 for(const no of [0,-1,2,6,1.5,'1',null])assert.throws(()=>s.begin(no),RangeError);
 const a=s.begin(1);
 s.cancel();assert.equal(s.finish(a,20),null);
 const b=s.begin(1),c=s.begin(1);
 assert.equal(s.finish(b,20),null);
 for(const score of [NaN,Infinity,-2,-.001,null,10000])assert.equal(s.finish(c,score),null);
 assert.deepEqual(load().state.best,{});
 assert.equal(s.finish(c,0).pass,false);
 assert.equal(s.finish(c,15),null);
 assert.equal(load().state.best[1],0);
 assert.equal(load().state.unlocked,1);
});

test('a replay changes only that chapter’s best and never removes later chapters or a clear',()=>{
 const load=slot(),s=load();
 for(const no of [1,2,3])s.finish(s.begin(no),70);
 assert.equal(s.state.unlocked,4);
 for(const score of [5,80,50]){
  s.finish(s.begin(2),score);
  assert.equal(load().state.chapter,2);
  assert.equal(load().state.unlocked,4);
  assert.ok(!s.canSelect(5));
 }
 assert.deepEqual(load().state.best,{1:7000,2:8000,3:7000});
 s.finish(s.begin(4),50);
 assert.equal(s.finish(s.begin(5),93.3).rows[0].id,'you');
 for(const {no} of chapters){
  s.finish(s.begin(no),1);
  const again=load();
  assert.ok(again.state.complete);
  assert.equal(again.state.chapter,no);
  assert.ok(again.canSelect(5));
  assert.equal(again.state.best[5],9330);
 }
});

test('old checkpoints retain access and prologue best without reusing combined scores or adding SP to FS',()=>{
 const best={1:1800,2:5070,3:8210,4:10343,5:12567};
 for(const [chapter,complete,selected,unlocked,cleared] of [
  [3,false,3,3,false],[5,false,5,5,false],[1,true,1,5,true],[6,false,5,5,true],[6,true,5,5,true]
 ]){
  const load=slot({version:1,started:true,chapter,complete,sp:3950,best});
  const s=load();
  assert.deepEqual(s.state,{version:2,chapter:selected,unlocked,complete:cleared,champion:false,best:{1:1800}});
  const a=s.begin(selected);
  assert.equal(a.format,chapters[selected-1].format);
  assert.deepEqual(load().state,s.state);
 }
});

test('a v1 qualifier keeps its recorded short score as a best without advancing or resuming a pair',()=>{
 for(const chapter of [2,4])for(const sp of [0,4950,null,-1,1.5]){
  const load=slot({version:1,started:true,chapter,sp,best:{1:1800,[chapter]:10000}});
  const s=load();
  const best={1:1800};
  if(sp===0||sp===4950)best[chapter]=sp;
  assert.deepEqual(s.state.best,best);
  assert.ok(!s.canSelect(chapter+1));
  const a=s.begin(chapter);
  assert.equal(a.format,'SP');
  assert.ok(!s.finish(a,10).pass);
  assert.equal(load().state.best[chapter],sp===4950?4950:1000);
  assert.ok(!load().canSelect(chapter+1));
 }
});

test('opponents vary once per performance within seven percent, never the player score or target',()=>{
 let sample=0,calls=0;
 const s=slot(null,()=>{calls++;return sample})();
 const first=s.finish(s.begin(1),15),snapshot=structuredClone(first.rows);
 assert.equal(calls,4);
 sample=.9999;
 const second=s.finish(s.begin(1),15);
 assert.equal(calls,8);
 assert.deepEqual(first.rows,snapshot);
 assert.ok(first.pass&&second.pass);
 const score=(r,id)=>r.rows.find(row=>row.id===id).total;
 for(const {id,total} of standings(1,1500,midpoint)){
  assert.equal(score(first,id),id==='you'?1500:Math.round(total*.93));
  assert.equal(score(second,id),id==='you'?1500:Math.round(total*1.07));
 }
});

test('identical scores share a rank and the player appears first among ties',()=>{
 const winningScore=standings(5,0,midpoint)[0].total;
 const rows=standings(5,winningScore,midpoint);
 assert.equal(rows[0].id,'you');
 assert.deepEqual(rows.slice(0,3).map(r=>r.rank),[1,1,3]);
});

test('each single-program table has a portrait and localized name for every opponent',()=>{
 for(const {no,focus,title,story} of chapters){
  const rows=standings(no,1234,midpoint);
  assert.ok(rows.length>=5);
  assert.ok(rows.every(r=>Number.isInteger(r.total)&&!('sp' in r)&&!('fs' in r)));
  for(const [lang,pack] of Object.entries(locales)){
   if(lang!=='ko')assert.ok(pack.messages[title]&&pack.messages[story],lang+' '+no);
   const field=seasonField(no,lang);
   assert.deepEqual(field.map(x=>x.id).sort(),rows.map(x=>x.id).filter(id=>id!=='you').sort());
   if(focus)assert.ok(field.some(p=>p.id===focus&&p.name&&p.look));
  }
 }
});

test('malformed saves cannot unlock chapters and write failures permit in-memory progress',()=>{
 for(const data of [{version:1,started:true,chapter:12},{version:2,chapter:3,unlocked:2},
  {version:2,chapter:3,unlocked:6},{version:3,chapter:5,unlocked:5}]){
  assert.deepEqual(slot(data)().state,slot()().state);
 }
 const s=createSeason({saved:()=>({version:2,chapter:1,unlocked:1,complete:true,best:{1:Infinity,2:4000}}),
  save:()=>false,random:midpoint});
 assert.deepEqual(s.state,slot()().state);
 s.finish(s.begin(1),17);assert.ok(!s.persistent);assert.equal(s.state.chapter,2);
});

test('set programs fit their clocks and can clear each event',()=>{
 for(const {format,music,target} of chapters){
  const song=trackOf(music);
  assert.equal(song.program,format);
  const plan=simulate(showcases[music],{format,limit:musicLimit(music)});
  assert.equal(plan.end,Math.round(song.durationSec*60));
  assert.ok(evaluatePCS(plan).total*100>=target);
 }
});

test('a full idle match feeds its actual replay score to the prologue without unlocking anything',()=>{
 const s=slot()(),attempt=s.begin(1),live=recordGame(attempt.format);
 live.game.advance(180*60);
 assert.ok(live.game.ended);
 const snapshot=live.snapshot();snapshot.music=attempt.music;
 const {total}=recordComponents(snapshot);
 const outcome=s.finish(attempt,total);
 assert.equal(outcome.total,Math.round(total*100));
 assert.ok(!outcome.pass);
});
