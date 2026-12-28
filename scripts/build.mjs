import {prepareAssets} from './assets.mjs';
import {compileContent} from './content.mjs';
import {build} from 'esbuild';
import {cp,mkdir,readFile,rm,writeFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {fileURLToPath} from 'node:url';
import {basename} from 'node:path';
import assert from 'node:assert/strict';
import {gzipSync} from 'node:zlib';

compileContent();
const {tracks,wizard}=await import('../client/catalog.mjs');
const root=fileURLToPath(new URL('../',import.meta.url));
process.chdir(root);
const html=await readFile('client/index.html','utf8');
const links=/<link rel="stylesheet" href="([^"]+)">/g;
const styles=[...html.matchAll(links)].map(m=>m[1]);
assert.ok(styles.length);
const shared={bundle:true,minify:true,charset:'utf8',legalComments:'eof',
 target:['es2022','safari16.4'],outdir:'dist',metafile:true,entryNames:'[name]-[hash]'};

await rm('dist',{recursive:true,force:true});
await mkdir('dist/licenses',{recursive:true});
const assets=await prepareAssets('dist');
const [js,css]=await Promise.all([
 build({...shared,alias:assets.alias,entryPoints:['client/main.mjs'],format:'esm',splitting:true,chunkNames:'[name]-[hash]'}),
 build({...shared,entryNames:'style-[hash]',stdin:{contents:styles.map(name=>'@import "./'+name+'";').join('\n'),
  resolveDir:root+'client',sourcefile:'styles.css',loader:'css'},external:['*.woff2']}),
 cp('client/audio','dist/audio',{recursive:true}),
 cp('client/fonts','dist/fonts',{recursive:true}),
]);

const outputs={...js.metafile.outputs,...css.metafile.outputs};
const entry=Object.keys(outputs).find(k=>outputs[k].entryPoint==='client/main.mjs');
const sheet=Object.keys(css.metafile.outputs).find(k=>k.endsWith('.css'));
assert.ok(entry&&sheet);
const page=assets.page(html.replace(/<link rel="modulepreload"[^>]+>\s*/g,'')
 .replace(links,'').replace(/(\r?\n){3,}/g,'\n')
 .replace('<!-- dependencies -->','<!-- dependencies -->\n<link rel="stylesheet" href="'+basename(sheet)+'">\n<link rel="modulepreload" href="'+basename(entry)+'">')
 .replace('src="main.mjs"','src="'+basename(entry)+'"'));
await writeFile('dist/index.html',page);
const musicCredits=[...tracks,wizard].map(song=>
 [song.id+' · '+song.titleEn+' · '+song.composerEn,song.credit,song.licenseNote,song.sourceUrl].join('\n'));
await writeFile('dist/licenses/audio.txt',musicCredits.join('\n\n')+'\n');
// A Pages project normally lives under /<repo>/. No root-relative assets.
for(const [,link] of page.matchAll(/\b(?:src|href)="([^"]+)"/g)){
 if(/^(data:|https:|#)/.test(link))continue;
 assert.ok(!link.startsWith('/')&&!link.includes('..'),link);
 await readFile('dist/'+link);
}
for(const {file,sha256} of [...tracks,wizard]){
 const bytes=await readFile('dist/'+file);
 assert.equal(createHash('sha256').update(bytes).digest('hex'),sha256,file);
}
let size=0;
for(const path of Object.keys(outputs))size+=gzipSync(await readFile(path)).length;
console.log('dist/index.html · '+(tracks.length+1)+' tracks verified · JS and CSS gzip '+Math.round(size/1024)+' KiB');
