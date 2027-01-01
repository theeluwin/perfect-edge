import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {pages} from '../../scripts/pages.mjs';
import {bindPage,routeLanguage,languageURL} from '../../client/site.mjs';
import {initialLanguage,locales} from '../../client/i18n.mjs';
import {installGlobal,StubElement} from '../support/browser.mjs';
import {Game} from '../../client/game.mjs';

const root='https://example.org/perfect-edge/';
test('language pages, deep links and English defaults share the current locale list',async()=>{
 const site=await pages();
 assert.deepEqual(site.routes,['',...Object.keys(locales)]);
 const source=await readFile(new URL('../../client/index.html',import.meta.url),'utf8');
 const icons=source.match(/<use href="#[^"]+"/g);
 for(const id of site.routes){
  const url=new URL(id?id+'/':'',root).href;
  const page=site.render(source,{page:x=>x},id);
  assert.deepEqual(page.match(/<use href="#[^"]+"/g),icons);
  assert.ok(!page.includes('<base '));
  assert.ok(page.includes('src="'+(id?'../':'./')+'main.mjs"'));
  assert.ok(page.includes('<html lang="'+(id||'en')+'"'));
  assert.ok(page.includes(locales[id||'en'].search.description));
  assert.doesNotMatch(page,/\{\{.*?\}\}/);
  for(const suffix of ['','index.html?from=test#demo']){
   const route=routeLanguage(url+suffix,locales,root);
   assert.equal(route||initialLanguage('ja'),id||'ja');
   assert.equal(route||initialLanguage(),id||'en');
  }
  assert.ok(site.sitemap().includes('<loc>'+site.url(id)+'</loc>'));
 }
 assert.doesNotMatch(site.sitemap(),/<lastmod>|<loc>[^<]*[?#]/);
 assert.equal(site.sitemap('2026-12-30').match(/<lastmod>2026-12-30<\/lastmod>/g).length,site.routes.length);
 for(const invalid of ['__proto__/','invalid/','a/ko/','ko/extra/'])assert.equal(routeLanguage(root+invalid,locales,root),'');
 assert.equal(routeLanguage('https://example.org/ko/',locales,'https://example.org/ko/'),'');
});

test('a language change replaces only the path, retaining history state and the shared resources',t=>{
 const start=root+'?from=test&program=a%2Bb%26x#r=%2F%3D';
 const nodes=new Map(),field=k=>{if(!nodes.has(k))nodes.set(k,new StubElement());return nodes.get(k)};
 const game=new Game();game.advance(45);
 const state={program:{frame:game.now},selection:3};
 const loc={href:start};let writes=0;
 installGlobal(t,'location',loc);
 installGlobal(t,'history',{state,replaceState(previous,_,url){
  assert.strictEqual(previous,state);writes++;loc.href=url;
 }});
 const link=Object.assign(new StubElement(),{hreflang:'ja'});
 const intro=new StubElement();
 const doc={querySelector:field,querySelectorAll:key=>key==='#languageLinks a'?[link]:[intro]};
 field('link[hreflang="x-default"]').href=root;
 const paint=bindPage(doc,()=>{},'',root);
 paint('ko','퍼펙트 엣지',locales.ko.search);
 assert.equal(loc.href,start);
 assert.equal(field('link[rel="canonical"]').href,root);
 paint('en','Perfect Edge',locales.en.search,true);
 assert.equal(loc.href,root+'en/?from=test&program=a%2Bb%26x#r=%2F%3D');
 paint('ja','パーフェクトエッジ',locales.ja.search,true);
 assert.equal(loc.href,languageURL(start,'ja',root));
 assert.equal(loc.href,link.href);
 assert.equal(writes,2);
 assert.equal(state.program.frame,game.now);
 assert.equal(field('link[rel="canonical"]').href,root+'ja/');
 assert.equal(field('meta[property="og:url"]').content,root+'ja/');
 assert.equal(field('meta[name="description"]').content,locales.ja.search.description);
 assert.equal(intro.textContent,locales.ja.search.description);
 assert.equal(JSON.parse(field('script[type="application/ld+json"]').textContent).inLanguage,'ja');
});
