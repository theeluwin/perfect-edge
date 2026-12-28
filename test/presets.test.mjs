import test from 'node:test';
import {checkSample} from './support/routine.mjs';
import assert from 'node:assert/strict';
import {presets,simulate} from '../client/plan.mjs';
import {STEP} from '../client/time.mjs';

test('the Euler exercise and short program are available',()=>{
 for(const name of ['오일러 연결','쇼트 구성'])assert.ok(presets.some(([title])=>title===name),name);
});

const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-6,a+' != '+b);

// Run the analysis once for each routine. Compare a saved replay seek and
// the different live tick strides against the very same predicted ledger.
for(const [title,items,format] of presets){
 test('practice sample plays and reconciles every score · '+title,()=>{
  const p=simulate(items,{format});
  assert.ok(p.score>0);
  near(p.rows.reduce((x,r)=>x+r.score,0),p.score);
  near(p.rows.reduce((x,r)=>x+(r.bonus||0),0),p.bonus);
  near(p.rows.at(-1).total,p.score);
  const jumps=p.rows.filter(r=>r.actual);
  const verify=g=>{
   assert.equal(g.mode,'plan');
   for(const k of ['score','speed','stamina','falls'])near(g[k],p[k]);
   near(g.now,p.end);near(g.secondHalf.total,p.bonus);
   assert.deepEqual(g.log.filter(r=>r.kind==='jump').reverse().map(r=>r.label),
    jumps.map(r=>r.actual));
  };
  for(const stride of [STEP,14,p.limit]){
   const g=p.play();
   for(let at=0;at<=p.end;at+=stride)g.advance(stride);
   verify(g);
  }
  verify(checkSample(p,title));
  const low=Math.min(...p.rows.map(r=>r.stamina));
  assert.ok(low>5&&low<25,'practice stamina reserve');
  assert.ok(jumps.every(r=>r.quality==='perfect'&&r.item.link===r.link));
  if(title==='쇼트 구성'){
   assert.equal(p.format,'SP');
   assert.equal(p.end,p.limit);
   assert.equal(jumps.filter(r=>!r.link).length,3);
   assert.equal(p.rows.filter(r=>r.spinStart!=null).length,3);
   assert.equal(p.rows.filter(r=>r.item.k==='steps').length,1);
  }
  if(title==='오일러 연결'){
   assert.deepEqual(jumps.map(r=>r.actual),['3F','Eu','3S','3Lz','Eu','3F','3A','Eu','3S']);
   for(const [i,row] of jumps.entries())if(row.actual==='Eu'){
    assert.ok(row.link&&jumps[i+1].link);
    assert.equal(row.score,0);
   }
  }
 });
}
