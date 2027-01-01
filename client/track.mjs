import {finishWeight} from './finish.mjs';
import {curveSign,stepEnd} from './stroking.mjs';

// Coordinates in metres. Body heading follows the tangent of the lobe.
// At a one-foot turn the blade draws a short cusp across that tangent,
// without forcing the entire skater or the camera to reverse instantly.
const clamp=x=>Math.min(1,Math.max(0,x));
const smooth=x=>x*x*(3-2*x);
// Radians per metre. Transfer curvature with the loaded blade so rolling
// onto the opposite edge passes through a straight tangent at mid-transfer.
function glideHeading(g,heading,to,t,length){
 if(g.title)return heading;
 const m=g.motion;
 if(m){
  const u=clamp((t-m.start)/m.duration);
  const from=curveSign(m.fromFoot,m.fromEdge,m.fromBack);
  const curve=(m.kind==='stroke'?.16:.11)*(from+(to-from)*smooth(u));
  return bend(heading,curve,length,.62);
 }
 // Long presentation lines keep their authored framing for the director.
 if(g.pose==='bauerL'||g.pose==='bauerLayL')return bend(heading,.14,length,.19);
 if(g.pose==='bauerR'||g.pose==='bauerLayR')return bend(heading,-.14,length,.19);
 if(g.pose==='eagleIn')return bend(heading,-.13,length,.18);
 if(g.pose==='eagleOut')return bend(heading,.13,length,.18);
 if(g.pose==='hydro')return bend(heading,to*.22,length,.33);
 if(g.pose==='camel')return bend(heading,to*.15,length,.21);
 return bend(heading,to*.11,length,.62);
}

// Integrate signed curvature, not a fixed steering target. Same-lobe
// entries and exits (three, bracket, C step) bend the same way. The other
// turns switch lobes at the pivot. Ease the bend on prolonged one-sided
// sequences so the open practice sheet still scrolls forward.
function bend(heading,curve,length,limit=1){
 const room=1-clamp(Math.sign(curve)*heading/limit);
 return heading+room*curve*length;
}
export function advanceTrack(g,before,dt=1){
 const length=.1*(g.distance-before)*(1-finishWeight(g));
 if(!(length>0)||!Number.isFinite(length))return;
 const path=g.track??={x:0,z:before*.1,heading:0};
 const previous=path.heading;
 let cusp=0;
 // A jump retains its launch velocity vector, and a centred spin cannot
 // drift between samples. Use the interval midpoint even on fractional ticks.
 if(!g.air&&!g.spin){
  const m=g.motion,to=curveSign(g.foot,g.edge,g.back),t=g.now+dt*.5;
  const last=g.stepRun;
  if(g.twizzle){
   // The hip travels around one shallow lobe. The runner's alternating
   // sweep around it is already supplied by the footwork rig.
   path.heading=bend(previous,to*.054,length);
  }else if(m?.stepKey&&m.fromFoot){
   const u=clamp((t-m.start)/m.duration);
   let from=curveSign(m.fromFoot,m.fromEdge,m.fromBack);
   if(m.stepKey==='crossRoll'&&m.fromEdge==='Inside')
    from*=1-2*smooth(clamp((u-.08)/.10));
   const arc=from+(to-from)*smooth(clamp((u-.37)/.26));
   const depth=m.stepKey==='crossRoll'?.52:m.stepKey==='toeStep'?.14:from===to?.24:.43;
   path.heading=bend(previous,arc*depth,length);
   if(m.kind==='turn'&&m.fromFoot===m.toFoot){
    // A three cuts towards the centre, a bracket away. A rocker or
    // counter makes the same choice using the entry lobe alone.
    const u2=Math.sin(Math.PI*u)**2;
    cusp=m.turnSign*.94*u2*Math.tanh(22*(.5-u));
   }
  }else if(!m&&last&&g.pose==='neutral'&&!g.choreo&&g.poseAt<=last.start&&
    g.strokeEnd<=last.start&&!(g.last?.at>=last.start)&&
    last.toFoot===g.foot&&last.toEdge===g.edge&&last.toBack===g.back){
   // A held exit continues on the chosen lobe. Fading toward an absolute
   // compass heading would make a long glide change edge by itself.
   const release=clamp((t-stepEnd(last))/24);
   const depth=last.kind==='twizzle'?.054:.18;
   path.heading=bend(previous,to*(depth+(.012-depth)*smooth(release)),length);
  }else{
   // Reserve a wider sweep for steps. A steep step exit can exceed this
   // glide limit, in which case carry its tangent until the edge changes.
   path.heading=glideHeading(g,previous,to,t,length);
  }
 }
 path.tangent=(previous+path.heading)*.5+cusp;
 path.x+=length*Math.sin(path.tangent);path.z+=length*Math.cos(path.tangent);
}
