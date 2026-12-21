import {test} from 'node:test';
import assert from 'node:assert/strict';
import {matchingOrder,exerciseShuffle} from '../src/builder/exerciseShuffle.ts';

test('stable permutations, no solved matching rows, including shuffled text prompts',()=>{
 for(let n=2;n<=30;n++)for(let i=0;i<100;i++){
  const ids=Array.from({length:n},(_,j)=>j*2);
  const seed=String(i),left=exerciseShuffle(ids,seed);
  if(n>2)assert.notDeepEqual(left,ids);
  for(const prompts of [ids,left]){
   const right=matchingOrder(prompts,seed,String);
   assert.deepEqual(right,matchingOrder(prompts,seed,String));
   assert.deepEqual([...right].sort((a,b)=>a-b),ids);
   assert.ok(right.every((v,k)=>v!==prompts[k]));
  }
 }
});
test('equivalent answers avoid all avoidable overlaps',()=>{
 for(const [labels,count] of Object.entries({aaabbb:0,aabcc:0,aaaabb:2,aaaa:4})){
  const right=matchingOrder(Array.from(labels,(_,i)=>i),'test',i=>labels[i]);
  assert.equal(right.filter((v,i)=>labels[v]===labels[i]).length,count);
 }
});
test('binary choices keep both orders',()=>{
 assert.equal(new Set(Array.from({length:50},(_,i)=>exerciseShuffle([0,1],String(i)).join())).size,2);
});
