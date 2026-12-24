import test from 'node:test';
import assert from 'node:assert/strict';
import {isBinaryChoice} from '../src/diagnostics/binaryChoice.ts';

test('compact buttons require one known pair and exactly one correct choice',()=>{
  const question=(labels,choiceCount,kind='choice')=>({kind,choiceCount,options:labels.map((label,i)=>({label,id:String(i)}))});
  for(const labels of [['TAK','NIE'],['True','False'],['Да','Нет'],[' нет ','ДА']]){
    assert.ok(isBinaryChoice(question(labels,1)));
    assert.ok(isBinaryChoice(question([...labels].reverse(),1)));
    for(const n of [undefined,0,2]) assert.ok(!isBinaryChoice(question(labels,n)));
    assert.ok(!isBinaryChoice(question(labels,1,'inline-choice')));
  }
  for(const labels of [['Yes','No'],['TAK','False'],['tak','tak'],['TAK','NIE','?'],['TAK!','NIE']]){
    assert.ok(!isBinaryChoice(question(labels,1)));
  }
});
