import test from 'node:test';
import {isolateLocale} from '../support/locale.mjs';
import assert from 'node:assert/strict';
import {installGlobal} from '../support/browser.mjs';
import {planner,rowLabel,elementIcon} from '../../client/builder.mjs';
import {entry,groups,motions} from '../../client/plan.mjs';
import {setLocale,locales,t as translate} from '../../client/i18n.mjs';
import {elementCode} from '../../client/generated/elements.mjs';
import {editor as defaults} from '../../client/generated/interface.mjs';
import {contentFixture} from '../support/content.mjs';
import {editorFixture as fixture} from '../support/editor.mjs';

test.beforeEach(isolateLocale);

test('labels avoid repeating the icon category and the planner always reports analysis',t=>{
 setLocale('ko');
 const gap={...entry('gap',1.4),phrase:'attitude'},arc={...entry('connect',5.2),path:'arc'};
 assert.equal(rowLabel({item:gap},true),'애티튜드');
 assert.equal(rowLabel({item:arc},true),'긴 곡선');
 assert.equal(rowLabel({item:entry('spiral')},true),'스파이럴');
 assert.equal(rowLabel({item:entry('F',3)},true),'3F · 트리플 플립');
 const {node,snap,previews}=fixture(t,{items:[{...entry('T',2),open:-5,close:4},gap,arc,{k:'spiral',n:30}],relaxed:true});
 assert.equal(snap().relaxed,undefined);
 assert.equal(snap().items[0].open,undefined);assert.equal(snap().items[0].close,undefined);
 assert.equal(snap().items[3].n,7);
 assert.ok(node('graph').innerHTML.includes('<svg'));
 assert.ok(node('editor').innerHTML.includes('telemetry'));
 assert.doesNotMatch(node('editor').innerHTML,/offsets|data-delta|오차 초기화/);
 node('playPlan').onclick();
 assert.ok(!previews[0][0].relaxed);
});

test('element codes always show a localized name and the palette keeps its long titles available',t=>{
 const {studio,node}=fixture(t,{items:[entry('push',6),entry('backflip'),entry('comb')]});
 for(const locale of ['en','ja','ko']){
  setLocale(locale);studio.refresh();
  studio.load([entry('push',6),entry('backflip'),entry('comb')],'SP','');
  const palette=node('library').innerHTML;
  const buttonFor=k=>palette.split('data-add="'+k+'"')[1].split('</button>')[0];
  for(const [k,code] of Object.entries(elementCode)){
   const alias=translate(motions[k]);
   if(!groups['Spins'].includes(k))assert.ok(buttonFor(k).includes(alias),locale+' '+code);
   const name=k==='steps'||k==='choreo'?locales[locale].palette[k]:alias;
   assert.equal(rowLabel({item:entry(k)},true),code+' · '+name);
   if(locale!=='ko')assert.doesNotMatch(alias,/[가-힣]/);
  }
  const list=node('lineItems').innerHTML;
  assert.ok(list.includes(translate('Backflip')));
  assert.doesNotMatch(list,/class="outcome"/);
  if(locale!=='ko')assert.doesNotMatch(list,/[가-힣]/);
  assert.deepEqual(Object.keys(locales[locale].palette).sort(),Object.keys(locales.en.palette).sort());
  for(const [k,short] of Object.entries(locales[locale].palette)){
   assert.ok(motions[k]&&short);
   const full=translate(motions[k]);
   if(groups['Spins'].includes(k)){
    studio.load([entry(k)],'SP','');
    const fields=node('editor').innerHTML;
    assert.ok(fields.includes(full),locale+' '+k);
    assert.ok(fields.includes('value="'+k+'" selected>'+(elementCode[k]?elementCode[k]+' · ':'')+short+'</option>'));
    assert.ok(short.length<full.length);
    continue;
   }
   const button=buttonFor(k);
   assert.ok(button.includes('>'+short));
   if(short!==full){
    assert.ok(button.includes('title="'+full));
    assert.ok(short.length<full.length);
   }
  }
 }
});

test('every recipe remains reachable in exactly one palette base, never as a base-switch menu',t=>{
 const {node,studio,snap}=fixture(t,{items:[entry('camel')]});
 const families=Object.values(defaults.patterns).flatMap(choices=>Object.entries(choices));
 const owner=new Map(families.flatMap(([label,keys])=>keys.map(k=>[k,label])));
 for(const locale of ['en','ja','ko']){
  setLocale(locale);studio.refresh();
  const palette=node('library').innerHTML;
  const buttons=Array.from(palette.matchAll(/data-add="([^"]+)"/g),m=>m[1]);
  assert.deepEqual(buttons.filter(k=>groups.Jumps.includes(k)),groups.Jumps);
  assert.equal(groups.Jumps.length,7);
  assert.deepEqual(buttons.filter(k=>groups.Spins.includes(k)),['upright','sit','camel','lay','comb']);
  assert.deepEqual(buttons.filter(k=>groups.Steps.includes(k)),['steps','twizzle','three','mohawk','chasse']);
  assert.deepEqual(buttons.filter(k=>groups.Choreo.includes(k)),['choreo','spiral','bauer','eagle','hydro','lunge','backflip']);
  const reachable=buttons.flatMap(key=>owner.has(key)?families.find(([,keys])=>keys[0]===key)[1]:[key]);
  assert.deepEqual(reachable.sort(),[...Object.values(groups).flat(),'gap','gap:glide'].sort());
  const paletteButton=k=>palette.split('data-add="'+k+'"')[1].split('</button>')[0];
  for(const key of buttons){
   const editable=groups.Spins.includes(key)||['steps','choreo'].includes(key);
   assert.equal(paletteButton(key).includes('href="#edit"'),editable,key);
   assert.equal(paletteButton(key).includes('data-sequence='),editable,key);
  }
  for(const [label,keys] of families){
   assert.ok(paletteButton(keys[0]).includes('>'+translate(label)));
   for(const k of keys){
    const item=entry(k);
    studio.load([item],'SP','');
    const fields=node('editor').innerHTML;
    assert.doesNotMatch(fields,/data-edit="spinGroup"|기본 동작/);
    const spin=groups.Spins.includes(k);
    const variants=spin?fields.split('data-edit="pattern">')[1].split('</select>')[0]:
     fields.split('data-group="pattern">')[1].split('</div>')[0];
    assert.equal(fields.includes('class="radioList"'),!spin);
    assert.deepEqual(Array.from(variants.matchAll(/value="([^"]+)"/g),m=>m[1]),keys);
    assert.ok(variants.includes('value="'+k+'" '+(spin?'selected':'checked')+'>'));
    assert.ok(node('lineItems').innerHTML.includes(translate(motions[k])));
    if(locale!=='ko')assert.doesNotMatch(fields.split('<div class="fields">')[1].split('<div class="telemetry">')[0],/[가-힣]/);
    assert.deepEqual(snap().items,[item]);
   }
  }
 }
});

test('only sibling recipes can replace a pattern, with duration clamped and undoable',t=>{
 const items=[entry('push',5),entry('flying',7),entry('gap',2)];
 const {node,snap,previews,studio}=fixture(t,{index:1,items});
 const choose=(edit,value)=>node('editor').onchange({target:{dataset:{edit},value}});
 const change=value=>choose('pattern',value);
 change('flySit');change('steps');choose('spinGroup','lay');
 assert.equal(node('undo').disabled,true);
 change('changeCamel');
 assert.deepEqual(snap().items,[items[0],entry('changeCamel',7),items[2]]);
 choose('n','12');change('donut');
 assert.deepEqual(snap().items[1],entry('donut',8));
 node('undo').onclick();
 assert.deepEqual(snap().items[1],entry('changeCamel',12));
 for(const [before,after] of [
  [entry('comb',2),entry('layoverCombo',6)],
  [entry('spiral',7),entry('catch',6)],
  [entry('Y',4),entry('charlotte',4)],
  [entry('three'),entry('rocker')],
  [entry('mohawk'),entry('choctaw')],
  [entry('toeStep'),entry('crossRoll')]
 ]){
  studio.load([before],'SP','');
  change(after.k);
  assert.deepEqual(snap().items,[after]);
  change('upright');
  assert.deepEqual(snap().items,[after]);
  node('playPlan').onclick();
  assert.deepEqual(previews.at(-1)[0].items,[after]);
  node('undo').onclick();
  assert.deepEqual(snap().items,[before]);
 }
});

test('element codes are unambiguous when searching the guide or reading a program',t=>{
 const f=contentFixture(t);
 f.rejects('elements',[
  [groups=>groups.Spins.sit.code=groups.Steps.steps.code.toLowerCase(),/duplicate code/],
  [groups=>groups.Spins.sit.code='A',/duplicate code/]
 ]);
});

test('authoring rejects empty groups, duplicate recipes, foreign elements and sequence swaps',t=>{
 contentFixture(t).rejects('interface',[
  [ui=>ui.editor.patterns.Spins['Sit Spin']=[],/patterns/],
  [ui=>ui.editor.patterns.Spins['Sit Spin'].push('camel'),/invalid pattern camel/],
  [ui=>ui.editor.patterns.Steps['One-Foot Turns'].push('sit'),/invalid pattern sit/],
  [ui=>ui.editor.patterns.Choreo.Spiral.push('choreo'),/invalid pattern choreo/]
 ]);
});

test('an automatic passage reads as free while detailed settings keep their automatic value',t=>{
 setLocale('ko');
 const {node,snap}=fixture(t,{items:[entry('gap',2)]});
 assert.equal(rowLabel({item:snap().items[0]},true),'자유');
 assert.match(node('editor').innerHTML,/value="auto" selected>자동</);
 assert.doesNotMatch(node('editor').innerHTML,/data-op="copy"|복제/);
 assert.ok(!Object.hasOwn(snap().items[0],'phrase'));
});

test('a jump chain joins both sides of the middle icon without connecting to a non-jump',t=>{
 setLocale('ko');
 const items=[entry('push',6),entry('F',3),entry('Eu',1,true),entry('S',3,true),entry('gap',1),entry('A',2,true)];
 const {node}=fixture(t,{items});
 const icons=items.map((item,i)=>elementIcon(item,items[i-1],items[i+1]));
 assert.match(icons[1],/data-next/);
 assert.match(icons[2],/data-prev data-next/);
 assert.match(icons[3],/data-prev/);
 assert.doesNotMatch(icons[4]+icons[5],/data-prev|data-next/);
 assert.equal((node('lineItems').innerHTML.match(/data-prev/g)||[]).length,2);
 assert.equal((node('lineItems').innerHTML.match(/data-next/g)||[]).length,2);
 for(const i of [1,2,3,5])assert.doesNotMatch(rowLabel({item:items[i]},true),/^\+/);
});

test('rows keep variant and issue information without restating successful calls',t=>{
 setLocale('ko');
 const items=[entry('push',6),{...entry('T',3),variant:'rippon'},entry('Lz',3,true)];
 const {node}=fixture(t,{items});
 const list=node('lineItems').innerHTML;
 assert.match(list,/리폰/);assert.match(list,/class="warn">연결 불가/);
 assert.doesNotMatch(list,/클린|class="(?:outcome|metrics)"/);
});

test('each family has one consistent icon and a sequence-first expanded palette',t=>{
 setLocale('ko');
 const {node}=fixture(t,{items:[entry('Lz',3),entry('gap',2),entry('backflip')]});
 const html=node('library').innerHTML;
 assert.doesNotMatch(html,/turnCount|linkNew|<details|<select/);
 const sections=html.split('<h3>').slice(1);
 assert.equal(sections.length,5);
 const icons=new Set();
 for(const [i,[family,keys]] of Object.entries(groups).entries()){
  const first=elementIcon(entry(keys[0])).match(/data-family="[^"]+"/)[0];
  icons.add(first);
  assert.ok(sections[i].split('</h3>')[0].includes(first));
  for(const key of keys)assert.ok(elementIcon(entry(key)).includes(first),family+' '+key);
 }
 assert.equal(icons.size,5);
 assert.equal(elementIcon(entry('gap')),elementIcon(entry('choreo')));
 assert.equal(elementIcon(null),'');
 const order=sections.map(part=>Array.from(part.matchAll(/data-add="([^"]+)"/g),m=>m[1]));
 assert.equal(order[0][0],'connect');
 assert.equal(order[3][0],'steps');
 assert.deepEqual(order[4].slice(0,2),['choreo','gap']);
 assert.equal(order.flat().length,new Set(order.flat()).size);
 const rows=node('lineItems').innerHTML.split('role="listitem"').slice(1);
 assert.ok(rows[0].includes(elementIcon(entry('Lz',3))));
 assert.ok(rows[0].includes('3Lz · 트리플 러츠'));
 for(const [index,row] of rows.entries()){
  assert.ok(row.includes('aria-describedby="rowPoints'+index+'"'));
  assert.ok(row.includes('id="rowPoints'+index+'"'));
  assert.equal(row.match(/data-action="delete"/g).length,1);
  assert.doesNotMatch(row,/data-action="edit"/);
 }
 assert.deepEqual(node('lineItems').innerHTML.match(/data-family="[^"]+"/g),['data-family="jump"','data-family="choreo"','data-family="choreo"']);
});

test('English uses short sequence names in the editor and full names in help',()=>{
 setLocale('en');
 assert.equal(rowLabel({item:entry('glide')},true),'One Foot');
 assert.equal(locales.en.palette.rest,'Two Feet');
 assert.equal(rowLabel({item:entry('steps')},true),'StSq · Step Seq');
 assert.equal(rowLabel({item:entry('choreo')},true),'ChSq · Choreo Seq');
 assert.equal(translate('Step Sequence'),'Step Sequence');
 assert.match(translate('Enter on one foot.'),/on one foot/);
});

test('narrow editor keeps one keyboard-selectable tab per family and restores the expanded desktop palette',t=>{
 let resize;
 const viewport={matches:true,addEventListener(type,fn){if(type==='change')resize=fn}};
 installGlobal(t,'matchMedia',()=>viewport);
 const {node,studio,Fake}=fixture(t,{items:[entry('push')]});
 const library=node('library'),count=Object.keys(groups).length;
 assert.equal(library.innerHTML.match(/role="tab"/g).length,count);
 assert.equal(library.innerHTML.match(/role="tabpanel"/g).length,count);
 assert.equal(library.innerHTML.match(/aria-selected="true"/g).length,1);
 let focused;
 const buttons=library.children=Array.from({length:count},(_,i)=>{
  const tab=new Fake();
  tab.setAttribute('aria-controls','palette-'+i);
  tab.focus=()=>focused=i;
  return tab;
 });
 studio.refresh();
 buttons[0].onkeydown({key:'ArrowLeft',preventDefault(){},stopPropagation(){}});
 assert.equal(focused,count-1);
 assert.deepEqual(buttons.filter(b=>b.tabIndex===0),[buttons.at(-1)]);
 buttons[1].onclick();
 assert.deepEqual(buttons.filter(b=>b['aria-selected']),[buttons[1]]);
 viewport.matches=false;resize();
 assert.doesNotMatch(library.innerHTML,/role="tab/);
 viewport.matches=true;resize();
 assert.match(library.innerHTML,/id="family-tab-1"[^>]+aria-selected="true"/);
});
