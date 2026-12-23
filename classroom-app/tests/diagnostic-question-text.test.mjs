import test from 'node:test';
import assert from 'node:assert/strict';
import {editQuestion} from '../src/diagnostics/questionText.ts';

test('question wording and option labels change without changing the saved snapshot or scoring',()=>{
  const question={id:'q',number:'9',prompt:'Before',kind:'choice',topicIds:['topic'],
    options:[{id:'b',label:'B'},{id:'a',label:'A'}],key:{accepted:['b','a'],provenance:'official'}};
  const source={id:'ex',units:[question,{...structuredClone(question),id:'next'}]};
  const snapshot=structuredClone(source);
  const updated=editQuestion(editQuestion(source,'q','Później'),'q','Żółć','b');
  assert.deepEqual(source,snapshot);
  snapshot.units[0].prompt='Później';
  snapshot.units[0].options[0].label='Żółć';
  assert.deepEqual(updated,snapshot);
});
