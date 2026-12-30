import {portrait} from './season-cast.mjs';

function place(row,index){
 const medal=[1,2,3].includes(row.rank)?row.rank:index+1;
 const name=String(row.name).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
 return '<li class="podiumPlace'+(row.id==='you'?' podiumPlayer':'')+'" data-place="'+medal+'">'+
  '<div class="podiumFigure">'+portrait(row.look)+'</div>'+
  '<div class="podiumBlock">'+medal+'</div>'+
  '<bdi class="podiumName">'+name+'</bdi><span class="podiumScore">'+Number(row.total).toFixed(2)+'</span></li>';
}

export function podium(rows){
 if(rows.length<3)return '';
 // Keep reading order independent of the visual podium order.
 return '<div class="seasonPodium"><ol>'+rows.slice(0,3).map(place).join('')+'</ol></div>';
}
