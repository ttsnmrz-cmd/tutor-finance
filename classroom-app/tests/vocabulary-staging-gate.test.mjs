import assert from 'node:assert/strict';import {test} from 'node:test';import {localVocabularyV2Enabled as enabled} from '../src/builder/vocabularyStagingGate.ts';
test('explicit build opt-in and both endpoints loopback',()=>{assert.equal(enabled('1','http://localhost:8000','http://127.0.0.1:54321'),true);assert.equal(enabled('1','http://[::1]:8000','http://[::1]:54321'),true);for(const args of [[undefined,'http://localhost','http://localhost'],['1','https://profiprofit.com','http://localhost'],['1','http://localhost','https://prod.supabase.co'],['1','http://localhost','https://localhost.evil.test'],['1','http://localhost',undefined],['1','file:///','http://localhost'],['1','http://localhost','http://user:pass@localhost']])assert.equal(enabled(...args),false);});
test('isolated Pages route requires the exact staging API and build flag',()=>{
 const ui='https://ttsnmrz-cmd.github.io',api='https://ffwhgvhdrsbyqcxtwris.supabase.co',path='/profiprofit-staging/vocabulary/';
 for(const url of [api,api+'/'])assert.equal(enabled('1',ui,url,path),true);
 for(const args of [[undefined,ui,api,path],['1',ui,api,'/profiprofit-staging/diagnostics/'],['1',ui,api+'.invalid',path],['1',ui,'https://dmasuczggcxzrxasgoov.supabase.co',path],['1',ui+'.invalid',api,path],['1',ui,'http://localhost',path],['1','http://localhost',api,path]])assert.equal(enabled(...args),false);
});
