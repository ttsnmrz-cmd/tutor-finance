import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

test('personal vocabulary removes the selected word directly',()=>{
 const source=readFileSync(new URL('../src/builder/PersonalVocabularyV2.tsx',import.meta.url),'utf8');
 assert.match(source,/data-v2-delete-word[^\n]*onClick=\{\(\)=>void remove\(g\)\}/);
 const handler=source.slice(source.indexOf('async function remove('),source.indexOf('async function saveBulk('));
 assert.doesNotMatch(handler,/\bconfirm\s*\(/);
 assert.match(handler,/deleteMeaningGroup\(client,token,g.word,snapshot.doc.revision\)/);
});
