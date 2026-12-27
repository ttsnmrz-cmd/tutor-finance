import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

const read = path => readFileSync(new URL('../src/builder/'+path, import.meta.url), 'utf8');
test('Lesson cover does not display CEFR or lesson duration', () => {
 const slide = read('LessonCover.tsx').split('export function CoverButton')[0];
 assert.doesNotMatch(slide, /plan\.(cefr|duration)|cover\.minutes/);
 assert.match(slide, /<h2>\{plan\.title\}<\/h2>/);
 assert.match(slide, /cover\?\.intro/);
 assert.match(slide, /<img alt=\{cover\.image\.alt\?\?''\}/);
 assert.match(slide, /cover\.goals\.map/);
});
test('Cover stays outside the sortable lesson structure', () => {
 const structure = read('MaterialStructure.tsx');
 const row = structure.indexOf('pp-cover-structure-row');
 assert.ok(row >= 0 && row < structure.indexOf('className="mb-structure-list"', row));
 assert.match(structure, /<CoverButton[^>]*structureRow\/>/);
});
