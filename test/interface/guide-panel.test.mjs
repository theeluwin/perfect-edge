import test from 'node:test';
import {isolateLocale} from '../support/locale.mjs';
import assert from 'node:assert/strict';
import {controlLegend} from '../../client/control-legend.mjs';
import {guide} from '../../client/guide.mjs';
import {guideRows,createGuidePanel} from '../../client/guide-panel.mjs';
import {locales,setLocale,t} from '../../client/i18n.mjs';
import {documentFixture,StubElement} from '../support/browser.mjs';

test.beforeEach(isolateLocale);

test('the same guide entry is searchable by both names for a simultaneous foot command',()=>{
 const i=guide.findIndex(x=>x.cmd.includes('AK'));
 assert.ok(i>=0);
 for(const locale of ['ko','ja','en']){
  setLocale(locale);
  const row=guideRows(true)[i];
  assert.match(row.search,/ak/);
  assert.match(row.search,/lk\+rk/);
  assert.match(row.markup,/>AK</);
  assert.ok(row.markup.includes(t(guide[i].name)));
  assert.ok(row.markup.includes('data-drill="'+i+'"'));
  assert.doesNotMatch(guideRows(false)[i].markup,/data-drill/);
 }
});

test('English guide hints keep ordinary verbs separate from button cues',()=>{
 setLocale('en');
 const rows=guideRows(false);
 const markup=name=>rows[guide.findIndex(row=>row.name===name)].markup;
 assert.match(markup('Loop'),/<p>Jump from /);
 assert.match(markup('Outside Spread Eagle'),/<p>Turn both feet /);
 assert.match(markup('Loop'),/class="moveToken action"[^>]*>Jump<\/span>/);
});

test('search and categories retain the original drill indices and DOM nodes until locale or mode changes',ctx=>{
 setLocale('ko');
 const get=documentFixture(ctx);
 let practice=true,selected,builds=0;
 const tabs=get('cats'),entries=get('entries'),search=get('find');
 Object.defineProperty(entries,'innerHTML',{set(markup){
  builds++;
  this.replaceChildren(...Array.from(markup.matchAll(/<article>/g),()=>new StubElement()),new StubElement());
 }});
 const show=createGuidePanel({tabs,entries,search,practice:()=>practice,select:i=>selected=i});
 show();
 const i=guide.findIndex(row=>row.cmd.includes('AK'));
 const item=entries.children[i];
 search.value='LK + RK';search.oninput();assert.equal(item.hidden,false);
 const spin=entries.children[guide.findIndex(row=>row.cmd==='↓↘→+AK')];
 for(const query of ['↓↘→ › AK','↓↘→+AK','↓↘→ › LK + RK']){
  search.value=query;search.oninput();assert.equal(spin.hidden,false,query);
 }
 search.value='nonexistent000';search.oninput();assert.equal(item.hidden,true);
 assert.equal(entries.lastElementChild.hidden,false);
 search.value='';search.oninput();
 const target=el=>({target:{closest:()=>el}});
 tabs.onclick(target(tabs.children[1]));
 assert.equal(tabs.children[1]['aria-pressed'],'true');
 assert.equal(entries.children[i],item);
 assert.equal(builds,1);
 entries.onclick(target({dataset:{drill:String(i)}}));
 assert.equal(selected,i);
 search.value='쓰리턴';search.oninput();
 setLocale('ja');show();assert.equal(builds,2);
 assert.equal(search.value,'');
 assert.ok(entries.children.slice(0,-1).every(item=>!item.hidden));
 practice=false;show();assert.equal(builds,3);
});

test('palette group names locate their concrete commands in all languages',()=>{
 const examples=[
  ['One-Foot Turns','Bracket'],['Change-Foot Turns','Mohawk · C Step'],['Linking Steps','Toe Step'],
  ['Camel Spin','Yuna Spin'],['Layback Spin','Biellmann'],['Combination Spin','Flying Sit · Side Camel · Attitude']
 ];
 for(const language of ['ko','en','ja']){
  setLocale(language);
  const rows=guideRows(true);
  for(const [label,name] of examples){
   const i=guide.findIndex(item=>item.name===name);
   assert.ok(rows[i].search.includes(t(label).replace(/\s+/g,'').toLowerCase()),label+' '+language);
   assert.ok(rows[i].markup.includes('data-drill="'+i+'"'));
  }
 }
});

test('edge, rotation code and international names find the same drill in localized guides',()=>{
 for(const locale of ['ko','en','ja','fr','zh-Hant']){
  setLocale(locale);
  const rows=guideRows(true);
  for(const [query,title] of [
   ['lbi','Salchow'],['lbi','Flip'],['lbo','Lutz'],['4lz','Lutz'],['1eu','Euler'],
   ['fssp','Flying Sit'],['fcsp','Flying Camel'],['ccosp','Camel · Sit · Upright'],
   ['salchow','Salchow'],['chasse','Chassé'],['threeturn','Three-Turn']
  ]){
   const i=guide.findIndex(row=>row.name===title);
   assert.ok(rows[i].search.includes(query),locale+' '+title+' '+query);
  }
  assert.ok(!rows[guide.findIndex(row=>row.code==='Eu')].search.includes('2eu'));
 }
});

test('takeoff markers use the skating edge palette, leave exit-only steps unmarked and keep translated stance search',()=>{
 setLocale('ko');
 const rows=guideRows(false);
 const item=name=>rows[guide.findIndex(row=>row.name===name)];
 assert.match(item('Flip').markup,/data-edge="in">LBI</);
 assert.match(item('Lutz').markup,/data-edge="out">LBO</);
 assert.match(item('Axel').markup,/data-edge="out">LFO</);
 assert.match(item('Left Inside Edge').markup,/data-edge="in">왼발 인</);
 assert.doesNotMatch(item('Left-Foot Curve').markup,/bladeTag/);
 assert.ok(item('Lutz').search.includes('후진왼발아웃'));
 for(const locale of ['ko','en','ja','fr','zh-Hant','ru']){
  setLocale(locale);
  for(const arm of ['Tano','Rippon'])assert.doesNotMatch(t(arm),/[（(]/);
 }
});

test('the localized takeoff row shows only a marker and an edge code, with its full stance as tooltip',()=>{
 for(const locale of Object.keys(locales)){
  setLocale(locale);
  const rows=guideRows(false);
  const jumps=rows.filter((_,i)=>guide[i].code);
  assert.equal(jumps.length,7);
  for(const {markup} of jumps)assert.match(markup,/<small title="[^"]+"><span class="bladeTag" data-edge="(in|out)">[LR][FB][IO]<\/span><\/small>/,locale);
 }
});

test('the command list refreshes physical key hints after saving a layout without losing its search',ctx=>{
 setLocale('zh-Hans');
 const get=documentFixture(ctx),tabs=get('cats'),entries=get('entries'),search=get('find');
 let layout=controlLegend(),markup;
 Object.defineProperty(entries,'innerHTML',{set(html){
  markup=html;
  this.replaceChildren(...guide.map(()=>new StubElement()),new StubElement());
 }});
 const render=createGuidePanel({tabs,entries,search,practice:()=>true,controls:()=>layout});
 render();
 search.value='1Lo';search.oninput();
 assert.ok(markup.includes('title="→ › ↓ + → › ↓ › Space"'));
 layout=controlLegend({Down:'KeyS',Right:'KeyD',Jump:'KeyJ'});
 render();
 assert.equal(search.value,'1Lo');
 assert.ok(markup.includes('title="D › S + D › S › J"'));
 assert.ok(!markup.includes('title="→ › ↓ + → › ↓ › Space"'));
 assert.equal(entries.children[guide.findIndex(row=>row.code==='Lo')].hidden,false);
});
