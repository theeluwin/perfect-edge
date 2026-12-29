import test from 'node:test';
import assert from 'node:assert/strict';
import {near} from '../support/assertions.mjs';
import {launch,heightAt,tuckAt,angleAt,evaluate,targets,windowFor} from '../../client/physics.mjs';
import {jumpCodes as codes,variants,cue} from '../support/judging.mjs';
const clean=r=>r.quality==='perfect'||r.quality==='good';
import {STEP as step} from '../../client/time.mjs';
const width=w=>(w.maxOpen-w.minOpen)/step+1;
const next=(j,r,variant='normal')=>launch('T',r.exitSpeed,j.stamina-r.cost,j.comboIndex+1,variant);
const play=(j,t)=>{
  const c=cue(j,t);
  assert.ok(c);
  const r=evaluate(j,c.close,c.open);
  assert.ok(clean(r));assert.equal(r.turns,t);
  return r;
};

test('ballistic and angular values use one 60 Hz clock, including partial tucks',()=>{
  for(const code of codes){
    const j=launch(code,93,87);
    assert.equal(heightAt(j,0),0);
    assert.equal(heightAt(j,j.frames),0);
    assert.equal(heightAt(j,j.frames/2),j.apex);
    assert.equal(j.frames,2*j.velocity/981*60);
    for(const open of [4,8,12,22,Math.floor(j.frames/step)*step,null]){
      let area=0;
      const dt=j.frames/10000;
      for(let i=0;i<10000;i++){
        const f=dt*(i+.5),a=tuckAt(j,2,open,f);
        assert.ok(a>=0&&a<=1);
        area+=dt*a;
      }
      const expected=1+j.half+j.rate*area;
      const result=evaluate(j,2,open);
      near(result.rotations,expected);
      assert.equal(result.rotations,angleAt(j,2,open,j.frames));
    }
    assert.ok(evaluate(j,2,null).fall);
    assert.ok(evaluate(j,2,Math.floor(j.frames/step)*step).fall);
  }
});
test('singles need no lock, Euler remains a single, and previews cannot set results',()=>{
  for(const code of [...codes,'Eu']){
    const j=launch(code,100,100);
    assert.deepEqual(targets(j)[0],{turns:1,close:null,open:null,minOpen:null,maxOpen:null,minClose:null,maxClose:null});
    assert.equal(evaluate(j).rotations,code==='A'?1.5:1);
    assert.equal(evaluate(j).quality,'perfect');
    assert.deepEqual(evaluate({...j,goal:4,target:{turns:4}}),evaluate(j));
    assert.equal(windowFor(j,1,null),null);
  }
  const eu=launch('Eu',100,100,1);
  assert.equal(targets(eu).length,1);
  assert.deepEqual(evaluate(eu,2,24),evaluate(eu));
});
test('coach windows match exhaustive judging at all legal lock and release frames',()=>{
  for(const code of codes)for(const variant of variants){
    for(const [v,s,i] of [[0,0,0],[36,57,1],[70,100,0],[75,100,0],[91,83,2],[98,99,0],[100,100,0]]){
      const j=launch(code,v,s,i,variant),ts=targets(j);
      const locks=[null,[],[],[],[]];
      for(let lock=0;lock<j.frames;lock+=step){
        const actual=[null,[],[],[],[]];
        for(let release=lock+step;release<=j.frames;release+=step){
          const r=evaluate(j,lock,release);
          if(clean(r))actual[r.turns].push(release);
        }
        for(let t=1;t<=4;t++){
          const w=windowFor(j,t,lock);
          if(!actual[t].length)assert.equal(w,null);
          else{
            assert.deepEqual(w,{minOpen:actual[t][0],maxOpen:actual[t].at(-1)});
            assert.equal(width(w),actual[t].length);
            locks[t].push(lock);
          }
        }
      }
      for(let t=2;t<=4;t++){
        const c=ts.find(a=>a.turns===t);
        if(!locks[t].length)assert.equal(c,undefined);
        else{
          assert.equal(c.minClose,locks[t][0]);
          assert.equal(c.maxClose,locks[t].at(-1));
          assert.equal((c.maxClose-c.minClose)/step+1,locks[t].length);
          assert.deepEqual(windowFor(j,t,c.close),{minOpen:c.minOpen,maxOpen:c.maxOpen});
          assert.ok(c.minOpen<=c.open&&c.open<=c.maxOpen);
          play(j,t);
        }
      }
    }
  }
});
test('normal difficulty ramps up from singles to full-speed quads',()=>{
  for(const code of codes){
    const typical=launch(code,75,100),fast=launch(code,100,100);
    assert.ok(width(windowFor(typical,1,2))>=2);
    for(const j of [typical,launch(code,90,100),fast]){
      assert.ok([6,7,8].includes(width(windowFor(j,2,2))));
      assert.ok([5,6].includes(width(windowFor(j,3,2))));
    }
    assert.equal(cue(typical,4),undefined);
    const quad=cue(fast,4);
    assert.equal(quad.minClose,0);assert.ok(quad.maxClose<=4);
    assert.ok(fast.frames-quad.open>=4&&fast.frames-quad.open<8);
    assert.equal(play(fast,4).quality,'perfect');
    for(let lock=quad.minClose;lock<=quad.maxClose;lock+=step)
      assert.ok(width(windowFor(fast,4,lock))===3);
    assert.equal(cue(launch(code,100,55),4).maxClose,2);
    assert.ok(cue(launch(code,100,85),4));
    assert.deepEqual(targets(launch(code,100,0)),[]);
  }
});
test('with both Arm holds buffered, a low-reserve 4A + 3Lo has just one clean release pair',()=>{
  function pairs(stamina){
    const first=launch('A',100,stamina),ok=[];
    for(let a=step;a<first.frames;a+=step){
      const axel=evaluate(first,0,a);
      if(!clean(axel)||axel.turns!==4)continue;
      const second=launch('Lo',axel.exitSpeed,stamina-axel.cost,1);
      for(let b=step;b<second.frames;b+=step){
        const loop=evaluate(second,0,b);
        if(clean(loop)&&loop.turns===3)ok.push([a,b]);
      }
    }
    return ok;
  }
  assert.deepEqual(pairs(31),[]);
  assert.deepEqual(pairs(32),[[41,30]]);
  assert.equal(pairs(33).length,8);
});

test('a clean 4Lz or 4T leaves three 3T releases per viable lock',()=>{
  for(const code of ['Lz','T'])for(const variant of variants)for(const [v,s] of [[99,99],[99,100],[99.5,99.5],[100,99],[100,100],[100,94.6]]){
    const j=launch(code,v,s,0,variant);
    assert.equal(play(j,4).quality,'perfect');
    const q=cue(j,4);
    for(let lock=q.minClose;lock<=q.maxClose;lock+=step){
      const w=windowFor(j,4,lock);
      for(let open=w.minOpen;open<=w.maxOpen;open+=step)for(const arms of variants){
        const r=evaluate(j,lock,open),k=next(j,r,arms);
        assert.ok(k.apex<j.apex&&k.frames<j.frames&&k.speed<j.speed&&k.stamina<j.stamina);
        assert.equal(play(k,3).quality,'perfect');
        const c=cue(k,3);
        for(let l=c.minClose;l<=c.maxClose;l+=step){
          const u=windowFor(k,3,l);
          assert.equal(width(u),3);
          assert.equal(cue(k,4),undefined);
          assert.ok(clean(evaluate(k,l,u.minOpen)));
          assert.ok(!clean(evaluate(k,l,u.minOpen-step)));
          assert.ok(clean(evaluate(k,l,u.minOpen+step)));
          assert.ok(clean(evaluate(k,l,u.maxOpen)));
          assert.ok(!clean(evaluate(k,l,u.maxOpen+step)));
        }
      }
    }
  }
});
test('actual rotation changes stamina and speed, and 3+3 is viable with enough momentum',()=>{
  for(const code of ['T','Lz']){
    const j=launch(code,100,100);
    const outcomes=[1,2,3,4].map(t=>play(j,t));
    for(let k=1;k<4;k++){
      assert.ok(outcomes[k].cost>outcomes[k-1].cost);
      assert.ok(outcomes[k].exitSpeed<outcomes[k-1].exitSpeed);
    }
    assert.ok([5,6].includes(width(cue(next(j,outcomes[2]),3))));
    const good=launch(code,90,100);
    play(next(good,play(good,3)),3);
    const slow=launch(code,75,100);
    assert.equal(cue(next(slow,play(slow,3)),3),undefined);
    const e=evaluate(j,2,20),f=evaluate(j,2,22);
    assert.equal(e.turns,f.turns); assert.ok(e.cost<f.cost);
  }
});
test('late arm selection changes the live coach without changing the flight',()=>{
  const j=launch('Lz',100,100);
  const original=targets(j);
  j.variant='rippon';
  const raised=launch('Lz',100,100,0,'rippon');
  assert.deepEqual(targets(j),targets(raised));
  assert.deepEqual(evaluate(j,2,42),evaluate(raised,2,42));
  assert.notEqual(targets(j),original);
  assert.equal(j.apex,raised.apex);
  assert.equal(j.frames,raised.frames);
});

test('the decision clock accepts every whole 60 Hz frame only',()=>{
  for(const code of codes){
    const j=launch(code,100,100);
    for(const t of targets(j).slice(1)){
      for(const name of ['minClose','maxClose','minOpen','maxOpen','close','open']){
        assert.ok(Number.isInteger(t[name]/step));
      }
      assert.equal(windowFor(j,t.turns,t.close+.5),null);
      assert.ok(!clean(evaluate(j,t.close+.5,t.open)));
      assert.ok(!clean(evaluate(j,t.close,t.open+.5)));
    }
  }
  const j=launch('T',100,100);
  assert.equal(j.velocity,380);
  assert.equal(j.frames,2*380/981*60);
  assert.match(evaluate(j,2,null).tip,/4f/);
  assert.match(evaluate(j,8,34).tip,/2f/);
});

test('every attainable triple or quad has at least three releases even at threshold speed',()=>{
  for(const code of codes)for(const arm of ['normal','rippon'])for(const combo of [0,1,2]){
    for(let v=60;v<=100;v+=.5){
      const j=launch(code,v,100,combo,arm);
      for(const n of [3,4]){
        if(combo&&n===4)assert.equal(cue(j,n),undefined);
        for(let c=0;c<=6;c++){
          const w=windowFor(j,n,c);
          if(!w)continue;
          assert.ok(width(w)>=3);
          for(let f=w.minOpen;f<=w.maxOpen;f++){
            const r=evaluate(j,c,f);
            assert.equal(r.turns,n);
            assert.ok(clean(r));
            assert.ok(Math.abs(r.rotations-n-j.half)<.25);
            assert.ok(j.frames-f>=4-1e-9);
          }
        }
      }
    }
  }
});
test('4T + 3T accepts all nine tight timing pairs, never a second 4T',()=>{
  const q=launch('T',100,100);
  for(let c=0;c<=2;c++)for(let d=-1;d<=1;d++){
    const open=cue(q,4).open+d;
    const quad=evaluate(q,c,open);
    assert.equal(quad.quality,'perfect');assert.equal(quad.label,'4T');
    assert.equal(quad.rotations,evaluate(q,2,open).rotations);
    const j=next(q,quad);
    assert.equal(cue(j,4),undefined);
    for(let i=0;i<=2;i++)for(let e=-1;e<=1;e++){
      const triple=evaluate(j,i,cue(j,3).open+e);
      assert.equal(triple.quality,'perfect');assert.equal(triple.label,'3T');
      assert.equal(cue(next(j,triple),4),undefined);
    }
  }
});

test('the same speed and lock show only funded release frames, even a cent apart',()=>{
 const q=launch('Lz',100,100),{open,close}=cue(q,4);
 const cost=evaluate(q,close,open).cost;
 for(const reserve of [cost,cost-.01,cost+.01,cost-.01]){
  const j=launch('Lz',100,reserve),w=windowFor(j,4,close);
  const included=w&&w.minOpen<=open&&open<=w.maxOpen;
  assert.equal(Boolean(included),reserve>=cost);
  assert.equal(clean(evaluate(j,close,open)),reserve>=cost);
 }
});
