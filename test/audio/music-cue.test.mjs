import test from 'node:test';
import assert from 'node:assert/strict';
import {createMusicCue} from '../../client/music-cue.mjs';
import {timing} from '../../client/generated/session.mjs';

function pendingTrack(){
 let resolve,reject;
 const load=new Promise((yes,no)=>{resolve=yes;reject=no});
 return {load,resolve,reject};
}
function cue(){
 const display=[],tracks=[];
 const player=createMusicCue({
  load(){const track=pendingTrack();tracks.push(track);return track.load},
  display:(text,error)=>display.push(error?'unavailable':text),
  resetClock(){},failed:()=>display.push('failed')
 });
 return {player,display,tracks};
}

test('the most recent request wins when two decodes of the same song finish out of order',async()=>{
 const {player,tracks,display}=cue();
 const stale=player.start('SP01'),fresh=player.start('SP01',{count:true});
 tracks[1].resolve('new');await fresh;
 tracks[0].resolve('old');await stale;
 assert.equal(player.buffer,'new');
 player.advance(timing.readyMs);
 assert.equal(display.at(-1),String(timing.countFrom));
 assert.ok(player.pending);
 player.seek();
 assert.equal(player.pending,false);
 assert.equal(display.at(-1),'');
});

test('a rehearsal decodes without a countdown and never reports a late error over a trial',async()=>{
 const {player,tracks,display}=cue();
 const demo=player.start('wizard',{background:true});
 assert.equal(player.pending,false);player.advance(4000);
 const trial=player.start('wizard',{count:true});
 tracks[0].reject();await demo;
 assert.deepEqual(display.filter(Boolean),['Ready']);
 player.advance(timing.readyMs);player.seek();
 assert.ok(player.pending);
 tracks[1].resolve('music');await trial;
 assert.equal(player.buffer,'music');assert.equal(player.pending,false);
});

test('leaving a failed request cancels its notice before it can restart the countdown',async ctx=>{
 ctx.mock.timers.enable({apis:['setTimeout']});
 const {player,display,tracks}=cue();
 const request=player.start('missing',{count:true});
 tracks[0].reject();await request;
 assert.equal(display.at(-1),'unavailable');
 player.cancel();ctx.mock.timers.tick(timing.audioErrorMs+10);
 assert.equal(player.buffer,null);assert.equal(player.pending,false);
 assert.equal(display.at(-1),'');
});
