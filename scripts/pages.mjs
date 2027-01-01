import {execFileSync} from 'node:child_process';
import {statSync} from 'node:fs';
import assert from 'node:assert/strict';
import {metadata} from '../client/site.mjs';
import {projectSlug} from '../client/project.mjs';

const root=new URL(process.env.SITE_URL||'https://theeluwin.github.io/'+projectSlug+'/');
assert.ok(/^https?:$/.test(root.protocol)&&!root.search&&!root.hash&&!root.username&&!root.password);
if(!root.pathname.endsWith('/'))root.pathname+='/';
export const publicURL=root.href;
const escape=s=>s.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
const serialize=value=>JSON.stringify(value).replaceAll('<','\\u003c');

// Use a timestamp only on an exact release checkout. A rebuild by itself
// says nothing about the last significant change to the game.
export function releaseDate(){
 const git=(...args)=>execFileSync('git',args,{encoding:'utf8',stdio:['ignore','pipe','ignore']}).trim();
 try{
  if(!git('tag','--points-at','HEAD').split('\n').some(tag=>/^v?\d+\.\d+(?:\.\d+)?$/.test(tag)))return '';
  if(git('status','--porcelain','--','client','content','scripts','package*.json'))return '';
  const date=git('log','-1','--format=%cI');
  return Date.parse(date)<=Date.now()?date:'';
 }catch{return ''}
}

export async function pages(){
 // The content compiler preserves mtime when no translation has changed.
 const file=new URL('../client/generated/locales.mjs',import.meta.url);
 const {languages,messageKeys}=await import(file.href+'?v='+statSync(file).mtimeMs);
 const codes=Object.keys(languages),routes=['',...codes];
 const keys=new Map(messageKeys.map((key,i)=>[key,i]));
 const url=id=>id?new URL(id+'/',root).href:publicURL;
 const alternates=routes.map(id=>'<link rel="alternate" hreflang="'+(id||'x-default')+'" href="'+escape(url(id))+'">').join('\n');
 function sitemap(date=''){
  const last=date?'<lastmod>'+escape(date)+'</lastmod>':'';
  return '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n'+
   routes.map(id=>' <url><loc>'+escape(url(id))+'</loc>'+last+'</url>').join('\n')+'\n</urlset>\n';
 }
 function render(template,assets,route=''){
  const code=route||'en',data=languages[code],dictionary=data.messages;
  const t=key=>{
   assert.ok(keys.has(key),'Missing static translation: '+key);
   return Array.isArray(dictionary)?dictionary[keys.get(key)]:(dictionary[key]??key);
  };
  const name=t('퍼펙트 엣지');
  const {title,url:canonical,fields,game}=metadata(code,name,data.search,publicURL,route);
  const head=[
   '<title>'+escape(title)+'</title>',
   ...Object.entries(fields).map(([key,value])=>'<meta '+(key.startsWith('og:')?'property':'name')+'="'+key+'" content="'+escape(value)+'">'),
   '<link rel="canonical" href="'+escape(canonical)+'">',alternates,
   '<script type="application/ld+json">'+serialize(game)+'</script>'
  ].join('\n');
  const prefix=route?'../':'./';
  const intro=escape(fields.description);
  const links=codes.map(id=>'<a lang="'+id+'" hreflang="'+id+'" href="'+prefix+id+'/"'+
   (id===code?' aria-current="true"':'')+'>'+escape(languages[id].name)+'</a>');
  const picker='<p class="aboutGame">'+intro+'</p><details><summary><!--t'+keys.get('언어')+'-->'+escape(t('언어'))+
   '</summary><nav id="languageLinks">'+links.join(' ')+'</nav></details>';
  // Localize the static strings before the first paint. Mark their keys for
  // subsequent locale changes without adding span wrappers or changing SVG.
  const html=template.replace('<html lang="en"','<html lang="'+code+'"')
   .replace(/>([^<>]*[가-힣][^<>]*)</gu,(_,raw)=>{
    const key=raw.trim();
    return '><!--t'+keys.get(key)+'-->'+raw.replace(key,()=>escape(t(key)))+'<';
   })
   .replace(/ (aria-label|placeholder|alt|title)="([^"]*[가-힣][^"]*)"/gu,(_,attr,key)=>
    ' '+attr+'="'+escape(t(key))+'" data-t-'+attr+'="'+keys.get(key)+'"')
   .replace(/(<(?:link|script)\b[^>]*?\b(?:href|src)=")(?!https?:|#|data:)/g,(_,before)=>before+prefix)
   .replace('<!-- metadata -->',()=>head)
   .replace('<!-- introduction -->',()=>'<p id="gameIntro">'+intro+'</p>')
   .replace('<!-- languages -->',()=>picker);
  return assets.page(html,prefix);
 }
 return {routes,url,render,sitemap};
}
