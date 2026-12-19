import {test,after} from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'vite';
import React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
globalThis.window={addEventListener(){}};
const server=await createServer({configFile:false,server:{middlewareMode:true,hmr:false,watch:null},optimizeDeps:{noDiscovery:true}});
after(()=>server.close());
const {blankSentence,shuffledTiles,readSentence,sentenceLine,tileText}=await server.ssrLoadModule('/src/builder/sentenceData.ts');
const {reconcileSentenceBulk}=await server.ssrLoadModule('/src/builder/sentenceBulkMarkdown.ts');
test('bank breaks fixed positions and consecutive runs',()=>{
 for(const phrase of ['a b','a b c','a b c d','a b c d e f g','a a b a','a b a b']){
  const tiles=blankSentence(phrase).sentenceTiles;
  for(let i=0;i<100;i++){
   const ids=shuffledTiles(tiles,String(i));
   const words=ids.map(id=>tileText(tiles.find(t=>t.id===id)));
   assert.notEqual(words.join(' '),phrase);
   assert.deepEqual(ids.slice().sort(),tiles.map(t=>t.id).sort());
   if(new Set(words).size===words.length){
    assert.ok(words.filter((w,j)=>w===tileText(tiles[j])).length<=words.length/3);
    assert.ok(words.filter((w,j)=>j&&phrase.includes(words[j-1]+' '+w)).length<=words.length/3);
   }
  }
 }
});
test('bulk and legacy rows separate hints and preserve answer IDs',()=>{
 const line='We are here | Where are you?';
 const legacy=blankSentence(line);
 const row=readSentence(legacy);
 assert.equal(row.sentenceHint,'Where are you?');
 assert.equal(row.expected,'We are here');
 assert.equal(sentenceLine(row),line);
 assert.equal(readSentence({...blankSentence('We are here'),prompt:'Where?'}).sentenceHint,'Where?');
 const [fresh]=reconcileSentenceBulk([],line,false);
 assert.equal(sentenceLine(fresh),line);
 const [edited]=reconcileSentenceBulk([row],'We are here |   ',false);
 assert.deepEqual(edited.sentenceTiles,legacy.sentenceTiles.slice(0,3));
 assert.equal(edited.sentenceHint,'');
});
test('shared sentence preview omits mirrored and blank prompts',async()=>{
 globalThis.document={createElement:()=>({}),documentElement:{lang:'en'}};
 const {SentencePreview}=await server.ssrLoadModule('/src/builder/SentenceExercise.tsx');
 const items=[blankSentence('We are here'),blankSentence('He is there | Where is he?'),{...blankSentence('I am here'),sentenceHint:'  '}];
 const html=renderToStaticMarkup(React.createElement(SentencePreview,{block:{items,id:'test',content:''}}));
 assert.equal(html.match(/mb-letter-hint/g)?.length,1);
 assert.ok(html.indexOf('Where is he?')<html.lastIndexOf('mb-sentence-bank'));
 assert.doesNotMatch(html,/We are here|He is there/);
 assert.equal(html.match(/data-sentence-token=/g)?.length,9);
});
