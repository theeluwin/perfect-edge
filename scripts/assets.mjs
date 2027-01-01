// The browser and tests use the same locked npm releases. CDN errors and
// timeouts fall back to copies from npm, without a second bundle of the game.
import {createHash} from 'node:crypto';
import {readFile,writeFile,mkdir,copyFile} from 'node:fs/promises';
import {resolve,basename} from 'node:path';
import assert from 'node:assert/strict';

const {dependencies}=JSON.parse(await readFile(new URL('../package.json',import.meta.url)));
const modules={
 three:'build/three.module.min.js',
 'js-yaml':'dist/js-yaml.mjs',
 'mp4-muxer':'build/mp4-muxer.mjs',
 'webm-muxer':'build/webm-muxer.mjs'
};
const font='dist/web/variable/woff2/PretendardVariable.woff2';
const url=(name,path)=>'https://cdn.jsdelivr.net/npm/'+name+'@'+dependencies[name]+'/'+path;
const sha384=bytes=>'sha384-'+createHash('sha384').update(bytes).digest('base64');
const geometry='three/addons/utils/BufferGeometryUtils.js';

// Only the browser uses these facades. Their fallback URLs are module-relative
// so the same output works at the site root or in a GitHub Pages subdirectory.
export async function prepareAssets(root){
 const dev=root==='client';
 await mkdir('client/generated/deps',{recursive:true});
 const integrity={},imports={},alias={};
 async function asset(name,path){
  const installed=JSON.parse(await readFile('node_modules/'+name+'/package.json'));
  assert.equal(installed.version,dependencies[name],name+' must use its exact installed version');
  const src='node_modules/'+name+'/'+path,remote=url(name,path);
  const folder='generated/deps/'+name+'-'+dependencies[name];
  const local='./'+folder+'/'+basename(path);
  await mkdir(root+'/'+folder,{recursive:true});
  const bytes=await readFile(src);
  integrity[remote]=sha384(bytes);
  await writeFile(root+'/'+local,bytes);
  return {remote,local};
 }
 const face=await asset('pretendard',font);
 await asset('three','build/three.core.min.js');
 for(const [name,path] of Object.entries(modules)){
  const {remote,local}=await asset(name,path);
  const keys=name==='three'?Object.keys(await import('three')):name==='js-yaml'?['load','dump','JSON_SCHEMA']:['Muxer','StreamTarget'];
  const facade='./generated/deps/'+name+'.mjs';
  const body="import {loadModule} from '../../cdn.mjs';\nexport const {"+keys.join(',')+'}=await loadModule('+JSON.stringify(remote)+','+JSON.stringify(local)+');\n';
  // esbuild bundles these tiny adapters, never the remote files.
  await writeFile('client/'+facade,body);
  if(dev)imports[name]=facade;
  else alias[name]=resolve('client',facade);
 }
 if(dev){
  imports[geometry]='./generated/deps/geometry.js';
  await copyFile('node_modules/three/examples/jsm/utils/BufferGeometryUtils.js',root+'/'+imports[geometry]);
 }else{
  alias[geometry]=resolve('node_modules/three/examples/jsm/utils/BufferGeometryUtils.js');
  await Promise.all(Object.keys(dependencies).map(name=>copyFile('node_modules/'+name+'/'+
   (name==='pretendard'?'dist/LICENSE.txt':'LICENSE'),root+'/licenses/'+name+'.txt')));
 }
 const fontSource="src:url('"+face.remote+"') format('woff2'),url('"+face.local+"') format('woff2')";
 const fonts='@font-face{font-family:Pretendard;'+fontSource+';font-weight:100 900;font-display:swap}'+
  '@font-face{font-family:RateMark;'+fontSource+';font-weight:100 900;unicode-range:U+00D7;size-adjust:128%;font-display:swap}';
 function page(html,prefix='./'){
  const paths=Object.fromEntries(Object.entries(imports).map(([k,v])=>[k,prefix+v.slice(2)]));
  return html.replace('<!-- dependencies -->',[
   '<script type="importmap">'+JSON.stringify({imports:paths,integrity})+'</script>',
   '<link rel="preload" href="'+face.remote+'" as="font" type="font/woff2" crossorigin integrity="'+integrity[face.remote]+'">',
   ...Object.keys(integrity).filter(x=>x!==face.remote).map(x=>'<link rel="modulepreload" href="'+x+'" crossorigin integrity="'+integrity[x]+'">'),
   '<style>'+fonts.replaceAll(face.local,prefix+face.local.slice(2))+'</style>'
  ].join('\n'));
 }
 return {alias,page};
}
