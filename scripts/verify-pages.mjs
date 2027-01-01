import assert from 'node:assert/strict';
import {readFile,stat} from 'node:fs/promises';
import {resolve,sep} from 'node:path';

const decode=s=>s.replaceAll('&quot;','"').replaceAll('&lt;','<').replaceAll('&gt;','>').replaceAll('&amp;','&');
const matches=(text,re)=>[...text.matchAll(re)].map(m=>m.slice(1).map(decode));
const value=(text,re)=>decode(text.match(re)[1]);

// Check the serialized release, including the files resolved relative to
// each locale directory. No server, network requests or headless browser.
export async function verifyPages(site,outputs){
 const {routes,url}=site;
 const sitemap=await readFile('dist/sitemap.xml','utf8');
 const locations=matches(sitemap,/<loc>([^<]+)<\/loc>/g).flat();
 assert.deepEqual(locations,routes.map(url));
 const expected=routes.map(id=>[id||'x-default',url(id)]);
 const files=new Set();
 for(const route of routes){
  const page=await readFile(resolve('dist',route,'index.html'),'utf8'),code=route||'en';
  assert.ok(!/<base\b|<!--tundefined|data-t-[\w-]+="undefined"/.test(page));
  assert.equal(value(page,/<html lang="([^"]+)"/),code);
  assert.equal(value(page,/<link rel="canonical" href="([^"]+)"/),url(route));
  assert.deepEqual(matches(page,/<link rel="alternate" hreflang="([^"]+)" href="([^"]+)"/g),expected);
  const title=value(page,/<title>([^<]+)<\/title>/);
  const meta=Object.fromEntries(matches(page,/<meta (?:property|name)="([^"]+)" content="([^"]+)"/g));
  const game=JSON.parse(page.match(/<script type="application\/ld\+json">(.+?)<\/script>/)[1]);
  assert.equal(game['@type'],'VideoGame');
  assert.equal(game.url,url(route));
  assert.equal(game.inLanguage,code);
  assert.ok(game.name&&game.genre&&game.description);
  assert.equal(title,game.name+' - '+game.genre);
  assert.equal(meta.description,game.description);
  assert.equal(value(page,/<p id="gameIntro">([^<]+)</),game.description);
  assert.equal(meta['og:url'],game.url);
  assert.equal(meta['og:type'],'website');
  assert.equal(meta['twitter:card'],'summary_large_image');
  for(const family of ['og','twitter']){
   assert.equal(meta[family+':title'],title);
   assert.equal(meta[family+':description'],game.description);
   assert.equal(meta[family+':image'],new URL('share.png',url('')).href);
  }
  const anchors=matches(page,/<a lang="[^"]+" hreflang="([^"]+)" href="([^"]+)"/g);
  assert.deepEqual(anchors.map(([id,path])=>[id,new URL(path,url(route)).href]),expected.slice(1));
  for(const [path] of matches(page,/(?:\b(?:src|href)="|url\(')([^"']+)["']/g)){
   if(/^(?:data:|https?:|#)/.test(path))continue;
   const file=resolve('dist',route,path);
   assert.ok(!path.startsWith('/')&&file.startsWith(resolve('dist')+sep),path);
   files.add(path.endsWith('/')?resolve(file,'index.html'):file);
  }
 }
 for(const [file,output] of Object.entries(outputs)){
  for(const dep of output.imports)if(!dep.external)files.add(dep.path);
  if(file.endsWith('.css')){
   for(const [path] of matches(await readFile(file,'utf8'),/url\(["']?([^"')]+)["']?\)/g)){
    if(!/^(?:data:|https?:)/.test(path))files.add(resolve(file,'..',path));
   }
  }
 }
 for(const file of files)assert.ok((await stat(file)).isFile(),file);
}
