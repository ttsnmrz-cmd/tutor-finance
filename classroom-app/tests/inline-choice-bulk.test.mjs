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


const {parseTypedGaps,serializeTypedGaps,materializeTypedGaps}=await import('../src/builder/typedGapBulk.ts');
test('typed gaps import phrases and leave Russian hints, punctuation and line breaks visible',()=>{
 const source="I'd rather have an **aisle seat** (место у прохода) than a **middle seat** (место посередине).\r\n\nCould you **recline** your seat?";
 const parsed=parseTypedGaps(source);
 assert.deepEqual(parsed,{ok:true,content:"I'd rather have an ____ (место у прохода) than a ____ (место посередине).\n\nCould you ____ your seat?",answers:['aisle seat','middle seat','recline']});
 for(const choiceMode of ['typed',undefined]){
  const block={...blank,type:'gaps',choiceMode};
  const next=materializeTypedGaps(block,parsed);
  assert.equal(next.choiceMode,choiceMode);
  assert.deepEqual(next.items.map(i=>i.expected),parsed.answers);
  assert.ok(next.items.every(i=>!i.options?.length));
  assert.equal(serializeTypedGaps(next),source.replace(/\r\n/g,'\n'));
  assert.deepEqual(materializeTypedGaps(next,parseTypedGaps(serializeTypedGaps(next))),next);
 }
});
test('gap bulk input rejects broken markers without a partial result',()=>{
 for(const [input,line,code] of [
  ['First **ok**.\nSecond **unfinished',2,'unclosed'],
  ['****',1,'empty'],
  ['**   **',1,'empty'],
  ['**two\nlines**',1,'multiline'],
  ['Type ____ here.',1,'raw-gap'],
  ['**one****two**',1,'raw-gap'],
  ['**one**_suffix',1,'raw-gap']
 ])assert.deepEqual(parseTypedGaps(input),{ok:false,line,code});
});
test('gap bulk serialization escapes literal stars and keeps unchanged answer sizes',()=>{
 const original={...blank,type:'gaps',choiceMode:'typed',content:'Use * as a symbol. ____ and ____.',items:[{prompt:'first',expected:'first',gapSize:'long'},{prompt:'second',expected:'second',gapSize:'multiline'}]};
 const source=serializeTypedGaps(original);
 assert.equal(source,'Use \\* as a symbol. **first** and **second**.');
 const same=materializeTypedGaps(original,parseTypedGaps(source));
 assert.deepEqual(same,original);
 const changed=materializeTypedGaps(original,parseTypedGaps(source.replace('**second**','**new phrase**')));
 assert.equal(changed.items[0],original.items[0]);
 assert.equal(changed.items[1].expected,'new phrase');
 assert.equal(changed.items[1].gapSize,'multiline');
 const added=materializeTypedGaps(original,parseTypedGaps('**new**. '+source));
 assert.equal(added.items[1],original.items[0]);
 assert.equal(added.items[2],original.items[1]);
});

test('opt-in Markdown preserves escape markers outside choice groups and literal option text',()=>{
 const parsed=parseInlineChoices(String.raw`**Read** \[note\] [\*literal | *x\|y]`,true);
 assert.equal(parsed.ok,true);
 assert.equal(parsed.parts[0],String.raw`**Read** \[note\] `);
 assert.deepEqual(parsed.parts[1],{options:['*literal','x|y'],correct:1});
});
test('opt-in gap Markdown accepts underline but never raw gap tokens',()=>{
 const parsed=parseTypedGaps(String.raw`[b]Read[/b] __carefully__ \* then **aisle seat**.`,true);
 assert.deepEqual(parsed,{ok:true,content:String.raw`[b]Read[/b] __carefully__ \* then ____.`,answers:['aisle seat']});
 assert.equal(parseTypedGaps('Type ____ here.',true).ok,false);
 assert.equal(parseTypedGaps('__carefully__').ok,false);
 assert.deepEqual(parseTypedGaps('***ambiguous***',true),{ok:false,line:1,code:'ambiguous'});
});
