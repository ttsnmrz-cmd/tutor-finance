import {readFileSync} from 'node:fs';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';

const read=name=>readFileSync(new URL('../legacy/js/'+name,import.meta.url),'utf8');
const source=read('calendar-live-entry.p0-20261214.js');
const start=Date.parse('2026-12-26T14:00:00Z'), minute=60000;
const row=(id=1,at=start,more={})=>({id,date:new Date(at).toISOString().slice(0,10),student:'Student '+id,student_id:'student-'+id,status:'pending',duration:60,at,...more});
function load(lessons,now,{storage=new Map(),sessionState='active'}={}){
 const window={},receipts=[];
 let clock=now,state=sessionState;
 const selector=source.slice(source.indexOf('const startedHere='),source.indexOf('window.openCalendarLivePicker='));
 const ctx=vm.createContext({window,lessons,groups:[],Date:class extends Date{static now(){return clock;}},
  lessonTimestamp:l=>l.at,lessonTitle:l=>l.student,lessonDateTimeInTimezone:l=>({time:new Date(l.at).toISOString().slice(11,16)}),
  getTeacherTimezone:()=> 'UTC',tr:en=>en,
  sessionStorage:{getItem:k=>storage.get(k),setItem:(k,v)=>storage.set(k,v),removeItem:k=>storage.delete(k)},
  supabaseClient:{from:table=>{assert.equal(table,'live_sessions');let filters={};return {select(field){assert.equal(field,'status');return this;},
    eq(key,value){filters[key]=value;return this;},maybeSingle(){receipts.push(filters);return {data:{status:state},error:null};}}}}
 });
 vm.runInContext(selector,ctx);
 window.openCalendarLivePicker=(_,selection)=>selection;
 return {ctx,window,storage,receipts,time:v=>{clock=v;},state:v=>{state=v;}};
}
test('production and canonical versions keep the same behavior',()=>{
 assert.equal(source,read('calendar-live-entry.js'));
});
test('shows at -10m, on the minute, and +1m; hides at scheduled end',()=>{
 const f=load([row()],start-10*minute-1);
 assert.equal(f.window.ppUpcomingLesson('m').label,undefined);
 assert.equal(f.window.ppUpcomingLesson('m').delay,1);
 for(const offset of [-10,0,1,59]){
  f.time(start+offset*minute);
  assert.equal(f.window.ppUpcomingLesson('m').open().id,1);
 }
 f.time(start+60*minute);
 assert.equal(f.window.ppUpcomingLesson('m').label,undefined);
});
test('back-to-back lessons: at 14:59 the current slot wins; at 15:00 the next wins',()=>{
 const f=load([row(),row(2,start+60*minute)],start+59*minute);
 assert.equal(f.window.ppUpcomingLesson('m').open().id,1);
 f.time(start+60*minute);
 assert.equal(f.window.ppUpcomingLesson('m').open().id,2);
});
test('already-opened slot is excluded after refresh, but a reschedule is not',()=>{
 const f=load([row()],start+minute);
 f.ctx.rememberCalendarEntry(1);
 assert.equal(f.window.ppUpcomingLesson('m').label,undefined);
 const refreshed=load([row()],start+minute,{storage:f.storage});
 assert.equal(refreshed.window.ppUpcomingLesson('m').label,undefined);
 const moved=load([row(1,start+5*minute)],start+minute,{storage:f.storage});
 assert.equal(moved.window.ppUpcomingLesson('m').open().id,1);
});
test('cancelled, moved-out, completed and invalid slots are never offered',()=>{
 const f=load(['cancelled_free','cancelled_charge','rescheduled','conducted','completed'].map((status,i)=>row(i,start,{status})).concat(row(10,start,{at:NaN})),start+minute);
 assert.equal(f.window.ppUpcomingLesson('m').label,undefined);
});
test('a started lesson blocks the next until server-confirmed completion',async()=>{
 const f=load([row(),row(2,start+60*minute)],start+60*minute);
 f.ctx.rememberActiveCalendarEntry('teacher','previous-session');
 assert.equal(await f.ctx.materialsHasUnfinishedLesson('teacher','upcoming-session'),true);
 assert.equal(f.receipts.length,1);
 assert.equal(f.receipts[0].id,'previous-session');
 assert.equal(f.receipts[0].teacher_id,'teacher');
 assert.equal(await f.ctx.materialsHasUnfinishedLesson('teacher','previous-session'),false);
 assert.equal(await f.ctx.materialsHasUnfinishedLesson('another-teacher','upcoming-session'),false);
 f.state('completed');
 assert.equal(await f.ctx.materialsHasUnfinishedLesson('teacher','upcoming-session'),false);
 assert.equal(f.storage.has('profiprofit:materials-opened-active-lesson'),false);
 assert.equal(await f.ctx.materialsHasUnfinishedLesson('teacher','upcoming-session'),false);
 assert.equal(f.receipts.length,2);
 assert.equal(f.window.ppUpcomingLesson('m').open().id,2);
});
test('remembering an already opened snapshot is safe before calendar data loads',()=>{
 const ctx=vm.createContext({window:{},tr:en=>en});
 const selector=source.slice(source.indexOf('const startedHere='),source.indexOf('window.openCalendarLivePicker='));
 vm.runInContext(selector,ctx);
 assert.doesNotThrow(()=>ctx.rememberCalendarEntry(42));
});
