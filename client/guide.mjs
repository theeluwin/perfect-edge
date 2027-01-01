// Display names and groups never determine which action a drill accepts.
import {spin} from './generated/balance.mjs';
import {t} from './i18n.mjs';
import {commandGroups} from './generated/elements.mjs';
const rows=Object.entries(commandGroups).flatMap(([group,items])=>items.map(item=>({group,...item})));
export const guide=rows.map(({practice,...row})=>row);
export const drills=rows.map(({practice={},...row},index)=>{
 const {pre=[],spin=false}=practice;
 const jumps=row.code?[row.code]:practice.jumps??null;
 const goal=practice.goal??(jumps?'jump':spin?'spin':practice.pose?'pose':null);
 if(!goal)throw new Error('Missing practice goal for '+row.name);
 const route=[...pre,...row.cmd.split(' › ')];
 // A translated label or a category reorder must not reset a saved selection.
 const id=practice.id??row.code??goal+':'+route.join(' › ');
 return {...row,...practice,index,id,goal,spin,jumps,pre,route};
});

export function drillHint(drill){
 const hint=t(drill.hint);
 return drill.flying?hint+' · '+t('Speed')+' ≥ '+spin.minimumFlyingSpeed:hint;
}
