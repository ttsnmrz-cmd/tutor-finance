import {test} from 'node:test';
import assert from 'node:assert/strict';
import {spreadColumnGroups} from '../src/builder/columnShuffle.ts';
const group=w=>w.group;
const make=counts=>counts.flatMap((n,g)=>Array.from({length:n},(_,i)=>({id:g+':'+i,group:String(g),label:'duplicate label'})));
function maxRun(items){let max=0,run=0,last;for(const w of items){run=w.group===last?run+1:1;last=w.group;max=Math.max(max,run);}return max;}
function shuffle(items,seed){const out=[...items];for(let i=out.length-1;i>0;i--){seed=(Math.imul(seed,1664525)+1013904223)>>>0;const j=seed%(i+1);[out[i],out[j]]=[out[j],out[i]];}return out;}
test('hotel terms: repair clustered categories while preserving all stable IDs',()=>{
 const input=make([4,4,4,4]),before=structuredClone(input),out=spreadColumnGroups(input,group);
 assert.ok(maxRun(input)>2);assert.ok(maxRun(out)<=2);
 assert.deepEqual(out.map(w=>w.id).sort(),input.map(w=>w.id).sort());assert.deepEqual(input,before);
});
test('determinism, feasible run limit and skewed distributions across seeds',()=>{
 for(const counts of [[0],[1],[6],[7,1],[9,2,1],[5,4,3],[4,4,4,4],[12,3,2,1],[1,1,1,1],[2,1],[20,10]]){
  const n=counts.reduce((a,b)=>a+b,0),m=Math.max(...counts),limit=Math.max(2,Math.ceil(m/(n-m+1)));
  for(let seed=0;seed<100;seed++){const input=shuffle(make(counts),seed),out=spreadColumnGroups(input,group);
   assert.ok(maxRun(out)<=limit,JSON.stringify({counts,seed,limit,out}));
   assert.deepEqual(out,spreadColumnGroups(input,group));
   assert.deepEqual(out.map(w=>w.id).sort(),input.map(w=>w.id).sort());
   if(maxRun(input)<=limit)assert.deepEqual(out,input);
  }
 }
});
test('balanced groups retain variation instead of fixed round robin',()=>{
 const orders=new Set(Array.from({length:50},(_,seed)=>spreadColumnGroups(shuffle(make([4,4,4,4]),seed),group).map(w=>w.group).join('')));
 assert.ok(orders.size>10);
});
