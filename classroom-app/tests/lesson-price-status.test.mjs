import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
const source=readFileSync(new URL('../../legacy/js/lessons.js',import.meta.url),'utf8');
const helpers=source.slice(source.indexOf('function syncLessonPriceStatus(){'),source.indexOf('let lessonDatePickerMonth=null;'));
test('no charge displays zero while preserving a custom stored tariff across reopening and status changes',()=>{
 const price={value:'',dataset:{},disabled:false},status={value:'conducted'},student={value:'student:1'};
 const document={getElementById:id=>({'edit-price':price,'edit-status':status,'edit-student':student,'edit-id':{value:''}}[id]||null)};
 const api=runInNewContext(helpers+';({initLessonPriceStatus,syncLessonPriceStatus,updateNewLessonPrice,lessonPriceForSave})',{document,lessons:[],students:[],studentById:()=>({currency:'RUB'}),currencyCode:value=>value||'BYN',money:(v,c)=>v+' '+(c||'BYN'),moneyTotals:()=>'',calendarText:()=>''});
 api.initLessonPriceStatus(42.5);status.value='cancelled_free';status.onchange();
 assert.equal(price.value,'0');assert.equal(price.disabled,true);assert.equal(api.lessonPriceForSave(),42.5);
 api.initLessonPriceStatus(42.5);assert.equal(price.value,'0');assert.equal(api.lessonPriceForSave(),42.5);
 status.value='conducted';status.onchange();assert.equal(price.value,'42.5');assert.equal(price.disabled,false);
 price.value='0';status.value='cancelled_free';status.onchange();status.value='pending';status.onchange();assert.equal(price.value,'0');
 status.value='cancelled_free';api.initLessonPriceStatus('');api.updateNewLessonPrice(35);assert.equal(price.value,'0');assert.equal(api.lessonPriceForSave(),35);
 student.value='group:1';status.value='conducted';status.onchange();assert.equal(price.value,'35');assert.equal(price.disabled,true);
});

test('student price dialog has explicit cancel, new-only and scheduled options before any mutation',async()=>{
 const studentsSource=readFileSync(new URL('../../legacy/js/students.js',import.meta.url),'utf8');
 const save=studentsSource.slice(studentsSource.indexOf('async function saveStudent(){'),studentsSource.indexOf('async function copyTelegramStudentLink'));
 for(const choice of ['cancel','new','future']){
  const fields={id:'student1',name:'Testing',email:'',telegram:'',price:'0',currency:'BYN',timezone:'Europe/Minsk',meet:''};
  const calls=[],dialogs=[],errors=[];
  const document={documentElement:{lang:'en'},getElementById:id=>({value:fields[id.replace('student-edit-','')]??'',checked:false})};
  const run=runInNewContext(save+';saveStudent',{document,currencyCode:v=>v||'BYN',isCurrencyCode:v=>['BYN','RUB','PLN','EUR','USD'].includes(v),money:(v,c)=>v+' '+(c||'BYN'),students:[{id:'student1',name:'Testing',price:40}],lessons:[{id:'future',student_id:'student1',date:'2026-12-04'},{id:'past',student_id:'student1',date:'2026-12-02'}],headers:{},homeworkText:en=>en,ppAskDialog:async(...args)=>{assert.equal(calls.length,0);dialogs.push(args);return choice;},db:async(url,options)=>{calls.push([url,JSON.parse(options.body)]);},localISO:()=> '2026-12-03',lessonMembersForStudent:()=>[],closeModal(){},loadData:async()=>{},renderStudents(){},showError:e=>errors.push(e.message)});
  await run();
  assert.equal(errors.length,0);
  assert.equal(dialogs.length,1);assert.equal(Array.from(dialogs[0][2],x=>x.value).join(','),'cancel,new,future');
  if(choice==='cancel')assert.equal(calls.length,0);
  else {assert.equal(calls[0][0],'/students?id=eq.student1');assert.equal(calls[0][1].price,0);assert.equal(calls.length,choice==='future'?2:1);if(choice==='future')assert.equal(calls[1][0],'/lessons?id=eq.future');}
 }
});


test('student lesson count excludes future, cancelled, rescheduled and pending lessons',()=>{
 const studentsSource=readFileSync(new URL('../../legacy/js/students.js',import.meta.url),'utf8');
 const helpers=studentsSource.slice(studentsSource.indexOf('function countConductedStudentLessons('),studentsSource.indexOf('function studentStats('));
 const now=Date.parse('2026-12-04T12:00:00Z');
 const count=runInNewContext(helpers+';countConductedStudentLessons',{lessonEndTimestamp:l=>l.end});
 const past=now-3600000,future=now+3600000;
 assert.equal(count([{status:'conducted',end:past},{status:'conducted',end:now},{status:'conducted',end:future},{status:'conducted',end:null},{status:'pending',end:past},{status:'scheduled',end:future},{status:'rescheduled',end:past},{status:'cancelled_charge',end:past},{status:'cancelled_free',end:past}],now),2);
 assert.match(studentsSource,/<p class="native-student-completed"><span data-student-message="students\.completed">[^<]+<\/span>: <strong>'\+countConductedStudentLessons\(st\.ls\)/);
 const catalogs=Object.fromEntries(['ru','en','pl'].map(locale=>[locale,JSON.parse(readFileSync(new URL('../../localization/'+locale+'.json',import.meta.url),'utf8'))]));
 assert.equal(catalogs.en['students.completed'],'Completed lessons');
 assert.equal(catalogs.ru['students.completed'],'Проведённые занятия');
 assert.ok(catalogs.pl['students.completed']);
});
