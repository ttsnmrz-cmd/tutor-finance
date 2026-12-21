import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import {instructionText,readRules} from '../src/exchange/teacherRules.ts';

const source=readFileSync(new URL('../../legacy/js/teacher-ai-rules.js',import.meta.url),'utf8');

function device(rows,id='A',values=new Map()){
 const fields={};
 const calls=[];
 const document={getElementById:name=>fields[name]={querySelectorAll:()=>[],focus(){},addEventListener(type,fn){this[type]=fn;}}};
 const window={currentUser:{id},addEventListener(){},ppSharedMessage:key=>key};
 const controls={offline:false,beforeRead:null};
 const localStorage={getItem:k=>values.get(k)??null,removeItem:k=>values.delete(k)};
 const supabaseClient={from(table){
  assert.equal(table,'teacher_ai_rules');
  return {
   select(columns){
    assert.equal(columns,'rules');
    return {eq:(key,who)=>({maybeSingle:async()=>{
     assert.equal(key,'teacher_id');
     calls.push('read');
     await controls.beforeRead?.();
     if(controls.offline)return {error:Error('offline')};
     return {data:rows.has(who)?{rules:rows.get(who)}:null};
    }})};
   },
   upsert({teacher_id,rules},opt){
    assert.equal(teacher_id,window.currentUser.id);
    assert.equal(opt.onConflict,'teacher_id');
    calls.push(opt.ignoreDuplicates?'seed':'save');
    if(opt.ignoreDuplicates){
     if(controls.offline)return {error:Error('offline')};
     if(!rows.has(teacher_id))rows.set(teacher_id,rules);
     return {};
    }
    return {select:()=>({single:async()=>{
     if(controls.offline)return {error:Error('offline')};
     rows.set(teacher_id,rules);
     return {data:{rules}};
    }})};
   }
  };
 }};
 vm.runInNewContext(source,{window,document,supabaseClient,localStorage});
 return {window,bridge:window.ppTeacherRules,field:fields['teacher-ai-rules'],submit:fields['teacher-ai-save'],status:fields['teacher-ai-status'],insert:fields['teacher-ai-insert'],example:fields['teacher-ai-example'],calls,controls,values};
}

test('standard guide stays byte-identical and a personal section is appended only once',()=>{
 const guide='# ProfiProfit\n\nJSON\n\n';
 assert.equal(instructionText(guide,'  '),guide);
 const output=instructionText(guide,'<b>PPP</b>');
 assert.equal(output.split('## Личные правила преподавателя').length,2);
 assert.match(output,/JSON сохраняют приоритет[\s\S]*<b>PPP<\/b>\n$/);
 assert.equal(instructionText(guide,'<b>PPP</b>'),output);
});

test('one migration, the same saved text on two devices, and clearing across devices',async t=>{
 const rows=new Map();
 const old=new Map([['profiprofit:ai-rules:A','Old text']]);
 const laptop=device(rows,'A',old);
 const tablet=device(rows);
 const before=Object.getOwnPropertyDescriptor(globalThis,'window');
 t.after(()=>{if(before)Object.defineProperty(globalThis,'window',before);else delete globalThis.window;});
 Object.defineProperty(globalThis,'window',{configurable:true,value:tablet.window});
 assert.equal(await readRules(''),'');
 assert.deepEqual(laptop.calls,[],'no background reads');
 await laptop.bridge.open('A');
 assert.equal(laptop.field.value,'Old text');
 assert.deepEqual(laptop.calls,['read','seed','read']);
 assert.equal(old.size,0);
 assert.equal(await readRules('A'),'Old text');
 laptop.example.textContent='One\nTwo';
 laptop.insert.click();laptop.insert.click();
 assert.equal(laptop.field.value,'Old text\nOne\nTwo');
 assert.equal(await readRules('A'),'Old text','unsaved edits must not be exported');
 await laptop.submit.click();
 await tablet.bridge.open('A');
 assert.equal(tablet.field.value,'Old text\nOne\nTwo');
 assert.equal(await readRules('A'),tablet.field.value);
 tablet.field.value='   ';tablet.field.input();
 await tablet.submit.click();
 assert.equal(await laptop.bridge.read('A'),'');
 old.set('profiprofit:ai-rules:A','Stale local text');
 assert.equal(await laptop.bridge.read('A'),'','a legacy copy cannot resurrect cleared rules');
 assert.equal(rows.get('A'),'');
});

test('an existing account value never gets overwritten by a second device’s legacy text',async()=>{
 const rows=new Map([['A','Cloud rules']]);
 const laptop=device(rows,'A',new Map([['profiprofit:ai-rules:A','Other rules']]));
 await laptop.bridge.open('A');
 assert.equal(laptop.field.value,'Cloud rules');
 assert.deepEqual(laptop.calls,['read']);
 assert.equal(laptop.values.get('profiprofit:ai-rules:A'),'Other rules');
 const second=device(rows,'B');
 assert.equal(await second.bridge.read('B'),'');
 await assert.rejects(second.bridge.read('A'),/account changed/);
});

test('failed save keeps unsaved text, and resetting during a read ignores the old account',async()=>{
 const rows=new Map([['A','Saved version'],['B','B rules']]);
 const laptop=device(rows);
 await laptop.bridge.open('A');
 laptop.field.value='Edited version';laptop.field.input();
 laptop.controls.offline=true;
 await laptop.submit.click();
 assert.equal(laptop.status.textContent,'importAI.rulesSaveError');
 assert.equal(laptop.field.value,'Edited version');
 assert.equal(rows.get('A'),'Saved version');
 laptop.controls.offline=false;
 await laptop.submit.click();
 assert.equal(rows.get('A'),'Edited version');

 let release;
 laptop.controls.beforeRead=()=>new Promise(resolve=>{release=resolve;});
 const pending=laptop.bridge.open('A');
 laptop.window.currentUser={id:'B'};
 laptop.bridge.reset();
 assert.equal(laptop.field.value,'');
 release();
 await pending;
 assert.equal(laptop.field.value,'');
 laptop.controls.beforeRead=null;
 await laptop.bridge.open('B');
 assert.equal(laptop.field.value,'B rules');
});

test('a concurrent first visit cannot overwrite the record that won the race',async()=>{
 const rows=new Map();
 const a=device(rows,'A',new Map([['profiprofit:ai-rules:A','One']]));
 const b=device(rows,'A',new Map([['profiprofit:ai-rules:A','Two']]));
 const [one,two]=await Promise.all([a.bridge.read('A'),b.bridge.read('A')]);
 assert.equal(one,two);
 assert.equal(rows.get('A'),one);
});
