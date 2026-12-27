import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const src=readFileSync(new URL('../src/builder/ExercisePreview.tsx',import.meta.url),'utf8');
test('word bank gap buttons have no obstructing tooltip and retain accessible interaction',()=>{
 const slot=src.split('function slot(index:number)')[1].split('\n')[0];
 assert.doesNotMatch(slot,/\btitle=/);
 assert.match(slot,/aria-label=\{ui\('Answer space'\)/);
 assert.match(slot,/aria-pressed=/);
 assert.match(slot,/onDrop=/);
 assert.match(slot,/onClick=/);
});
