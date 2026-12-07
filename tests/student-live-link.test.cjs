const assert = require('node:assert/strict');
const {readFileSync} = require('node:fs');
const test = require('node:test');
const vm = require('node:vm');

const app = readFileSync(require.resolve('../legacy/js/app.js'), 'utf8');
const conditionalReader = app.slice(app.indexOf('const ppLiveMaterialVersions='), app.indexOf('function ppConditionalStudentReader('));
const entry = app.slice(app.indexOf('async function openPublicCalendarLesson('), app.indexOf('let publicQuickActionsLoading='));

const eligibility = app.slice(app.indexOf('function ppIsCurrentActiveLesson('), app.indexOf('// Polling cadence only:'));

for (const [label, search, status, expected, ageMinutes=5, snapshot=true, joinOnly=false] of [
 ['UUID link cannot enter protected live session', '?student=synthetic', 'active', 'notice'],
 ['PIN-style cabinet without a token cannot enter live', '', 'active', 'notice'],
 ['personal student link enters the active session', '?token=synthetic', 'active', 'material'],
 ['UUID link can still open completed material', '?student=synthetic', 'completed', 'material'],
 ['completed lesson cannot be opened through Join', '?token=synthetic', 'completed', null, 90, true, true],
 ['stale active lesson cannot be opened', '?token=synthetic', 'active', null, 1440],
 ['completed lesson without a saved snapshot is unavailable', '?token=synthetic', 'completed', null, 90, false],
]) {
 test(label, async () => {
  const calls = [];
  const context = {
   URLSearchParams, location:{search}, window:{getLanguage:()=> 'en'},
   publicStudentCalendarLessons:[{id:1}],publicStudentLessons:[{id:1,duration:60,status:'pending'}],lessonTimestamp:()=>Date.now()-ageMinutes*60000, publicStudentLiveStatuses:new Map([['1',{status,has_material:true}]]),
   ppNotify:message=>calls.push(['notice',message]),
   ppStudentRpc:async(_name,args)=>{assert.equal(args.p_if_version,null);return {data:{version:'test',changed:true,data:{status,plan:{},snapshot_id:snapshot?'snapshot-fixture':null}},error:null};},
   sessionStorage:{setItem(){},removeItem(){}}, showPublicLessonMaterial:()=>calls.push(['material']),
  };
  await vm.runInNewContext(conditionalReader+eligibility+entry+'\nopenPublicCalendarLesson(0,'+joinOnly+')', context);
  assert.equal(calls.length, expected?1:0);
  if(!expected)return;
  assert.equal(calls[0][0], expected);
  if(expected==='notice')assert.match(calls[0][1], /personal student link/);
 });
}
