import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createOrderingStart,orderingNeedsMultipleMoves,moveOrderingItem,parseOrderingDrag} from '../src/builder/orderingState.ts';
const solved=[0,1,2,3,4,5];
test('reject near-solved initial ordering and preserve a sufficiently shuffled permutation',()=>{
 const near=[0,2,3,4,5,1],mixed=[4,1,5,0,3,2];
 assert.equal(orderingNeedsMultipleMoves(near),false);
 assert.equal(orderingNeedsMultipleMoves(solved),false);
 assert.equal(orderingNeedsMultipleMoves(mixed),true);
 assert.deepEqual(createOrderingStart(solved,i=>i===0?near:mixed),mixed);
 assert.deepEqual(createOrderingStart(solved,()=>near),[5,4,3,2,1,0]);
 assert.deepEqual(createOrderingStart([0,1],()=>[0,1]),[1,0]);
});
test('one drag moves only the chosen item and preserves relative order of every other item',()=>{
 const original=[4,1,5,0,3,2];
 const next=moveOrderingItem(original,3,0);
 assert.deepEqual(next,[0,4,1,5,3,2]);
 assert.deepEqual(next.filter(v=>v!==0),original.filter(v=>v!==0));
 assert.deepEqual(original,[4,1,5,0,3,2]);
 assert.equal(moveOrderingItem(original,0,0),null);
 assert.equal(moveOrderingItem(original,0,1.5),null);
 assert.equal(parseOrderingDrag(''),null);
 assert.equal(parseOrderingDrag('not an ordering drag'),null);
 assert.equal(parseOrderingDrag('0'),0);
});
test('initial permutations requiring multiple moves cannot be solved by any single insertion',()=>{
 const start=createOrderingStart(solved,()=>[1,0,3,2,5,4]);
 for(let from=0;from<start.length;from++)for(let to=0;to<start.length;to++)for(const after of [false,true]){
  const next=moveOrderingItem(start,from,to,after);
  if(next)assert.notDeepEqual(next,solved);
 }
});

test('reject rotated source runs but retain a genuinely mixed permutation',()=>{
 const rotated=[2,3,4,5,0,1],mixed=[4,1,5,0,3,2];
 assert.equal(orderingNeedsMultipleMoves(rotated),true);
 assert.deepEqual(createOrderingStart(solved,i=>i===0?rotated:mixed),mixed);
});
