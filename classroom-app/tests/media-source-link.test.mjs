import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

const read=path=>readFileSync(new URL(path,import.meta.url),'utf8');

test('only linked media in the editor render a safe source URL',()=>{
 const source=read('../src/builder/MediaExercise.tsx');
 const editor=source.slice(source.indexOf('export function MediaEditor'),source.indexOf('export function MediaPreview'));
 assert.match(source,/function MediaSourceLink\([\s\S]*?driveVideo\(url\)\?\.view[\s\S]*?mediaLink\(url\)\?\.url[\s\S]*?youtubeId\(url\)/);
 assert.match(source,/<a href=\{href\} target="_blank" rel="noopener noreferrer" title=\{href\}>\{href\}<\/a>/);
 assert.match(editor,/<ExternalMedia entry=\{entry\}\/><MediaSourceLink url=\{entry.url\}\/>/);
 assert.match(editor,/<Youtube entry=\{entry\}\/><MediaSourceLink url=\{entry.id==='legacy'\?block.content:.*entry.videoId.*\}\/>/);
 assert.doesNotMatch(editor,/StoredMedia scope=\{scope\} entry=\{entry\}\/><MediaSourceLink/);
 assert.doesNotMatch(source.slice(source.indexOf('export function MediaPreview')),/MediaSourceLink/);
});
