import {side} from './orbit.mjs';
const ease=t=>{t=Math.max(0,Math.min(1,t));return t*t*(3-2*t)};

// In close-up, pull back during the knee drive so the jump travels inside
// the shot. A soft horizontal lag lets the ice edge read as a fixed plane.
// All offsets are functions of game time, including on a paused single step.
export function framing(g,w,h,zoom,C=side,layout='practice',lift=0,touchControls=false){
  const compact=w<=760;
  if(layout==='home'){
    const portrait=compact&&w<=h;
    const scale=portrait?Math.min(w*.0038,h*.00215):Math.min(w*.00255,h*.00345);
    return {x:w*(portrait?.5:.696),y:h*(portrait?.502:.79),scale,normal:scale,viewDistance:g.distance};
  }
  // Only live trials share the practice rink. Their wider goal card needs
  // more space, but the extended blade still reaches 100 cm to the left.
  const practice=layout==='practice',trial=practice&&g.exercise;
  const normal=layout==='badge'?Math.min(w*.00435,h*.00315)
    :compact?Math.min(w*(trial?.00294:.00314),h*.00282):Math.min(w*.00195,h*.0031);
  const close=zoom?Math.min(w*(compact?.00367:.00225),h*(compact?.00338:.0041)):normal;
  const a=g.air||g.last;
  const age=a?g.now-a.lift:0, duration=a?.jump.frames||1;
  const near=a?ease((age+14)/26)*ease((duration+20-age)/33):0;
  const scale=(close-(close-normal)*.65*near)*C.mag;
  const center=.50*h;
  // A portrait rink scales the skater to its width. Reclaim a little of
  // the empty headroom without moving the landscape or movie baseline.
  const rise=layout==='match'?.085*ease((h-w)*2/h):0;
  const base=layout==='badge'?Math.min(.315*h,normal*89):(.315-rise)*h;
  const stand=Math.max(.015*h,base-lift*h+(C.mag-1)*normal*83);
  const offset=a?Math.max(0,scale*(188+a.jump.apex)-center-stand+.06*h):0;
  const t=age/duration, pad=.14, delta=Math.max(0,-t,t-1);
  const follow=delta>pad?0:delta>0?2*pad*(1-delta/pad)**2:2*pad+4*t*(1-t);
  const lag=(a?.jump.speed||0)/100;
  const ahead=lag*(22*ease((age+4)/(duration+4))*ease((duration+20-age)/20)
    -7*ease((age+14)/14)*(1-ease(age/12)));
  // Leave the rehearsal pane and replay alone. In landscape the thumb
  // pad occupies the lower left, so keep the skater closer to the centre.
  let anchor=layout==='match'||layout==='badge'?.50:compact?.52:.421;
  if(practice){
    if(!compact)anchor=.40;
    else if(touchControls&&w>=500&&w>h)anchor=.43;
    else anchor=trial?.30:.33;
  }
  const x=w*anchor+scale*ahead*C.c;
  const y=center+C.up*(stand+offset*follow/(1+2*pad))+scale*ahead*C.s*C.depth;
  return {x,y,scale,viewDistance:g.distance-ahead/10,normal};
}
