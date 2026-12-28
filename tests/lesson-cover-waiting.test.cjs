const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const app=fs.readFileSync(require.resolve('../legacy/js/app.js'),'utf8');
const wait=app.slice(app.indexOf('function ppStudentVideoOptions('),app.indexOf('async function openPublicCalendarLesson('));

function fixture(video=false){
 const calls=[],statuses=new Map(),storage=new Map();
 let response={status:'ready',cover:null};
 const element=()=>({append(){},setAttribute(){},showModal(){},close(){},remove(){},replaceChildren(){}});
 const env={
  URLSearchParams,location:{search:'?token=demo'},document:{createElement:element,body:element()},
  window:{ppSharedMessage:id=>id,mountProfiProfitCover:(_,cover)=>{calls.push(cover.title);return ()=>{};}},
  ppCanOpenNotebook:()=>false,publicStudentLiveStatuses:statuses,
  publicStudentLessons:[{id:10}],lessonTimestamp:()=>42,
  sessionStorage:{setItem:(k,v)=>storage.set(k,v),removeItem:k=>storage.delete(k)},
  supabaseClient:{rpc:async(name,args)=>{
   assert.equal(name,'get_secure_student_lesson_cover');
   assert.deepEqual(args,{p_access_token:'demo',p_calendar_lesson_id:10});
   calls.push('projection');return {data:await response};
  }},
  ppIsCurrentActiveLesson:()=>statuses.get('10')?.status==='active',
  ppLoadStudentLiveMaterial:async()=>{calls.push('full');return {data:{status:'active',plan:{}}};},
  showPublicLessonMaterial:()=>calls.push('mounted')
 };
 if(video)env.window.mountProfiProfitStudentVideo=(_host,_client,options)=>{
  calls.push(options);return ()=>calls.push('video closed');
 };
 const api=new Function(...Object.keys(env),'let ppWaitingLesson=null;'+wait+
  ';return {open:()=>ppWaitForLesson("student",10),current:()=>ppWaitingLesson}')(...Object.values(env));
 return {...api,storage,calls,set:(status,cover,version)=>{statuses.set('10',{status,cover_version:version});response={status,cover};},defer:value=>response=value};
}
const flush=()=>new Promise(resolve=>setImmediate(resolve));
test('Waiting room only mounts device check and closes it before the active lesson',async()=>{
 const x=fixture(true);x.open();await flush();
 assert.deepEqual(x.calls,['projection',{lessonId:10,studentId:'student',accessToken:'demo',startsAt:42,active:false}]);
 x.set('active');await x.current().refresh();
 assert.deepEqual(x.calls.slice(-3),['full','video closed','mounted']);
});
test('No assignment, assignment, unchanged status, replacement and confirmed start',async()=>{
 const x=fixture();x.open();await flush();
 assert.deepEqual(x.calls,['projection']);
 x.set('ready',{title:'First'},1);await x.current().refresh();await x.current().refresh();
 x.set('ready',{title:'Second'},2);await x.current().refresh();
 assert.deepEqual(x.calls,['projection','projection','First','projection','Second']);
 x.set('active');await x.current().refresh();
 assert.deepEqual(x.calls.slice(-3),['projection','full','mounted']);
 assert.equal(x.current(),null);
 assert.equal(JSON.parse(x.storage.get('pp-student-live-lesson')).waiting,undefined);
});
test('Stale activation cannot open a closed or cancelled waiting room',async()=>{
 const x=fixture();let release;
 x.set('active');x.defer(new Promise(r=>release=r));x.open();
 x.set('cancelled');await x.current().refresh();release({status:'active'});await flush();
 assert.deepEqual(x.calls,['projection']);assert.equal(x.storage.size,0);
});
test('Status alone never opens content and denial clears restoration',async()=>{
 const x=fixture();x.set('active');x.defer({status:'ready',cover:null});x.open();await flush();
 assert.deepEqual(x.calls,['projection']);assert.equal(JSON.parse(x.storage.get('pp-student-live-lesson')).waiting,true);
 x.defer(null);await x.current().refresh(true);assert.equal(x.storage.size,0);
});
test('The teacher can assign without starting, and start without reassigning',async()=>{
 const source=fs.readFileSync(require.resolve('../legacy/js/calendar-live-entry.js'),'utf8');
 const fn=source.slice(source.indexOf('window.confirmCalendarLiveSession=async'),source.lastIndexOf('sync();'));
 const calls=[],picker={dataset:{calendarId:'10',sessionId:'session',assigned:'plan'},classList:{add(){}}};
 const env={window:{},document:{getElementById:()=>({value:'plan'})},modal:()=>picker,tr:s=>s,launchCalendarMaterial:()=>calls.push('launch'),
  hideCalendarLivePicker:()=>picker.classList.add('hidden'),
  supabaseClient:{rpc:async name=>{calls.push(name);return {data:'session'};},
   from:()=>({select:()=>({eq:()=>({single:async()=>({data:{material_plan_id:'plan',material_snapshot_id:'snap'}})})})})}};
 const confirm=new Function(...Object.keys(env),'let pending=false,changingSession=null;'+fn+';return window.confirmCalendarLiveSession')(...Object.values(env));
 await confirm(true);assert.deepEqual(calls,['prepare_calendar_live_session']);
 await confirm();assert.deepEqual(calls,['prepare_calendar_live_session','start_calendar_live_session','launch']);
});

test('Preview Start lesson survives scheduled start and prefers ongoing over upcoming',()=>{
 const source=fs.readFileSync(require.resolve('../legacy/js/calendar-live-entry.js'),'utf8');
 const fn=source.slice(source.indexOf('function scheduled('),source.indexOf('window.openCalendarLivePicker=async'));
 const now=Date.parse('2026-12-28T10:00:00Z'),calls=[];
 const current={id:1,date:'2026-12-28',start:now-600000,duration:30,status:'pending',student:'Current'};
 const future={id:2,date:'2026-12-28',start:now+300000,duration:30,status:'scheduled',student:'Next'};
 const env={window:{openCalendarLivePicker:(...args)=>calls.push(args)},Date:class extends Date{static now(){return now;}},lessons:[future,current],groups:[],lessonTimestamp:row=>row.start,lessonTitle:row=>row.student,lessonDateTimeInTimezone:()=>({time:'10:00'}),getTeacherTimezone:()=> 'UTC',tr:x=>x};
 const lookup=new Function(...Object.keys(env),fn+';return window.ppUpcomingLesson')(...Object.values(env));
 const active=lookup('material');assert.match(active.label,/Current/);assert.equal(active.delay,1200001);active.open();assert.equal(calls[0][1].id,1);assert.equal(calls[0][1].materialId,'material');
 current.duration=10;assert.match(lookup('material').label,/Next/);
 future.start=now+11*60000;assert.equal(lookup('material').label,undefined);
 current.duration=30;current.status='cancelled_free';assert.equal(lookup('material').label,undefined);
 current.status='pending';current.start=now;assert.match(lookup('material').label,/Current/);
});

test('Choose later assigns the active session before launching Classroom without restarting',async()=>{
 const source=fs.readFileSync(require.resolve('../legacy/js/calendar-live-entry.js'),'utf8');
 const fn=source.slice(source.indexOf('window.confirmCalendarLiveSession=async'),source.lastIndexOf('sync();'));
 const calls=[],picker={dataset:{calendarId:'10',assigned:''},classList:{remove(){}},querySelector:()=>null};
 const select={value:''},confirm={},row={material_plan_id:null,material_snapshot_id:null};
 const env={window:{},document:{getElementById:id=>id==='calendar-live-material'?select:confirm},modal:()=>picker,tr:s=>s,
  launchCalendarMaterial:(id,plan)=>calls.push([id,plan]),hideCalendarLivePicker(){},
  supabaseClient:{rpc:async(name,args)=>{
   calls.push(name);
   if(name==='change_calendar_live_material'){
    assert.equal(args.p_session_id,'session');
    row.material_plan_id=args.p_material_plan_id;row.material_snapshot_id='snap';
   }
   return {data:'session'};
  },from:()=>({select:()=>({eq:()=>({single:async()=>({data:row})})})})}};
 const submit=new Function(...Object.keys(env),'let pending=false,changingSession=null;'+fn+';return window.confirmCalendarLiveSession')(...Object.values(env));
 await submit();select.value='plan';await submit();
 assert.deepEqual(calls,['open_calendar_live_session','start_calendar_live_session','change_calendar_live_material',['session','plan']]);
});
