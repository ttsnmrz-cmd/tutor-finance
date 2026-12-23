import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {assembleDiagnostic} from '../src/diagnostics/assemble.ts';
import {inspectDiagnostic} from '../src/diagnostics/model.ts';

function entry(id){
  const pkg=JSON.parse(readFileSync(new URL('./fixtures/diagnostics/polish-context.json',import.meta.url)));
  pkg.test.catalogId=id;
  pkg.test.topics[0].source=id;
  const item=pkg.test.exercises[0];
  item.sentences=[{number:'1',prompt:item.prompt,topicIds:['past']}];
  item.prompt=id;
  item.units[0].topicIds=[];
  item.units[1].topicIds=['past'];
  return {material:{id,revision:1,package:pkg,audio:{visit:{path:id,name:id}}},exercise:item.id};
}

test('assembly preserves order, references, keys and recordings across ID collisions',()=>{
  const a=entry('a'),b=entry('b');
  const before=structuredClone([a,b]);
  const {package:pkg,audio}=assembleDiagnostic(' Test ',[b,a,b],'custom');
  assert.equal(inspectDiagnostic(pkg).package,pkg);
  assert.equal(pkg.test.title,'Test');
  assert.deepEqual(pkg.test.exercises.map(e=>e.prompt),['b','a']);
  for(const [i,e] of pkg.test.exercises.entries()){
    const topic=pkg.test.topics[i];
    assert.equal(topic.source,e.prompt);
    assert.deepEqual(e.topicIds,[topic.id]);
    assert.deepEqual(e.sentences[0].topicIds,[topic.id]);
    assert.deepEqual(e.units[0].topicIds,[]);
    assert.deepEqual(e.units[1].topicIds,[topic.id]);
    assert.equal(e.units[2].topicIds,undefined);
    assert.deepEqual(e.units[0].key,a.material.package.test.exercises[0].units[0].key);
    assert.equal(audio[e.id].path,e.prompt);
  }
  assert.deepEqual([a,b],before);
});

test('rejects stale exercises, mixed test languages and packages above the 200 unit limit',()=>{
  const a=entry('a'),b=entry('b');
  b.material.package.test.language='en';
  assert.throws(()=>assembleDiagnostic('Test',[a,b],'custom'));
  assert.throws(()=>assembleDiagnostic('Test',[{...a,exercise:'missing'}],'custom'));
  assert.throws(()=>assembleDiagnostic('Test',Array.from({length:67},(_,i)=>entry(String(i))),'custom'));
});
