import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
export function validate(data){
 const rows=data.kind==='lesson'?data.plan.blocks:data.blocks;
 assert.ok(rows.length);
 for(const b of rows){
  assert.ok(!b.freeOrdering||b.type==='ranking'&&!b.choiceMode);
  if(b.scope==='reserve')assert.ok(b.hiddenFromStudent&&b.reserveForLesson);
  if(b.type==='gaps')assert.equal((b.content.match(/_{2,}/g)||[]).length,b.items.length);
  if(b.choiceMode==='game'){
   const {size,pairs,mode}=b.game;
   assert.ok(pairs.length>=size*size&&pairs.every(([w,p])=>w.trim()&&(mode==='words'||p.trim())));
   assert.equal(new Set(pairs.map(([w])=>w.normalize('NFKC').trim().toLowerCase())).size,pairs.length);
  }
  if(b.choiceMode==='sentence')for(const i of b.items){
   const parts=i.sentenceTiles.map(t=>t.parts.join(' '));
   assert.deepEqual(i.options,parts);
   assert.equal(i.prompt,parts.join(' '));assert.equal(i.expected,i.prompt);
  }
 }
 if(data.kind==='lesson'){
  const p=data.plan;
  assert.equal(p.duration,p.stages.reduce((s,x)=>s+x.minutes,0));
  for(const s of p.stages){
   const blocks=rows.filter(b=>b.stage===s.id);
   assert.ok(blocks.every(b=>(b.scope==='homework')===s.homework));
   assert.equal(s.minutes,blocks.reduce((n,b)=>n+(b.scope==='lesson'?b.minutes:0),0));
  }
 }
}
if(import.meta.main)for(const path of process.argv.slice(2))validate(JSON.parse(readFileSync(path,'utf8')));
