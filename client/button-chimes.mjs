import {audio} from './generated/interface.mjs';

// Damped sinusoid. This recurrence avoids trigonometry per sample on
// the first interaction, including three-strike awards on mobile.
function mode(samples,omega,level,damping){
 const decay=Math.exp(-damping/samples.length),k=2*decay*Math.cos(omega);
 let y=0,prev=-level*Math.sin(omega)/decay;
 for(let i=0;i<samples.length;i++){
  samples[i]+=y;
  const next=k*y-decay*decay*prev;
  prev=y;y=next;
 }
}

// A fixed pitch with two short, bright bar resonances. Let these die
// away first so the glassy ring is almost entirely the fundamental.
function strike(wave,rate,ring,[delay,hz,level]){
 const start=Math.round(delay*rate/1000),length=Math.round(ring*rate/1000);
 const samples=new Float32Array(length),omega=2*Math.PI*hz/rate;
 mode(samples,omega,1.06,5.5);
 mode(samples,omega*2.69,.14,18);
 if(hz*4<rate/2)mode(samples,omega*4,.13,33);
 for(let i=0;i<length;i++){
  const attack=Math.min(1,i/(.011*rate));
  const envelope=attack*attack*(3-2*attack)*Math.min(1,(length-i-1)/(.12*rate));
  wave[start+i]+=level*envelope*samples[i];
 }
}

// Reflections diffuse through a short stereo delay network. Bake the
// complete tail into the cached buffer so rapid clicks cost one voice each.
function render(ctx,kind){
 const {ring,strikes}=audio.chimes[kind];
 const rate=ctx.sampleRate;
 const dry=new Float32Array(Math.ceil((strikes.at(-1)[0]+ring)*rate/1000));
 for(const hit of strikes)strike(dry,rate,ring,hit);
 const buffer=ctx.createBuffer(2,dry.length+Math.ceil(.46*rate),rate);
 for(let ch=0;ch<2;ch++){
  const out=buffer.getChannelData(ch);
  out.set(dry);
  const taps=ch?[.0311,.0449,.0593,.0719]:[.0283,.0413,.0531,.0683];
  const wet=new Float32Array(out.length);
  for(const delay of taps){
   const n=Math.round(rate*delay);
   const decay=Math.pow(.001,delay/.72);
   wet.fill(0,0,n);
   for(let i=0;i<dry.length;i++)wet[i+n]=dry[i]+wet[i]*decay;
   for(let i=dry.length+n;i<wet.length;i++)wet[i]=wet[i-n]*decay;
   for(let i=n;i<out.length;i++)out[i]+=.07*wet[i];
  }
  const fade=Math.round(rate*.05);
  for(let i=1;i<=fade;i++)out[out.length-i]*=(i-1)/fade;
 }
 return buffer;
}

function action(control){
 if(control.closest('#touchPad'))return null;
 // The planner handles both clicks and drops after checking capacity.
 // Ignore the synthetic click browsers can dispatch after a pointer drop.
 if(control.matches('[data-add],[data-place]'))return null;
 // This button reveals the award. The reveal itself plays the three
 // strikes for both button and keyboard navigation.
 if(control.matches('#passContinue'))return null;
 if(control.matches('.close,.homeAction,#backView,#lessonPrev,#passList,[aria-expanded="true"]'))return 'back';
 if(control.matches('input[type="radio"],[data-format],[role="tab"]')||control.closest('.choiceTabs'))return 'select';
 if(control.matches('[data-mode],[aria-haspopup="dialog"],[data-page="0"] #lessonNext,'+
   '#exportFilm,#manual,.guideOpen,#creditsOpen,#keySettings,#liveHelp,#liveGuide,#passNext,#showReport'))return 'open';
 if(control.matches('.accent,.mainAction,.kmSave,#savePreview,#confirmSave,#lessonSkip'))return 'confirm';
 return 'tap';
}

// UI sounds have a private effects bus, never part of a film recording.
export function buttonChimes(ctx,sound){
 const bank=new Map();
 const bus=ctx.createGain();
 bus.connect(ctx.destination);
 let gain=sound.muted?0:sound.foley,next=0;
 bus.gain.value=gain;
 function volume(){
  const level=sound.muted?0:sound.foley;
  if(level===gain)return;
  gain=level;
  bus.gain.setTargetAtTime(level,ctx.currentTime,.006);
 }
 function play(kind){
  if(!bank.has(kind))bank.set(kind,render(ctx,kind));
  const src=ctx.createBufferSource();
  src.buffer=bank.get(kind);
  src.connect(bus);src.start();
 }
 function click(event){
  // A radio label dispatches a second click on its input. Only the input
  // counts, so tapping the text or activating by keyboard sounds identical.
  const control=event.target.closest?.('button,summary,a,[role="button"],input[type="radio"]');
  if(!control||control.matches(':disabled,[aria-disabled="true"]')||control.closest('[inert]'))return;
  const kind=action(control);
  if(!kind)return;
  // In the free skate, skipping ahead can also reveal a pass before
  // the normal score animation ends. Give that verdict priority.
  if(control.matches('#skipBow,#showReport')&&control.closest('[data-badge="free"]')){
   setTimeout(()=>press(kind,event.isTrusted),0);
  }else press(kind,event.isTrusted);
 }
 function press(kind,trusted){
  volume();
  if(!gain||ctx.currentTime<next)return;
  // A trusted click can arrive while resume() is still taking effect.
  if(ctx.state!=='running'&&!(trusted&&ctx.state==='suspended'))return;
  // A single gesture can also dispatch a nested programmatic click.
  next=ctx.currentTime+.045;
  play(kind);
 }
 function progress(kind){
  volume();
  if(!gain||ctx.state!=='running')return;
  play(kind);
  if(kind!=='hit')next=ctx.currentTime+audio.chimes[kind].strikes.at(-1)[0]/1000+.09;
 }
 return {context:ctx,volume,click,press,progress};
}
