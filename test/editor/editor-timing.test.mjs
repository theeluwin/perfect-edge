import test from 'node:test';
import {isolateLocale} from '../support/locale.mjs';
import assert from 'node:assert/strict';
import {evaluatePCS} from '../../client/pcs.mjs';
import {installGlobal} from '../support/browser.mjs';
import {entry,groups} from '../../client/plan.mjs';
import {telemetry} from '../../client/element-fields.mjs';
import {setLocale,locales,t as translate} from '../../client/i18n.mjs';
import {showcases} from '../../client/showcase.mjs';
import {musicLimit} from '../../client/catalog.mjs';
import {editorFixture as fixture} from '../support/editor.mjs';

test.beforeEach(isolateLocale);

test('the editor shows the combined score and preserves technical row points',t=>{
 setLocale('ko');
 const {node,previews}=fixture(t,{items:showcases.SP12,format:'SP',music:'SP12'});
 node('playPlan').onclick();
 const run=previews.at(-1)[0],result=evaluatePCS(run);
 assert.ok(result.pcs>0);
 assert.equal(Math.round(run.rows.reduce((sum,r)=>sum+r.score,0)*100),Math.round(result.tes*100));
 assert.ok(node('totals').innerHTML.includes(result.total.toFixed(2)+'\u00a0점'));
});

test('the EX score slot names the gala alongside free composition in every locale',t=>{
 const {studio,node}=fixture(t,{items:[entry('gap',3)],format:'EX',music:'SP12'});
 for(const locale of Object.keys(locales)){
  setLocale(locale);studio.refresh();
  const html=node('totals').innerHTML;
  assert.ok(html.startsWith('<div><b>'+translate('Gala')+'</b><span class="showInfo">'+translate('Free Layout')+'</span>'),locale);
 }
});

test('the compact summary can hide both resources while keeping the time, bonus slot and status in every locale',t=>{
 const {studio,node,previews}=fixture(t,{items:showcases.SP12,format:'SP',music:'SP12'});
 node('playPlan').onclick();
 const bonus=previews.at(-1)[0].bonus;
 assert.ok(bonus>0);
 for(const locale of Object.keys(locales)){
  setLocale(locale);studio.refresh();
  const html=node('totals').innerHTML;
  const [group,values]=html.match(/<span class="resources">(.+?)<\/span>/);
  assert.ok(values.includes(translate('Speed'))&&values.includes(translate('Stamina')),locale);
  const compact=html.replace(group,'');
  assert.match(compact,/^<div><b>[^<]+<\/b><small class="bonus".*<\/small><\/div><div><span class="clock">2:40\.0 \/ 2:40\.0<\/span>/,locale);
  const short=translate('2nd-Half Bonus');
  assert.equal(short,locales[locale].messages['2nd-Half Bonus'],locale);
  assert.ok(compact.includes('<span>'+translate('Second-Half Bonus')+'</span><span>'+short+'</span> +'+bonus.toFixed(2)),locale);
  assert.ok(compact.includes(translate('Feasible')),locale);
 }
 studio.load([entry('gap',3)],'SP','');
 assert.match(node('totals').innerHTML,/class="bonus" aria-hidden="true".*class="remaining"/);
});

test('jump details show the resulting speed and score adjustments without a second speed penalty line',t=>{
 setLocale('ko');
 const {node,previews}=fixture(t,{items:[entry('A',2)]});
 node('playPlan').onclick();
 const jump={...previews[0][0].rows[0],bonus:.50,repeatLoss:.20};
 const detail=telemetry(jump);
 assert.match(detail,/class="stances".*class="metric".*속도.*→.*class="metric".*체력/);
 assert.doesNotMatch(detail,/클린|높이|체공|착지|도약/);
 assert.match(detail,/반복 감점 −0\.20.*후반 가산점 \+0\.50/);
 assert.equal(telemetry({...jump,fatigueLoss:2}),detail);
 const display=telemetry({...jump,before:9,speed:45.76,energy:100,stamina:98});
 assert.match(display,/<span>9\.0<\/span><i>→<\/i><span>45\.7<\/span>/);
 assert.match(display,/<span>100\.0<\/span><i>→<\/i><span>98\.0<\/span>/);
});

test('presentation changes reuse the analysis until the clock or a technique changes',t=>{
 setLocale('ko');
 const {studio,node,snap,chooseMusic,previews}=fixture(t,{
  items:[entry('gap',4),entry('A',2)],format:'FS',music:'FS01'
 });
 const preview=()=>{node('playPlan').onclick();return previews.at(-1)[0]};
 const initial=preview(),state=snap();
 assert.ok(node('totals').innerHTML.includes(evaluatePCS(initial).total.toFixed(2)+'\u00a0점'));
 initial.play().advance(100);
 studio.open();
 setLocale('ja');studio.refresh();
 assert.equal(snap(),state);
 assert.equal(preview(),initial);
 assert.equal(initial.play().now,0);
 assert.ok(node('totals').innerHTML.includes(evaluatePCS(initial).total.toFixed(2)+'\u00a0点'));
 chooseMusic('FS02');
 assert.equal(preview(),initial);
 assert.equal(snap().music,'FS02');
 assert.equal(node('undo').disabled,false);
 chooseMusic('FS11');
 const shorter=preview();
 assert.notEqual(shorter,initial);
 assert.equal(shorter.limit,5454);
 node('editor').onclick({target:{dataset:{nudge:'1'},closest:()=>null}});
 const longer=preview();
 assert.equal(longer.limit,shorter.limit);
 assert.equal(longer.rows[1].start,shorter.rows[1].start+6);
 node('undo').onclick();
 assert.equal(preview().rows[1].start,shorter.rows[1].start);
 setLocale('ko');
});

test('choosing a row moves only the graph highlight and repeated clicks leave the draft alone',t=>{
 installGlobal(t,'innerHeight',750);
 const {node,snap,Fake,event}=fixture(t,{items:[entry('gap',4),entry('gap',6)]});
 const list=node('lineItems'),rect=new Fake(),graph=node('graph');
 graph.querySelector=()=>rect;
 Object.defineProperty(graph,'innerHTML',{set:()=>assert.fail('selection rebuilt the graph')});
 const second=new Fake({row:1});
 list.onclick(event(second));
 const state=snap();
 assert.equal(state.index,1);
 assert.equal(rect.x,248);
 assert.equal(rect.width,372);
 list.onclick(event(second));
 assert.equal(snap(),state);
 const field={id:'elementValue',value:'6.01',dataset:{}};
 node('editor').oninput({target:field});
 assert.equal(snap(),state);
 assert.equal(node('undo').disabled,true);
});

test('the graph selects by elapsed time, keyboard selection and the next warning keep undo clean',t=>{
 installGlobal(t,'innerHeight',750);
 const items=[entry('gap',3),entry('A',2),entry('F',2,true),entry('Lz',2,true)];
 const {node,snap,previews}=fixture(t,{items});
 const graph=node('graph');
 graph.getBoundingClientRect=()=>({left:10,width:300});
 graph.onclick({clientX:11});
 assert.equal(snap().index,0);
 graph.onkeydown({key:'ArrowRight',preventDefault(){}});
 assert.equal(snap().index,1);
 assert.doesNotMatch(node('editor').innerHTML,/data-op="timing"/);
 node('editor').onclick({target:{dataset:{op:'cue'},closest:()=>null}});
 assert.equal(previews[0][3],180);
 assert.match(node('totals').innerHTML,/button class="warn"/);
 const warn=()=>node('totals').onclick({target:{closest:()=>true}});
 warn();assert.equal(snap().index,2);
 warn();assert.equal(snap().index,3);
 warn();assert.equal(snap().index,2);
 assert.equal(node('undo').disabled,true);
});

test('detail editing begins under the element title, with one play action fixed at the bottom',t=>{
 const {node,studio}=fixture(t,{items:[entry('push')]});
 for(const language of ['ko','en','ja']){
  setLocale(language);studio.refresh();
  for(const [group,keys] of Object.entries(groups)){
   for(const k of [...keys,...(group==='Choreo'?['gap']:[])]){
    studio.load([entry(k)],'SP','','local:upload');
    const markup=node('editor').innerHTML;
    const tools=markup.match(/class="editTools">(.+?)<\/div>/)[1];
    const editor=group==='Spins'||['steps','choreo'].includes(k);
    assert.equal((tools.match(/<button/g)||[]).length,1,k);
    assert.match(tools,/data-op="cue"[^>]*><svg[^>]*><use href="#play".*?<span>[^<]+<\/span><\/button>$/,k);
    assert.doesNotMatch(tools,/data-edit-steps/);
    assert.equal(markup.includes('data-edit-steps'),editor,k);
    if(editor)assert.match(markup,/id="editTitle".*class="fields"><button [^>]*data-edit-steps=/);
    assert.doesNotMatch(markup,/data-op="timing"|adjustCue|resetSpin|class="inputChord"|class="moveToken"/,k);
   }
  }
 }
 setLocale('ko');
});

test('editing a technical hold preserves the next entrance with one undo on either soundtrack type',t=>{
 const {node,snap,studio,previews}=fixture(t,{items:[entry('push')]});
 for(const music of ['SP01','local:upload']){
  for(const [k,seconds] of [['camel',4],['steps',6],['choreo',7]]){
   const items=[entry(k,seconds),entry('gap',4),entry('push',3)];
   studio.load(items,'SP','',music);
   node('playPlan').onclick();
   const [original]=previews.at(-1);
   node('editor').onchange({target:{id:'elementValue',dataset:{},value:String(seconds+1)}});
   node('playPlan').onclick();
   const [after,,id]=previews.at(-1);
   assert.equal(id,music);
   assert.equal(after.rows[2].start,original.rows[2].start,k);
   assert.deepEqual(snap().items.map(e=>e.n),[seconds+1,3,3]);
   node('undo').onclick();
   assert.deepEqual(snap().items,items);
  }
 }
});

test('closing hold and duration have independent steppers and preserve intent across partial input',t=>{
 const item={...entry('gap',3),ending:'beat',freeze:1.5};
 const {node,snap,Fake,event}=fixture(t,{items:[item]});
 const panel=node('editor'),stop=node('freezeTime');
 stop.id='freezeTime';
 assert.match(panel.innerHTML,/id="freezeTime"[^>]*min="0.3" max="2.1" step="0.1"/);
 assert.doesNotMatch(panel.innerHTML,/select data-edit="freeze"/);
 const minus=new Fake({nudge:'-1'});
 minus.closest=selector=>selector==='button'?minus:null;
 minus.setAttribute('aria-controls','freezeTime');
 panel.onclick(event(minus));
 assert.deepEqual(snap().items,[{...item,freeze:1.4}]);
 const hold=value=>{stop.value=value;panel.onchange({target:stop});return stop.value};
 assert.equal(hold('0'),'0.3');
 assert.equal(hold('1.37'),'1.4');
 assert.equal(hold(''),'1.4');
 assert.equal(hold('9'),'2.1');
 node('undo').onclick();
 assert.equal(snap().items[0].freeze,1.4);
 const target={id:'elementValue',dataset:{},value:'1'};
 panel.oninput({target});
 assert.equal(snap().items[0].ending,undefined);
 target.value='1.8';panel.oninput({target});panel.onchange({target});
 assert.deepEqual(snap().items,[{...item,n:1.8,freeze:.9}]);
 node('undo').onclick();
 assert.deepEqual(snap().items,[{...item,freeze:1.4}]);
});

test('a closing gap fits the selected track and is undoable',t=>{
 setLocale('ko');
 const items=[...Array.from({length:7},()=>entry('connect',12)),entry('gap',1)];
 const {node,snap,previews}=fixture(t,{items,index:7,format:'FS',music:'FS11'});
 assert.match(node('editor').innerHTML,/data-op="fit">종료 시간에 맞추기<\/button>/);
 node('editor').onclick({target:{dataset:{op:'fit'},closest:()=>null}});
 node('playPlan').onclick();
 assert.equal(previews[0][0].end,musicLimit('FS11'));
 assert.equal(snap().items[7].n,6.9);
 assert.doesNotMatch(node('editor').innerHTML,/data-op="fit"/);
 node('undo').onclick();
 assert.equal(snap().items[7].n,1);
});

test('fitting a long closing pose also bounds the saved stop time to its new duration',t=>{
 const items=[...Array.from({length:7},()=>entry('connect',12)),entry('gap',5),
  {...entry('gap',9),ending:'beat',freeze:4}];
 const {node,snap}=fixture(t,{items,index:8,format:'FS',music:'FS11'});
 node('editor').onclick({target:{dataset:{op:'fit'},closest:()=>null}});
 const last=snap().items.at(-1);
 assert.equal(last.n,1.9);
 assert.equal(last.freeze,1);
 node('undo').onclick();
 assert.deepEqual(snap().items.at(-1),items.at(-1));
});

test('jump and choreography radios keep the selected input focused through redraws and undo',t=>{
 const {node,snap,studio}=fixture(t,{items:[entry('T',3)]});
 const panel=node('editor');
 const original=panel.querySelector.bind(panel);
 let focus;
 panel.querySelector=key=>key.endsWith(':checked')?{focus:opts=>{assert.equal(opts.preventScroll,true);focus=key}}:original(key);
 function assertGroup(name,value,count){
  const radios=panel.innerHTML.match(new RegExp('<input type="radio" name="edit-'+name+'"[^>]*>','g'))||[];
  assert.equal(radios.length,count);
  const picked=radios.filter(tag=>tag.includes(' checked'));
  assert.equal(picked.length,1);
  assert.ok(picked[0].includes('value="'+value+'"'));
  assert.ok(!panel.innerHTML.includes('<select data-edit="'+name+'"'));
 }
 function choose(key,value,count){
  focus=null;
  panel.onchange({target:{dataset:{edit:key},type:'radio',value:String(value),checked:true}});
  assert.equal(focus,'[data-edit="'+key+'"]:checked');
  assertGroup(key,value,count);
  assert.equal(snap().items[0][key],value);
 }
 assertGroup('n',3,4);
 assertGroup('variant','normal',4);
 choose('n',2,4);choose('variant','tanoR',4);
 node('undo').onclick();assertGroup('variant','normal',4);assertGroup('n',2,4);
 node('redo').onclick();assertGroup('variant','tanoR',4);
 studio.load([entry('gap',5)],'SP','');
 assertGroup('lead','auto',3);
 choose('lead','R',3);choose('lead','L',3);
 node('undo').onclick();assertGroup('lead','R',3);
 studio.load([entry('Eu')],'SP','');
 assert.doesNotMatch(panel.innerHTML,/type="radio"/);
});

test('normal and aborted jumps keep only stance and resource changes in the detail summary',t=>{
 setLocale('ko');
 const {node,studio,previews}=fixture(t,{items:[entry('A',1)]});
 node('playPlan').onclick();
 const row=previews[0][0].rows[0];
 const visible=telemetry(row);
 assert.equal((visible.match(/class="metric"/g)||[]).length,2);
 assert.match(visible,/전진 왼발 아웃.*후진 오른발 아웃/);
 assert.doesNotMatch(visible,/1A|착지|클린|회전|도약|체공|형성|허용|높이/);
 const aborted={...row,actual:'Axel',rotations:undefined,verdict:'Takeoff Aborted',issue:'Low Speed'};
 assert.equal(telemetry(aborted),visible);
 studio.load([entry('gap',1)],'SP','');
 assert.doesNotMatch(node('editor').innerHTML,/type="radio" name="edit-n"/);
});

test('clearing or deleting the last element keeps the detail panel and its accessible name',t=>{
 setLocale('ko');
 const {node,Fake,event}=fixture(t,{items:[entry('push',2)]});
 const panel=node('editor');
 const empty=()=>{
  assert.equal(panel.hidden,false);
  assert.match(panel.innerHTML,/id="editTitle">세부 조정/);
  assert.doesNotMatch(panel.innerHTML,/<button|slider|type="number"/);
  node('undo').onclick();
  assert.match(panel.innerHTML,/id="holdScale"/);
 };
 node('empty').onclick();empty();
 node('lineItems').onclick(event(new Fake({action:'delete',row:'0'})));empty();
});

test('arm choices follow handedness and connection routes remain four separate keyboard choices',t=>{
 const {node,studio,snap}=fixture(t,{items:[entry('gap',2)]});
 const panel=node('editor');
 const values=k=>[...panel.innerHTML.matchAll(new RegExp('name="edit-'+k+'"[^>]*value="([^"]+)"','g'))].map(m=>m[1]);
 assert.deepEqual(values('lead'),['L','auto','R']);
 assert.doesNotMatch(panel.innerHTML,/data-op="fit"/);
 studio.load([entry('connect')],'SP','');
 assert.deepEqual(values('path'),['regular','arc','turns','quick']);
 panel.onchange({target:{dataset:{edit:'path'},type:'radio',value:'turns',checked:true}});
 assert.equal(snap().items[0].path,'turns');
 assert.match(panel.innerHTML,/value="turns" checked/);
});

test('duration sliders update the readout during a drag and commit exactly one program edit',t=>{
 const {node,snap,studio}=fixture(t,{items:[entry('rest',5)]});
 const panel=node('editor'),field=node('elementValue'),range=node('holdScale');
 Object.assign(range,{id:'holdScale'});
 Object.assign(field,{id:'elementValue'});
 for(const k of ['rest','glide','push',...groups.Spins,...groups.Choreo.filter(k=>k!=='backflip')]){
  const item=entry(k);
  studio.load([item],'SP','');
  const html=panel.innerHTML;
  assert.match(html,/<input type="range"/,k);
  assert.ok(html.includes('step="'+(k==='push'?1:0.1)+'"'),k);
  const initial=snap();
  for(const v of [2.3,2.4,6]){
   range.value=String(v);
   panel.oninput({target:range});
  }
  assert.equal(field.value,k==='push'?'6':'6.0');
  assert.equal(snap(),initial);
  panel.onchange({target:range});
  assert.deepEqual(snap().items,[entry(k,6)]);
  if(initial.items[0].n===snap().items[0].n)continue;
  node('undo').onclick();
  assert.deepEqual(snap().items,[item]);
 }
 studio.load([entry('push',4)],'SP','');
 panel.onclick({target:{dataset:{nudge:'1'},closest:()=>null}});
 assert.equal(snap().items[0].n,5);
});

test('the long step sequence has a decimal field, an explicit automatic mode and a manual minimum',t=>{
 const {node,snap}=fixture(t,{items:[entry('steps',7)]});
 const panel=node('editor'),target={id:'elementValue',value:'5.2'};
 assert.doesNotMatch(panel.innerHTML,/holdScale|<select/);
 assert.match(panel.innerHTML,/min="4" max="30" step="0.1"/);
 panel.onchange({target});
 assert.equal(snap().items[0].n,5.2);
 target.value='0';panel.onchange({target});
 assert.equal(snap().items[0].n,4);
 const auto=checked=>panel.onchange({target:{type:'checkbox',dataset:{edit:'autoDuration'},checked}});
 auto(true);
 assert.equal(snap().items[0].n,0);
 assert.match(panel.innerHTML,/data-edit="autoDuration" checked/);
 auto(false);
 assert.ok(snap().items[0].n>=4);
});
