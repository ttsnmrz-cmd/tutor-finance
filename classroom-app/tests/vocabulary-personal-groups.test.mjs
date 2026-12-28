import {test} from 'node:test';
import assert from 'node:assert/strict';
import {renameLayoutWord,sections,emptyLayout,updateSection,removeSection} from '../src/builder/personalGroupLayout.ts';
const words=['a','b','c'].map(key=>({key,word:key}));
const source={title:'Airport',id:'1'};
const metadata={a:{sources:[source]},b:{sources:[source,{id:'2',title:'People'}]}};
const view=(layout,meta=metadata)=>sections(words,meta,'alphabetical',layout,'Other');
test('personal source edits preserve new arrivals and other memberships',()=>{
 const edit=updateSection(emptyLayout,'source:1','Travel',['a','b'],new Set(['a']));
 const groups=view(edit,{...metadata,c:{sources:[source]}});
 assert.deepEqual(groups.find(g=>g.name==='Travel').words,[words[0],words[2]]);
 assert.deepEqual(groups.find(g=>g.name==='People').words,[words[1]]);
 const after=view(removeSection(edit,'source:1'));
 assert.deepEqual(after.find(g=>g.id==='other').words,[words[0],words[2]]);
 assert.equal(source.title,'Airport');
});
test('reordering and deleting personal groups never drops words',()=>{
 const add=updateSection(emptyLayout,'custom:1','Extra',[],new Set(['c']));
 const rename=updateSection({...add,order:['custom:1','source:1']},'custom:1','New',[],new Set(['c']));
 assert.equal(view(rename)[0].name,'New');
 assert.ok(!view(rename).some(g=>g.id==='other'));
 const end=removeSection(rename,'custom:1');
 assert.deepEqual(view(end).find(g=>g.id==='other').words,[words[2]]);
 assert.equal(removeSection(end,'other'),end);
});
test('rename carries explicit inclusions and exclusions across all groups',()=>{
 let layout=updateSection(emptyLayout,'source:1','Travel',['a','b'],new Set(['a']));
 layout=updateSection(layout,'custom:2','Extras',[],new Set(['b','c']));
 const next=renameLayoutWord(layout,'b','ticket');
 assert.deepEqual(next.changes[0].removed,['ticket']);
 assert.deepEqual(next.changes[1].added,['ticket','c']);
 assert.equal(renameLayoutWord(next,'ticket','ticket'),next);
});
