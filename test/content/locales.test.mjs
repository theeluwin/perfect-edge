import {showcases} from '../../client/showcase.mjs';
import {musicLimit,tracks} from '../../client/catalog.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {readdirSync,readFileSync} from 'node:fs';
import {load as readYaml} from 'js-yaml';
import {isolateLocale} from '../support/locale.mjs';
import {goalText} from '../../client/badge-lessons.mjs';
import {badgeTasks,lessons} from '../../client/generated/badges.mjs';
import {editor} from '../../client/generated/interface.mjs';
import {guide} from '../../client/guide.mjs';
import {input,recovery} from '../../client/generated/balance.mjs';
import {tricks,launch,evaluate} from '../../client/physics.mjs';
import {poseNames,glides,position} from '../../client/game.mjs';
import {entry,groups,simulate,motions} from '../../client/plan.mjs';
import {rowLabel} from '../../client/builder.mjs';
import {styles} from '../../client/appearance.mjs';
import {t,locales,initialLanguage,setLocale,msg,positionText,suffix} from '../../client/i18n.mjs';

test.beforeEach(isolateLocale);
const client=new URL('../../client/',import.meta.url);
const source=file=>readFileSync(new URL(file,client),'utf8');
const translations=Object.keys(locales).filter(id=>id!=='ko');
const page=source('index.html');
const translated=value=>assert.doesNotMatch(value,/[가-힣]|\{\w+\}/);
test('unknown locales and missing translations resolve to English',()=>{
 assert.equal(setLocale('xx'),'en');
 assert.equal(setLocale('__proto__'),'en');
 assert.equal(positionText(position(tricks[0])),'Left Forward Outside');
 const value=locales.ja.messages['악셀'];
 try{setLocale('ja');delete locales.ja.messages['악셀'];assert.equal(t('악셀'),'Axel')}finally{locales.ja.messages['악셀']=value}
 setLocale('en');
 assert.equal(t('없는 항목 {n}',{n:2}),'없는 항목 2');
 assert.equal(t('악셀'),'Axel');
 setLocale('ja');assert.equal(t('토루프'),'トウループ');
 setLocale('ko');assert.equal(t('토루프'),'토루프');
});
// Discover translatable call sites once. Checking all languages should
// not re-read the entire application for each dictionary.
const visibleKeys=new Map();
function remember(file,key){
 if(/[가-힣]/.test(key)&&!visibleKeys.has(key))visibleKeys.set(key,file);
}
for(const [,text] of page.matchAll(/>([^<>]+)</gu))remember('index.html',text.trim());
for(const [,value] of page.matchAll(/(?:aria-label|placeholder|alt|title)="([^"]+)"/gu))remember('index.html',value);
for(const file of readdirSync(client).filter(name=>name.endsWith('.mjs'))){
 // Archive actions use a shared button factory rather than inline t() calls.
 for(const [,,key] of source(file).matchAll(/\b(?:t|msg|action)\((['"])([^'"]+)\1/gu))remember(file,key);
}
for(const id of translations){
 test(id+' covers all visible static text, controls, guide entries and states',()=>{
  setLocale(id);
  for(const [key,file] of visibleKeys){
   assert.ok(locales[id].messages[key],file+' · '+key);
   if(file==='index.html')translated(t(key));
  }
  for(const item of guide){
   for(const value of Object.values(item))translated(t(value));
  }
  for(const value of [...Object.values(poseNames),...Object.values(glides),...Object.values(motions),...Object.keys(groups)])translated(t(value));
  for(const groups of Object.values(editor.patterns))for(const name of Object.keys(groups))translated(t(name));
  for(const pose of Object.values(poseNames))translated(msg(pose+' 스핀'));
  for(const tr of tricks){
   translated(positionText(position(tr)));
   for(const s of ['준비','개방','축 형성','체공','진입'])translated(msg(tr.name+' '+s));
   const jump=launch(tr.code,100,100);
   for(let at=2;at<jump.frames;at+=2){
    const r=evaluate(jump,2,at);
    translated(msg(r.tip));translated(msg(r.verdict));
   }
  }
 });
}

test('all sample and variation results can be read in every translation',()=>{
 const variations=Object.keys(motions).map(k=>[motions[k],[entry('push',4),entry(k)]]);
 const samples=tracks.map(({id,program})=>[id,showcases[id],program,musicLimit(id,program)]);
 for(const [title,items,format,limit] of [...samples,...variations]){
  const sim=simulate(items,{format,limit}),g=sim.play(sim.end);
  for(const id of translations){
   setLocale(id);
   translated(t(title));
   for(const r of sim.rows){translated(rowLabel(r));translated(msg(r.issue))}
   for(const r of g.log)for(const value of [r.label,r.arm,r.tip,r.verdict,r.chain])translated(msg(value));
  }
 }
});

test('localized title is distinct from the English wordmark only where a local title is supplied',()=>{
 const names={ko:'퍼펙트 엣지',ja:'パーフェクトエッジ','zh-Hans':'完美冰刃','zh-Hant':'完美冰刃'};
 for(const id of Object.keys(locales)){
  setLocale(id);
  assert.equal(t('퍼펙트 엣지'),names[id]??'Perfect Edge');
 }
});

test('language preference takes priority over country, zone and device locale',()=>{
 assert.equal(initialLanguage('en','JP'),'en');
 assert.equal(initialLanguage(null,'JP','Asia/Seoul'),'ja');
 assert.equal(initialLanguage(null,'KR','Asia/Tokyo'),'ko');
 assert.equal(initialLanguage(null,'US','Asia/Seoul'),'en');
 assert.equal(initialLanguage(null,'','Asia/Seoul'),'ko');
 assert.equal(initialLanguage(null,'XX','Asia/Tokyo'),'ja');
 assert.equal(initialLanguage(null,'','UTC','ko-KR'),'ko');
 assert.equal(initialLanguage(null,'CN'),'zh-Hans');
 assert.equal(initialLanguage(null,'','Asia/Taipei'),'zh-Hant');
 assert.equal(initialLanguage(null,'','UTC','zh-Hans'),'zh-Hans');
 assert.equal(initialLanguage(null,'','UTC','zh-Hant'),'zh-Hant');
 assert.equal(initialLanguage('sv','KR','Asia/Seoul','ko-KR'),'sv');
 assert.equal(initialLanguage(null,'','Asia/Saigon','en-US'),'vi');
 assert.equal(initialLanguage(null,'','Europe/Kiev','en-US'),'uk');
 assert.equal(initialLanguage(null,'','Europe/Paris','ko-KR'),'fr');
 assert.equal(initialLanguage(null,'CA','Asia/Seoul','fr-CA'),'fr');
 assert.equal(initialLanguage(null,'BR'),'pt-BR');
 assert.equal(initialLanguage(null,'','UTC','th-TH'),'th');
 assert.equal(initialLanguage(null,'','Asia/Bangkok','en-US'),'th');
 assert.equal(initialLanguage(null,'TH','UTC','en-US'),'th');
 assert.equal(initialLanguage('ko','TH','Asia/Bangkok','th-TH'),'ko');
 assert.equal(initialLanguage(),'en');
});

test('all translations retain command order, simultaneous presses and input names',()=>{
 const tokens=s=>s.match(/\b(?:LK|RK|AK|Arm|Pose|Turn|Jump)\b|[↖↑↗←→↙↓↘+›/]/gu)??[];
 const directions=s=>s.match(/[↖↑↗←→↙↓↘]/gu)??[];
 const frames=s=>(s.match(/(?:\d+|\{\w+\})f/g)??[]).sort();
 for(const id of Object.keys(locales)){
  setLocale(id);
  for(const item of guide){
   assert.deepEqual(tokens(t(item.cmd)),tokens(item.cmd),id+' '+item.name);
   assert.deepEqual(directions(t(item.hint)),directions(item.hint),id+' '+item.name);
  }
  for(const [key,value] of Object.entries(locales[id].messages)){
   const reference=locales.ko.messages[key]??key;
   assert.deepEqual(directions(value),directions(reference),id+' '+key);
   assert.deepEqual(frames(value),frames(key),id+' '+key);
  }
  assert.ok(t('Arm 해제').includes('Arm'));
  if(id==='fr')assert.equal(positionText('후진 오른발 아웃'),'Droite Arrière Dehors');
 }
});

test('badge objectives render only the intended input buttons in every language',()=>{
 // English verbs such as “Turn” at the start of a sentence can become false key cues.
 const buttons=text=>[...goalText(text).matchAll(/class="moveToken \w+">([^<]+)/g)].map(hit=>hit[1]);
 for(const [id,task] of Object.entries(badgeTasks)){
  const expected=buttons(task.ko[1]);
  for(const lang of Object.keys(locales))assert.deepEqual(buttons(task[lang][1]),expected,id+' · '+lang);
 }
});

test('all guide commands and translated instructions use the seven action names',()=>{
 const retired=/\b(?:AP|LP|RP|Shape)\b|(?:Jump|Turn|Pose)\s*[(（][JTS][)）]/;
 for(const id of Object.keys(locales)){
  setLocale(id);
  for(const item of guide){
   assert.doesNotMatch(t(item.cmd)+' '+t(item.hint),retired);
  }
  for(const value of Object.values(locales[id].messages))assert.doesNotMatch(value,retired);
 }
 assert.doesNotMatch(page,retired);
 const cmds=Object.fromEntries(guide.map(({name,cmd})=>[name,cmd]));
 assert.equal(cmds['점프 시퀀스'],'↓+Turn+LK › ↓↘→+Jump');
 assert.equal(cmds['비엘만'],'←+Pose › Arm › ↑+Pose');
 assert.equal(cmds['양손 캐치풋 카멜'],'→+Pose › Arm');
 assert.equal(cmds['캐치풋 카멜'],'→+Pose › →+Arm');
 assert.equal(cmds['타노'],'↖+Arm 홀드 / ↗+Arm 홀드');
 assert.equal(cmds['리폰'],'↑+Arm 홀드 › Arm 해제');
});

test('the skating manual separates controls, edges, resources and shortcuts without changing playback help',()=>{
 const controls=page.match(/<dialog id="helpView"[^>]*>([\s\S]*?)<\/dialog>/)[1];
 const skating=controls.match(/<div class="skatingHelp">([\s\S]*?)<h3 class="skatingHelp">단축키/)[1];
 const parts=skating.split('<hr>');
 assert.equal(parts.length,4);
 assert.match(parts[0],/id="bindings"/);
 assert.match(parts[1],/class="edgeKey"/);
 assert.match(parts[2],/체력<\/dt><dd>[^<]*안무로 체력을 회복/);
 assert.doesNotMatch(controls.slice(controls.indexOf('class="playbackHelp"')),/<hr>/);
});

test('the test shelf, home button, hover title and result share one localized mode name',()=>{
 const [,tooltip,title]=page.match(/<button[^>]+data-mode="badge"[^>]*title="([^"]+)"[^>]*>.*?<span>([^<]+)<\/span>/);
 assert.equal(tooltip,'테스트');
 assert.equal(title,tooltip);
 for(const file of ['main.mjs','badges.mjs','result.mjs'])assert.ok(source(file).includes("t('테스트')"),file);
 for(const [id,name] of Object.entries({ko:'테스트',en:'Tests',ja:'テスト','zh-Hans':'测试','zh-Hant':'測驗'})){
  setLocale(id);
  assert.equal(t(title),name);
 }
});

test('home buttons, game modes and program types have distinct labels in every language',()=>{
 const header=page.match(/<header>([\s\S]*?)<\/header>/)[1];
 const captions=[...header.matchAll(/<span class="homeLabel"[^>]*>([^<]+)<\/span>/g)].map(m=>m[1]);
 assert.deepEqual(captions,['인형','외형','언어','소리','도움말']);
 const menu=page.match(/<nav id="mode">([\s\S]*?)<\/nav>/)[1];
 const modes=[...menu.matchAll(/<span>([^<]+)<\/span>/g)].map(m=>m[1]);
 const types=[...page.matchAll(/<input[^>]+name="segment"[^>]+aria-label="([^"]+)"/g)].map(m=>m[1]);
 assert.ok(modes.includes('테스트')&&modes.includes('프로그램'));
 assert.deepEqual(types,['쇼트 프로그램','프리 스케이팅','갈라쇼']);
 for(const id of Object.keys(locales)){
  setLocale(id);
  for(const keys of [captions,modes,types]){
   const labels=keys.map(key=>t(key).normalize().toLocaleLowerCase(id));
   assert.equal(new Set(labels).size,labels.length,id+' · '+labels.join(', '));
   for(const text of labels)assert.ok(text.trim()&&!text.includes('\n'),id+' · '+text);
  }
 }
});

test('the practice top retains its saved style id in every locale',()=>{
 assert.equal(styles.top.skating,'연습복');
 for(const id of translations){
  setLocale(id);
  translated(t(styles.top.skating));
 }
});

test('concise controls and scored free skate share localized terminology',()=>{
 const controls=page.match(/<dialog id="helpView"[^>]*>([\s\S]*?)<\/dialog>/)[1];
 const toggle=controls.match(/class="edgeKey".*?<\/div>\s*<p>([^<]+)<\/p>/)[1];
 const resources=[...controls.matchAll(/<dt>([^<]+)<\/dt><dd>([^<]+)<\/dd>/g)];
 assert.deepEqual(resources.map(m=>m[1]),['속도','체력']);
 for(const id of Object.keys(locales)){
  setLocale(id);
  assert.notEqual(t(toggle),t(lessons.glide4.extra),id);
  assert.match(t(lessons.link6.concept),/TES.*PCS/,id);
  for(const key of [toggle,lessons.link6.extra,...resources.map(m=>m[2])])assert.ok(locales[id].messages[key],id+' · '+key);
 }
 setLocale('ko');
 assert.doesNotMatch(t(toggle),/방향키/);
 assert.match(t(lessons.glide4.extra),/방향키/);
});

test('help omits diagonal assist while command hints retain timing and recovery guidance',()=>{
 assert.doesNotMatch(page,/diagonalTicks|대각선 입력/);
 const hint=name=>guide.find(row=>row.name===name).hint;
 for(const lang of Object.keys(locales)){
  setLocale(lang);
  const sequence=t(hint('점프 시퀀스'));
  assert.ok(sequence.includes(input.linkTicks+'f'));
  assert.ok(sequence.includes(input.unsteadyLinkTicks+'f'));
  assert.ok(t(hint('연결 안무')).includes(String(recovery.slow)));
 }
});

test('English labels use Choreo in the editor, controls and guide',()=>{
 setLocale('en');
 assert.equal(t('안무'),'Choreo');
 assert.equal(t('안무 시퀀스'),'Choreo Sequence');
 assert.equal(t('안무 편집'),'Edit Choreo');
 for(const text of Object.values(locales.en.messages))assert.doesNotMatch(text,/choreograph/i);
});

test('English labels use title case, preserving action particles and units',()=>{
 setLocale('en');
 const {messages,keymap,practice,palette}=locales.en;
 const labels=[...Object.values(messages),...Object.values(keymap),...Object.values(practice),
  ...Object.values(palette),...Object.values(badgeTasks).map(task=>task.en[0])];
 for(const label of labels){
  if(/[.?!…]$/.test(label))continue;
  for(const part of label.split(' · ')){
   // "In" in Pull In and "Before"/"After" in insertion commands are adverbs.
   const words=part.replace(/\b(?:Pull In|Insert Before|Insert After)\b/g,'Action')
    .replace(/ (a|an|the|and|but|or|nor|as|so|than|yet|of|from|with|without|to|for|on|in|into|at|by|over|under|before|after|between|through|across|towards?|during|around|against|via|within|about|until|onto|above|below)(?= |$)/gi,word=>{
     assert.equal(word,word.toLowerCase(),label);
     return '';
    }).replace(/\{\w+\}|\be\.g\.|\b(?:rev|pts|s|f|fps|q)\b/g,'');
   assert.doesNotMatch(words,/(?:^|[\s(\-·/])[a-z]/,label);
  }
 }
 assert.equal(t('프로그램 구성'),'Program Editor');
 assert.equal(t('기술 순서'),'Element Order');
 assert.equal(t('샘플 불러오기'),'Load Sample');
 assert.equal(t('해제 허용 {n}f',{n:4}),'4f to Open');
 assert.equal(t('체인지 풋 스핀 컴비네이션'),'Spin Combination with Change of Foot');
 assert.equal(t('가슴에서 펼치기'),'Open from Chest');
 assert.equal(t('하늘을 향해 펼치기'),'Reach for the Sky');
 assert.equal(t('축 형성 · 해제'),'Pull In and Open');
 assert.equal(t('축 형성'),'Pull In');
 assert.equal(t('도약 불가'),'Cannot Take Off');
 assert.equal(t('싯 비하인드 스핀'),'Sit Behind Spin');
 assert.equal(t('기술을 선택해 추가하세요.'),'Choose an element to add it.');
});

test('shipped languages, countries, locale detection and badge translations stay in sync',()=>{
 const catalog=readYaml(source('../content/languages.yml'));
 const tags=Object.keys(locales);
 assert.deepEqual(Intl.getCanonicalLocales(tags),tags);
 assert.equal(catalog.ko.country,'South Korea');
 assert.deepEqual(tags,Object.keys(catalog).sort((a,b)=>catalog[a].country.localeCompare(catalog[b].country,'en')));
 for(const tag of tags){
  assert.equal(setLocale(tag),tag);
  for(const code of catalog[tag].regions)assert.equal(initialLanguage(null,code),tag);
  for(const zone of catalog[tag].zones)assert.equal(initialLanguage(null,'',zone),tag);
  for(const task of Object.values(badgeTasks))assert.equal(task[tag].length,2);
 }
});

test('jump names use local word order, compound spelling and rotation counters',()=>{
 const doubles={ko:'더블 악셀',en:'Double Axel',ja:'2回転アクセル',fi:'Kaksoisaxel',
  sv:'Dubbelaxel',de:'Doppel-Axel',ru:'Двойной аксель',vi:'Axel hai vòng',th:'ดับเบิล แอ็กเซล',
  'zh-Hans':'两周阿克塞尔跳','zh-Hant':'兩周艾克索跳'};
 for(const [lang,expected] of Object.entries(doubles)){
  setLocale(lang);
  assert.equal(rowLabel({item:entry('A',2)}),'2A · '+expected);
 }
 for(const lang of Object.keys(locales)){
  setLocale(lang);
  for(const unit of ['바퀴','초','회전']){
   const space=/^(ko|ja|zh-)/.test(lang)?'':'\u202f';
   assert.equal(suffix(unit),space+t(unit).trim(),lang);
  }
  for(const jump of tricks){
   const label=rowLabel({item:entry(jump.code,4)});
   assert.doesNotMatch(label,/undefined|跳四周跳|四周跳.+跳|\s{2}/,lang);
  }
 }
});

test('every compiled badge, guide and editor option is readable without runtime substitution leaks',()=>{
 for(const lang of Object.keys(locales)){
  setLocale(lang);
  for(const task of Object.values(badgeTasks)){
   for(const value of task[lang]){
    assert.doesNotMatch(value,/[{}\uFFFD]/,lang);
    if(lang!=='ko')translated(value);
   }
  }
  for(const data of [locales[lang].practice,locales[lang].palette,locales[lang].keymap]){
   for(const value of Object.values(data)){
    assert.ok(value&&value===value.trim());
    if(lang!=='ko')translated(value);
   }
  }
  for(const row of guide){
   const controls=text=>new Set(text.match(/\b(?:LK|RK|AK|Arm|Pose|Jump|Turn)\b/g));
   for(const role of controls(row.hint))assert.ok(controls(t(row.hint)).has(role),lang+' '+row.name+' '+role);
  }
 }
});
