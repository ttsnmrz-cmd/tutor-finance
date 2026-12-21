import test from 'node:test';
import assert from 'node:assert/strict';
import {instructionText,readRules,saveRules} from '../src/exchange/teacherRules.ts';

test('standard guide stays byte-identical and a personal section is appended only once',()=>{
 const guide='# ProfiProfit\n\nJSON\n\n';
 assert.equal(instructionText(guide,'  '),guide);
 const output=instructionText(guide,'<b>PPP</b>');
 assert.equal(output.split('## Личные правила преподавателя').length,2);
 assert.match(output,/JSON сохраняют приоритет[\s\S]*<b>PPP<\/b>\n$/);
 assert.equal(instructionText(guide,'<b>PPP</b>'),output);
});

test('rules are scoped to a teacher, clearable and unavailable without an account',t=>{
 const values=new Map();
 const original=Object.getOwnPropertyDescriptor(globalThis,'localStorage');
 t.after(()=>{if(original)Object.defineProperty(globalThis,'localStorage',original);else delete globalThis.localStorage;});
 Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{getItem:k=>values.get(k),setItem:(k,v)=>values.set(k,v),removeItem:k=>values.delete(k)}});
 assert.equal(saveRules('A','PPP'),true);
 assert.equal(readRules('B'),'');
 assert.equal(saveRules('','PPP'),false);
 assert.equal(readRules('A'),'PPP');
 saveRules('A','   ');
 assert.equal(values.size,0);
 Object.defineProperty(globalThis,'localStorage',{configurable:true,get(){throw Error('disabled');}});
 assert.equal(readRules('B'),null);
 assert.equal(saveRules('B','PPP'),false);
});
