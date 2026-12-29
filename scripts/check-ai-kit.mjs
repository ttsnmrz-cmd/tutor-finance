import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import {parseExchange,blockWarnings,portableExchange} from '../classroom-app/src/exchange/model.ts';
import {builderType} from '../classroom-app/src/builder/choiceData.ts';
const src=readFileSync('classroom-app/src/builder/MaterialBuilder.tsx','utf8');
const menu=new Map(Array.from(src.split('const types=')[1].split('satisfies')[0].matchAll(/type:'([^']+)',label:'([^']+)'/g),m=>[m[1],m[2]]));
assert.equal(menu.get('spot'),'Spot the difference');
assert.equal(menu.get('free_board'),'Free Board');
assert.equal(menu.size,20);
menu.set('free_columns','Free Sorting');
menu.set('free_order','Free Ordering');
for(const path of process.argv.slice(2)){
 const data=parseExchange(readFileSync(path,'utf8'));
 const rows=data.kind==='lesson'?data.plan.blocks:data.blocks;
 const seen=new Set();
 for(const b of rows){
  const key=b.freeOrdering?'free_order':builderType(b);
  assert.ok(menu.has(key),key);
  if(key==='spot'){
   const copy=parseExchange(JSON.stringify(portableExchange({kind:'exercises',blocks:[b]}))).blocks[0];
   assert.equal(builderType(copy),'spot');
   assert.deepEqual(copy.labelDistractors,Array.from({length:100},(_,i)=>String(i+1)));
   assert.deepEqual(copy.mediaRequests,b.mediaRequests);
   assert.equal(copy.content,b.content);
  }
  const pending=b.labelPendingAnswers?.length&&b.mediaRequests?.some(r=>r.target==="label");
  assert.deepEqual(blockWarnings(b).filter(x=>!x.startsWith("Missing media: ")&& !(pending&&(x==="Image zones are missing"||x.startsWith("Answers without zones: ")))),[]);
  seen.add(key);
  if(path.endsWith('/exercise-types.example.json'))console.log('| '+menu.get(key)+' | '+b.type+' | '+(b.choiceMode||'—')+' | '+(b.freeOrdering?'freeOrdering = true':b.id)+' |');
 }
 if(path.endsWith('/exercise-types.example.json'))assert.deepEqual(seen,new Set(menu.keys()));
 if(path.endsWith('/lesson.example.json'))assert.equal(data.kind,'lesson');
 if(path.endsWith('/exercise-types.example.json'))assert.ok(rows.every(b=>b.scope==='lesson'));
 if(path.endsWith('/exercises.example.json'))assert.ok(rows.every(b=>b.scope==='reserve'));
 if(path.endsWith('/homework.example.json'))assert.ok(rows.every(b=>b.scope==='homework'));
}
