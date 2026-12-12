import {test} from 'node:test';
import assert from 'node:assert/strict';
import {writeWithCheckFeedback as write,unitWasChecked as marked,beginCheckFeedback,retainCheckFeedback} from '../src/builder/checkFeedback.ts';
const checked=(state,id,field='answers')=>marked(state,'b',field,id);
test('check, edit, revert, recheck, and reset',()=>{
 let s={'b:answers':{a:1,b:2}};
 assert.equal(checked(s,'a'),false);
 s=write(s,'b:checked',true);assert.equal(checked(s,'a'),true);assert.equal(checked(s,'b'),true);
 s=write(s,'b:answers',{a:3,b:2});assert.equal(checked(s,'a'),false);assert.equal(checked(s,'b'),true);assert.equal(s['b:checked'],false);
 s=write(s,'b:answers',{a:1,b:2});assert.equal(checked(s,'a'),false,'reverting does not restore grade');
 s=write(s,'b:checked',true);assert.equal(checked(s,'a'),true);assert.equal(checked(s,'b'),true);
 assert.equal(checked({},'a'),false,'reset removes all prefix data');
});
test('displaced matching pair, image label and multiple-choice row invalidate as units',()=>{
 for(const field of ['answers','placements','imageGapPlaced']){
  const s=beginCheckFeedback({['b:'+field]:{a:1,b:2,c:3}},'b');
  const next=write(s,'b:'+field,{a:2,c:3});
  assert.equal(checked(next,'a',field),false);assert.equal(checked(next,'b',field),false);assert.equal(checked(next,'c',field),true);
 }
 const s=write({'b:answers':{a:[1,2],b:[0]}},'b:checked',true);
 const next=write(s,'b:answers',{a:[1],b:[0]});
 assert.equal(checked(next,'a'),false);assert.equal(checked(next,'b'),true);
});
test('initial empty answer, no-op, legacy flags and unrelated blocks',()=>{
 let s=write({'b:answers':{a:'yes'},'other:checked':true},'b:checked',true);
 s=write(s,'b:answers',{a:'yes',c:'new'});assert.equal(checked(s,'a'),true);assert.equal(checked(s,'c'),false);
 assert.equal(s['other:checked'],true);
 s=write(s,'b:selected','a');assert.equal(checked(s,'a'),true);
 const legacy={'b:answers':{a:1,b:2},'b:checked':true};
 const next=retainCheckFeedback(legacy,{'b:answers':{a:1,b:3}},'b','answers');
 assert.equal(checked(next,'a'),true);assert.equal(checked(next,'b'),false);
 assert.equal(checked(legacy,'b'),true);
});
test('whole ordering sequence is a single unit',()=>{
 const s=write({'b:order':[2,1,0]},'b:checked',true);
 const next=write(s,'b:order',[1,2,0]);
 assert.equal(checked(next,'$sequence','order'),false);
 assert.equal(next['b:checked'],false);
});

test('coalesced shared text edit returning to original value remains neutral',()=>{
 const s=write({'b:answers':{a:'tea',b:'coffee'}},'b:checked',true);
 const next=retainCheckFeedback(s,{'b:answers':{a:'tea',b:'coffee'}},'b','answers','a');
 assert.equal(checked(next,'a'),false);assert.equal(checked(next,'b'),true);
});
