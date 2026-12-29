export function storage(data={}){
 return {
  saved:key=>structuredClone(data[key]),
  save(key,value){data[key]=structuredClone(value);return true}
 };
}
export const art=items=>items.map(item=>item.art);
const step=stepKey=>({kind:'step',stepKey,quality:'good'});
export function finished(...steps){
 const game={mode:'match',format:'SP',ended:true,log:steps.map(step)};
 return {game};
}
