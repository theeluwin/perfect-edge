// Exercise the actual compiler without modifying the working content or
// reusing imported modules from another test. Audio and render assets are
// not dependencies of the rule engine.
import assert from 'node:assert/strict';
import {compileContent} from '../../scripts/content.mjs';
import {execFileSync} from 'node:child_process';
import {cpSync,mkdtempSync,readFileSync,rmSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {load as readYaml,dump} from 'js-yaml';

export function contentFixture(t){
 const root=mkdtempSync(join(tmpdir(),'perfect-edge-'));
 t.after(()=>rmSync(root,{recursive:true,force:true}));
 for(const dir of ['content','scripts','client']){
  cpSync(dir,join(root,dir),{recursive:true,filter:path=>
   !/(?:^|[\\/])(?:generated|audio|fonts|vendor|__pycache__)$|\.(?:png|svg|css)$/.test(path)});
 }
 const file=stem=>join(root,'content',stem+'.yml');
 const read=stem=>readYaml(readFileSync(file(stem),'utf8'));
 const load=module=>import(pathToFileURL(join(root,'client',module+'.mjs')));
 function compile(changes,expectedError){
  const restore=[];
  for(const [stem,data] of Object.entries(changes)){
   if(expectedError)restore.push([file(stem),readFileSync(file(stem))]);
   writeFileSync(file(stem),typeof data==='string'?data:dump(data,{noRefs:true}));
  }
  try{
   if(expectedError)assert.throws(()=>compileContent(root),expectedError);
   else compileContent(root);
  }finally{
   for(const [path,raw] of restore)writeFileSync(path,raw);
  }
 }
 // Check malformed variants together. Valid builds and isolated file
 // edits above still run the normal command, including output generation.
 function rejects(stem,cases){
  const base=read(stem);
  const variants=cases.map(([edit])=>{
   const invalid=structuredClone(base);
   edit(invalid);
   return dump(invalid,{noRefs:true});
  });
  const errors=JSON.parse(execFileSync('uv',['run','--locked','python','-X','utf8',
   'test/support/invalid_content.py',root,stem],{encoding:'utf8',input:JSON.stringify(variants)}));
  assert.equal(errors.length,cases.length);
  cases.forEach(([,expected],i)=>{
   assert.notEqual(errors[i],null,stem+' accepted invalid variant '+(i+1));
   assert.match(errors[i],expected);
  });
 }
 return {read,compile,load,rejects};
}
