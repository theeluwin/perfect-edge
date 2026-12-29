import test from 'node:test';
import assert from 'node:assert/strict';
import {loadModule} from '../../client/cdn.mjs';
import {installGlobal} from '../support/browser.mjs';

const js=source=>'data:text/javascript,'+encodeURIComponent(source);
test('CDN success never needs a local module',async()=>{
 const result=await loadModule(js('export const variant="remote"'),'./missing.js');
 assert.equal(result.variant,'remote');
});

test('a failed or stalled CDN request uses the local module and preserves its identity',async t=>{
 installGlobal(t,'document',{baseURI:new URL('./',import.meta.url).href});
 const fallback=await import('../../client/time.mjs');
 const failed=js('throw Error("offline")');
 const stalled=js('await new Promise(()=>{})');
 for(const remote of [failed,stalled]){
  assert.equal(await loadModule(remote,'../../client/time.mjs',10),fallback);
 }
});
