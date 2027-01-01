import {prepareAssets} from './assets.mjs';
import {compileContent} from './content.mjs';
import {pages,releaseDate} from './pages.mjs';
import {verifyPages} from './verify-pages.mjs';
import {build} from 'esbuild';
import {cp,mkdir,readFile,rm,writeFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {fileURLToPath} from 'node:url';
import {basename} from 'node:path';
import assert from 'node:assert/strict';
import {gzipSync} from 'node:zlib';

compileContent();
const {creditTracks}=await import('../client/catalog.mjs');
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
 cp('client/share.png','dist/share.png'),
 cp('client/favicon.svg','dist/favicon.svg'),
]);

const outputs={...js.metafile.outputs,...css.metafile.outputs};
const entry=Object.keys(outputs).find(k=>outputs[k].entryPoint==='client/main.mjs');
const sheet=Object.keys(css.metafile.outputs).find(k=>k.endsWith('.css'));
assert.ok(entry&&sheet);
const template=html.replace(/<link rel="modulepreload"[^>]+>\s*/g,'')
 .replace(links,'').replace(/(\r?\n){3,}/g,'\n')
 .replace('<!-- dependencies -->','<!-- dependencies -->\n<link rel="stylesheet" href="'+basename(sheet)+'">\n<link rel="modulepreload" href="'+basename(entry)+'">')
 .replace('src="main.mjs"','src="'+basename(entry)+'"');
const site=await pages();
for(const route of site.routes){
 const dir=route?'dist/'+route:'dist';
 if(route)await mkdir(dir);
 await writeFile(dir+'/index.html',site.render(template,assets,route));
}
await writeFile('dist/sitemap.xml',site.sitemap(releaseDate()));
const musicCredits=creditTracks.map(song=>
 [song.id+' · '+song.titleEn+' · '+song.composerEn,song.credit,song.licenseNote,song.sourceUrl].filter(Boolean).join('\n'));
await writeFile('dist/licenses/audio.txt',musicCredits.join('\n\n')+'\n');
await verifyPages(site,outputs);
for(const {file,sha256} of creditTracks){
 const bytes=await readFile('dist/'+file);
 assert.equal(createHash('sha256').update(bytes).digest('hex'),sha256,file);
}
let size=0;
for(const path of Object.keys(outputs))size+=gzipSync(await readFile(path)).length;
console.log(site.routes.length+' pages and sitemap verified · '+creditTracks.length+' tracks verified · JS and CSS gzip '+Math.round(size/1024)+' KiB');
