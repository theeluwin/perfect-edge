import {prepareAssets} from './assets.mjs';
import {createServer} from 'node:http';
import {createReadStream,statSync,readFileSync} from 'node:fs';
import {extname,resolve,sep} from 'node:path';
import {fileURLToPath} from 'node:url';

import {compileContent} from './content.mjs';

const preview=process.argv.includes('--preview');
const root=fileURLToPath(new URL(preview?'../dist/':'../client/',import.meta.url));
process.chdir(fileURLToPath(new URL('../',import.meta.url)));
const assets=preview?null:await prepareAssets('client');
const arg=(name,value)=>process.argv.includes(name)?process.argv[process.argv.indexOf(name)+1]:value;
const host=arg('--host','127.0.0.1'),port=Number(arg('--port',process.env.PORT||4173));
const types={'.html':'text/html; charset=utf-8','.css':'text/css','.js':'text/javascript','.mjs':'text/javascript',
 '.m4a':'audio/mp4','.flac':'audio/flac','.mp3':'audio/mpeg','.woff2':'font/woff2','.txt':'text/plain; charset=utf-8'};
createServer((req,res)=>{
 try{
  const path=decodeURIComponent(new URL(req.url,'http://localhost').pathname);
  const file=resolve(root,'.'+(path.endsWith('/')?path+'index.html':path));
  if(!file.startsWith(root)||file.includes(sep+'..'+sep)||!statSync(file).isFile())throw new Error();
  // Compile only on a dev page load. An invalid edit does not kill the server.
  if(!preview&&file===resolve(root,'index.html')){
   try{compileContent()}catch(error){
    res.writeHead(500,{'Content-Type':'text/plain; charset=utf-8'});
    res.end(error.message);return;
   }
   res.writeHead(200,{'Content-Type':types['.html'],'Cache-Control':'no-store'});
   res.end(assets.page(readFileSync(file,'utf8')));return;
  }
  const {size}=statSync(file);
  const range=/^bytes=(\d+)-(\d*)$/.exec(req.headers.range||'');
  const start=range?Number(range[1]):0,end=Math.min(size-1,Number(range?.[2]||size-1));
  if(start>end){res.writeHead(416,{'Content-Range':'bytes */'+size});res.end();return}
  if(range)res.setHeader('Content-Range','bytes '+start+'-'+end+'/'+size);
  res.writeHead(range?206:200,{'Content-Type':types[extname(file)]||'application/octet-stream',
   'Content-Length':end-start+1,'Accept-Ranges':'bytes','Cache-Control':'no-store'});
  if(req.method==='HEAD'){res.end();return}
  createReadStream(file,{start,end}).on('error',()=>res.destroy()).pipe(res);
 }catch{res.writeHead(404);res.end()}
}).listen(port,host,()=>console.log('http://'+host+':'+port+'/'));
