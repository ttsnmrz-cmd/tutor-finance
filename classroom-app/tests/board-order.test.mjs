import {test} from 'node:test';
import assert from 'node:assert/strict';
import {boardOrder} from '../src/builder/boardOrder.ts';
const p=(id,x,y)=>({id,x,y});
test('read rows top down, tolerating uneven top edges',()=>{
 assert.deepEqual(boardOrder([p('b',.8,.01),p('c',0,.3),p('a',.1,.07)],4),['a','b','c']);
});
test('row tolerance does not chain, overlaps resolve deterministically',()=>{
 assert.deepEqual(boardOrder([p('c',0,.16),p('b',.3,.08),p('a',.2,0)],4),['a','b','c']);
 assert.deepEqual(boardOrder([p('b',0,0),p('a',0,0)],1),['a','b']);
});
