import assert from 'node:assert/strict';
import {test} from 'node:test';
import {dictionaryIpa,wiktionaryIpa,lookupIpa} from '../src/builder/lookupIpa.ts';
test('British dictionary entry, even without standard mp3 naming',()=>{
 assert.equal(dictionaryIpa([{phonetics:[{text:'/siːt/',audio:'https://example.test/seat-uk.ogg'}]}],true),'[siːt]');
 assert.equal(dictionaryIpa([{phonetics:[{text:'/siːt/',audio:'seat-us.mp3'}]}],true),'');
});
test('Wiktionary prefers RP and only reads English pronunciation',()=>{
 const text='==English==\n===Pronunciation===\n* {{IPA|en|/ɑː/|a=US}}\n* {{IPA|en|/ɒ/|a=RP}}\n===Noun===\n==French==\n===Pronunciation===\n* {{IPA|fr|/o/}}\n';
 assert.equal(wiktionaryIpa(text),'[ɒ]');
 assert.equal(wiktionaryIpa('==English==\n===Pronunciation===\n* {{IPA|en|/ˈɹædɪkəl/}}\n===Adjective===\n'),'[ˈrædɪkəl]');
 assert.equal(wiktionaryIpa('==English==\n===Pronunciation===\n* {{IPA|en|/ɑː/|a=US}}\n==French==\n===Pronunciation===\n* {{IPA|fr|/o/}}\n'),'');
});
test('actual lookup path falls back if provider lacks UK tags',async t=>{
 const previous=globalThis.fetch;t.after(()=>{globalThis.fetch=previous;});const calls=[];
 globalThis.fetch=async (url,options)=>{calls.push(String(url));assert.equal(options.referrerPolicy,'no-referrer');return {ok:true,json:async()=>calls.length===1?[{phonetics:[{text:'/ɑː/',audio:'autonomous-us.mp3'}]}]:{query:{pages:[{revisions:[{slots:{main:{content:'==English==\n===Pronunciation===\n* {{IPA|en|/ɔːˈtɒnəməs/|a=RP}}\n'}}}]}]}}};};
 assert.equal(await lookupIpa('Autonomous',true),'[ɔːˈtɒnəməs]');assert.equal(calls.length,2);
});

test('general lookup also falls back to Wiktionary for a missing spelling',async t=>{
 const previous=globalThis.fetch;t.after(()=>{globalThis.fetch=previous;});
 globalThis.fetch=async url=>({ok:true,json:async()=>String(url).includes('dictionaryapi')?[]:{query:{pages:[{revisions:[{slots:{main:{content:'==English==\n===Pronunciation===\n* {{IPA|en|/ˈspeʃəlaɪz/|a=UK}}\n'}}}]}]}}});
 assert.equal(await lookupIpa('specialise'),'[ˈspeʃəlaɪz]');
});
test('multiword lookup uses a complete phrase first, then all constituent words, never a partial IPA',async t=>{
 const previous=globalThis.fetch;t.after(()=>{globalThis.fetch=previous;});
 const dictionary={fix:'/fɪks/',a:'/ə/',bug:'/bʌɡ/'};
 globalThis.fetch=async url=>{const parsed=new URL(String(url));const word=decodeURIComponent(parsed.pathname.split('/').at(-1));return {ok:true,json:async()=>parsed.hostname==='api.dictionaryapi.dev'?(dictionary[word]?[{phonetics:[{text:dictionary[word],audio:word+'-uk.mp3'}]}]:[]):{query:{pages:[]}}};};
 assert.equal(await lookupIpa('fix a bug',true),'[fɪks ə bʌɡ]');
 assert.equal(await lookupIpa('fix unknown',true),'');
 assert.equal(await lookupIpa('fix 123',true),'');
 dictionary['fix a bug']='/fɪks ə ˈbʌɡ/';
 assert.equal(await lookupIpa('fix a bug',true),'[fɪks ə ˈbʌɡ]');
});

test('British alternative spelling uses the pronunciation of its equivalent spelling',async t=>{
 const previous=globalThis.fetch;t.after(()=>{globalThis.fetch=previous;});
 globalThis.fetch=async url=>({ok:true,json:async()=>String(url).endsWith('/specialize')?[{phonetics:[{text:'/ˈspeʃəlaɪz/',audio:'specialize-uk.mp3'}]}]:[]});
 assert.equal(await lookupIpa('specialise',true),'[ˈspeʃəlaɪz]');
});
