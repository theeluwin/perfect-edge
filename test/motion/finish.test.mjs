import test from 'node:test';
import assert from 'node:assert/strict';
import {Game} from '../../client/game.mjs';
import {simulate,entry,gapItem} from '../../client/plan.mjs';
import {stream,coachRecord,recordGame} from '../../client/replay.mjs';
import {musicLimit} from '../../client/catalog.mjs';
import {showcases} from '../../client/showcase.mjs';
import {finishWeight} from '../../client/finish.mjs';
import {tap} from '../support/input.mjs';
import {motionRig,samePose} from '../support/rig.mjs';
import {Vector3} from 'three';

const {draw,bones,at:position,snapshot:capture,contact}=motionRig();
const gaze=()=>{
 const dir=bones.Head.getWorldDirection(new Vector3());
 return Math.atan2(dir.x,dir.z)*180/Math.PI;
};

test('LK + RK and AK release the support blade without rewinding on motion expiry',()=>{
 for(const back of [false,true])for(const foot of ['L','R'])for(const edge of ['Inside','Outside']){
  const chord=['KeyD','KeyF'],key=foot==='L'?'KeyD':'KeyF';
  const live=new Game(),alias=new Game();
  for(const g of [live,alias])Object.assign(g,{foot,back,edge});
  for(const closing of [true,false]){
   for(const [g,keys] of [[live,closing?chord:[key]],[alias,closing?['KeyG']:[key]]]){
    if(!closing&&edge==='Inside')g.input(foot==='L'?'ArrowRight':'ArrowLeft',true);
    for(const code of keys)g.input(code,true);
    for(const code of keys)g.input(code,false);
   }
   const ticks=live.motion.duration;
   const free='Foot.'+(foot==='L'?'R':'L');
   let previous,velocity;
   for(let i=0;i<=ticks+2;i++){
    draw(live);const p=position(free),a=capture();
    assert.ok(contact()[foot]);
    if(i===ticks)assert.equal(live.motion,null);
    if(previous){
     const step=p.clone().sub(previous);
     if(velocity)assert.ok(step.distanceTo(velocity)<.042,'abrupt ankle reversal at '+i);
     if(i>=ticks)assert.ok(step.length()<.03,'free skate snapped at '+i);
     velocity=step;
    }
    previous=p;
    draw(alias);samePose(a,capture());
    live.advance(1);alias.advance(1);
   }
   if(closing)assert.ok(contact().L&&contact().R);
   if(back)assert.ok(Math.abs(gaze()+155)<5);
  }
 }
});

test('an arm change during a transfer does not restart the lower body clock',()=>{
 for(const cmd of ['LK','RK','AK']){
  const a=new Game(),b=new Game();
  if(cmd!=='AK')for(const g of [a,b]){g.act('AK');g.advance(14)}
  a.act(cmd);b.act(cmd);
  for(let i=0;i<22;i++){
   if(i===4)a.hand(true,8);
   if(i===9)a.hand(false);
   draw(a);const p=position('Foot.L'),q=position('Foot.R');
   draw(b);
   assert.ok(p.distanceTo(position('Foot.L'))<1e-7);
   assert.ok(q.distanceTo(position('Foot.R'))<1e-7);
   a.advance(1);b.advance(1);
  }
 }
});

test('each showcase lands on the final musical accent with a held toe and blade',()=>{
 for(const [id,items] of Object.entries(showcases)){
  const p=simulate(items,{format:id.slice(0,2),limit:musicLimit(id,id.slice(0,2))}),g=p.play(p.end-72);
  let amount=0;
  for(let tick=72;tick>=0;tick--){
   const w=finishWeight(g);
   assert.ok(w>=amount,id);
   amount=w;
   if(tick===8||tick===0){
    const s=draw(g),row=contact();
    assert.equal(s.finish,1,id);
    assert.equal(s.kind,'finish');
    const toe=s.support==='L'?'R':'L';
    assert.ok(row[toe]?.[4]>=85&&row[s.support]?.[4]<75,id);
    assert.ok(Math.abs(gaze()+135)<9,id);
   }
   if(tick)g.advance(1);
  }
  const last=capture();
  draw(p.play(p.end-8));samePose(last,capture());
  assert.equal(g.now,p.end);
  assert.equal(g.score,p.score);

  const tail=items.at(-1);
  assert.ok(tail.freeze>=.3&&tail.freeze<=5,id+' closing hold');
  const frame=p.end-Math.round(tail.freeze*60);
  for(const run of [p,stream(JSON.parse(JSON.stringify(coachRecord(p,id))))]){
   assert.ok(finishWeight(run.play(frame-1))<1,id);
   assert.equal(finishWeight(run.play(frame)),1,id);
   assert.equal(finishWeight(run.play(p.end)),1,id);
  }
 }
});

test('short endings reserve time for the approach',()=>{
 const tail=n=>gapItem({smooth:true,n,ending:'beat',freeze:3.5});
 assert.equal(tail(1.1).ending,undefined);
 assert.equal(tail(1.2).freeze,.3);
 assert.equal(tail(1.9).freeze,1);
});

test('short drafts end only on available free time, and direct seeks reproduce the pose',()=>{
 const p=simulate([entry('push',3),entry('gap',1.6)]);
 const recorded=stream(coachRecord(p,'Ending'));
 const g=p.play();
 for(const t of [p.end-51,p.end-37,p.end-8,p.end]){
  g.advance(t-g.now);draw(g);const snapshot=capture();
  draw(recorded.play(t));samePose(snapshot,capture());
 }
 assert.equal(finishWeight(g),1);
 for(const tail of [entry('gap',.3),entry('comb',4),entry('T',2)]){
  const cut=simulate([entry('push',4),tail]);
  assert.equal(finishWeight(cut.play(cut.end-1)),0);
 }
});

test('late strokes precede the closing pose, which is held through a replay seek',()=>{
 const take=recordGame('SP'),g=take.game;
 g.setMusicLimit(75);
 g.advance(g.limit-6);
 assert.equal(finishWeight(g),0);
 draw(g);const before=capture();
 tap(g,'KeyF');
 draw(g);samePose(before,capture());
 g.advance(6);
 assert.ok(g.motion);
 assert.equal(finishWeight(g),0);
 g.advance(13);
 assert.equal(g.motion,null);
 assert.ok(g.finishing.start>g.limit);
 g.advance(31);
 assert.ok(finishWeight(g)>0&&finishWeight(g)<1);
 draw(g);const pose=capture(),at=g.now;
 g.advance(100);
 assert.equal(draw(g).finish,1);
 const last=capture(),replay=stream(take.snapshot());
 draw(replay.play(at));samePose(pose,capture());
 draw(replay.play(g.now));samePose(last,capture());
});

test('a live skater gathers the free foot, bows on both blades and rises without replaying the ceremony',()=>{
 for(const command of ['KeyD','KeyF','KeyG']){
  const session=recordGame('SP'),g=session.game;
  g.setMusicLimit(90);tap(g,command);g.advance(200);
  const stamp=g.now;
  assert.equal(draw(g).finish,1);
  const snapshot=capture();
  let start,low,previous;
  for(let i=0;i<=220;i++){
   g.ceremony=i;
   const state=draw(g),ice=contact(),p=position('Head');
   if(previous)assert.ok(previous.distanceTo(p)<.024);
   if(i<=55)samePose(snapshot,capture());
   if(i>=94){
    assert.equal(state.kind,'bow');
    assert.ok(ice.L&&ice.R);
   }
   if(i===94)start=p;
   if(i===138)low=p;
   if(i===220){
    assert.ok(low.y<start.y-.115);
    assert.ok(low.distanceTo(start)>.31);
    assert.ok(start.distanceTo(p)<.03);
   }
   previous=p;
  }
  assert.equal(g.now,stamp);
  const saved=stream(session.snapshot()).play(stamp);
  assert.equal(draw(saved).kind,'finish');
  samePose(snapshot,capture());
 }
});
