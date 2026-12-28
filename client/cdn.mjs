// A rejected import is cached by URL. Use a distinct local URL on failure
// and leave any slow remote request isolated from the selected module.
export async function loadModule(remote,local,timeoutMs=3500){
 let timer;
 try{
  return await Promise.race([import(remote),new Promise((_,reject)=>{
   timer=setTimeout(reject,timeoutMs);
  })]);
 }catch{
  return import(new URL(local,document.baseURI).href);
 }finally{clearTimeout(timer)}
}
