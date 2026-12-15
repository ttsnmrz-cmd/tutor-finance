import assert from 'node:assert/strict';
import {test} from 'node:test';
import {captureVocabularyWord,importVocabularyWords,saveSelectedVocabulary} from '../src/builder/vocabularyCapture.ts';
function mock(initial=[]){
 let words=structuredClone(initial),revision=0,conflict=false,lost=false;
 const client={async rpc(name,p){
  assert.equal(p.p_access_token,'token');
  if(name==='get_secure_student_vocabulary')return {data:{revision,words:structuredClone(words)}};
  if(name==='add_secure_student_vocabulary_word'){
   if(!words.some(w=>w.word.toLowerCase()===p.p_word.toLowerCase())){words.push({word:p.p_word,ipa:'',translation:''});revision++;}
   return {data:revision};
  }
  if(name==='save_secure_student_vocabulary'){
   if(conflict){conflict=false;words.push({word:'other',ipa:'[ʌðə]',translation:'другой'});revision++;}
   if(p.p_expected_revision!==revision)return {error:{code:'PT409'}};
   words=structuredClone(p.p_words);revision++;
   if(lost){lost=false;throw Error('lost response');}
   return {data:revision};
  }
  throw Error('unexpected RPC '+name);
 }};
 return {client,get words(){return words;},conflict(){conflict=true;},lost(){lost=true;}};
}
const ipa=async(word,british)=>{assert.equal(british,true);return '[siːt]';};
test('capture includes British IPA in the saved word',async()=>{const m=mock();await captureVocabularyWord(m.client,'token','seat',ipa);assert.deepEqual(m.words,[{word:'seat',ipa:'[siːt]',translation:''}]);});
test('existing translation is preserved and empty IPA filled without duplicates',async()=>{const m=mock([{word:'Seat',ipa:'',translation:'сиденье'}]);await captureVocabularyWord(m.client,'token','seat',ipa);await captureVocabularyWord(m.client,'token','SEAT',async()=> '[other]');assert.deepEqual(m.words,[{word:'Seat',ipa:'[siːt]',translation:'сиденье'}]);});
test('lookup failure still saves the word',async()=>{const m=mock();await captureVocabularyWord(m.client,'token','seat',async()=>{throw Error('offline');});assert.deepEqual(m.words,[{word:'seat',ipa:'',translation:''}]);});
test('revision conflict preserves another device edit',async()=>{const m=mock();m.conflict();await captureVocabularyWord(m.client,'token','seat',ipa);assert.equal(m.words.length,2);assert.equal(m.words[0].word,'other');assert.equal(m.words[1].ipa,'[siːt]');});
test('lost committed response does not duplicate',async()=>{const m=mock();m.lost();await captureVocabularyWord(m.client,'token','seat',ipa);assert.equal(m.words.length,1);assert.equal(m.words[0].ipa,'[siːt]');});

test('bulk import keeps personal edits, fills missing fields, and retries conflicts',async()=>{const m=mock([{word:'Seat',ipa:'',translation:'my translation'}]);m.conflict();const incoming=[{word:'seat',ipa:'[siːt]',translation:'new translation'},{word:'gate',ipa:'[ɡeɪt]',translation:'выход'}];await importVocabularyWords(m.client,'token',incoming);await importVocabularyWords(m.client,'token',incoming);assert.equal(m.words.length,3);assert.deepEqual(m.words[0],{word:'Seat',ipa:'[siːt]',translation:'my translation'});assert.equal(m.words[1].word,'other');assert.equal(m.words[2].word,'gate');});

test('scoped capture uses source RPC even when a word already has IPA',async()=>{const calls=[];const client={async rpc(name,p){calls.push([name,p]);return {data:2};}};const source={kind:'lesson',ref:'session',snapshotId:'snapshot'};await captureVocabularyWord(client,'token','seat',ipa,source);assert.deepEqual(calls,[['capture_secure_student_vocabulary_words',{p_access_token:'token',p_words:[{word:'seat',ipa:'[siːt]',translation:''}],p_source_kind:'lesson',p_source_ref:'session',p_snapshot_id:'snapshot'}]]);});
test('homework import deduplicates entries and sends explicit source',async()=>{const calls=[];const client={async rpc(name,p){calls.push([name,p]);return {data:1};}};const n=await importVocabularyWords(client,'token',[{word:'Seat',ipa:'',translation:'my translation'},{word:'seat',ipa:'[siːt]',translation:'other'}],{kind:'homework',ref:'assignment'});assert.equal(n,2);assert.deepEqual(calls,[['capture_secure_student_vocabulary_words',{p_access_token:'token',p_words:[{word:'Seat',ipa:'[siːt]',translation:'my translation'}],p_source_kind:'homework',p_source_ref:'assignment',p_snapshot_id:null}]]);});
test('only missing RPC permits old-server fallback; denied source never writes unscoped',async()=>{const source={kind:'homework',ref:'assignment'},m=mock();const denied={async rpc(name){assert.equal(name,'capture_secure_student_vocabulary_words');return {error:{code:'42501'}};}};await assert.rejects(()=>captureVocabularyWord(denied,'token','seat',ipa,source),{code:'42501'});const old={async rpc(name,p){if(name==='capture_secure_student_vocabulary_words')return {error:{code:'PGRST202'}};return m.client.rpc(name,p);}};await captureVocabularyWord(old,'token','seat',ipa,source);assert.deepEqual(m.words,[{word:'seat',ipa:'[siːt]',translation:''}]);});

const noLookup=async()=>'';
test('quick translation saves a selected phrase without creating a duplicate',async()=>{const m=mock();await saveSelectedVocabulary(m.client,'token','pick  up','забирать','',undefined,noLookup);await saveSelectedVocabulary(m.client,'token','PICK UP','забирать','забирать',undefined,noLookup);assert.deepEqual(m.words,[{word:'pick up',ipa:'',translation:'забирать'}]);});
test('quick edit explicitly replaces only the selected translation and preserves IPA',async()=>{const m=mock([{word:'Seat',ipa:'[siːt]',translation:'old'},{word:'gate',ipa:'',translation:'exit'}]);await saveSelectedVocabulary(m.client,'token','seat','сиденье','old',undefined,noLookup);assert.deepEqual(m.words,[{word:'Seat',ipa:'[siːt]',translation:'сиденье'},{word:'gate',ipa:'',translation:'exit'}]);});
test('quick edit refuses a stale translation',async()=>{const m=mock([{word:'seat',ipa:'',translation:'newer edit'}]);await assert.rejects(()=>saveSelectedVocabulary(m.client,'token','seat','my edit','old',undefined,noLookup),/conflict/);assert.equal(m.words[0].translation,'newer edit');});

test('quick translation uses the existing scoped homework source RPC',async()=>{const m=mock(),calls=[];const client={async rpc(name,p){if(name==='capture_secure_student_vocabulary_words'){calls.push(p);await importVocabularyWords(m.client,p.p_access_token,p.p_words);return {data:(await m.client.rpc('get_secure_student_vocabulary',{p_access_token:'token'})).data.revision};}return m.client.rpc(name,p);}};await saveSelectedVocabulary(client,'token','pick up','забирать','',{kind:'homework',ref:'assignment'},noLookup);assert.deepEqual(calls,[{p_access_token:'token',p_words:[{word:'pick up',ipa:'',translation:'забирать'}],p_source_kind:'homework',p_source_ref:'assignment',p_snapshot_id:null}]);assert.equal(m.words[0].translation,'забирать');});
test('quick edit does not refill a translation concurrently cleared during source capture',async()=>{const m=mock([{word:'seat',ipa:'[siːt]',translation:'old'}]);const client={async rpc(name,p){if(name==='capture_secure_student_vocabulary_words'){await m.client.rpc('save_secure_student_vocabulary',{p_access_token:'token',p_expected_revision:0,p_words:[{word:'seat',ipa:'[siːt]',translation:''}]});await importVocabularyWords(m.client,p.p_access_token,p.p_words);return {data:1};}return m.client.rpc(name,p);}};await assert.rejects(()=>saveSelectedVocabulary(client,'token','seat','my edit','old',{kind:'homework',ref:'assignment'},noLookup),/conflict/);assert.equal(m.words[0].translation,'');});
