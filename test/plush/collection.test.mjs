import test from 'node:test';
import assert from 'node:assert/strict';
import {catalogue} from '../../client/plush-catalogue.mjs';
import {plushCollection} from '../../client/plush-collection.mjs';
import {presentPlushes,giftsFor} from '../../client/ceremony.mjs';
import {recordGame,stream} from '../../client/replay.mjs';
import {locales,setLocale} from '../../client/i18n.mjs';
import {isolateLocale} from '../support/locale.mjs';
import {species} from '../../client/plush.mjs';
import {chord,roll,tap} from '../support/input.mjs';
import {art,finished,storage} from './fixtures.mjs';

test.beforeEach(isolateLocale);
test('each translated keepsake maps to exactly one of the 100 illustrated designs',()=>{
 const ids=art(catalogue);
 assert.equal(ids.length,100);
 assert.deepEqual(new Set(ids),new Set(species.flatMap(type=>[0,1,2,3].map(n=>type+'-'+n))));
 assert.deepEqual(catalogue.filter(item=>/^jump-\dA$/.test(item.id)).map(x=>x.art),
  ['tiger-0','tiger-1','tiger-2','tiger-3']);
 for(const language of Object.keys(locales)){
  setLocale(language);
  const names=catalogue.map(item=>item.name()+' / '+item.edition());
  assert.equal(new Set(names).size,100,language);
  if(language!=='ko')assert.doesNotMatch(names.join(''),/[가-힣]/,language);
 }
});

test('the dark medal wolf is the top combination reward and past achievements keep their dates',()=>{
 const wolves=catalogue.filter(item=>item.art.startsWith('wolf-'));
 assert.deepEqual(art(wolves),['wolf-0','wolf-1','wolf-2','wolf-3']);
 const medal=wolves.at(-1);
 assert.equal(medal.id,'chain-4A-1Eu-3F');
 assert.ok(catalogue.every(item=>item===medal||item.priority<medal.priority));
 assert.deepEqual(art(catalogue.slice(60,64)),['lion-0','lion-1','lion-2','lion-3']);
 const rabbit=catalogue[7],fox=catalogue[34];
 assert.deepEqual(art([rabbit,fox]),['rabbit-1','fox-2']);
 assert.deepEqual([rabbit.id,fox.id],['jump-2S','chain-2Lz-1Eu-2S']);
 const db=storage({plushes:{
  'jump-2S':{at:100,unseen:false},
  'chain-2Lz-1Eu-2S':{at:123,unseen:true},
  'chain-4A-1Eu-3F':{at:456,unseen:false},
  'spin-lean':{at:789,unseen:false}
 }});
 const shelf=plushCollection(db);
 assert.equal(shelf.count,4);
 assert.equal(shelf.date(rabbit),100);
 assert.equal(shelf.date(medal),456);
 assert.equal(shelf.date(catalogue[60]),789);
 assert.deepEqual(shelf.unread(),[fox]);
 shelf.seen([fox]);
 const restored=plushCollection(db);
 assert.equal(restored.count,4);
 assert.equal(restored.date(rabbit),100);
 assert.equal(restored.date(fox),123);
 assert.deepEqual(restored.unread(),[]);
 assert.deepEqual(Object.keys(db.saved('plushes')).sort(),[rabbit.id,fox.id,medal.id,catalogue[60].id].sort());
});

test('only a live, fully completed competition grants gifts, and they never enter the replay',()=>{
 const db=storage(),shelf=plushCollection(db),session=recordGame('SP'),{game}=session;
 game.setMusicLimit(610);
 assert.equal(shelf.finish(session,game),null);
 for(const key of ['KeyD','KeyF','KeyD','KeyF','KeyD','KeyF','KeyD']){
  tap(game,key);game.advance(34);
 }
 roll(game);game.advance(120);
 chord(game,['ArrowRight','KeyA']);game.advance(600);
 const before=session.snapshot(),replay=stream(before).play(before.end);
 assert.equal(replay.ended,true);
 assert.deepEqual(replay.log,game.log);
 assert.equal(shelf.finish(null,game),null);
 assert.equal(shelf.finish(session,replay),null);
 assert.equal(shelf.count,0);
 const result=shelf.finish(session,game);
 assert.deepEqual(result.items.map(x=>x.id),['jump-1A','glide-camel','finish-SP']);
 assert.equal(shelf.finish(session,game),result);
 assert.equal(shelf.count,3);
 const {id,date,...payload}=before;
 assert.deepEqual({...session.snapshot(),id,date},{...payload,id,date});
 const cut=recordGame('FS');cut.stopEarly();cut.game.advance(400);
 assert.equal(shelf.finish(cut,cut.game),null);
 assert.equal(shelf.count,3);
});

test('a later new gift takes precedence over repeats and first dates and unread flags survive reloads',()=>{
 const db=storage(),first=finished('mohawk','chasse','counter','bracket','rocker');
 const result=plushCollection(db).finish(first,first.game,1000);
 assert.equal(result.fresh.length,6);
 const shelf=plushCollection(db);
 shelf.seen(shelf.unread());
 const next=finished('mohawk','chasse','counter','bracket','rocker','three','three');
 const {fresh,items}=shelf.finish(next,next.game,2000);
 assert.equal(items.length,7);
 assert.equal(shelf.count,7);
 assert.deepEqual(fresh.map(x=>x.id),['step-three']);
 assert.equal(items[0],fresh[0]);
 const show=presentPlushes(next.game,art(items));
 assert.deepEqual(show.bench,art(items.slice(0,4)));
 assert.equal(show.throws.slice().sort((a,b)=>a.start-b.start)[0].kind,fresh[0].art);
 const restart=plushCollection(db);
 assert.equal(restart.date(items[0]),2000);
 assert.equal(restart.date(items[1]),1000);
 assert.deepEqual(restart.unread(),fresh);
 restart.seen(fresh);
 const again=plushCollection(db);
 assert.equal(again.unread().length,0);
 const same=finished(...next.game.log.map(x=>x.stepKey));
 assert.equal(again.finish(same,same.game).fresh.length,0);
 assert.equal(again.date(items[0]),2000);
});

test('display limits never discard achievements and the bench is always drawn from the ice',()=>{
 const session=finished(...catalogue.filter(item=>item.group==='step').map(item=>item.id.slice(5)));
 const shelf=plushCollection(storage()),{fresh,items}=shelf.finish(session,session.game);
 assert.equal(items.length,13);assert.equal(fresh.length,13);
 assert.equal(shelf.count,13);
 for(let n=1;n<=13;n++){
  const game={},chosen=art(items.slice(0,n)),layout=presentPlushes(game,chosen);
  assert.equal(giftsFor(game),layout);
  assert.equal(layout.throws.length,Math.min(n,12));
  assert.ok(layout.throws.every(g=>g.start+g.flight+20<220));
  assert.deepEqual(layout.bench,chosen.slice(0,4));
  const order=layout.throws.slice().sort((a,b)=>a.start-b.start);
  assert.deepEqual(order.map(g=>g.kind),chosen.slice(0,12));
  assert.ok(order.slice(0,4).every(g=>g.z>0));
 }
});

test('malformed saves and a full local store do not interrupt the ceremony',()=>{
 const shelf=plushCollection({saved:()=>({'finish-SP':{at:-1},'finish-FS':{at:'bad'},unknown:{at:100}}),save:()=>false});
 assert.equal(shelf.count,0);
 const session=finished();
 assert.equal(shelf.finish(session,session.game).items.length,1);
 assert.equal(shelf.persistent,false);
 const second=finished();
 assert.equal(shelf.finish(second,second.game).fresh.length,0);
 assert.equal(shelf.count,1);
});
