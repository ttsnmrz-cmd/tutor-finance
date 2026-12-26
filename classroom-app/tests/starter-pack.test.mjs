import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {parseExchange, importedPlan, blockWarnings} from '../src/exchange/model.ts';
import {parseDiagnostic} from '../src/diagnostics/model.ts';
import {resolveFillerBank, defaultFillerQuestions} from '../src/builder/fillerQuestionDefaults.ts';

const sql=readFileSync(new URL('../../legacy/supabase/migrations/20261226000300_teacher_starter_pack.sql',import.meta.url),'utf8');
const pack=JSON.parse(sql.split('$starter$')[1]);

test('starter lesson imports without media or missing keys',()=>{
 const lesson=parseExchange(JSON.stringify(pack.lesson));
 assert.equal(lesson.kind,'lesson');
 const plan=importedPlan(lesson.plan);
 assert.equal(plan.cefr,'A2');
 assert.equal(plan.duration,plan.blocks.reduce((n,b)=>n+b.minutes,0));
 assert.ok(new Set(plan.blocks.map(b=>b.type)).size>=4);
 assert.deepEqual(plan.blocks.flatMap(b=>blockWarnings(b)),[]);
 assert.ok(plan.blocks.every(b=>b.instructions&&plan.stages.some(s=>s.id===b.stage)));
});

test('starter diagnostic covers three topics and flags generated keys',()=>{
 const result=parseDiagnostic(JSON.stringify(pack.diagnostic));
 assert.deepEqual(result.errors,[]);
 const {topics,exercises}=result.package.test;
 assert.equal(topics.length,3);
 assert.deepEqual(result.warnings.map(x=>x.code),Array(9).fill('unverified'));
 for(const topic of topics){
  const units=exercises.filter(e=>e.topicIds.includes(topic.id)).flatMap(e=>e.units);
  assert.equal(units.length,3);
  for(const u of units)assert.equal(u.options.filter(o=>u.key.accepted.includes(o.id)).length,1);
 }
});

test('the bank overrides only its own slot and the set has distinct entries',()=>{
 const {category,level,game,questions}=pack.filler;
 const defaults=defaultFillerQuestions(category,level,game);
 assert.equal(game,'would');
 assert.ok(questions.length>=6&&questions.every(q=>!defaults.includes(q)));
 assert.deepEqual(resolveFillerBank(questions,category,level,game),{list:questions,builtIn:false});
 assert.deepEqual(resolveFillerBank(null,category,level,game),{list:defaults,builtIn:true});
 const {pairs}=pack.vocabulary;
 assert.equal(new Set(pairs.map(([word])=>word)).size,12);
 assert.ok(pairs.every(([word,image,meaning])=>word&&!image&&meaning));
});

test('new invitations keep all other material and render a writable four-line prompt',()=>{
 const migration=readFileSync(new URL('../../legacy/supabase/migrations/20261227000100_starter_writing_answer.sql',import.meta.url),'utf8');
 const next=JSON.parse(migration.split('$starter$')[1]);
 const plan=importedPlan(parseExchange(JSON.stringify(next.lesson)).plan);
 const writing=plan.blocks[4],original=pack.lesson.plan.blocks[4];
 assert.equal(writing.type,'writing');
 assert.equal(writing.content,original.instructions+'\n'+original.content+'\n□');
 const rich=writing.editorFormatting.content;
 assert.equal(rich.plain,writing.content);
 assert.ok(rich.html.includes(original.instructions)&&rich.html.includes(original.content));
 assert.match(rich.html,/data-answer-field="[a-f0-9-]{36}" data-answer-size="multiline"/);
 assert.deepEqual(blockWarnings(writing),[]);
 const expected=structuredClone(pack);
 expected.lesson.plan.blocks[4].content=writing.content;
 expected.lesson.plan.blocks[4].editorFormatting=writing.editorFormatting;
 assert.deepEqual(next,expected);
 assert.doesNotMatch(migration,/\bupdate\s+(public\.)?teaching_lesson_plans\b/i);
});
