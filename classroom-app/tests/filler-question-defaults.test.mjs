import {test} from 'node:test';
import assert from 'node:assert/strict';
import {defaultFillerQuestions,resolveFillerBank} from '../src/builder/fillerQuestionDefaults.ts';
test('every selectable category, level and question game has a usable built-in bank',()=>{
 for(const category of ['General English','Kids','Business English'])for(const level of ['All','A1','A2','B1','B2','C1'])for(const game of ['would','question','dice']){
  const rows=defaultFillerQuestions(category,level,game);
  assert.ok(rows.length>=3,category+' '+level+' '+game);
  assert.equal(new Set(rows).size,rows.length);
  if(game==='would')assert.ok(rows.every(q=>q.split('|').length===2&&q.split('|').every(p=>p.trim())));
 }
});
test('saved nonempty custom bank wins, absent or empty banks fall back without writing to storage',()=>{
 const custom=['my own option | another option'];
 assert.deepEqual(resolveFillerBank(custom,'General English','A1','would'),{list:custom,builtIn:false});
 for(const value of [null,undefined,[],['invalid pair']])assert.equal(resolveFillerBank(value,'General English','A1','would').builtIn,true);
 assert.ok(defaultFillerQuestions('General English','A1','would').includes('eat pizza | eat pasta'));
});
