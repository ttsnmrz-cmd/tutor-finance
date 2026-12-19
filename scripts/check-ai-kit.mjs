import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import {parseExchange,blockWarnings} from '../classroom-app/src/exchange/model.ts';
import {builderType} from '../classroom-app/src/builder/choiceData.ts';
import {validate} from '../docs/ai-kit/validate.mjs';
const src=readFileSync('classroom-app/src/builder/MaterialBuilder.tsx','utf8');
const menu=new Map(Array.from(src.split('const types=')[1].split('satisfies')[0].matchAll(/type:'([^']+)',label:'([^']+)'/g),m=>[m[1],m[2]]));
assert.equal(menu.size,17);
menu.set('free_columns','Sort into Columns (free)');
menu.set('free_order','Ordering (free)');
for(const path of process.argv.slice(2)){
 const data=parseExchange(readFileSync(path,'utf8'));
 validate(data);
 const rows=data.kind==='lesson'?data.plan.blocks:data.blocks;
 const seen=new Set();
 for(const b of rows){
  const key=b.freeOrdering?'free_order':builderType(b);
  assert.ok(menu.has(key),key);
  assert.deepEqual(blockWarnings(b).filter(x=>!x.startsWith('Missing media: ')),[]);
  seen.add(key);
  if(path.endsWith('/set.json'))console.log('| '+menu.get(key)+' | '+b.type+' | '+(b.choiceMode||'—')+' | '+(b.freeOrdering?'freeOrdering = true':b.id)+' |');
 }
 if(path.endsWith('/set.json'))assert.deepEqual(seen,new Set(menu.keys()));
 if(path.endsWith('/single.json'))assert.equal(rows.length,1);
 if(path.endsWith('/lesson.json'))assert.equal(data.kind,'lesson');
 for(const scope of ['homework','reserve'])if(path.endsWith('/'+scope+'.json'))assert.ok(rows.every(b=>b.scope===scope));
}
