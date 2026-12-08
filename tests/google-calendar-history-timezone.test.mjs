import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import fs from 'node:fs';
const app=fs.readFileSync(new URL('../legacy/js/app.js',import.meta.url),'utf8');
const students=fs.readFileSync(new URL('../legacy/js/students.js',import.meta.url),'utf8');
function slice(source,start,end){const a=source.indexOf(start),b=source.indexOf(end,a);assert.ok(a>=0&&b>a);return source.slice(a,b);}
function context(tz,rows){
 const ctx=vm.createContext({rows,timezone:tz,window:{},esc:String,displayTime:String,studentStats:()=>({ls:rows}),studentLessonStatusClass:()=>'',studentLessonStatusText:()=>'',studentLessonHistoryAmount:()=>'',nativeStudentDetailTab:'overview',nativeLessonDateFilter:'all',nativeLessonStatusFilter:'all',isValidTimezone:z=>{try{new Intl.DateTimeFormat('en',{timeZone:z});return true;}catch{return false;}},getTeacherTimezone:()=>tz});
 vm.runInContext(slice(app,'function datePartsInTimezone(','function dateAtLocalNoon('),ctx);
 vm.runInContext(slice(students,'function nativeStudentLessonRows(','function nativeStudentPaymentRows('),ctx);
 return ctx;
}
test('UTC imported and existing Minsk lessons use the teacher zone without changing source rows',()=>{
 const rows=[{id:19,date:'2026-12-10',time:'13:00',timezone:'UTC',status:'cancelled_free'},{id:18,date:'2026-12-08',time:'11:00',timezone:'UTC',status:'pending'},{id:20,date:'2026-12-07',time:'14:00',timezone:'Europe/Minsk',status:'conducted'}];
 const original=JSON.stringify(rows);
 for(const [tz,expected] of [['Europe/Minsk',['16:00','14:00','14:00']],['Europe/Warsaw',['14:00','12:00','12:00']]]){
  const c=context(tz,rows),html=vm.runInContext('nativeStudentLessonRows({id:1})',c);
  for(let i=0;i<rows.length;i++)assert.ok(html.includes(rows[i].date+' · '+expected[i]));
 }
 assert.equal(JSON.stringify(rows),original);
});
test('teacher timezone converts date across midnight and orders by real instant',()=>{
 const rows=[{id:1,date:'2026-12-10',time:'22:30',timezone:'UTC',status:'pending'},{id:2,date:'2026-12-11',time:'00:15',timezone:'Europe/Minsk',status:'pending'}];
 const c=context('Europe/Minsk',rows),html=vm.runInContext('nativeStudentLessonRows({id:1})',c);
 assert.ok(html.includes('2026-12-11 · 01:30'));
 assert.ok(html.indexOf('data-lesson-id="1"')<html.indexOf('data-lesson-id="2"'));
});
