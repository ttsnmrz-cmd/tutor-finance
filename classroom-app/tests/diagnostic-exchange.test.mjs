import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import {hasInlineTextGaps,inspectDiagnostic,normalizeAnswer,parseDiagnostic,revisionPackage,rulesToReview,serializeDiagnostic,topicTimeline} from '../src/diagnostics/model.ts';

const fixture = name=>JSON.parse(readFileSync(new URL(`./fixtures/diagnostics/${name}.json`,import.meta.url),'utf8'));

for (const name of ['english','polish','polishB2','maths','polish-context','polish-acceptance']) {
  test(`${name} Diagnostic Exchange roundtrip preserves authored content and stable IDs`,()=>{
    const value = fixture(name);
    assert.deepEqual(parseDiagnostic(serializeDiagnostic(value)),{package:value,errors:[],warnings:[]});
  });
}

test('rules to review use incorrect answers and the scored sample, never unanswered alone',()=>{
  const topic=(id,incorrect,correct,unanswered)=>({id,incorrect,correct,unanswered,manual:0,total:correct+incorrect+unanswered});
  const input=[topic('skips',0,1,6),topic('small',1,0,9),topic('large',1,3,0),topic('two',2,1,0)];
  assert.deepEqual(rulesToReview(input).map(t=>t.id),['two','large','small']);
});
test('one continuous passage maps its markers to the ordered Polish units',()=>{
  const [exercise]=fixture('polish-context').test.exercises;
  assert.ok(hasInlineTextGaps(exercise));
  assert.equal(hasInlineTextGaps({...exercise,prompt:'Wczoraj __ (pójść).'}),false);
  assert.equal(hasInlineTextGaps({...exercise,units:[...exercise.units.slice(0,2),{kind:'manual'}]}),false);
  assert.deepEqual(exercise.units.map(unit=>unit.id),['g1','g2','g3']);
});

test('diagnostic parser flags unknown topics, repeated stable IDs, ambiguous answers and leaked fields',()=>{
  const value = fixture('english');
  const [first,second,third] = value.test.exercises[0].units;
  first.correctAnswer = 'walked';
  second.id = first.id;
  second.topicIds = ['missing'];
  third.key.accepted.push('DID\u00a0NOT');
  const parsed = inspectDiagnostic(value);
  assert.equal(parsed.package,null);
  assert.ok(parsed.errors.some(issue=>issue.code==='reference'));
  assert.ok(parsed.errors.some(issue=>issue.code==='duplicate'&&issue.path.endsWith('.id')));
  assert.ok(parsed.errors.some(issue=>issue.code==='duplicate'&&issue.path.includes('.accepted')));
  assert.ok(parsed.errors.some(issue=>issue.path.endsWith('units[0]')));
});

test('explicit empty topic classification overrides exercise inheritance',()=>{
  const value = fixture('english');
  value.test.exercises[0].units[0].topicIds=[];
  assert.deepEqual(inspectDiagnostic(value).warnings,[{code:'unclassified',path:'test.exercises[0].units[0]'}]);
});

test('formatting cannot push an accepted near-limit package past its reimport limit',()=>{
  const value = fixture('maths');
  const original = value.test.exercises[0].units[0];
  value.test.exercises[0].units = Array.from({length:50},(_,i)=>({...original,id:`unit-${i}`,number:String(i+1),prompt:'x'.repeat(4980)}));
  assert.deepEqual(inspectDiagnostic(value).errors,[]);
  assert.deepEqual(parseDiagnostic(serializeDiagnostic(value)).package,value);
});

test('normalization preserves Polish accents by default and respects explicit rule toggles',()=>{
  const strict = fixture('polish').test.exercises[0].units[0].key;
  assert.equal(normalizeAnswer('  Z\u0301RO\u0301DŁO\u00a0',strict),'źródło');
  assert.notEqual(normalizeAnswer('zrodlo',strict),'źródło');
  assert.equal(normalizeAnswer('ŹRÓDŁO？',{...strict,ignorePunctuation:true,ignoreDiacritics:true}),'zrodlo');
  assert.equal(normalizeAnswer('2/4 + 1',{...strict,ignorePunctuation:true}),'24 + 1');
});

test('progress series only combines completed checks with the same stable scope and difficulty',()=>{
  const stats={correct:1,incorrect:1,unanswered:0,manual:0,total:2};
  const base={id:'a',language:'pl',catalogId:'main',difficultyId:'B1',status:'completed',completedAt:'2026-12-10',topics:[{id:'common',title:'Same title',...stats}]};
  const history=[
    {...base,id:'g',completedAt:'2026-12-15'},
    {...base,id:'b',difficultyId:'B2'},
    {...base,id:'c',catalogId:'another'},
    {...base,id:'d',status:'submitted'},
    {...base,id:'e',topics:[{...base.topics[0],id:'distinct'}]},
    {...base,id:'f',topics:[{...base.topics[0],total:0}]},
    base,
  ];
  assert.deepEqual(topicTimeline(history).map(group=>group.points.map(point=>point.attemptId)),[['a','g'],['b'],['c'],['e']]);
});

test('revision export uses local topic references and excludes account data and learner answers',()=>{
  const stats={correct:0,incorrect:1,unanswered:0,manual:0,total:1};
  const value={
    id:'private-attempt',studentId:'private-student',completedAt:'private-timestamp',language:'en',stats,
    topics:[{...fixture('english').test.topics[0],...stats}],
    units:[{id:'internal-unit',number:'1a',prompt:'Complete the sentence.',topicIds:['past'],status:'incorrect',
      answer:'private answer',explanation:'private explanation',accepted:['a'],options:[{id:'a',label:'walked'}]}],
  };
  const revision=revisionPackage(value);
  assert.deepEqual(revision.errors[0],{number:'1a',status:'incorrect',topicRefs:['t1'],prompt:'Complete the sentence.',accepted:['walked']});
  assert.equal(revision.topics[0].ref,'t1');
  assert.doesNotMatch(JSON.stringify(revision),/private|internal-unit/);
});

 test('downloadable AI guide example passes the runtime validator and covers all kinds',()=>{
  const guide=readFileSync(new URL('../../docs/diagnostic-ai-guide.md',import.meta.url),'utf8');
  const example=guide.match(/\x60\x60\x60json\n([\s\S]*?)\n\x60\x60\x60/)[1];
  const parsed=parseDiagnostic(example);
  assert.deepEqual(parsed.errors,[]);
  assert.ok(parsed.package);
  const units=parsed.package.test.exercises.flatMap(exercise=>exercise.units);
  assert.deepEqual([...new Set(units.map(unit=>unit.kind))].sort(),['choice','inline-choice','manual','text']);
  assert.ok(units.some(unit=>unit.kind==='choice'&&unit.key.accepted.length===2));
  assert.deepEqual(parseDiagnostic(serializeDiagnostic(parsed.package)).package,parsed.package);
});

test('optional teacher description roundtrips without changing older packages',()=>{
 const value=fixture('english');
 assert.ok(parseDiagnostic(serializeDiagnostic(value)).package);
 value.test.description='Teacher notes';
 assert.deepEqual(parseDiagnostic(serializeDiagnostic(value)).package,value);
 value.test.description='x'.repeat(2001);
 assert.equal(inspectDiagnostic(value).package,null);
 value.test.description=42;
 assert.equal(inspectDiagnostic(value).package,null);
});
