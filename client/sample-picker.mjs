import {backdropClicks} from './ui.mjs';
import {markChoice} from './choices.mjs';
import {tracks,trackName,trackOf,artist} from './catalog.mjs';
import {showcases} from './showcase.mjs';
import {presets} from './plan.mjs';
import {language,t} from './i18n.mjs';

const $=id=>document.getElementById(id);

// Keep selector state local. Replacing a draft is a single undoable edit.
export function samplePicker({format,replaceable,apply}){
 const presetDialog=$('presetDialog'),backdrop=backdropClicks(presetDialog);
 function samples(group){
  for(const b of $('presetTabs').children){
   markChoice(b,b.dataset.presetGroup===group);
  }
  const sample=(id,label,credit='')=>'<button data-example="'+id+'"><b>'+label+'</b>'+(credit?'<small>'+credit+'</small>':'')+'</button>';
  $('preset').innerHTML=group==='practice'?
   presets.map(([name,,segment],i)=>sample(i,t(name),segment)).join(''):
   tracks.filter(song=>song.program===group)
    .map(song=>sample(song.id,trackName(song,language),artist(song,language))).join('');
  $('preset').scrollTop=0;
 }
 // Keep the original list and scroll position behind the replacement question.
 const picker=$('samplePicker'),confirm=$('sampleConfirm');
 let pendingSample=null;
 function sampleMode(selected=null){
  pendingSample=selected;
  picker.hidden=!!selected;confirm.hidden=!selected;
  presetDialog.setAttribute('aria-labelledby',selected?'replaceTitle':'presetTitle');
  if(selected){
   $('replaceDetail').textContent=t('「{name}」 샘플이 현재 작업을 덮어씁니다.',{name:selected.name});
   $('cancelSample').focus();
  }
 }
 function openSamples(group){sampleMode();presetDialog.showModal();samples(group)}
 $('loadPreset').onclick=()=>openSamples(format());
 $('presetTabs').onclick=e=>{if(e.target.dataset.presetGroup)samples(e.target.dataset.presetGroup)};
 presetDialog.querySelector('.close').onclick=()=>presetDialog.close();
 presetDialog.addEventListener('click',e=>{
  if(!backdrop(e))return;
  if(pendingSample)cancelSample();else presetDialog.close();
 });
 function cancelSample(){
  const button=pendingSample?.button;
  sampleMode();button?.focus({preventScroll:true});
 }
 $('cancelSample').onclick=cancelSample;
 presetDialog.addEventListener('cancel',e=>{
  if(pendingSample){e.preventDefault();cancelSample()}
 });
 $('preset').onclick=ev=>{
  const button=ev.target.closest('[data-example]'),id=button?.dataset.example;
  if(id===undefined)return;
  if(replaceable())return applySample(id);
  sampleMode({id,button,name:button.querySelector('b').textContent});
 };
 $('confirmSample').onclick=()=>{if(pendingSample)applySample(pendingSample.id)};
 function applySample(id){
  const track=trackOf(id);
  const [title,items,segment]=track?[id,showcases[id],track.program]:presets[Number(id)];
  // Both the scoring clock and the music belong to the chosen sample.
  // A practice example must not inherit the last open FS or its track.
  pendingSample=null;presetDialog.close();
  apply({items,format:segment,music:track?.id??'',defaultName:title,index:0});
 }
}
