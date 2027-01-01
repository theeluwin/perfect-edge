import {gold} from './rig/simple-palette.mjs';

// Only the renderer consumes the look. A recording carries the same motion
// regardless of which local outfit the viewer has selected.
export const defaultLook=Object.freeze({
 hair:'twins',hairColor:'#7784e9',skinColor:'#ffcfab',
 top:'shirt',topColor:'#fffcf5',bottom:'pants',bottomColor:'#202846',skirtColor:'#7784e9',
 bracelet:true,legBand:true,emblem:'star',accentColor:gold,bootColor:'#161a31'
});
export const styles={
 hair:{short:'Short',bob:'Bob',bun:'Bun',pony:'Ponytail',twins:'Twin Tails'},
 top:{shirt:'Shirt',skating:'Practice Top',sleeveless:'Sleeveless Top',royal:'Jacket'},bottom:{pants:'Pants',leggings:'Leggings',skirt:'Skirt'},
 emblem:{none:'No Emblem',star:'Star',snowflake:'Snowflake',moon:'Crescent Moon',heart:'Heart'}
};
const cloth=['#fffcf5','#202846','#7784e9','#79bfdb','#23bd9c',gold,'#ffb4d8','#ff4967'];
// Keep the selected palette position across both earlier sets of swatches.
const previousDyes=new Map([
 ['#38ae98','#ffbf47','#ee759c','#bb3e55'],
 ['#7aad91','#f3d870','#ffa3c5','#ff615b']
].flatMap(row=>row.map((c,i)=>[c,cloth[i+4]])));
export const swatches={
 hairColor:['#272338','#734336','#b46945','#f5c675','#d7d6e6','#7784e9','#9360b4','#e8849b'],
 skinColor:['#ffe5d2','#ffcfab','#f2b787','#d7996d','#b97852','#93583f','#6c402e','#4e3028'],
 topColor:cloth,bottomColor:cloth,skirtColor:cloth,accentColor:cloth,
 bootColor:cloth.map(c=>c==='#202846'?'#161a31':c)
};
export function cleanLook(source,fallback=defaultLook){
 const look={...fallback};
 for(const k of Object.keys(look)){
  const saved=source?.[k];
  const value=previousDyes.get(saved)??saved;
  if(styles[k]?typeof value==='string'&&Object.hasOwn(styles[k],value):
     swatches[k]?swatches[k].includes(value):typeof value==='boolean')look[k]=value;
 }
 return look;
}

const defaults=[defaultLook,{...defaultLook,top:'skating',topColor:'#202846',
 bottom:'skirt',skirtColor:'#7784e9',emblem:'snowflake',bootColor:'#fffcf5'}];

// Each slot is a complete skater. A pre-preset appearance becomes skater 1.
export class SkaterPresets{
 constructor(saved){
  this.active=saved?.active===1?1:0;
  this.slots=defaults.map((fallback,i)=>cleanLook(saved?.slots?.[i]??(i===0?saved:null),fallback));
 }
 get look(){return this.slots[this.active]}
 set look(value){this.slots[this.active]=value}
 reset(){this.look={...defaults[this.active]}}
}
