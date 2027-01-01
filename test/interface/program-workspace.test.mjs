import test from 'node:test';
import assert from 'node:assert/strict';
import {memoryStorage} from '../support/browser.mjs';
import {entry,simulate} from '../../client/plan.mjs';
import {coachRecord} from '../../client/replay.mjs';
import {programWorkspace} from '../../client/program-workspace.mjs';

const plan=()=>({...coachRecord(simulate([entry('push',4)]),'SP study'),music:'SP04'});

test('legacy editor recovery survives unless the saved recording is identical and persistent',()=>{
 const storage=memoryStorage(),r=plan();
 storage.setItem('if.program',JSON.stringify(r));
 const work=programWorkspace(storage);
 assert.equal(work.pending([]).length,1);
 assert.equal(work.pending([r]).length,1);
 storage.setItem('if.replay.'+r.id,JSON.stringify(r));
 assert.equal(work.pending([r]).length,0);
 assert.equal(programWorkspace(storage).pending([]).length,0);
});

test('editing a saved program preserves its ID and keeps the working copy separate across reloads',()=>{
 const storage=memoryStorage(),r=plan();
 let work=programWorkspace(storage);
 const state=work.begin(r);
 state.index=3;work.checkpoint(state);
 assert.equal(work.dirty,false);
 state.items.push(entry('T',2));work.checkpoint(state);
 state.items.pop();
 assert.equal(r.items.length,1);
 work=programWorkspace(storage);
 const [copy]=work.pending([r]);
 assert.equal(copy.sourceId,r.id);
 const changed=work.begin(r,copy);
 assert.equal(changed.items.length,2);
 assert.equal(work.dirty,true);
 assert.equal(work.id,r.id);
 work.saved(r,changed,true);
 assert.equal(work.dirty,false);
 assert.equal(programWorkspace(storage).pending([]).length,0);
 const fresh=work.begin();
 assert.deepEqual(fresh.items,[]);
 assert.equal(work.id,null);
 fresh.items.push(entry('push',2));work.checkpoint(fresh);
 assert.equal(work.pending([]).length,1);
 work.discard();
 assert.equal(programWorkspace(storage).pending([]).length,0);
});

test('a long EX working copy recovers its selected row and music without modifying the competition source',()=>{
 const storage=memoryStorage(),r=plan(),work=programWorkspace(storage);
 const draft=work.begin(r);
 Object.assign(draft,{format:'EX',music:'FS01',index:99,items:Array.from({length:100},()=>entry('push',1))});
 work.checkpoint(draft);
 const restored=programWorkspace(storage);
 const [pending]=restored.pending([r]);
 assert.deepEqual(restored.begin(r,pending),draft);
 assert.equal(r.format,'SP');
 assert.equal(r.items.length,1);
});

test('blocked storage and failed saves do not silently erase an interrupted draft',()=>{
 const work=programWorkspace(null),state=work.begin();
 state.items.push(entry('push',4));
 assert.equal(work.checkpoint(state),false);
 work.saved(plan(),state,false);
 assert.equal(work.pending([]).length,1);
});

test('recovered work is detached if the saved program has been changed in the meantime',()=>{
 const storage=memoryStorage(),r=plan(),work=programWorkspace(storage);
 const state=work.begin(r);
 state.name='interrupted';
 work.checkpoint(state);
 const reopened=programWorkspace(storage);
 const [copy]=reopened.pending([r]);
 assert.equal(reopened.begin({...r,name:'newer'},copy).name,'interrupted');
 assert.equal(reopened.id,null);
 assert.equal(reopened.dirty,true);
});
