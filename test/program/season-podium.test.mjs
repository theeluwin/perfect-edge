import test from 'node:test';
import assert from 'node:assert/strict';
import {seasonField} from '../../client/season-cast.mjs';
import {podium} from '../../client/season-podium.mjs';

test('the medal ceremony preserves ranked order and limits the stage to the top three',()=>{
 const rows=seasonField(5,'ko').map((row,i)=>({...row,total:120-i*.37}));
 const result=podium(rows);
 assert.deepEqual([...result.matchAll(/<bdi class="podiumName">([^<]*)/g)].map(m=>m[1]),
  rows.slice(0,3).map(row=>row.name));
 assert.deepEqual([...result.matchAll(/class="podiumScore">([^<]*)/g)].map(m=>m[1]),['120.00','119.63','119.26']);
 assert.equal(result.match(/class="seasonPortrait"/g).length,3);
 assert.equal(podium(rows.slice(0,2)),'');
});

test('the skater name is text and a non-medallist does not displace a rival',()=>{
 const rows=seasonField(5,'ja').map((row,i)=>({...row,total:130-i}));
 rows[3]={id:'you',name:'<a>&',total:127};
 assert.doesNotMatch(podium(rows),/podiumPlayer/);
 rows[0]={id:'you',name:'<a>&',total:150};
 const result=podium(rows);
 assert.match(result,/podiumPlayer/);
 assert.match(result,/&lt;a&gt;&amp;/);
 assert.doesNotMatch(result,/<a>/);
});

test('two skaters sharing first place receive the same medal as in the results table',()=>{
 const rows=seasonField(5,'en').slice(0,3).map((p,i)=>({...p,total:i===2?125:135,rank:i===2?3:1}));
 const out=podium(rows);
 assert.deepEqual([...out.matchAll(/data-place="(\d)"/g)].map(m=>m[1]),['1','1','3']);
});
