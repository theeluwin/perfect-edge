import {icon} from './ui.mjs';
import {t} from './i18n.mjs';

// An individual check reports the present stance, never credit for a drill.
export const condition=(label,ok)=>'<span class="condition'+(ok?' met':'')+'">'+
 (ok?icon('checkMark'):'<i aria-hidden="true"></i>')+label+'</span>';
export function bladeChecks(g,{foot,back,edge}){
 const support=condition(t(foot==='L'?'Left Foot':foot==='R'?'Right Foot':'Two Feet'),g.foot===foot);
 const direction=back==null?'':condition(t(back?'Backward':'Forward'),g.back===back);
 return support+direction+(foot&&edge?condition(t(edge),g.foot!=null&&g.edge===edge):'');
}
