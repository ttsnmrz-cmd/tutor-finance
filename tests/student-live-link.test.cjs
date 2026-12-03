const assert = require('node:assert/strict');
const {readFileSync} = require('node:fs');
const test = require('node:test');
const vm = require('node:vm');

const app = readFileSync(require.resolve('../legacy/js/app.js'), 'utf8');
const entry = app.slice(app.indexOf('async function openPublicCalendarLesson('), app.indexOf('let publicQuickActionsLoading='));

for (const [label, search, status, expected] of [
 ['UUID link cannot enter protected live session', '?student=synthetic', 'active', 'notice'],
 ['PIN-style cabinet without a token cannot enter live', '', 'active', 'notice'],
 ['personal student link enters the active session', '?token=synthetic', 'active', 'material'],
 ['UUID link can still open completed material', '?student=synthetic', 'completed', 'material'],
]) {
 test(label, async () => {
  const calls = [];
  const context = {
   URLSearchParams, location:{search}, window:{getLanguage:()=> 'en'},
   publicStudentCalendarLessons:[{id:1}], publicStudentLiveStatuses:new Map([['1',{status,has_material:true}]]),
   ppNotify:message=>calls.push(['notice',message]),
   ppStudentRpc:async()=>({data:{status,plan:{}},error:null}),
   sessionStorage:{setItem(){}}, showPublicLessonMaterial:()=>calls.push(['material']),
  };
  await vm.runInNewContext(entry+'\nopenPublicCalendarLesson(0)', context);
  assert.equal(calls.length, 1);
  assert.equal(calls[0][0], expected);
  if(expected==='notice')assert.match(calls[0][1], /personal student link/);
 });
}
