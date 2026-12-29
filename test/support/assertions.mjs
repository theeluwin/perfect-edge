import assert from 'node:assert/strict';

// Fractional times, transforms and audio readings have different tolerances.
// Scoring assertions use exact hundredths instead (see judging.mjs).
export function near(actual,expected,epsilon=1e-6,label=''){
 const delta=Math.abs(actual-expected);
 if(!(delta<epsilon)){
  const prefix=label?label+' | ':'';
  assert.fail(prefix+'expected '+expected+', got '+actual+' (absolute error '+delta+', required < '+epsilon+')');
 }
}
