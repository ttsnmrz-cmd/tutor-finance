import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import {instructionText,readRules} from '../src/exchange/teacherRules.ts';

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
 const fields={},events={};
 const document={getElementById:id=>fields[id]={querySelectorAll:()=>[],addEventListener:(type,fn)=>events[type]=fn}};
 const window={currentUser:{id:'A'},addEventListener(){},ppSharedMessage:id=>id};
 vm.runInNewContext(readFileSync(new URL('../../legacy/js/teacher-ai-rules.js',import.meta.url),'utf8'),{window,document,localStorage});
 const field=fields['teacher-ai-rules'];
 window.ppTeacherRules.load('A');
 field.value='PPP';
 events.input();
 assert.equal(readRules('A'),'');
 events.click();
 assert.equal(readRules('A'),'PPP');
 window.currentUser={id:'B'};
 events.click();
 assert.equal(field.value,'');
 assert.equal(readRules('B'),'');
 window.ppTeacherRules.load('B');
 assert.equal(field.value,'');
 window.currentUser={id:'A'};
 window.ppTeacherRules.load('A');
 assert.equal(field.value,'PPP');
 field.value='   ';
 events.click();
 assert.equal(values.size,0);
 Object.defineProperty(globalThis,'localStorage',{configurable:true,get(){throw Error('disabled');}});
 assert.equal(readRules('B'),null);
});
