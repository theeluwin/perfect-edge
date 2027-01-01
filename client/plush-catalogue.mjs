import {glides,poseNames} from './game.mjs';
import {sections} from './generated/elements.mjs';
import {t,msg} from './i18n.mjs';
import {jumpsByCode} from './physics.mjs';

// A family owns its four designs. Inserting a family or changing the display
// order cannot shift the art or saved key of any other achievement.
export const spinTurns=6,glideSeconds=3;
const editions=['Scarf','Bow Tie','Beanie','Medal'];
function family(type,name,entries){
 if(entries.length!==editions.length)throw new Error('Incomplete plush family: '+type);
 return entries.map(({title,detail=()=>'',...entry},i)=>({
  ...entry,title,detail,art:type+'-'+i,name:()=>t(name),edition:()=>t(editions[i]),
  label:()=>[title(),detail()].filter(Boolean).join(' · ')
 }));
}

const jump=(id,priority,title,detail)=>({group:'jump',id,priority,title,detail});
function singles([type,name,code],rank){
 return family(type,name,[1,2,3,4].map(n=>{
  const token=n+code;
  return jump('jump-'+token,10*n+rank,()=>token+' · '+t(jumpsByCode[code].name));
 }));
}
function chains(type,name,priority,tokens){
 return family(type,name,tokens.map((token,i)=>
  jump('chain-'+token,priority+i,()=>token.replaceAll('-',' + '))));
}
function arm(id,key){
 return jump('arm-'+id,28,()=>t(key),()=>t('At Least {n} rev',{n:2}));
}
function spin(pose,key,requirement='At Least {n} rev'){
 const basic=['up','low','camel','layback'].includes(pose);
 const priority=key?(pose==='changeCombo'?39:32):(basic?12:24);
 return {group:'spin',id:'spin-'+pose,priority,
  title:key?()=>t(key):()=>msg(poseNames[pose]+' Spin'),detail:()=>t(requirement,{n:spinTurns})};
}
function step(key){
 const name=sections['Steps'][key]?.name??(key==='curve'?'Curved Step':'Reverse-Curve Step');
 return {group:'step',id:'step-'+key,priority:key==='three'?4:9,title:()=>t(name)};
}
function glide(pose){
 const name=glides[pose==='bauerLay'?'bauerLayL':pose];
 const priority=['Y','I','biellmann','charlotte','hydro'].includes(pose)?23:8;
 return {group:'other',id:'glide-'+pose,priority,
  title:()=>t(name),detail:()=>t('At Least {n} s',{n:glideSeconds})};
}
const finish=format=>({group:'other',id:'finish-'+format,priority:0,title:()=>format+' · '+t('Complete')});

const jumps=[
 ['bear','Bear','T'],['rabbit','Rabbit','S'],['penguin','Penguin','Lo'],
 ['panda','Panda','F'],['cat','Cat','Lz'],['tiger','Tiger','A']
].map(singles);
const others=[
 family('chick','Chick',[jump('jump-1Eu',16,()=>'1Eu · '+t('Euler')),
  arm('tanoL','Tano L'),arm('tanoR','Tano R'),arm('rippon','Rippon')]),
 chains('seal','Seal',50,['1T-1T','1A-1Lo','1A-1Eu-1F','1A-1A']),
 chains('fox','Fox',54,['2Lz-2T','2F-2Lo','2Lz-1Eu-2S','2A-2A']),
 chains('wolf','Wolf',58,['3Lz-3T','3A-1Eu-3F','4Lz-3T','4A-1Eu-3F']),
 family('koala','Koala',[spin('up'),spin('scratch'),spin('attitude'),spin('aframe')]),
 family('otter','Otter',[spin('side'),spin('Y'),spin('I'),spin('layback')]),
 family('squirrel','Squirrel',[spin('low'),spin('pancake'),spin('lowback'),spin('broken')]),
 family('raccoon','Raccoon',[spin('camel'),spin('catch'),spin('donut'),spin('yuna')]),
 family('hedgehog','Hedgehog',[spin('sidecamel'),spin('layover'),spin('illusion'),spin('sitbehind')]),
 family('lion','Lion',[spin('lean'),spin('hair'),spin('biellmann'),spin('flyCamel','Flying Camel Spin')]),
 family('hamster','Hamster',[
  spin('flySit','Flying Sit Spin'),spin('changeCamel','Camel Spin with Change of Foot','At Least {n} rev on Each Foot'),
  spin('combo','Spin Combination','At Least {n} rev in Each Position'),
  spin('changeCombo','Spin Combination with Change of Foot','At Least {n} rev in Each Position')]),
 family('mouse','Mouse',[step('three'),step('bracket'),step('rocker'),step('counter')]),
 family('pig','Pig',[step('mohawk'),step('choctaw'),step('chasse'),step('crossRoll')]),
 family('cow','Cow',[step('curve'),step('reverseCurve'),step('toeStep'),step('twizzle')]),
 family('sheep','Sheep',[glide('camel'),glide('catch'),glide('side'),glide('charlotte')]),
 family('deer','Deer',[glide('Y'),glide('I'),glide('biellmann'),glide('layback')]),
 family('elephant','Elephant',[glide('eagleIn'),glide('eagleOut'),glide('bauerL'),glide('bauerR')]),
 family('puppy','Puppy',[glide('lungeL'),glide('lungeR'),glide('bauerLay'),glide('pancake')]),
 family('redpanda','Red Panda',[glide('hydro'),{group:'other',id:'acro-BF',priority:25,
  title:()=>t('Backflip')},finish('SP'),finish('FS')])
];

// Display single jumps by rotation count. The number is never a save key.
const byRotation=editions.flatMap((_,i)=>jumps.map(set=>set[i]));
export const catalogue=[...byRotation,...others.flat()].map((item,i)=>({
 ...item,number:String(i+1).padStart(3,'0')
}));
export const awardOrder=catalogue.slice().sort((a,b)=>b.priority-a.priority);
