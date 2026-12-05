const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const root=path.resolve(__dirname,'..');
const guide=fs.readFileSync(path.join(root,'guides/ai-teaching.html'),'utf8');
test('teacher guide includes both languages, four copy targets each, and current downloadable exchange references',()=>{
 for(const lang of ['en','ru']){
  assert.match(guide,new RegExp('id="guide-'+lang+'"'));
  for(let i=1;i<=4;i++){
   assert.match(guide,new RegExp('id="'+lang+'-'+i+'"'));
   assert.match(guide,new RegExp('id="'+lang+'-prompt-'+i+'"'));
   assert.match(guide,new RegExp('data-copy="'+lang+'-prompt-'+i+'"'));
  }
 }
 for(const name of ['profiprofit-exchange-v1-chatgpt.md','profiprofit-exchange-v1.schema.json','profiprofit-exchange-v1.teaching.example.json']){
  assert.ok(fs.statSync(path.join(root,'docs',name)).size>0);
  assert.ok(guide.includes('href="../docs/'+name+'" download="'+name+'"'));
 }
 assert.doesNotMatch(guide,/<script[^>]+src=|<iframe|supabase/i);
 assert.match(guide,/name="referrer" content="no-referrer"/);
 const source=guide.match(/<script>([\s\S]*?)<\/script>/)[1];
 assert.doesNotThrow(()=>new vm.Script(source));
 assert.match(fs.readFileSync(path.join(root,'classroom-app/src/exchange/ExchangeDialogs.tsx'),'utf8'),/\/guides\/ai-teaching\.html\?lang=/);
});
