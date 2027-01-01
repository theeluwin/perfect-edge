import test from 'node:test';
import assert from 'node:assert/strict';
import {documentFixture,installGlobal,memoryStorage,StubElement} from '../support/browser.mjs';
import {lobby} from '../../client/lobby.mjs';

function setup(t){
 class Element extends StubElement{
  events={};
  addEventListener(name,handler){this.events[name]=handler}
 }
 const get=documentFixture(t,Element);
 document.querySelector=get;
 installGlobal(t,'window',Object.assign(new Element(),{sessionStorage:memoryStorage()}));
 let song;
 const actions=[];
 installGlobal(t,'Audio',class extends Element{
  currentTime=0;paused=true;
  constructor(){super();song=this}
  async play(){this.paused=false;actions.push(['play',this.currentTime])}
  pause(){this.paused=true;actions.push(['pause',this.currentTime]);this.events.pause()}
 });
 const sound={unlock:()=>null,level:.8};
 const {menuMusic}=lobby(sound);
 return {menuMusic,song,actions,sound};
}

test('the title track continues through the menu and test shelf, and resumes after auditions',t=>{
 const {menuMusic,song,actions}=setup(t),track=song.src;
 menuMusic('');
 menuMusic('home');
 song.currentTime=12.3;
 for(const scene of ['home','badge','badge','home','home'])menuMusic(scene);
 assert.deepEqual(actions,[['play',0]]);
 menuMusic('match');menuMusic('badge');
 menuMusic('home',true);menuMusic('plan');menuMusic('home',true);menuMusic('home');
 assert.deepEqual(actions.slice(1),Array(2).fill([['pause',12.3],['play',12.3]]).flat());
 assert.equal(song.src,track);
 menuMusic('practice');assert.equal(song.paused,true);
});

test('visibility and mute respect audition and performance ownership without rewinding the title track',t=>{
 const {menuMusic,sound,song}=setup(t);
 menuMusic('badge');song.currentTime=34;
 document.hidden=true;document.events.visibilitychange();
 assert.ok(song.paused);
 menuMusic('practice');
 document.hidden=false;document.events.visibilitychange();
 assert.ok(song.paused);
 sound.muted=true;menuMusic('home');
 assert.ok(song.paused&&song.muted);
 sound.muted=false;menuMusic('home',true);
 assert.ok(song.paused&&!song.muted);
 menuMusic('home');
 assert.equal(song.paused,false);assert.equal(song.currentTime,34);
});
