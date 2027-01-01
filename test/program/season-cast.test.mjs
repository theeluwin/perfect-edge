import test from 'node:test';
import assert from 'node:assert/strict';
import {locales} from '../../client/i18n.mjs';
import {cleanLook,defaultLook,styles} from '../../client/appearance.mjs';
import {seasonField,portrait} from '../../client/season-cast.mjs';

const languages=Object.keys(locales);
const rivalCode=lang=>seasonField(4,lang)[0].code;
test('domestic names and codes change with language while the qualifying field keeps its identities',()=>{
 const cast=lang=>seasonField(3,lang);
 const reference=cast('en');
 const members=field=>field.map(({id,look,style})=>({id,look,style}));
 for(const lang of languages){
  const final=cast(lang),qualifier=seasonField(2,lang);
  assert.deepEqual(members(final),members(reference),lang);
  assert.deepEqual(qualifier,final.filter(r=>r.id!=='b'&&r.id!=='d7'),lang);
  assert.deepEqual(seasonField(1,lang),final.slice(2,6));
  assert.equal(final.length,9);
  assert.equal(qualifier.length,7);
  assert.equal(new Set(final.map(r=>r.name)).size,9);
  for(const r of final){
   assert.equal(r.code,'');
   assert.equal(r.name,r.name.trim());
   assert.ok(r.name.length>0);
  }
  assert.match(rivalCode(lang),/^[A-Z]{3}$/);
 }
 assert.equal(new Set(languages.map(rivalCode)).size,languages.length);
 for(const r of reference){
  const names=languages.map(lang=>cast(lang).find(person=>person.id===r.id).name);
  assert.equal(new Set(names).size,languages.length);
 }
 assert.equal(rivalCode('ko'),'KOR');
 assert.deepEqual(cast('unknown'),reference);
 assert.deepEqual(cast('__proto__'),reference);
});

test('the three recurring rivals retain their style, look and home identity across events',()=>{
 assert.deepEqual(seasonField(6,'ko'),[]);
 const visitors=seasonField(4,'en').slice(2);
 for(const lang of languages){
  const world=seasonField(4,lang),home=seasonField(3,lang);
  assert.equal(world.length,11);
  assert.deepEqual(world,seasonField(5,lang));
  assert.deepEqual(world.slice(2),visitors);
  assert.equal(new Set(world.map(a=>a.id)).size,11);
  assert.equal(new Set(world.map(a=>a.name)).size,11);
  assert.ok(new Set(world.map(a=>a.code)).size>=9);
  for(const i of [0,1])assert.deepEqual(world[i],{...home[i],code:rivalCode(lang)});
  assert.deepEqual(world.filter(a=>a.style).map(a=>[a.id,a.style]),
   [['a','steady'],['b','power'],['c','allround']]);
  const field=[...home,...visitors];
  for(const {look} of field)assert.deepEqual(cleanLook(look),look);
  assert.equal(new Set(field.map(a=>portrait(a.look))).size,field.length);
 }
});

test('portraits follow the current costume and accept only palette colours',()=>{
 const looks=Object.keys(styles.hair).map(hair=>({...defaultLook,hair}));
 assert.equal(new Set(looks.map(portrait)).size,looks.length);
 for(const look of looks){
  const svg=portrait(look);
  for(const key of ['skinColor','hairColor','topColor'])assert.ok(svg.includes(look[key]));
  assert.doesNotMatch(svg,/undefined|NaN|\bid=|\bhref=/);
 }
 assert.equal(new Set(Object.keys(styles.top).map(top=>portrait({...defaultLook,top}))).size,4);
 for(const top of ['skating','sleeveless','royal']){
  const outfit=emblem=>portrait({...defaultLook,hair:'short',top,emblem});
  const badges=Object.keys(styles.emblem).map(outfit);
  assert.equal(new Set(badges).size,badges.length);
 }
 assert.equal(portrait({hair:'constructor',skinColor:'"><script>',topColor:'url(x)'}),portrait(defaultLook));
});
