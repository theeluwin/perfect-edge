import test from 'node:test';
import {isolateLocale} from '../support/locale.mjs';
import assert from 'node:assert/strict';
import {Game} from '../../client/game.mjs';
import {keys,maxInputSlots} from '../../client/command.mjs';
import {markChoice} from '../../client/choices.mjs';
import {keyActive} from '../../client/analysis-panel.mjs';
import {canonicalKeys} from '../../client/keymap.mjs';
import {guide} from '../../client/guide.mjs';
import {readoutsFixture} from '../support/readouts.mjs';
import {commandLine,inputText,expandFeet,moveToken} from '../../client/inputs.mjs';
import {documentFixture} from '../support/browser.mjs';
import {locales,setLocale,t} from '../../client/i18n.mjs';

test.beforeEach(isolateLocale);

test('exactly four limb roles and three action names map to the guide',()=>{
 const roles=['KeyD','KeyF','KeyG','KeyS','KeyA','ShiftLeft','Space'].map(k=>keys[k]);
 assert.deepEqual(roles,['LK','RK','AK','Arm','Pose','Turn','Jump']);
 assert.deepEqual([...new Set(Object.values(keys))],roles);
 assert.equal(keys.ShiftRight,keys.ShiftLeft);
 for(const id of Object.keys(locales)){
  setLocale(id);
  const commands=guide.map(item=>t(item.cmd)).join('\n');
  assert.doesNotMatch(commands,/Shift|Space|Shape|[0-9]/);
  for(const role of roles)assert.ok(commands.includes(role),id+' '+role);
 }
});

test('all translated command sequences retain chord, direction and hold notation outside keycaps',()=>{
 const directions=s=>s.match(/[↙↓↘←→↖↑↗]/g);
 for(const locale of Object.keys(locales)){
  setLocale(locale);
  for(const row of guide){
   const text=t(row.cmd),html=commandLine(text);
   assert.deepEqual(directions(text),directions(row.cmd),locale+' '+row.name);
   const visible=html.replace(/<[^>]+>/g,'');
   const expected=text.replaceAll(' › ',' » ').replace(/([↙↓↘←→↖↑↗]{2,})\+/g,'$1›');
   assert.equal(visible,expected,locale+' '+row.name);
   assert.doesNotMatch(visible+inputText(t(row.hint),row.hint).replace(/<[^>]+>/g,''),/[↙↓↘←→↖↑↗]{2,}\s*\+/);
   assert.equal((html.match(/class="moveToken direction"/g)??[]).length,(text.match(/[↙↓↘←→↖↑↗]+/g)??[]).length);
   assert.doesNotMatch(html,/<kbd/);
   assert.match(html,/class="moveToken /);
   assert.equal(html.match(/class="inputChord"/g)?.length,text.split(/ › | \/ /).length);
  }
 }
 assert.equal(inputText('Turn both feet out','두 발을 벌립니다.'),'Turn both feet out');
 assert.match(inputText('Arm을 놓습니다.'),/>Arm<\/span>을/);
 assert.equal(inputText('<i>&</i>'),'&lt;i&gt;&amp;&lt;/i&gt;');
});

test('two-foot commands use AK for both key spellings without collapsing distinct taps',()=>{
 assert.equal(expandFeet('↓↘→+AK+Jump › AK'),'↓↘→+LK+RK+Jump › LK+RK');
 assert.equal(expandFeet('SKATE'),'SKATE');
 assert.match(moveToken('AK'),/moveToken skate">AK</);
 const html=commandLine('↓↘→+AK+Jump');
 assert.equal(html.match(/class="inputPlus"/g)?.length,1);
 assert.equal(html.match(/class="inputThen"/g)?.length,1);
 assert.equal(html.match(/class="moveToken skate"/g)?.length,1);
 assert.match(html,/<span class="moveToken skate">AK<\/span>/);
 assert.equal(html.match(/class="inputChord"/g)?.length,1);
 assert.equal(commandLine('↓↘→+LK+RK+Jump'),html);
 assert.equal(commandLine('LK + RK'),commandLine('AK'));
 assert.match(inputText('RK+LK'),/>AK</);
 for(const text of ['LK › RK','LK / RK','LK+LK','LK와 RK']){
  const separated=commandLine(text);
  assert.equal(separated.match(/class="moveToken skate"/g)?.length,2);
  assert.doesNotMatch(separated,/>AK</);
 }
});

test('notation distinguishes held directions, rolls, linked moves and choices',()=>{
 const plain=cmd=>commandLine(cmd).replace(/<[^>]+>/g,'');
 assert.equal(plain('↓↘→+LK+RK+Jump › AK'),'↓↘→›AK+Jump » AK');
 assert.equal(plain('LK › RK / RK › LK'),'LK » RK / RK » LK');
 assert.equal(plain('↓+Turn+LK › ↓↘→+Jump'),'↓+Turn+LK » ↓↘→›Jump');
 assert.equal(plain('↘+AK / →+AK'),'↘+AK / →+AK');
 assert.equal(plain('→↘↓+Jump'),'→↘↓›Jump');
 assert.equal(plain('↓↘→+AK'),'↓↘→›AK');
 assert.equal(plain('↓↘→+AK+Jump'),'↓↘→›AK+Jump');
 assert.equal(inputText('↘→+Jump로 이어도 됩니다.').replace(/<[^>]+>/g,''),'↘→›Jump로 이어도 됩니다.');
});

test('bare Jump and wrong-entry attempts stay quiet without hiding recorded inputs',()=>{
 const g=new Game();
 g.input('Space',true);g.input('Space',false);
 assert.equal(g.events.at(-1).key,'Jump');
 assert.equal(g.note,'');
 assert.equal(g.air,null);
 g.act('Jump',2,'632');
 assert.equal(g.note,'');
 assert.equal(g.air,null);
});

test('one localized hold and release pattern covers every button, direction roll and alternative',()=>{
 for(const locale of Object.keys(locales)){
  setLocale(locale);
  const hold=key=>t('Hold {key}',{key}),release=key=>t('Release {key}',{key});
  for(const key of ['Arm','Turn','Pose']){
   const html=commandLine(t(key+' Hold › '+key+' Release'));
   assert.equal(html.replace(/<[^>]+>/g,''),hold(key)+' » '+release(key),locale);
   assert.equal(html.match(/ released/g)?.length,1);
   assert.ok(html.includes(' released">'+key+'</span>'));
  }
  assert.equal(t('↖+Arm Hold / ↗+Arm Hold'),hold('↖+Arm')+' / '+hold('↗+Arm'));
  assert.equal(t('↓↘→+Turn Hold'),hold('↓↘→+Turn'));
 }
});

test('history and verdict retain release timing, flip notation and useful corrective advice',ctx=>{
 setLocale('ko');
 const {get,view}=readoutsFixture(ctx);
 const events=[{key:'↓↘→+Jump',at:0},{key:'Arm',at:2},{key:'Arm Release',at:32}];
 view.history(events,7);
 const html=get('records').innerHTML;
 assert.doesNotMatch(html,/<kbd/);
 assert.equal(html.match(/class="moveToken direction"/g).length,3);
 assert.match(html,/moveToken action"[^>]*>Jump/);
 assert.match(html,/moveToken upper released"[^>]*>Arm/);
 assert.match(html,/30f/);
 const clean={label:'3F',kind:'jump',quality:'perfect',verdict:'Clean',rotations:3,close:2,open:32,score:6.89,tip:'Controlled release and landing.'};
 view.result(clean);
 const result=get('result').innerHTML;
 for(const text of ['3F','클린','2f','32f','6.89'])assert.ok(result.includes(text));
 assert.ok(!result.includes(clean.tip));
 view.result({...clean,quality:'bad',verdict:'Fall',tip:'Open 2f later.'});
 assert.match(get('result').innerHTML,/넘어짐.*팔을 2f/);
});

test('input strip keeps one recent window with intervals on resize, seek and repeated paints',ctx=>{
 const {get,view,writes}=readoutsFixture(ctx),box=get('records');
 const events=[{key:'LK',at:1},{key:'RK',at:6},{key:'Turn+LK',at:9},{key:'Jump',at:15}];
 view.history(events,3);
 assert.match(box.innerHTML,/>Turn<.*3f.*>LK<.*0f.*>Jump<.*6f/);
 assert.doesNotMatch(box.innerHTML,/>RK</);
 view.history(events,3);
 assert.deepEqual(writes,['records']);
 view.history(events,2);
 assert.doesNotMatch(box.innerHTML,/>Turn</);
 assert.match(box.innerHTML,/>LK<.*0f.*>Jump<.*6f/);
 view.history([{key:'Pose',at:4}],3);
 assert.match(box.innerHTML,/>Pose</);
 assert.doesNotMatch(box.innerHTML,/>Jump</);
 assert.equal(box.innerHTML.match(/slot blank/g).length,2);
 const g=new Game();
 for(let i=0;i<100;i++){g.advance(5);g.record('LK')}
 assert.equal(g.events.length,maxInputSlots+1);
 view.history(g.events,maxInputSlots);
 assert.equal(box.innerHTML.match(/5f/g).length,maxInputSlots);
});

test('touch history keeps the full trace in order and restores frame counts even without another input',ctx=>{
 const {get,view,writes}=readoutsFixture(ctx),box=get('records');
 const events=[{key:'Turn+LK',at:9},{key:'AK',at:12},{key:'Arm Release',at:15}];
 view.history(events,5,true);
 assert.match(box.innerHTML,/padInputs.*>Turn<.*>LK<.*>AK<.*upper released.*>Arm</);
 assert.doesNotMatch(box.innerHTML,/small|blank/);
 view.history(events,5,true);
 assert.deepEqual(writes,['records']);
 view.history(events,5,false);
 assert.match(box.innerHTML,/3f.*slot blank/);
 assert.doesNotMatch(box.innerHTML,/padInputs/);
});

test('changing language relabels an existing backflip and tired landing in the result box',ctx=>{
 const {get,view}=readoutsFixture(ctx);
 const actions=[
  {kind:'acro',label:'Backflip',quality:'good',verdict:'Valid',score:2,tip:'Backward Right Foot Outside'},
  {kind:'jump',label:'3A',quality:'warn',verdict:'Low Landing Stamina',score:5.2,
   tip:'Slow down and recover stamina with choreo before takeoff.',rotations:3.5,close:2,open:25}
 ];
 for(const action of actions)for(const lang of ['ko','en','ja']){
  setLocale(lang);view.result(action);
  const html=get('result').innerHTML;
  assert.ok(html.includes(t(action.label)));
  assert.ok(html.includes(t(action.verdict)));
  if(lang!=='ko')assert.doesNotMatch(html,/[가-힣]/);
 }
});

test('practice and badges light both skates for AK and keep independent holds',()=>{
 const held=new Set();
 for(const [role,down,expected] of [['AK',true,['LK','RK']],['LK',true,['LK','RK']],['AK',false,['LK']],['LK',false,[]]]){
  if(down)held.add(canonicalKeys[role]);else held.delete(canonicalKeys[role]);
  assert.deepEqual(['LK','RK'].filter(k=>keyActive(held,canonicalKeys[k])),expected);
 }
});

test('tab changes only scroll the strip far enough to reveal the selected button',ctx=>{
 const get=documentFixture(ctx),strip=get('strip'),button=get('tab');
 Object.assign(strip,{scrollWidth:480,clientWidth:288,scrollLeft:48,getBoundingClientRect:()=>({left:16,right:304})});
 button.parentElement=strip;
 button.getBoundingClientRect=()=>({left:280,right:352});
 markChoice(button,true);
 assert.equal(strip.scrollLeft,96);
 assert.equal(button.getAttribute('aria-pressed'),'true');
 markChoice(button,false);
 assert.equal(strip.scrollLeft,96);
 button.getBoundingClientRect=()=>({left:-8,right:64});
 markChoice(button,true);
 assert.equal(strip.scrollLeft,72);
 markChoice(button,false);
 button.getBoundingClientRect=()=>({left:40,right:112});
 markChoice(button,true);
 assert.equal(strip.scrollLeft,72);
});
