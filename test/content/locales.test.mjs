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
import {t,language,locales,initialLanguage,setLocale,msg,positionText,suffix} from '../../client/i18n.mjs';

test.beforeEach(isolateLocale);
const client=new URL('../../client/',import.meta.url);
const source=file=>readFileSync(new URL(file,client),'utf8');
const translations=Object.keys(locales);
const template=source('index.html');
const page=template.replace(/\{\{(.+?)\}\}/gu,'$1');
function translated(value){
 assert.doesNotMatch(value,/\{\w+\}|\uFFFD/);
 if(language!=='ko')assert.doesNotMatch(value,/[가-힣]/);
}
test('unknown locales and missing translations resolve to English',()=>{
 assert.equal(setLocale('xx'),'en');
 assert.equal(setLocale('__proto__'),'en');
 assert.equal(positionText(position(tricks[0])),'Left Forward Outside');
 for(const id of ['ko','ja']){
  const dict=locales[id].messages,key='Broken Leg Spin',original=dict[key];
  try{
   setLocale(id);
   delete dict[key];
   assert.equal(t(key),'Broken-Leg Sit Spin');
  }finally{dict[key]=original}
 }
 setLocale('en');
 assert.equal(t('Unknown entry {n}',{n:2}),'Unknown entry 2');
 assert.equal(t('Axel'),'Axel');
 setLocale('ja');assert.equal(t('Toe Loop'),'トウループ');
 setLocale('ko');assert.equal(t('Toe Loop'),'토루프');
});

test('switching languages relabels the same recorded inputs, jump phases and spin results',()=>{
 const calls=['Arm Hold','Arm Release','Toe Loop Pull In','4 rev','Positions: 2 · Changes of Foot: 1 · Backward Right Foot Outside'];
 setLocale('ko');
 assert.deepEqual(calls.map(msg),['Arm 홀드','Arm 해제','토루프 · 축 형성','4회전','2개 자세 · 축발 교체 1회 · 후진 오른발 아웃']);
 setLocale('en');
 assert.deepEqual(calls.map(msg),['Hold Arm','Release Arm','Toe Loop · Pull In','4 rev','Positions · 2 · Changes of Foot · 1 · Right Back Outside']);
});

// Find marked HTML and literal message keys once for all languages.
const visibleKeys=new Map();
for(const [,key] of template.matchAll(/\{\{(.+?)\}\}/gu))visibleKeys.set(key,'index.html');
assert.ok(visibleKeys.size>0);
for(const file of readdirSync(client).filter(name=>name.endsWith('.mjs'))){
 // The archive action factory accepts a translation key as its first argument.
 for(const [,fn,,key] of source(file).matchAll(/\b(t|msg|action)\((['"])((?:\\.|(?!\2).)*)\2\s*[,)]/gu)){
  if(fn==='action'&&file!=='records.mjs')continue;
  if(!visibleKeys.has(key))visibleKeys.set(key,file);
 }
}
for(const id of translations){
 test(id+' covers all visible static text, controls, guide entries and states',()=>{
  setLocale(id);
  const {messages}=locales[id];
  assert.deepEqual(Object.keys(messages).sort(),Object.keys(locales.en.messages).sort());
  for(const [key,file] of visibleKeys){
   assert.ok(Object.hasOwn(messages,key)&&messages[key],file+' · '+key);
   if(file==='index.html')translated(t(key));
  }
  for(const item of guide){
   for(const key of [item.group,item.name,item.hint])assert.ok(messages[key],id+' · '+key);
   for(const value of Object.values(item))translated(t(value));
  }
  const labels=[...Object.values(poseNames),...Object.values(glides),...Object.values(motions),
   ...Object.keys(groups),...Object.values(editor.patterns).flatMap(Object.keys)];
  for(const key of labels){
   assert.ok(messages[key],id+' · '+key);
   translated(t(key));
  }
  for(const pose of Object.values(poseNames))translated(msg(pose+' Spin'));
  for(const tr of tricks){
   translated(positionText(position(tr)));
   for(const s of ['Setup','Opening','Pull In','Airtime','Entry'])translated(msg(tr.name+' '+s));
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
  assert.equal(t('Perfect Edge'),names[id]??'Perfect Edge');
 }
});

test('the default language is English unless a supported preference is saved',()=>{
 for(const preference of [undefined,null,'','unsupported','constructor','__proto__']){
  assert.equal(initialLanguage(preference),'en');
 }
 for(const id of translations)assert.equal(initialLanguage(id),id);
});

test('all translations retain command order, simultaneous presses and input names',()=>{
 const tokens=s=>s.match(/\b(?:LK|RK|AK|Arm|Pose|Turn|Jump)\b|[↖↑↗←→↙↓↘+›/]/gu)??[];
 const directions=s=>s.match(/[↖↑↗←→↙↓↘]/gu)??[];
 const frames=s=>(s.match(/(?:\d+|\{\w+\})f/g)??[]).sort();
 for(const id of Object.keys(locales)){
  setLocale(id);
  for(const role of ['LK','RK','AK','Arm','Pose','Turn','Jump'])assert.equal(t(role),role,id+' '+role);
  for(const item of guide){
   assert.deepEqual(tokens(t(item.cmd)),tokens(item.cmd),id+' '+item.name);
   assert.deepEqual(directions(t(item.hint)),directions(item.hint),id+' '+item.name);
  }
  for(const [key,value] of Object.entries(locales[id].messages)){
   const reference=locales.en.messages[key];
   assert.deepEqual(directions(value),directions(reference),id+' '+key);
   assert.deepEqual(frames(value),frames(reference),id+' '+key);
  }
  assert.ok(t('Arm Release').includes('Arm'));
  if(id==='fr')assert.equal(positionText('Backward Right Foot Outside'),'Droite Arrière Dehors');
 }
});

test('badge objectives render only the intended input buttons in every language',()=>{
 // English verbs such as “Turn” at the start of a sentence can become false key cues.
 const buttons=text=>[...goalText(text).matchAll(/class="moveToken \w+">([^<]+)/g)].map(hit=>hit[1]);
 for(const [id,task] of Object.entries(badgeTasks)){
  const expected=buttons(task.en[1]);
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
 assert.equal(cmds['Jump Sequence'],'↓+Turn+LK › ↓↘→+Jump');
 assert.equal(cmds['Biellmann'],'←+Pose › Arm › ↑+Pose');
 assert.equal(cmds['Two-Handed Catch-Foot Camel'],'→+Pose › Arm');
 assert.equal(cmds['Catch-Foot Camel'],'→+Pose › →+Arm');
 assert.equal(cmds['Tano'],'↖+Arm Hold / ↗+Arm Hold');
 assert.equal(cmds['Rippon'],'↑+Arm Hold › Arm Release');
});

test('the skating manual separates controls, edges, resources and shortcuts without changing playback help',()=>{
 const controls=page.match(/<dialog id="helpView"[^>]*>([\s\S]*?)<\/dialog>/)[1];
 const skating=controls.match(/<div class="skatingHelp">([\s\S]*?)<h3 class="skatingHelp">Shortcuts/)[1];
 const parts=skating.split('<hr>');
 assert.equal(parts.length,4);
 assert.match(parts[0],/id="bindings"/);
 assert.match(parts[1],/class="edgeKey"/);
 assert.match(parts[2],/Stamina<\/dt><dd>[^<]*Use choreo to recover/);
 assert.doesNotMatch(controls.slice(controls.indexOf('class="playbackHelp"')),/<hr>/);
});

test('the test shelf, home button, hover title and result share one localized mode name',()=>{
 const [,tooltip,title]=page.match(/<button[^>]+data-mode="badge"[^>]*title="([^"]+)"[^>]*>.*?<span>([^<]+)<\/span>/);
 assert.equal(tooltip,'Tests');
 assert.equal(title,tooltip);
 for(const file of ['main.mjs','badges.mjs','result.mjs'])assert.ok(source(file).includes("t('Tests')"),file);
 for(const [id,name] of Object.entries({ko:'테스트',en:'Tests',ja:'テスト','zh-Hans':'测试','zh-Hant':'測驗'})){
  setLocale(id);
  assert.equal(t(title),name);
 }
});

test('home buttons, game modes and program types have distinct labels in every language',()=>{
 const header=page.match(/<header>([\s\S]*?)<\/header>/)[1];
 const captions=[...header.matchAll(/<span class="homeLabel"[^>]*>([^<]+)<\/span>/g)].map(m=>m[1]);
 assert.deepEqual(captions,['Plushies','Style','Language','Sound','Help']);
 const menu=page.match(/<nav id="mode">([\s\S]*?)<\/nav>/)[1];
 const modes=[...menu.matchAll(/<span>([^<]+)<\/span>/g)].map(m=>m[1]);
 const types=[...page.matchAll(/<input[^>]+name="segment"[^>]+aria-label="([^"]+)"/g)].map(m=>m[1]);
 assert.ok(modes.includes('Tests')&&modes.includes('Program'));
 assert.deepEqual(types,['Short Program','Free Skating','Gala']);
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
 assert.equal(styles.top.skating,'Practice Top');
 for(const id of translations){
  setLocale(id);
  translated(t(styles.top.skating));
 }
});

test('concise controls and scored free skate share localized terminology',()=>{
 const controls=page.match(/<dialog id="helpView"[^>]*>([\s\S]*?)<\/dialog>/)[1];
 const toggle=controls.match(/class="edgeKey".*?<\/div>\s*<p>([^<]+)<\/p>/)[1];
 const resources=[...controls.matchAll(/<dt>([^<]+)<\/dt><dd>([^<]+)<\/dd>/g)];
 assert.deepEqual(resources.map(m=>m[1]),['Speed','Stamina']);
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
 assert.doesNotMatch(page,/diagonalTicks|diagonal input/);
 const hint=name=>guide.find(row=>row.name===name).hint;
 for(const lang of Object.keys(locales)){
  setLocale(lang);
  const sequence=t(hint('Jump Sequence'));
  assert.ok(sequence.includes(input.linkTicks+'f'));
  assert.ok(sequence.includes(input.unsteadyLinkTicks+'f'));
  assert.ok(t(hint('Linking Choreo')).includes(String(recovery.slow)));
 }
});

test('English labels use Choreo in the editor, controls and guide',()=>{
 setLocale('en');
 for(const label of ['Choreo','Choreo Sequence','Edit Choreo'])assert.equal(locales.en.messages[label],label);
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
 for(const label of [
  'Program Editor','Element Order','Load Sample','Spin Combination with Change of Foot',
  'Open from Chest','Reach for the Sky','Pull In and Open','Pull In','Cannot Take Off',
  'Sit Behind Spin','Choose an element to add it.'
 ])assert.equal(messages[label],label);
 assert.equal(t('{n}f to Open',{n:4}),'4f to Open');
 assert.equal(msg('Broken Leg Spin'),'Broken-Leg Sit Spin');
});

test('shipped languages, countries and badge translations stay in sync',()=>{
 const catalog=readYaml(source('../content/languages.yml'));
 const tags=Object.keys(locales);
 assert.deepEqual(Intl.getCanonicalLocales(tags),tags);
 assert.equal(catalog.ko.country,'South Korea');
 assert.deepEqual(tags,Object.keys(catalog).sort((a,b)=>catalog[a].country.localeCompare(catalog[b].country,'en')));
 for(const tag of tags){
  assert.equal(setLocale(tag),tag);
  assert.deepEqual(Object.keys(catalog[tag]),['country']);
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
  for(const unit of ['turns','s','rev']){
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
    translated(value);
   }
  }
  for(const data of [locales[lang].practice,locales[lang].palette,locales[lang].keymap]){
   for(const value of Object.values(data)){
    assert.ok(value&&value===value.trim());
    translated(value);
   }
  }
  for(const row of guide){
   const controls=text=>new Set(text.match(/\b(?:LK|RK|AK|Arm|Pose|Jump|Turn)\b/g));
   // In English, Jump and Turn can be verbs. The Korean hints use
   // these English tokens exclusively for required button names.
   const reference=locales.ko.messages[row.hint];
   assert.ok(reference,row.name);
   for(const role of controls(reference))assert.ok(controls(t(row.hint)).has(role),lang+' '+row.name+' '+role);
  }
 }
});
