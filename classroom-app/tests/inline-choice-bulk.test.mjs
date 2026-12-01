import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';
import {test} from 'node:test';

registerHooks({resolve(specifier,context,next){
 return next(specifier==='./choiceData'&&context.parentURL?.endsWith('/inlineChoiceBulk.ts')?'./choiceData.ts':specifier,context);
}});
const {parseInlineChoices,serializeInlineChoices,materializeInlineChoices,token}=await import('../src/builder/inlineChoiceBulk.ts');
const blank={id:'exercise',content:'',items:[]};
function apply(block,source) {
 const result=parseInlineChoices(source);
 assert.equal(result.ok,true);
 return materializeInlineChoices(block,result.parts);
}

test('keeps ordinary text, line breaks, and correct answers in any position',()=>{
 const block=apply(blank,'One [a | *b | c | d].\r\n\r\nThree [*x | y]!');
 assert.equal(block.content,'One '+token(block.items[0].inlineChoiceId)+'.\n\nThree '+token(block.items[1].inlineChoiceId)+'!');
 assert.deepEqual(block.items.map(i=>i.choiceAnswerIndex),[1,0]);
 assert.equal(serializeInlineChoices(block),'One [a | *b | c | d].\n\nThree [*x | y]!');
});

test('reports the failing element and line without a partial result',()=>{
 for(const [input,code] of [
  ['[one | *two','unclosed'],['[one | two]','missing'],['[*one | *two]','multiple'],
  ['[*one | ]','empty'],['[*one]','few'],['[one | [*two | three]]','syntax'],['text ]','syntax'],
  ['⟦choice:abcdef⟧','syntax'],
 ]){
  const result=parseInlineChoices('[*ok | fine]\n'+input);
  assert.deepEqual(result,{ok:false,line:2,item:2,count:1,code});
 }
});

test('round-trips literal brackets, separators, and stars',()=>{
 const source=String.raw`See \[note\]. [\*literal | *x\|y | slash\\end]`;
 const block=apply(blank,source);
 assert.deepEqual(block.items[0].options,['*literal','x|y','slash\\end']);
 assert.equal(serializeInlineChoices(block),source);
 assert.deepEqual(apply(block,serializeInlineChoices(block)),block);
});

test('reuses unchanged items including metadata without duplicating IDs',()=>{
 const block=apply(blank,'A [*yes | no]. B [*yes | no]. C [x | *y].');
 block.items[0].originalHtml='<b>yes</b>';
 const edited=apply(block,'Inserted [*new | other]. B [*yes | no]! A [*yes | no]. C [*x | y].');
 assert.deepEqual(edited.items.slice(1,3),block.items.slice(0,2));
 assert.notEqual(edited.items[3].inlineChoiceId,block.items[2].inlineChoiceId);
 assert.equal(new Set(edited.items.map(i=>i.inlineChoiceId)).size,4);
});

test('accepts spaced legacy slashes while retaining literal slashes in pipe syntax',()=>{
 const legacy=apply(blank,'[nuts / honey / cabbage / *panther ]\n[*jungle /hungry / happy / sad]');
 assert.deepEqual(legacy.items.map(i=>i.expected),['panther','jungle']);
 assert.deepEqual(legacy.items.map(i=>i.options.length),[4,4]);
 assert.equal(serializeInlineChoices(legacy),'[nuts | honey | cabbage | *panther]\n[*jungle | hungry | happy | sad]');
 const canonical=apply(blank,'[and/or | *input / output | https://example.com]');
 assert.deepEqual(canonical.items[0].options,['and/or','input / output','https://example.com']);
});
