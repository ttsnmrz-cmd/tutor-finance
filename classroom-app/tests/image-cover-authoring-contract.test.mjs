import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const read=p=>readFileSync(new URL('../src/builder/'+p,import.meta.url),'utf8');
test('drag-zone label includes stable number and answer in authoring branch only',()=>{
 const source=read('ImageLabelingExercise.tsx');
 assert.match(source,/mb-image-zone-author-label[^\n]*zones\.findIndex[^\n]*z\.answer/);
 assert.equal(source.match(/mb-image-zone-author-label/g)?.length,1);
});
test('cover dialog ignores file-input cancel and accepts pasted images without consuming text',()=>{
 const source=read('LessonCover.tsx');
 assert.match(source,/onCancel=\{e=>\{if\(e\.target!==e\.currentTarget\)return/);
 assert.match(source,/onPaste=\{e=>\{const file=.*image\//);
 assert.match(source,/alt:image\.alt\.trim\(\)\|\|plan\.title/);
 assert.doesNotMatch(source,/maxLength=\{160\} required/);
 assert.match(source,/pp-cover-editor-fields[\s\S]*pp-cover-editor-preview/);
});
