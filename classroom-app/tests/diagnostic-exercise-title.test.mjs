import test from 'node:test';
import assert from 'node:assert/strict';
import {exerciseLabels,exerciseTitle} from '../src/diagnostics/exerciseTitle.ts';
import {catalogTree,emptyLayout} from '../src/diagnostics/catalogTree.ts';

test('catalog names follow effective topics and preserve source content',()=>{
 const material={title:'English grammar book',topics:[
  {id:'broad',title:'Grammar'},
  {id:'perfect',title:'English grammar book · Study guide · Present perfect vs Past simple'},
  {id:'time',title:'For, since and how long — Multiple choice'}
 ]};
 const exercise={number:'1.2',prompt:'Choose the correct option.',topicIds:['broad'],
  sentences:[{prompt:'We __ here __ 2020.',topicIds:['perfect']}],
  units:[{}, {topicIds:['perfect','time']}]};
 const before=structuredClone({material,exercise});
 assert.equal(exerciseTitle(material,exercise),'Present perfect vs Past simple · For, since and how long');
 assert.deepEqual({material,exercise},before);
});

test('unclassified reading can use a heading without the task instructions',()=>{
 const exercise={prompt:'Read the text.\n**A rainy Sunday**',topicIds:[],units:[{}]};
 assert.equal(exerciseTitle({topics:null,title:'Study guide'},exercise),'A rainy Sunday');
});

test('a topic can also be the title of a single-topic test',()=>{
 const exercise={number:'1.2',prompt:'Choose the correct option.',topicIds:['one'],units:[{}]};
 const material={title:'Past simple',topics:[{id:'one',title:'Past simple'}],exercises:[exercise]};
 assert.equal(exerciseTitle(material,exercise),'Past simple');
 assert.equal(exerciseTitle({...material,topics:null},exercise),'#1');
});

test('legacy format-only topic can use a short rule heading',()=>{
 const exercise={number:'1.2',prompt:'Complete the sentences.',topicIds:['one'],units:[{}]};
 const material={title:'Book',topics:[{id:'one',title:'Multiple choice',rule:'Past perfect simple vs continuous'}]};
 assert.equal(exerciseTitle(material,exercise),'Past perfect simple vs continuous');
});

test('a mixed exercise gets one short title without hiding later topics from search',()=>{
 const topics=['Second conditional','Would, could and might','A later searchable topic'].map((title,i)=>({id:'topic-'+i,title}));
 const exercise={id:'mixed',number:'1',prompt:'Choose the correct option.',topicIds:topics.map(topic=>topic.id),units:[{}]};
 const material={id:'source',title:'Grammar review',language:'en',catalogId:'fixture',topics,exercises:[exercise]};
 assert.equal(exerciseTitle(material,exercise),'Second conditional');
 assert.ok(catalogTree({materials:[material],nodes:[],editable:true},'en',emptyLayout)
   .items('exercises')[0].search.includes('A later searchable topic'));
});

test('a single oversized topic is shortened without listing other topic names',()=>{
 const title='A deliberately long grammar topic with several different examples and explanatory notes beyond the available line';
 const exercise={prompt:'Choose the correct option.',topicIds:['long'],units:[{}]};
 const result=exerciseTitle({title:'Book',topics:[{id:'long',title}]},exercise);
 assert.ok(result.length<=72&&result.endsWith('…'));
 assert.ok(title.startsWith(result.slice(0,-1)+' '));
});

test('hover details are a deduplicated list without parenthetical examples',()=>{
 const topics=['Present perfect 1 (I have done)','Present perfect 2 (I have done)','Present perfect continuous (I have been doing)','Verb (+ object) + to'].map((title,i)=>({id:'topic-'+i,title}));
 const exercise={prompt:'Choose the correct option.',topicIds:topics.map(topic=>topic.id),units:[{}]};
 assert.deepEqual(exerciseLabels({title:'Book',topics},exercise),{
   title:'Present perfect',details:['Present perfect','Present perfect continuous','Verb (+ object) + to']
 });
});
