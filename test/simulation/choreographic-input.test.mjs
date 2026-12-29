import test from 'node:test';
import assert from 'node:assert/strict';
import {tap} from '../support/input.mjs';
import {recordGame,stream} from '../../client/replay.mjs';
import {heldPose,phrases} from '../../client/phrases.mjs';
import {Game} from '../../client/game.mjs';
import {musicLimit} from '../../client/catalog.mjs';
import {simulate} from '../../client/plan.mjs';
import {showcases} from '../../client/showcase.mjs';

test('neutral Pose hold starts a passage and releases into the next command without changing edges',()=>{
 const take=recordGame('SP'),g=take.game;
 tap(g,'KeyA');g.advance(35);
 assert.ok(!g.choreo);
 const foot=g.foot,edge=g.edge;
 g.input('KeyA',true);g.advance(90);
 assert.ok(g.choreo.manual);
 const first={...g.choreo},at=g.now-1;
 assert.equal(g.foot,foot);assert.equal(g.edge,edge);
 g.input('KeyA',false);assert.equal(g.choreo,null);
 g.advance(20);g.input('KeyA',true);g.advance(55);
 assert.ok(g.choreo.manual);assert.notEqual(g.choreo.phrase,first.phrase);
 tap(g,'KeyF');assert.equal(g.choreo,null);g.input('KeyA',false);g.advance(60);
 assert.equal(g.foot,'R');assert.equal(g.score,0);
 const play=stream(take.snapshot()).play;
 assert.deepEqual(play(at).choreo,first);
 assert.equal(play(g.now).choreo,null);
 assert.equal(play(g.now).foot,'R');
});
test('a directed Pose and a spin still keep their original command paths',()=>{
 const g=new Game();
 g.input('ArrowRight',true);g.input('KeyA',true);g.advance(100);
 assert.equal(g.pose,'camel');assert.ok(!g.choreo);
 g.input('KeyA',false);g.input('ArrowRight',false);
 g.startSpin(1);g.input('KeyA',true);g.advance(60);
 assert.ok(g.spin);assert.ok(!g.choreo);
});
test('the short special FS uses the same clock, second-half bonus and closing gesture in preview and match',()=>{
 const end=musicLimit('FS11'),g=recordGame('FS').game;
 assert.equal(g.limit,14400);
 g.setMusicLimit(end);
 assert.equal(end,5454);
 const p=simulate(showcases.FS11,{format:'FS',limit:end});
 assert.equal(p.play().secondHalf.start,g.secondHalf.start);
 assert.equal(p.end,end);assert.equal(p.issues,0);
 assert.deepEqual(p.rows.filter(r=>r.actual?.startsWith('4')).map(r=>r.actual),['4Lz','4T']);
 assert.equal(p.rows.filter(r=>r.spinStart!=null).length,3);
 assert.equal(p.rows.find(r=>r.item.k==='steps').parts.length,24);
 assert.deepEqual(p.rows.filter(r=>r.air).slice(3,6).map(r=>r.actual),['3A','Eu','3S']);
 g.advance(end);assert.ok(g.outro);
 g.advance(120);assert.ok(g.ended);
});

test('held Pose draws different openings on a steady cadence and never queues unseen lines',()=>{
 for(const [foot,speed] of [['L',48],['R',92],[null,15]]){
  const g=Object.assign(new Game('match'),{foot,speed,fixed:true});
  const seen=[];
  for(let i=0;i<16;i++){
   g.input('KeyA',true);g.advance(52);
   const first=g.choreo.phrase;
   assert.ok(!seen.slice(-3).includes(first),first+' repeated');
   seen.push(first);
   g.input('KeyA',false);g.advance(22);
   assert.deepEqual(g.passageHistory,seen.slice(-6));
  }
  assert.ok(new Set(seen).size>=6);
 }
});

test('a long held Pose travels through authored joins with no duplicate lines',()=>{
 const {motifs,openings}=heldPose;
 const ids=Object.keys(motifs);
 for(const [foot,speed,tier] of [['L',48,'glide'],['R',72,'fast'],[null,88,'quiet'],['R',19,'quiet']]){
  for(let t=0;t<36;t++){
   const g=Object.assign(new Game('match'),{foot,speed});
   g.advance(t);g.input('KeyA',true);g.advance(11);
   const {route}=g.choreo;
   assert.equal(route.length,9);
   const labels=route.map(s=>s.phrase);
   assert.equal(new Set(labels).size,labels.length);
   let pool=openings[tier];
   for(let j=0;j<route.length;j+=3){
    const id=ids.find(k=>motifs[k].line[0]===labels[j]);
    assert.ok(pool.includes(id));
    assert.deepEqual(labels.slice(j,j+3),motifs[id].line);
    pool=motifs[id].next;
   }
   let prev=0;
   for(const {phrase,end} of route){
    g.advance(g.choreo.start+(prev+end)*.5*g.choreo.duration-g.now);
    assert.equal(g.stateName,phrases[phrase]);prev=end;
   }
  }
 }
});
