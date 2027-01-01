import {side} from './orbit.mjs';
const ease=t=>{t=Math.max(0,Math.min(1,t));return t*t*(3-2*t)};

// Ease out of the previous landing independently of a new jump. This also
// holds at the start of a spin or a very short linked jump.
function jumpInfluence(a,now){
 if(!a)return 0;
 const age=now-a.lift,half=a.jump.frames/2;
 return ease((age+14)/(half+14))*ease((2*half+18-age)/(half+18));
}
function jumpDrift(a,now){
 if(!a)return 0;
 const age=now-a.lift,flight=a.jump.frames;
 return (a.jump.speed||0)*.10*ease((age+10)/(flight+10))*ease((flight+28-age)/28);
}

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
  const air=jumpInfluence(g.air,g.now),tail=jumpInfluence(g.last,g.now);
  const near=tail+(1-tail)*air;
  const scale=(close-(close-normal)*.65*near)*C.mag;
  const center=.50*h;
  // A portrait rink scales the skater to its width. Reclaim a little of
  // the empty headroom without moving the landscape or movie baseline.
  const rise=layout==='match'?.085*ease((h-w)*2/h):0;
  const base=layout==='badge'?Math.min(.315*h,normal*89):(.315-rise)*h;
  const stand=Math.max(.015*h,base-lift*h+(C.mag-1)*normal*83);
  const clearance=a=>Math.max(0,scale*(188+a.jump.apex)-center-stand+.06*h);
  const offset=(tail?tail*clearance(g.last)*(1-air):0)+(air?air*clearance(g.air):0);
  // Sum overlapping exits/entries. Switching from last to air on the
  // first preparation tick must not reset the previous tracking offset.
  const ahead=jumpDrift(g.last,g.now)+jumpDrift(g.air,g.now);
  // Leave the rehearsal pane and replay alone. In landscape the thumb
  // pad occupies the lower left, so keep the skater closer to the centre.
  let anchor=layout==='match'||layout==='badge'?.50:compact?.52:.421;
  if(practice){
    if(!compact)anchor=.40;
    else if(touchControls&&w>=500&&w>h)anchor=.43;
    else anchor=trial?.30:.33;
  }
  const theta=C.angle-(g.track?.heading||0);
  const x=w*anchor+scale*ahead*Math.cos(theta);
  const y=center+C.up*(stand+offset)+scale*ahead*Math.sin(theta)*C.depth;
  return {x,y,scale,viewDistance:g.distance-ahead/10,normal};
}
