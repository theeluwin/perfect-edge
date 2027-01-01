import {test} from 'node:test';
import assert from 'node:assert/strict';
import {Game,LIMITS} from '../../client/game.mjs';
import {simulate,entry} from '../../client/plan.mjs';
import {launch} from '../../client/physics.mjs';
import {TICKS} from '../../client/time.mjs';
import {evaluatePCS} from '../../client/pcs.mjs';
import {spinIssue} from '../../client/spins.mjs';
import {canEditLink} from '../../client/draft.mjs';

const format='EX';

test('the exhibition clock follows the track past FS length and applies only to plans',()=>{
 const limit=301*TICKS;
 const items=Array.from({length:100},()=>entry('connect',3));
 const p=simulate([...items,entry('gap',4)],{format,limit});
 assert.equal(p.issues,0);
 assert.equal(p.limit,limit);
 assert.equal(p.end,limit);
 assert.equal(p.rows.at(-1).start,300*TICKS);
 const end=p.play(p.end);
 assert.equal(end.format,format);
 assert.equal(end.limit,limit);
 assert.equal(end.stamina,100);
 assert.equal(end.ended,true);
 assert.equal(simulate(items,{format,limit:LIMITS.EX+1}).limit,LIMITS.EX);
 assert.equal(simulate(items,{format:'FS',limit}).limit,LIMITS.FS);
 for(const mode of ['match','practice'])assert.equal(new Game(mode,format).format,'SP');
});

test('a gala can link ten jumps and repeat them with no competitive ledger',()=>{
 const pass=[entry('push',6),entry('A',1),...Array.from({length:9},()=>entry('T',1,true))];
 const p=simulate([...pass,...pass],{format,stamina:1,limit:31*TICKS});
 assert.equal(p.issues,0);
 assert.equal(p.rows.filter(r=>r.link).length,18);
 assert.ok(p.rows.every(r=>r.stamina===100&&!r.repeatLoss&&!r.bonus&&r.score===0&&r.total===0));
 assert.equal(canEditLink(simulate(pass.map((e,i)=>i===2?entry('T',1):e),{format}).rows,2),true);
 const g=p.play(p.end);
 assert.equal(g.chain.length,10);
 const jump=g.last.jump;
 assert.equal(jump.comboIndex,9);
 assert.equal(jump.frames,launch('T',jump.speed,jump.stamina,2).frames);
 assert.ok(g.speed<100);
 assert.equal(g.log.filter(r=>r.kind==='jump').length,20);
 assert.ok(g.log.every(c=>c.repeat===1&&!c.rep&&!c.bonus&&c.score===0));
 assert.deepEqual(g.counts,{});
 assert.equal(g.secondHalf.passes.length,0);
 assert.equal(g.score,0);
 const live=p.play();
 while(live.now<p.end)live.advance(1);
 assert.deepEqual(live.log,g.log);
 assert.equal(live.speed,p.speed);
 assert.equal(live.stamina,p.stamina);
 assert.equal(p.bonus,0);
 assert.equal(p.score,0);
 const {tes,pcs,total}=evaluatePCS(p);
 assert.deepEqual([tes,pcs,total],[0,0,0]);
 for(const other of ['SP','FS']){
  const regular=simulate(pass,{format:other});
  assert.ok(regular.score>0);
  assert.equal(regular.rows[4].link,false);
  assert.ok(regular.stamina<100);
 }
});

test('unscored poses and steps retain real timing, speed and landing feedback',()=>{
 const p=simulate([entry('push',6),entry('spiral',2),entry('choreo',12),entry('steps',9),
  entry('comb',6),entry('push',6),entry('backflip'),entry('gap',1)],{format});
 assert.equal(p.issues,0);
 assert.ok(p.rows.filter(r=>r.parts).every(r=>r.parts.every(part=>part.score===0)));
 const {log}=p.play(p.end);
 for(const kind of ['glide','step','spin','acro'])assert.ok(log.some(r=>r.kind===kind));
 assert.ok(log.every(r=>!r.stepBonus&&r.score===0&&r.stamina===100));
 const ref=simulate([entry('push',6),entry('A',3)],{format:'FS'});
 const gala=simulate(ref.items,{format});
 for(const key of ['lift','air','landing','rotations','speed','quality'])
  assert.equal(gala.rows[1][key],ref.rows[1][key]);
 assert.match(simulate([entry('A',1)],{format,speed:5}).rows[0].issue,/Speed/);
 assert.match(simulate([entry('A',1),entry('Lz',1,true)],{format}).rows[1].issue,/Cannot Link/);
});

test('authored exhibition spins allow a single turn and long holds within the music',()=>{
 const spin={stages:[{pose:'up',turns:32},{pose:'up',turns:20}]};
 const items=[entry('push',6),{...entry('comb'),spin},entry('push',3),
   {...entry('upright'),spin:{stages:[{pose:'up',turns:1}]}}];
 const p=simulate(items,{format});
 assert.equal(spinIssue('comb',spin,format),'');
 assert.ok(spinIssue('comb',spin,'FS'));
 assert.equal(p.issues,0);
 assert.ok(p.rows[1].rotations>=52);
 assert.ok(p.rows[3].rotations>=1&&p.rows[3].rotations<2);
 const shortened=simulate(items,{format,limit:10*TICKS});
 assert.equal(shortened.rows[1].issue,'Time Up');
 assert.equal(shortened.play(shortened.end).spin,null);
 const regular=simulate(items,{format:'FS'});
 assert.equal(regular.rows[1].issue,'Spin Time Limit Exceeded');
 assert.match(regular.rows[3].issue,/two revolutions/);
});
