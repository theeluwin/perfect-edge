import test from 'node:test';
import assert from 'node:assert/strict';
import {drawPlush,species} from '../../client/plush.mjs';

function paint(id,flatten=0){
 const drawing=[],colours=[];
 let depth=0;
 const ctx=new Proxy({},{
  get:(_,fn)=>(...args)=>{
   if(fn==='save')depth++;
   if(fn==='restore')depth--;
   assert.ok(depth>=0&&args.every(Number.isFinite),id+' '+fn);
   drawing.push([fn,...args]);
  },
  set:(_,prop,value)=>{
   if(prop==='fillStyle'||prop==='strokeStyle'){
    assert.match(value,/^#(?:[a-f\d]{3}|[a-f\d]{6}|[a-f\d]{8})$/i);
    colours.push(value);
   }
   return true;
  }
 });
 drawPlush(ctx,12,24,1,.1,id,flatten);
 assert.equal(depth,0);
 assert.ok(colours.length>0,id);
 return {shape:JSON.stringify(drawing),palette:colours.join(' ')};
}

test('the 25 plush animals have unique drawings and four distinct costumes each',()=>{
 assert.equal(new Set(species).size,25);
 const faces=new Set();
 for(const name of species){
  const toys=[0,1,2,3].map(n=>paint(name+'-'+n));
  faces.add(toys[0].shape);
  assert.equal(new Set(toys.map(t=>t.palette)).size,4,name);
  assert.equal(new Set(toys.map(t=>t.shape)).size,4,name);
  assert.equal(paint(name+'-0',1).palette,toys[0].palette);
 }
 assert.equal(faces.size,25);
});
