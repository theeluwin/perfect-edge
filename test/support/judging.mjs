import assert from 'node:assert/strict';
import {targets,tricks} from '../../client/physics.mjs';

// Tech marks are recorded to two decimal places per element.
export const cents=value=>Math.round(value*100+1e-8);
export function checkLedger(run,game,label){
 assert.equal(game.score,run.score,label);
 assert.equal(game.secondHalf.total,run.bonus,label);
 for(const rows of [game.log,run.rows]){
  assert.equal(rows.reduce((s,row)=>s+cents(row.score),0),cents(run.score),label);
  assert.equal(rows.reduce((s,row)=>s+cents(row.bonus??0),0),cents(run.bonus),label);
 }
}
export const jumpCodes=tricks.map(t=>t.code).filter(k=>k!=='Eu');
export const variants=['normal','tanoL','tanoR','rippon'];
export const cue=(jump,turns)=>targets(jump).find(t=>t.turns===turns);
