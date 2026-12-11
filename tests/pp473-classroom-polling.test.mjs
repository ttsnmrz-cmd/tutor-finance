import {readFileSync} from 'node:fs';
import {stripTypeScriptTypes} from 'node:module';
import assert from 'node:assert/strict';
import test from 'node:test';

const app=readFileSync(new URL('../legacy/js/app.js',import.meta.url),'utf8');
const preview=readFileSync(new URL('../classroom-app/src/builder/ExercisePreview.tsx',import.meta.url),'utf8');
const timerStart=app.indexOf('function ppPollConnected(');
const timerSource=app.slice(timerStart,app.indexOf('\nfunction ',timerStart+1));
const effectStart=preview.lastIndexOf(' useEffect(',preview.indexOf('const poll=async()=>'));
const effectSource=stripTypeScriptTypes(preview.slice(effectStart,preview.indexOf(' useEffect(',effectStart+1)));

function environment(){
 const document=new EventTarget();
 const window=new EventTarget();
 const navigator={onLine:true};
 document.hidden=false;
 let now=0,id=0;
 const tasks=new Map();
 const scope={document,window,navigator,setTimeout:(fn,delay)=>{tasks.set(++id,{fn,at:now+delay});return id;},clearTimeout:key=>tasks.delete(key)};
 return {
  run(source,values={}){const globals={...scope,...values};return new Function(...Object.keys(globals),source)(...Object.values(globals));},
  visible(value){document.hidden=!value;document.dispatchEvent(new Event('visibilitychange'));},
  online(value){navigator.onLine=value;window.dispatchEvent(new Event(value?'online':'offline'));},
  async advance(ms){
   const end=now+ms;
   while(true){
    const first=[...tasks].sort((a,b)=>a[1].at-b[1].at)[0];
    if(!first||first[1].at>end)break;
    const [key,task]=first;tasks.delete(key);now=task.at;await task.fn();
   }
   now=end;
  },
  pending:()=>tasks.size
 };
}
for(const studentMode of [true,false]){
 test(`progress polling lifecycle for ${studentMode?'student':'teacher'}`,async()=>{
  const env=environment();
  const state={answers:{},position:null,passed:[]};
  let reads=0,retries=0,applied=0;
  let pending=true;
  const client={hasPending:()=>pending,retry:async()=>{retries++;},hasWritesPending:()=>pending,refresh:async allow=>{assert.equal(allow(),true);reads++;return {...state,answers:{fromServer:'value'}};}};
  let dispose;
  env.run(effectSource,{useEffect:fn=>{dispose=fn();},serverEnabled:true,hydrated:true,snapshotReadOnly:false,finished:false,transport:{current:client},sharedTransport:{current:null},currentProgress:{current:state},lastState:{current:JSON.stringify(state)},studentMode,latestStudentPosition:{current:0},setStudentExercise:()=>{},setRemoteAnswers:()=>applied++,setPassedSteps:()=>{}});
  // The actual effect hands cleanup to React.
  void dispose;
  await env.advance(1500);
  assert.equal(reads,1);
  assert.equal(applied,0);
  env.visible(false);
  await env.advance(60000);
  assert.equal(reads,1);
  env.visible(true);
  await env.advance(0);
  assert.equal(retries,1);
  assert.equal(reads,2);
  env.online(false);
  await env.advance(60000);
  assert.equal(reads,2);
  pending=false;
  env.online(true);
  await env.advance(0);
  assert.equal(reads,3);
  assert.equal(applied,1);
  dispose();env.online(true);await env.advance(60000);
  assert.equal(reads,3);
 });
}
test('stop both overlay readers without rearming in-flight requests',async()=>{
 const env=environment();
 const poll=env.run(timerSource+'\nreturn ppPollConnected;');
 let reads=0,finish;
 const inFlight=new Promise(resolve=>{finish=resolve;});
 const stopMaterial=poll({isConnected:true},async()=>{reads++;await inFlight;},0);
 const stopNotes=poll({isConnected:true},async()=>{reads++;},1500);
 const first=env.advance(0);
 assert.equal(reads,1);
 stopMaterial();stopNotes();
 finish();await first;
 env.visible(false);env.visible(true);env.online(true);
 await env.advance(60000);
 assert.equal(reads,1);
 assert.equal(env.pending(),0);
});

test('late material and notes responses cannot change the finished student overlay',async()=>{
 const start=app.indexOf('function showPublicLessonMaterial(');
 const end=app.indexOf('const ppLiveMaterialVersions',start);
 const requests=new Map(),pollers=[];
 const nodes=[];
 function node(){
  const item={isConnected:true,style:{cssText:''},dataset:{},children:[],
   append(...children){this.children.push(...children);},
   setAttribute(){},addEventListener(){},replaceWith(other){this.replacement=other;},
   replaceChildren(){this.children=[];},querySelector(){return null;},
   classList:{add(){}}};
  nodes.push(item);
  return item;
 }
 let finish,mounts=0,noteWrites=0,terminalEvents=0;
 const globals={
  ppIsCurrentActiveLesson:()=>true,ppCanJoinProtectedLesson:()=>true,ensureStudentPortalLayout(){},
  sessionStorage:{removeItem(){}},
  document:{getElementById:()=>null,querySelector:()=>null,createElement:node,createTextNode:v=>v,body:node()},
  createAppHeader:()=>null,prepareAppHeader(){},
  ppLessonNotesIcon:node,homeworkText:en=>en,bindStudentLiveNotesViewport:()=>()=>{},
  ppNotesCopyButton:node,publicStudentLessons:[],publicStudentLiveStatuses:new Map(),
  ppLiveMaterialVersions:new WeakMap(),supabaseClient:{},
  ppConditionalStudentReader:name=>accept=>new Promise(resolve=>requests.set(name,value=>resolve(accept(value)))),
  ppPollConnected:(_element,refresh)=>{const poller={refresh,stopped:false};pollers.push(poller);return()=>{poller.stopped=true;};},
  renderSharedLessonNotes(){noteWrites++;},
  window:{dispatchEvent(){terminalEvents++;},mountProfiProfitStudentLesson(...args){mounts++;finish=args.at(-1);return()=>{};}},
 };
 const run=new Function(...Object.keys(globals),app.slice(start,end)+'\nreturn showPublicLessonMaterial;')(...Object.values(globals));
 run({session_id:'active',snapshot_id:'snapshot',status:'active',plan:{title:'Original'}},'student',1);
 const reads=pollers.map(poller=>poller.refresh());
 finish();
 assert.deepEqual(pollers.map(poller=>poller.stopped),[true,true]);
 requests.get('get_public_calendar_notes')({html:'Late notes'});
 requests.get('get_public_student_lesson_material')({session_id:'active',snapshot_id:'snapshot',status:'active',plan:{title:'Late revision'}});
 assert.deepEqual(await Promise.all(reads),[false,false]);
 assert.equal(mounts,1);
 assert.equal(noteWrites,0);
 assert.equal(terminalEvents,1);
});
