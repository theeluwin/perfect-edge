import {families} from './generated/interface.mjs';
import {t} from './i18n.mjs';

// The editor, score sheets and badge engravings share one path per family.
export const byLabel=Object.fromEntries(Object.values(families).map(spec=>[spec.label,spec]));
export function familyIcon(group,decorative=true,linked=false){
 const {id,path,color}=byLabel[group];
 const aria=decorative?'aria-hidden="true"':'role="img" aria-label="'+t(group)+(linked?' · '+t('Link to Previous Jump'):'')+'"';
 return '<svg class="elementIcon" data-family="'+id+'" style="color:'+color+'" '+aria+' viewBox="0 0 24 24"><path d="'+path+'"/></svg>';
}
export function engraving(field){
 return '<path transform="scale(1.86) translate(-12 -12)" stroke-width="2" d="'+families[field].path+'"/>';
}

// Each icon draws half of the connection so multi-line labels can grow independently.
export function elementMark(group,from=false,to=false){
 return '<span class="elementMark"'+(from?' data-prev':'')+(to?' data-next':'')+'>'+familyIcon(group,false,from)+'</span>';
}
const scoredFamilies={jump:families.jump,spin:families.spin,step:families.step,
 glide:families.pose,acro:families.pose,choreo:families.pose};
export function judgedIcon(row,previous,next){
 const family=scoredFamilies[row.kind];
 if(!family)return '';
 const jump=row.kind==='jump';
 return elementMark(family.label,jump&&row.combo&&previous?.kind==='jump',jump&&next?.kind==='jump'&&next.combo);
}
