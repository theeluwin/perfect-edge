// Game modules live at the application root, both in dev and in split builds.
// Unlike document.baseURI this URL survives a language switch and leaves
// SVG fragment references bound to the current document.
export const appRoot=new URL('./',import.meta.url).href;
export const resource=path=>new URL(path,appRoot).href;

export function routeLanguage(url,locales,root=appRoot){
 const path=new URL(url).pathname,base=new URL(root).pathname;
 if(!path.startsWith(base))return '';
 const id=path.slice(base.length).replace(/(?:\/index\.html|\/)$/,'');
 return Object.hasOwn(locales,id)?id:'';
}

export function languageURL(current,id,root=appRoot){
 const url=new URL(current);
 url.pathname=new URL(id+'/',root).pathname;
 return url.href;
}

// The default entry point has its own canonical URL, even when the
// visitor's saved preference chooses a different UI language on load.
export function metadata(code,name,search,base,route=code){
 const url=route?new URL(route+'/',base).href:base;
 const {genre,description}=search,title=name+' - '+genre;
 const image=new URL('share.png',base).href;
 const fields={
  description,'og:title':title,'og:description':description,'og:image':image,
  'og:url':url,'og:type':'website','og:image:width':'1200','og:image:height':'630',
  'twitter:card':'summary_large_image','twitter:title':title,
  'twitter:description':description,'twitter:image':image
 };
 const game={
  '@context':'https://schema.org','@type':'VideoGame',name,description,url,image,
  inLanguage:code,genre,gamePlatform:'Web browser',applicationCategory:'GameApplication',
  author:{'@type':'Person',name:'theeluwin'}
 };
 return {title,url,fields,game};
}

export function bindPage(doc,change,initialRoute,root=appRoot){
 const base=doc.querySelector('link[hreflang="x-default"]').href;
 const links=doc.querySelectorAll('#languageLinks a');
 for(const a of links){
  // Allow open-in-new-tab, keyboard activation, and normal copy-link.
  a.addEventListener('click',e=>{
   if(e.defaultPrevented||e.button!==0||e.ctrlKey||e.metaKey||e.shiftKey||e.altKey)return;
   e.preventDefault();
   change(a.hreflang);
  });
 }
 return (code,name,search,manual=false)=>{
  const next=languageURL(location.href,code,root);
  if(manual&&location.href!==next)history.replaceState(history.state,'',next);
  const route=manual?code:initialRoute;
  const {title,url,fields,game}=metadata(code,name,search,base,route);
  doc.title=title;
  doc.querySelector('link[rel="canonical"]').href=url;
  for(const [key,content] of Object.entries(fields)){
   const attr=key.startsWith('og:')?'property':'name';
   doc.querySelector('meta['+attr+'="'+key+'"]').content=content;
  }
  doc.querySelector('script[type="application/ld+json"]').textContent=JSON.stringify(game);
  for(const el of doc.querySelectorAll('#gameIntro,.aboutGame'))el.textContent=fields.description;
  for(const a of links){
   a.href=languageURL(location.href,a.hreflang,root);
   if(a.hreflang===code)a.setAttribute('aria-current','true');
   else a.removeAttribute('aria-current');
  }
 };
}
