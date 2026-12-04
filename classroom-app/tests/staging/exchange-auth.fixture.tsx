import {createRoot} from 'react-dom/client';
import {createClient} from '@supabase/supabase-js';
import {setProfiProfitSupabase} from '../../src/supabase';
import {setLanguage} from '../../src/i18n';
import {ImportDialog,MissingMedia} from '../../src/exchange/ExchangeDialogs';
import {importedPlan,blockWarnings} from '../../src/exchange/model';
import {packageBlock} from '../../src/exchange/packageMedia';
import {createProductionRepository} from '../../src/materials/productionRepository';
import {ExercisePreview} from '../../src/builder/ExercisePreview';
import type {Block} from '../../src/planning/model';
import example from '../../../docs/profiprofit-exchange-v1.fixture.json';

setLanguage('en');
const report=document.getElementById('result')!;
const host=document.getElementById('root')!;
const root=createRoot(host);
const checkpoint='exchange-auth-stage';
const wait=async <T,>(read:()=>T,message:string)=>{
 for(let attempt=0;attempt<120;attempt++){
  const value=read();
  if(value)return value;
  await new Promise(resolve=>setTimeout(resolve,50));
 }
 throw Error(message+' '+(host.querySelector('[role=alert]')?.textContent||''));
};
const button=(text:string)=>[...host.querySelectorAll('button')].find(item=>item.textContent?.trim()===text);
function assert(value:unknown,message:string){if(!value)throw Error(message);}
async function playAndSeek(role:string){
 for(const kind of ['audio','video']){
  const player=await wait(()=>{const el=host.querySelector<HTMLMediaElement>(kind);return el&&el.readyState>=1&&el;},role+' '+kind+' did not load from Storage');
  player.muted=true;
  await player.play();
  await wait(()=>player.currentTime>0,role+' '+kind+' did not start playing');
  player.currentTime=Math.min(1,player.duration/2);
  await wait(()=>!player.seeking&&player.currentTime>0,role+' '+kind+' failed seek');
  player.pause();
 }
}
async function fill(value:unknown,attach?:()=>Promise<void>){
 const input=await wait(()=>host.querySelector('textarea'),'Missing import textarea');
 Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype,'value')!.set!.call(input,JSON.stringify(value));
 input.dispatchEvent(new Event('input',{bubbles:true}));
 (await wait(()=>{const validate=button('Validate');return validate&&!validate.disabled&&validate;},'Missing Validate')).click();
 await wait(()=>host.querySelector('fieldset p[role=status]'),'Import failed validation');
 await attach?.();
 await new Promise(resolve=>setTimeout(resolve,50));
 if(button('Import')?.disabled)button("I'll choose later")?.click();
 await wait(()=>{const save=button('Import');return save&&!save.disabled;},'Import remains disabled');
 button('Import')!.click();
 await wait(()=>button('Close'),'Import did not save');
}
try{
 const key=await (await fetch('/__exchange_stage_key')).text();
 const client=createClient(location.origin,key);
 setProfiProfitSupabase(client);
 const phase=new URLSearchParams(location.search).get('stage');
 if(phase){
  const metadata=await (await fetch('/__exchange_stage_student')).json();
  assert(metadata,'Student staging data missing');
  const studentUrl=new URL(location.href);
  studentUrl.searchParams.set('token',metadata.token);
  history.replaceState(null,'',studentUrl);
  const student=createClient(location.origin,key,{auth:{persistSession:false,storageKey:'exchange-student'}});
  setProfiProfitSupabase(student);
  const scope='student:'+metadata.session+':'+metadata.snapshot+':'+metadata.student;
  const args={p_session_id:metadata.session,p_snapshot_id:metadata.snapshot,p_student_id:metadata.student,p_access_token:metadata.token};
  const {data:material,error}=await student.rpc('get_secure_student_lesson_material',{p_access_token:metadata.token,p_calendar_lesson_id:metadata.lessonId});
  if(error)throw error;
  report.textContent='RUNNING authenticated student '+phase;
  root.render(<ExercisePreview plan={material.body||material.plan||material} selected={metadata.exercise} studentMode liveSessionId={metadata.session} scopeKey={scope} onBack={()=>{}}/>);
  const field=await wait(()=>host.querySelector<HTMLInputElement>('.mb-typed-gap-preview input, .mb-typed-gap-preview textarea'),'Typed exercise not found in Live Classroom: '+host.textContent?.slice(0,200));
  const answerKey=metadata.exercise+':answers';
  if(phase==='student'){
   Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value')!.set!.call(field,'toast');
   field.dispatchEvent(new Event('input',{bubbles:true}));
   let stored=false;
   for(let i=0;i<50&&!stored;i++){
    const {data}=await student.rpc('get_snapshot_progress',args);
    stored=data?.state?.answers?.[answerKey]?.[0]==='toast';
    if(!stored)await new Promise(resolve=>setTimeout(resolve,100));
   }
   assert(stored,'Typed answer was not written to real Snapshot Progress');
   sessionStorage.clear();
   const destination=new URL(location.href);
   destination.searchParams.set('stage','resume');
   location.replace(destination);
  }else{
   await wait(()=>host.querySelector<HTMLInputElement>('.mb-typed-gap-preview input, .mb-typed-gap-preview textarea')?.value==='toast','Server answer was not restored after reloading');
   if(metadata.mediaExercise){
    root.render(<ExercisePreview key="student-media-read" plan={material.plan} selected={metadata.mediaExercise} studentMode scopeKey="exchange-student-media" assetScope={'public-image:'+JSON.stringify({lessonId:metadata.lessonId})} onBack={()=>{}}/>);
    await playAndSeek('Student');
   }
   const {data:homework,error}=await student.rpc('get_public_student_homework_material',{p_student_id:metadata.student,p_assignment_id:metadata.assignment});
   if(error)throw error;
   root.render(<ExercisePreview key="homework-read" plan={{...homework.plan,stages:homework.plan.stages.map((stage:{homework:boolean})=>({...stage,homework:false}))}} selected={homework.plan.blocks[0].id} studentMode scopeKey={'homework:'+metadata.assignment} homework={{id:metadata.assignment,answers:homework.answers,readOnly:true,onChange:()=>{throw Error('Read-only homework was modified');}}} onBack={()=>{}}/>);
   await wait(()=>host.textContent?.includes('Start with:'),'Homework did not render the imported writing exercise');
   report.textContent='PASS student Live answer persisted and restored after reload; Homework reopened'+(metadata.mediaExercise?'; signed audio and video played and seeked':'');
  }
 }else if(!localStorage.getItem(checkpoint)){
  report.textContent='RUNNING authentication';
  const email=crypto.randomUUID()+'@example.test';
  const password='Test-only-'+crypto.randomUUID();
  const signup=await client.auth.signUp({email,password});
  if(signup.error)throw signup.error;
  const login=await client.auth.signInWithPassword({email,password});
  if(login.error)throw login.error;
  const repo=createProductionRepository(login.data.user.id);
  const input=structuredClone(example);
  const imageId=crypto.randomUUID();
  const content=input.plan.blocks[0].content;
  Object.assign(input.plan.blocks[0],{
   mediaRequests:[{id:imageId,kind:'image',target:'inline',name:'Morning picture',source:{textbook:'Test Course',unit:'1'}}],
   editorFormatting:{content:{plain:content,html:'<strong>'+content+'</strong><span data-mec-image="'+imageId+'" data-alt="Morning picture"></span>'}}
  });
  let planId='';
  root.render(<ImportDialog kind="lesson" onClose={()=>root.render(null)} onImport={async exchange=>{
   if(exchange.kind!=='lesson')throw Error('Unexpected import kind');
   const row=await repo.createDraft(exchange.plan.title,null,importedPlan(exchange.plan),crypto.randomUUID());
   planId=row.id;
  }}/>);
  const mediaBlock=input.plan.blocks.find(block=>block.id==='media')!;
  mediaBlock.mediaRequests!.push({id:'video',kind:'video',target:'media',name:'Morning routine video'});
  await fill(input,async()=>{
   const wav=new Uint8Array(8044);
   const fields=new DataView(wav.buffer);
   wav.set(new TextEncoder().encode('RIFF'),0);fields.setUint32(4,8036,true);
   wav.set(new TextEncoder().encode('WAVEfmt '),8);fields.setUint32(16,16,true);
   fields.setUint16(20,1,true);fields.setUint16(22,1,true);fields.setUint32(24,8000,true);fields.setUint32(28,8000,true);
   fields.setUint16(32,1,true);fields.setUint16(34,8,true);
   wav.set(new TextEncoder().encode('data'),36);fields.setUint32(40,8000,true);wav.fill(128,44);
   const video=await (await fetch('./media/synthetic-upload.webm')).blob();
   for(const [label,file] of [
    ['Morning routine recording',new File([wav],'routine.wav',{type:'audio/wav'})],
    ['Morning routine video',new File([video],'routine.webm',{type:'video/webm'})]
   ] as const){
    const picker=await wait(()=>host.querySelector<HTMLInputElement>('input[aria-label="'+label+'"]'),'Missing media picker');
    const transfer=new DataTransfer();
    transfer.items.add(file);
    picker.files=transfer.files;
    picker.dispatchEvent(new Event('change',{bubbles:true}));
   }
  });
  assert(planId,'Draft ID was not recorded');
  localStorage.setItem(checkpoint,planId);
  location.reload();
 }else{
  report.textContent='RUNNING draft reload';
  const auth=await client.auth.getUser();
  if(auth.error)throw auth.error;
  const repo=createProductionRepository(auth.data.user.id);
  const id=localStorage.getItem(checkpoint);
  const {data:row,error}=await client.from('teaching_lesson_plans').select('*').eq('id',id).single();
  if(error)throw error;
  let plan=row.body;
  assert(plan.blocks.find((block:Block)=>block.type==='video').mediaFiles.length===2,'Real audio and video were not saved');
  let reading=plan.blocks[0];
  assert(blockWarnings(reading).some(warning=>warning.includes('Test Course')),'Skipped image warning did not survive reload');
  let updated:Block|undefined;
  root.render(<MissingMedia block={reading} onChange={next=>{updated=next;}}/>);
  const picker=await wait(()=>host.querySelector<HTMLInputElement>('input[type=file]'),'Missing media picker');
  const bytes=await (await fetch('data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7')).blob();
  const transfer=new DataTransfer();
  transfer.items.add(new File([bytes],'morning.gif',{type:'image/gif'}));
  picker.files=transfer.files;
  picker.dispatchEvent(new Event('change',{bubbles:true}));
  reading=await wait(()=>updated,'Actual image upload failed');
  assert(!blockWarnings(reading).length,'Warning did not clear after attachment');
  plan={...plan,blocks:[{...reading,title:'Edited morning reading'},...plan.blocks.slice(1)]};
  const saved=await repo.savePlan(row.id,plan,row.revision);
  root.render(<ExercisePreview plan={saved.body} selected={reading.id} scopeKey="exchange-stage-preview" assetScope={repo.recoveryKey} onBack={()=>{}}/>);
  await wait(()=>host.querySelector('.mb-student-preview strong')?.textContent?.includes('I get up'),'Preview lost rich text');
  const packaged=await packageBlock(saved.body.blocks[0],repo.recoveryKey);
  assert(packaged.mediaRequests?.[0].source?.textbook==='Test Course','Real re-export lost the textbook source');
  const savedMedia=saved.body.blocks.find((block:Block)=>block.type==='video');
  assert(savedMedia,'Media exercise missing after saving');
  root.render(<ExercisePreview key="teacher-media-playback" plan={saved.body} selected={savedMedia.id} scopeKey="exchange-teacher-media" assetScope={repo.recoveryKey} onBack={()=>{}}/>);
  await playAndSeek('Teacher');
  let second='';
  root.render(<ImportDialog kind="lesson" onClose={()=>root.render(null)} onImport={async exchange=>{
   if(exchange.kind!=='lesson')throw Error('Unexpected exchange kind');
   second=(await repo.createDraft(exchange.plan.title,null,importedPlan(exchange.plan),crypto.randomUUID())).id;
  }}/>);
  const portable=[packaged];
  for(const block of saved.body.blocks.slice(1))portable.push(await packageBlock(block,repo.recoveryKey));
  await fill({...example,plan:{...saved.body,blocks:portable}});
  assert(second&&second!==row.id,'Round trip did not create a distinct draft');
  const other=createClient(location.origin,key,{auth:{persistSession:false,storageKey:'exchange-other'}});
  const outsider=await other.auth.signUp({email:crypto.randomUUID()+'@example.test',password:'Test-only-'+crypto.randomUUID()});
  if(outsider.error)throw outsider.error;
  const forbidden=await other.from('teaching_lesson_plans').select('id').in('id',[row.id,second]);
  assert(!forbidden.error&&forbidden.data.length===0,'Other teacher read a private lesson');
  localStorage.removeItem(checkpoint);
  const metadata=await (await fetch('/__exchange_stage_student')).json();
  if(metadata){const destination=new URL(location.href);destination.searchParams.set('stage','student');destination.searchParams.set('token',metadata.token);location.replace(destination);}
  else report.textContent='PASS authenticated import, reload, inline upload, edit, Preview, signed audio and video playback and seek, round trip and teacher RLS';
 }
}catch(error){
 report.textContent='FAIL '+(error instanceof Error?error.message:JSON.stringify(error));
}
