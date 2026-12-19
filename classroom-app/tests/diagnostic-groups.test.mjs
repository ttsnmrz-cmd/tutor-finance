import test from 'node:test';
import assert from 'node:assert/strict';
import {diagnosticGroups} from '../src/diagnostics/diagnosticGroups.ts';
const topic=id=>({id,number:id,title:id,rule:'rule',example:'example',source:'source'});
const unit=(id,topicIds)=>({id,number:id,prompt:'x',kind:'text',...(topicIds===undefined?{}:{topicIds})});
const exercise=(id,topicIds,units,sentences)=>({id,number:id,prompt:'x',topicIds,units,...(sentences?{sentences}:{})});
test('groups by effective unit/sentence/exercise topics, never duplicates or mutates',()=>{
 const test={title:'Test',language:'en',explanationLanguage:'en',catalogId:'catalog',difficultyId:'1',topics:[topic('a'),topic('b')],exercises:[
 exercise('single',['a'],[unit('1')]),
 exercise('override',['a'],[unit('2',['b'])]),
 exercise('mixed',['a'],[unit('3'),unit('4',['b'])]),
 exercise('none',['a'],[unit('5',[])]),
 exercise('partial',['a'],[unit('6'),unit('7',[])]),
 exercise('sentences',['a'],[unit('8'),unit('9')],[{number:'1',prompt:'__ __',topicIds:['b']}]),
 exercise('invalid',['missing'],[unit('10')]),
 ]};
 const before=JSON.stringify(test);
 const groups=diagnosticGroups(test);
 assert.deepEqual(groups.map(g=>[g.key,g.exercises.map(e=>e.id)]),[['topic:a',['single']],['topic:b',['override','sentences']],['mixed',['mixed','partial']],['unclassified',['none','invalid']]]);
 assert.equal(JSON.stringify(test),before);
 assert.equal(groups.flatMap(g=>g.exercises).length,test.exercises.length);
});
test('empty topics still visible; no synthetic groups if unused',()=>{
 assert.deepEqual(diagnosticGroups({topics:[topic('a')],exercises:[]}).map(g=>g.key),['topic:a']);
});
