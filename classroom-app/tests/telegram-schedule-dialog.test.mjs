import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
const source=readFileSync(new URL('../../legacy/js/app.js',import.meta.url),'utf8');
const catalog=JSON.parse(readFileSync(new URL('../../localization/en.json',import.meta.url)));
const helpers=source.slice(source.indexOf('function calendarText('),source.indexOf('async function calendarConfirm('))+source.slice(source.indexOf('function telegramScheduleRecipients('),source.indexOf('function closeLessonModal(){'));
test('schedule prompts only for connected students who opted in, including mixed groups',async()=>{
 const students=[{id:'a',telegram_chat_id:1,telegram_notify_changes:true},{id:'b',telegram_chat_id:2,telegram_notify_changes:false},{id:'c',telegram_chat_id:null,telegram_notify_changes:true},{id:'d',telegram_chat_id:4,telegram_notify_changes:null}];
 const group={id:5,group_id:'g',date:'2026-12-02',time:'10:00'};
 const lessons=[{id:1,student_id:'a'},{id:2,student_id:'b'},{id:3,student_id:'c'},{id:4,student_id:'d'},group];
 let prompts=0;const sends=[];let decision='send';
 const api=runInNewContext(helpers+';({askTelegramChangeNotification,telegramDeletionSnapshot,notifyEligibleLessonChanges})',{students,lessons,lessonMembersFor:()=>students.map(s=>({student_id:s.id})),window:{ppSharedMessage:id=>catalog[id]},ppAskDialog:async()=>{prompts++;return decision;},supabaseClient:{functions:{invoke:async(name,req)=>{sends.push(req.body);return {data:{},error:null};}}},showNotificationResult:()=>{}});
 assert.equal(await api.askTelegramChangeNotification('created',lessons.slice(1,4)),false);assert.equal(prompts,0);
 await api.notifyEligibleLessonChanges([2,3,4],'created');assert.equal(prompts,0);assert.equal(sends.length,0);
 await api.notifyEligibleLessonChanges([1,2,5],'updated');assert.equal(prompts,1);assert.equal(sends.length,1);assert.equal(JSON.stringify(sends[0].lesson_ids),'["1","5"]');
 assert.equal(JSON.stringify(api.telegramDeletionSnapshot(group).student_ids),'["a"]');
 decision='skip';await api.notifyEligibleLessonChanges([1],'cancelled');assert.equal(prompts,2);assert.equal(sends.length,1);
});
