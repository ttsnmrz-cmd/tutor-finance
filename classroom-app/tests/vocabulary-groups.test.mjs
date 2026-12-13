import assert from 'node:assert/strict';
import {test} from 'node:test';
import {groupPreviewRows,sortPreviewRows,parseVocabularyGrouping} from '../src/builder/vocabularyGroups.ts';
const a={id:'lesson:1',title:'Airport',date:'2026-12-01'};
const b={id:'homework:2',title:'Flight homework',date:'2026-12-04'};
const rows=['old','gate','seat','new'].map((word,i)=>({i,w:{word,ipa:'',translation:'t'}}));
const meta={gate:{addedAt:'2026-12-04T10:00:00Z',sources:[a,b,a]},seat:{addedAt:'2026-12-01T10:00:00Z',sources:[a]},new:{addedAt:'2026-12-05T10:00:00Z',sources:[]}};
test('timestamp sort, unknown dates, stable insertion order',()=>{
 assert.deepEqual(sortPreviewRows(rows,meta,'newest').map(r=>r.w.word),['new','gate','seat','old']);
 assert.deepEqual(sortPreviewRows(rows,meta,'oldest').map(r=>r.w.word),['old','seat','gate','new']);
 assert.deepEqual(sortPreviewRows(rows,{},'newest').map(r=>r.w.word),['new','seat','gate','old']);
 assert.deepEqual(sortPreviewRows(rows,meta,'alphabetical').map(r=>r.w.word),['gate','new','old','seat']);
});
test('multi-source groups share the original row, not duplicate dictionary entries',()=>{
 const groups=groupPreviewRows(sortPreviewRows(rows,meta,'newest'),meta,'newest');
 assert.deepEqual(groups.map(g=>g.id),['source:homework:2','source:lesson:1','other']);
 assert.equal(groups[0].rows.length,1);
 assert.equal(groups[0].rows[0],groups[1].rows[0]);
 assert.deepEqual(groups[2].rows.map(r=>r.w.word),['new','old']);
 assert.equal(rows.length,4);
});
test('filter does not create empty groups or mutate rows',()=>{
 assert.deepEqual(groupPreviewRows(rows.filter(r=>r.w.word==='old'),meta,'newest').map(g=>g.id),['other']);
 assert.deepEqual(groupPreviewRows([],meta,'newest'),[]);
 assert.equal(rows[1].w.word,'gate');
});

test('server metadata accepts actual ISO dates and normalizes word keys',()=>{
 const parsed=parseVocabularyGrouping({Seat:{addedAt:null,sources:[a]},Gate:{addedAt:'2026-12-04T10:00:00+00:00',sources:[b]},Old:{addedAt:null,sources:[]}});
 assert.equal(parsed.seat.sources[0].date,'2026-12-01');assert.equal(parsed.seat.addedAt,undefined);
 assert.equal(parsed.gate.addedAt,'2026-12-04T10:00:00+00:00');
 assert.throws(()=>parseVocabularyGrouping({seat:{sources:[{...a,date:'bad'}]}}),/Invalid vocabulary source/);
 assert.equal(Object.getPrototypeOf(parsed),null);
});

test('newest batches retain the original vocabulary list order for equal timestamps',()=>{
 const words=['older','queue','promise','bargain','newer'].map((word,i)=>({i,w:{word,ipa:'',translation:'t'}}));
 const metadata=Object.fromEntries(words.map(({w,i})=>[w.word,{addedAt:i===0?'2026-12-01T10:00:00Z':i===4?'2026-12-05T10:00:00Z':'2026-12-04T10:00:00Z',sources:[a]}]));
 const newest=sortPreviewRows(words,metadata,'newest');
 assert.deepEqual(newest.map(r=>r.w.word),['newer','queue','promise','bargain','older']);
 assert.deepEqual(groupPreviewRows(newest,metadata,'newest')[0].rows.map(r=>r.w.word),['newer','queue','promise','bargain','older']);
 assert.deepEqual(sortPreviewRows(words,metadata,'oldest').map(r=>r.w.word),['older','queue','promise','bargain','newer']);
});
