// Exercise the actual compiler without modifying the working content or
// reusing imported modules from another test. Audio and render assets are
// not dependencies of the rule engine.
import assert from 'node:assert/strict';
import {compileContent} from '../../scripts/content.mjs';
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
   !/(?:^|[\\/])(?:generated|audio|vendor|__pycache__)$|\.(?:woff2|css)$/.test(path)});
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
 // Each invalid case starts from the same valid authored file.
 function rejects(stem,cases){
  const base=read(stem);
  for(const [edit,error] of cases){
   const invalid=structuredClone(base);
   edit(invalid);
   compile({[stem]:invalid},error);
  }
 }
 return {read,compile,load,rejects};
}
