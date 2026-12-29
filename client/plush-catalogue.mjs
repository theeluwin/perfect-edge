import {glides,poseNames} from './game.mjs';
import {sections} from './generated/elements.mjs';
import {t,msg} from './i18n.mjs';
import {jumpsByCode} from './physics.mjs';

// A family owns its four designs. Inserting a family or changing the display
// order cannot shift the art or saved key of any other achievement.
export const spinTurns=6,glideSeconds=3;
const editions=['목도리','나비넥타이','털모자','메달'];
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
 return jump('arm-'+id,28,()=>t(key),()=>t('{n}회전 이상',{n:2}));
}
function spin(pose,key,requirement='{n}회전 이상'){
 const basic=['up','low','camel','layback'].includes(pose);
 const priority=key?(pose==='changeCombo'?39:32):(basic?12:24);
 return {group:'spin',id:'spin-'+pose,priority,
  title:key?()=>t(key):()=>msg(poseNames[pose]+' 스핀'),detail:()=>t(requirement,{n:spinTurns})};
}
function step(key){
 const name=sections['스텝'][key]?.name??(key==='curve'?'곡선 스텝':'역곡선 스텝');
 return {group:'step',id:'step-'+key,priority:key==='three'?4:9,title:()=>t(name)};
}
function glide(pose){
 const name=glides[pose==='bauerLay'?'bauerLayL':pose];
 const priority=['Y','I','biellmann','charlotte','hydro'].includes(pose)?23:8;
 return {group:'other',id:'glide-'+pose,priority,
  title:()=>t(name),detail:()=>t('{n}초 이상',{n:glideSeconds})};
}
const finish=format=>({group:'other',id:'finish-'+format,priority:0,title:()=>format+' · '+t('완료')});

const jumps=[
 ['bear','곰','T'],['rabbit','토끼','S'],['penguin','펭귄','Lo'],
 ['panda','판다','F'],['cat','고양이','Lz'],['tiger','호랑이','A']
].map(singles);
const others=[
 family('chick','병아리',[jump('jump-1Eu',16,()=>'1Eu · '+t('오일러')),
  arm('tanoL','타노 L'),arm('tanoR','타노 R'),arm('rippon','리폰')]),
 chains('seal','물범',50,['1T-1T','1A-1Lo','1A-1Eu-1F','1A-1A']),
 chains('fox','여우',54,['2Lz-2T','2F-2Lo','2Lz-1Eu-2S','2A-2A']),
 chains('wolf','늑대',58,['3Lz-3T','3A-1Eu-3F','4Lz-3T','4A-1Eu-3F']),
 family('koala','코알라',[spin('up'),spin('scratch'),spin('attitude'),spin('aframe')]),
 family('otter','수달',[spin('side'),spin('Y'),spin('I'),spin('layback')]),
 family('squirrel','다람쥐',[spin('low'),spin('pancake'),spin('lowback'),spin('broken')]),
 family('raccoon','라쿤',[spin('camel'),spin('catch'),spin('donut'),spin('yuna')]),
 family('hedgehog','고슴도치',[spin('sidecamel'),spin('layover'),spin('illusion'),spin('sitbehind')]),
 family('lion','사자',[spin('lean'),spin('hair'),spin('biellmann'),spin('flyCamel','플라잉 카멜 스핀')]),
 family('hamster','햄스터',[
  spin('flySit','플라잉 싯 스핀'),spin('changeCamel','체인지 풋 카멜 스핀','각 발 {n}회전 이상'),
  spin('combo','스핀 컴비네이션','각 자세 {n}회전 이상'),
  spin('changeCombo','체인지 풋 스핀 컴비네이션','각 자세 {n}회전 이상')]),
 family('mouse','쥐',[step('three'),step('bracket'),step('rocker'),step('counter')]),
 family('pig','돼지',[step('mohawk'),step('choctaw'),step('chasse'),step('crossRoll')]),
 family('cow','소',[step('curve'),step('reverseCurve'),step('toeStep'),step('twizzle')]),
 family('sheep','양',[glide('camel'),glide('catch'),glide('side'),glide('charlotte')]),
 family('deer','사슴',[glide('Y'),glide('I'),glide('biellmann'),glide('layback')]),
 family('elephant','코끼리',[glide('eagleIn'),glide('eagleOut'),glide('bauerL'),glide('bauerR')]),
 family('puppy','강아지',[glide('lungeL'),glide('lungeR'),glide('bauerLay'),glide('pancake')]),
 family('redpanda','레서판다',[glide('hydro'),{group:'other',id:'acro-BF',priority:25,
  title:()=>t('백플립')},finish('SP'),finish('FS')])
];

// Display single jumps by rotation count. The number is never a save key.
const byRotation=editions.flatMap((_,i)=>jumps.map(set=>set[i]));
export const catalogue=[...byRotation,...others.flat()].map((item,i)=>({
 ...item,number:String(i+1).padStart(3,'0')
}));
export const awardOrder=catalogue.slice().sort((a,b)=>b.priority-a.priority);
