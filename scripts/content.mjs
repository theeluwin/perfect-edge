import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {resolve} from 'node:path';

const project=fileURLToPath(new URL('../',import.meta.url));

// Fixtures compile isolated content trees using the project's locked environment.
export function compileContent(root=project){
 const result=spawnSync('uv',['run','--locked','python','-X','utf8',resolve(root,'scripts/content.py')],
  {cwd:project,encoding:'utf8'});
 if(result.error)throw result.error;
 if(result.status!==0)throw Error(result.stderr||'Unable to compile content');
 return result.stdout.trim();
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url))console.log(compileContent());
