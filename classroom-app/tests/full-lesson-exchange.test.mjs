import {readFileSync} from 'node:fs';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {appendExercises,blockWarnings,importedPlan,parseExchange} from '../src/exchange/model.ts';
import {builderType} from '../src/builder/choiceData.ts';

const raw=readFileSync(new URL('../../docs/profiprofit-exchange-v1.fixture.json',import.meta.url),'utf8');

test('imports every persisted exercise shape, including both column modes',()=>{
 const {plan}=parseExchange(raw);
 assert.equal(new Set(plan.blocks.map(builderType)).size,19);
 const copy=importedPlan(plan);
 assert.equal(copy.readiness,'draft');
 assert.notEqual(copy.stages[0].id,plan.stages[0].id);
 assert.ok(copy.blocks.every(block=>copy.stages.some(stage=>stage.id===block.stage)));
 assert.ok(copy.blocks.every(block=>copy.objectives.some(objective=>objective.id===block.objectives[0])));
 assert.deepEqual(copy.blocks[0].editorFormatting,plan.blocks[0].editorFormatting);
 assert.deepEqual(copy.blocks[1].items,plan.blocks[1].items);
 const columns=copy.blocks.find(block=>block.id&&builderType(block)==='columns');
 assert.ok(columns.columns.some(column=>column.id===columns.items[0].expected));
 const inline=copy.blocks.find(block=>builderType(block)==='inline_choice');
 assert.ok(inline.content.includes(inline.items[0].inlineChoiceId));
 assert.deepEqual(parseExchange(JSON.stringify({format:'profiprofit-exchange',version:1,kind:'lesson',plan:copy})).plan,copy);
});

test('appends exercises in order without changing existing lesson content',()=>{
 const {plan}=parseExchange(raw);
 const blocks=plan.blocks.slice(0,2);
 const value=parseExchange(JSON.stringify({format:'profiprofit-exchange',version:1,kind:'exercises',blocks}));
 const section=plan.stages.at(-1);
 const result=appendExercises(plan,section.id,value.blocks);
 assert.deepEqual(result.blocks.slice(0,plan.blocks.length),plan.blocks);
 assert.deepEqual(result.blocks.slice(-2).map(block=>block.title),blocks.map(block=>block.title));
 assert.ok(result.blocks.slice(-2).every(block=>block.stage===section.id&&block.scope==='homework'&&!blocks.some(old=>old.id===block.id)));
});

test('rejects broken JSON, versions, references and unknown exercise types',()=>{
 assert.throws(()=>parseExchange('{'),/Invalid JSON/);
 const source=JSON.parse(raw);
 assert.throws(()=>parseExchange(JSON.stringify({...source,version:2})),/format or version/);
 source.plan.blocks[0].stage='missing';
 assert.throws(()=>parseExchange(JSON.stringify(source)),/unknown section/);
 source.plan.blocks[0].type='unknown';
 assert.throws(()=>parseExchange(JSON.stringify(source)),/unknown exercise type/);
});

test('skipped media keeps the request and geometry; missing keys clear after editing',()=>{
 const {plan}=parseExchange(raw);
 const copy=importedPlan(plan);
 const media=copy.blocks.find(block=>builderType(block)==='image_gap');
 assert.match(blockWarnings(media).join(),/Mock fixture/);
 assert.equal(media.labelZones[0].answer,'breakfast');
 assert.equal(media.labelZones[0].w,20);
 const missing=copy.blocks.find(block=>builderType(block)==='typed_gap');
 delete missing.items[0].expected;
 assert.match(blockWarnings(missing).join(),/Missing answer key/);
 missing.items[0].expected='breakfast';
 assert.deepEqual(blockWarnings(missing),[]);
});
