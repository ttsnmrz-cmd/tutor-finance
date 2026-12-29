import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {starterDemoOpening,visibleStarterDemo} from '../src/materials/starterDemo.ts';

const seed=readFileSync(new URL('../../legacy/supabase/migrations/20261227000100_starter_writing_answer.sql',import.meta.url),'utf8');
const {lesson:{plan}}=JSON.parse(seed.split('$starter$')[1]);
const demo={material:{body:{title:plan.title}}};
const other={material:{body:{title:'Custom lesson'}}};

test('guide is offered only for the visible starter lesson after the list is ready',()=>{
 assert.equal(visibleStarterDemo([other,demo],true,false,false),demo);
 assert.equal(visibleStarterDemo([other],true,false,false),undefined);
 assert.equal(visibleStarterDemo([demo],false,false,false),undefined);
 assert.equal(visibleStarterDemo([demo],true,true,false),undefined);
 assert.equal(visibleStarterDemo([demo],true,false,true),undefined);
});
test('guided preview opens at the seed opening; same title alone is not enough',()=>{
 assert.equal(starterDemoOpening(plan),plan.blocks[0].id);
 assert.equal(starterDemoOpening({...plan,stages:[]}),undefined);
 assert.equal(starterDemoOpening({...plan,blocks:[]}),undefined);
});
