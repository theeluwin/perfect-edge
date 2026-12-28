import {tracks,wizard} from './generated/catalog.mjs';
import {TICKS} from './time.mjs';
export {tracks,wizard};
const byID=new Map(tracks.map(t=>[t.id,t]));
export const trackOf=id=>byID.get(id);
// Removed built-ins play silently. Personal tracks may still be loading from IndexedDB.
export const resolveMusic=id=>typeof id==='string'&&(byID.has(id)||id.startsWith('local:'))?id:'';
export const trackName=(song,lang)=>song?(lang==='ko'?song.title:lang==='ja'?song.titleJa:song.shortEn):'';
export const artist=(song,lang)=>lang==='ko'?song.composer:lang==='ja'?song.composerJa:song.surname;


// The short special free skate runs to the end of the track.
export const musicLimit=id=>{const t=trackOf(id);return t?.useTrackLength?Math.round(t.durationSec*TICKS):undefined};

// EBU R128 of the encoded assets. One constant per performance preserves
// dynamics. Leave personal recordings at the mix level the user selected.
export function trackGain(id){
 const x=id===wizard.id?wizard:trackOf(id);
 return x?10**(Math.min(-19-x.integratedLUFS,-1-x.peakDBTP)/20):1;
}
