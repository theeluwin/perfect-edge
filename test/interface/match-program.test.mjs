import test from 'node:test';
import assert from 'node:assert/strict';
import {documentFixture} from '../support/browser.mjs';
import {isolateLocale} from '../support/locale.mjs';
import {setLocale} from '../../client/i18n.mjs';
import {entry} from '../../client/plan.mjs';
import {chapters} from '../../client/season.mjs';
import {tracks} from '../../client/catalog.mjs';
import {matchPrograms} from '../../client/match-program.mjs';

const [first,second,final]=chapters;
const program=(music,name=music)=>({format:music.slice(0,2),music,name,items:[entry('T',2)]});

function setup(t){
 isolateLocale(t);setLocale('ko');
 const $=documentFixture(t),select=$('matchProgram');
 $('guidedMode').checked=true;
 $('matchView').open=true;
 // A rebuilt single-select selects the first remaining option by default.
 select.replaceChildren=(...nodes)=>{select.children=nodes;select.value=nodes[0]?.children[0]?.value??''};
 const state={draft:program(first.music,'편집 중'),local:true,format:'SP',records:[
  {...program(first.music),id:1},{...program(second.music),id:2},{...program(final.music),id:3},
  {...program(first.music),id:4,music:'local:mine'},
  {...program(first.music),id:5,music:''},{...program(first.music),id:6,items:[]},
  {...program(first.music),id:7,format:'FS'},{...program(first.music),id:8,items:[{k:'unknown'}]}
 ]};
 const picker=matchPrograms({$,records:()=>state.records,
  available:id=>id==='local:mine'&&state.local,
  change(chapter,data){state.chapter=chapter;state.data=data}
 });
 picker.refresh();
 const show=chapter=>picker.show(state.format,chapter);
 const values=()=>select.children.flatMap(group=>group.children.map(o=>o.value));
 const choose=id=>{assert.ok(values().includes(id));select.value=id;select.onchange()};
 const free=on=>{
  $('guidedMode').checked=!on;$('freeMode').checked=on;$('freeMode').onchange();
 };
 return {$,picker,state,select,show,values,choose,free};
}

test('only saved entries and samples are offered, with matching music and format, playable local audio and nonempty routines',t=>{
 const {picker,show,choose,values,state}=setup(t);
 show();
 assert.equal(state.data.id,1);
 assert.deepEqual(values().filter(v=>!v.startsWith('SP')),['saved:1','saved:2','saved:4']);
 choose('saved:4');
 assert.equal(picker.selection(null,'SP').music,'local:mine');
 state.local=false;
 assert.equal(picker.selection(null,'SP'),null);
 show();
 assert.equal(values().includes('saved:4'),false);
 assert.equal(state.data.id,1);
 state.draft={...state.draft,music:''};
 show();
 assert.equal(values().includes('draft'),false);
 assert.equal(state.data.id,1);
 picker.show('FS');
 assert.deepEqual(values().filter(v=>!v.startsWith('FS')),['saved:3']);
 assert.equal(state.data.music,final.music);
 assert.equal(picker.selection(null,'SP'),null);
 state.records=[];
 picker.refresh();picker.show('FS');
 assert.ok(values().length&&values().every(v=>v.startsWith('FS')));
});

test('examples follow music display order while saved programs keep their order and song IDs',t=>{
 const {picker,choose,state,values}=setup(t);
 state.records=[{...program('FS11'),id:10},{...program('FS12'),id:11}];
 picker.refresh();picker.show('FS');
 assert.deepEqual(values(),['saved:10','saved:11',...tracks.filter(x=>x.program==='FS').map(x=>x.id)]);
 assert.deepEqual(values().slice(-2),['FS12','FS11']);
 for(const id of ['FS11','FS12']){
  choose(id);
  assert.equal(picker.selection(null,'FS').music,id);
 }
});

test('each chapter remembers an exact-song choice and retry cannot borrow another selection',t=>{
 const {$,show,choose,select,values,picker,state}=setup(t);
 show();choose('saved:2');
 show(first);
 assert.deepEqual(values(),['saved:1',first.music]);
 choose('saved:1');
 show(second);
 assert.deepEqual(values(),['saved:2',second.music]);
 choose(second.music);
 show(final);
 assert.deepEqual(values(),['saved:3',final.music]);
 assert.equal(picker.selection(final,'SP').format,'FS');
 show(second);assert.equal(select.value,second.music);
 show(first);assert.equal(select.value,'saved:1');
 $('matchView').open=false;
 assert.equal(picker.selection({...first},'SP'),state.data);
 assert.equal(picker.selection(second,'SP'),null);
 assert.equal(picker.selection({...first,music:second.music},'SP'),null);
 assert.equal(picker.selection(null,'SP'),null);
 $('matchView').open=true;
 show();assert.equal(select.value,'saved:2');
});

test('free skating disables the score in both tabs and preserves the guided choice',t=>{
 const {$,show,choose,picker,state,free}=setup(t);
 show(first);choose('saved:1');
 free(true);
 assert.equal($('matchProgram').style.visibility,'hidden');
 assert.ok($('matchProgram').disabled);
 assert.equal(state.data,null);
 assert.equal(picker.selection(first,'SP'),null);
 show();
 assert.equal(picker.selection(null,'SP'),null);
 show(first);free(false);
 assert.equal($('matchProgram').style.visibility,'visible');
 assert.ok(!$('matchProgram').disabled);
 assert.equal(picker.selection(first,'SP').id,1);
});

test('user programs precede examples and a removed selection cannot launch',t=>{
 const {picker,state,show,select,choose,values}=setup(t);
 show();
 assert.deepEqual(select.children.map(section=>section.label),['프로그램','예제']);
 assert.equal(select.children[0].children[0].textContent,state.records[0].name);
 choose('saved:2');
 state.records=[];picker.refresh();show();
 assert.ok(!state.data.id);
 assert.deepEqual(select.children.map(section=>section.label),['예제']);
 assert.ok(!values().includes('draft'));
});

test('an explicit save preselects the edited program and keeps separate chapter preferences',t=>{
 const {picker,show,choose,select,state}=setup(t);
 show(first);choose(first.music);
 show();choose(first.music);
 picker.prefer(state.records[1]);picker.refresh();show();
 assert.equal(select.value,'saved:2');
 show(first);
 assert.equal(select.value,first.music);
});
