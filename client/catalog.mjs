import {tracks,wizard} from './generated/catalog.mjs';
import {defaultTracks} from './generated/session.mjs';
import {TICKS} from './time.mjs';
export {tracks,wizard};

// Saved programs identify Me as FS11. Move it only in display lists,
// retaining the catalog order for every other track and the lobby queue.
const displayPriority=song=>song.id==='FS11'?1:0;
export const creditTracks=[...tracks,wizard].sort((a,b)=>displayPriority(a)-displayPriority(b));
// A song has one authored sample group. Only the exhibition music picker
// combines groups, leaving guided matches and the sample tabs disjoint.
export const tracksFor=program=>creditTracks.filter(song=>song!==wizard&&song.program===program);
export const defaultTrackFor=format=>defaultTracks[format];

const byID=new Map(tracks.map(t=>[t.id,t]));
export const trackOf=id=>byID.get(id);
// Removed built-ins play silently. Personal tracks may still be loading from IndexedDB.
export const resolveMusic=id=>typeof id==='string'&&(byID.has(id)||id.startsWith('local:'))?id:'';
const local=(lang,ko,ja,en)=>(lang==='ko'?ko:lang==='ja'?ja:en)||en;
export const trackName=(song,lang)=>song?local(lang,song.titleKo,song.titleJa,song.shortEn||song.title):'';
export const artist=(song,lang)=>local(lang,song.composerKo,song.composerJa,song.surname||song.composer);
export const trackSubtitle=(song,lang)=>local(lang,song.subtitleKo,song.subtitleJa,song.subtitle);
export const trackTime=n=>Math.floor(n/60)+':'+String(Math.floor(n%60)).padStart(2,'0');


// Exhibitions follow the selected recording. Local audio stays in IndexedDB,
// but both editor and archive need its duration without decoding it again.
const localDurations=new Map();
export function registerTrackDuration(id,seconds){
 if(id?.startsWith('local:')&&Number.isFinite(seconds)&&seconds>0)localDurations.set(id,seconds);
}
export function musicLimit(id,format){
 const song=trackOf(id);
 // Without an override, follow the song's own authored segment. A match
 // cannot inherit an exhibition clock from a stale music preference.
 if(format!=='EX'){
  if(!song?.useTrackLength)return;
  if(format&&format!==song.program)return;
 }
 const duration=song?.durationSec??localDurations.get(id);
 if(duration)return Math.max(1,Math.round(duration*TICKS));
}

// EBU R128 of the encoded assets. One constant per performance preserves
// dynamics. Leave personal recordings at the mix level the user selected.
export function trackGain(id){
 const x=id===wizard.id?wizard:trackOf(id);
 return x?10**(Math.min(-19-x.integratedLUFS,-1-x.peakDBTP)/20):1;
}
