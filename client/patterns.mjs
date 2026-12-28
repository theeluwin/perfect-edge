// Palette groups select a concrete recipe. The simulator and exchange
// format only see that recipe's ID, irrespective of the current language.
import {editor} from './generated/interface.mjs';

const patterns=new Map();
for(const choices of Object.values(editor.patterns)){
 for(const [label,keys] of Object.entries(choices)){
  const group={label,keys,base:keys[0]};
  for(const key of keys)patterns.set(key,group);
 }
}
export const patternOf=key=>patterns.get(key);
export const bases=keys=>[...new Set(Array.from(keys,k=>patterns.get(k)?.base??k))];
