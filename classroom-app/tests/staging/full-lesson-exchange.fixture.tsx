import {expandedRoundTrip} from './expanded-roundtrip';
import {ExerciseInstructions} from '../../src/builder/ExercisePreview';
import {ExerciseInstructionsEditor} from '../../src/builder/ExerciseEditor';
import {FormattedText,formatOf} from '../../src/builder/textFormatting';
import {RichTextField} from '../../src/builder/RichTextField';
import {ImportUploads,assignImportMedia} from '../../src/exchange/importUploads';
import {blockWarnings} from '../../src/exchange/model';
import {setProfiProfitSupabase} from '../../src/supabase';
import {packageBlock} from '../../src/exchange/packageMedia';
import type {SupabaseClient} from '@supabase/supabase-js';
import {setLanguage} from '../../src/i18n';
import {createRoot} from 'react-dom/client';
import {ImportDialog} from '../../src/exchange/ExchangeDialogs';
import {importedPlan,appendExercises,type Exchange} from '../../src/exchange/model';
import type {Plan} from '../../src/planning/model';
import {addSection} from '../../src/builder/commands';
import {MaterialBuilder} from '../../src/builder/MaterialBuilder';
import type {PlanRow} from '../../src/planning/api';
import type {StudioRepository} from '../../src/materials/repository';
import example from '../../../docs/profiprofit-exchange-v1.fixture.json';

setLanguage('en');
const root=createRoot(document.getElementById('root')!);
let saved:Plan;
let imports=0;
const delay=()=>new Promise(resolve=>setTimeout(resolve,80));
function assert(value:unknown,message:string){if(!value)throw Error(message);}
const button=(text:string)=>[...document.querySelectorAll('button')].find(item=>item.textContent?.trim()===text);
async function fill(value:unknown){
 const input=document.querySelector('textarea')!;
 const set=Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype,'value')!.set!;
 set.call(input,JSON.stringify(value));
 input.dispatchEvent(new Event('input',{bubbles:true}));
 await delay();
 button('Validate')!.click();
 await delay();
}
try{
 root.render(<ImportDialog kind="lesson" onClose={()=>root.render(null)} onImport={async exchange=>{
  if(exchange.kind!=='lesson')throw Error('wrong mode');
  saved=importedPlan(exchange.plan);
  imports++;
 }}/>);
 await delay();
 const stepOrder=()=>[...document.querySelectorAll('[data-import-step]')].map(e=>e.getAttribute('data-import-step')).join(',');
 assert(stepOrder()==='1,2,3,4','lesson import needs four numbered steps');
 const title='Same Situation, Different Meaning';
 const named={...example.plan.blocks.find(block=>block.choiceMode==='inline')!,title,
  content:'We ⟦choice:recap-1⟧ and ⟦choice:context-choice-1⟧.',
  items:['recap-1','context-choice-1'].map(inlineChoiceId=>({inlineChoiceId,prompt:'read',options:['read','reading'],expected:'read',choiceAnswerIndex:0}))};
 const validateNamed=async(block:typeof named)=>{
  await fill({...example,plan:{...example.plan,blocks:[block]}});
  assert(document.querySelector('.pp-import-validation-result')&&!document.querySelector('.pp-import-error'),'Named choices rejected');
  return document.querySelector('.pp-import-warnings li')?.textContent;
 };
 assert(!await validateNamed(named),'Valid named choices warned');
 for(const broken of [
  {...named,content:named.content.replace('context-choice-1','unlinked')},
  {...named,content:named.content.replace('context-choice-1','recap-1')},
  {...named,items:[named.items[0],named.items[0]]}
 ]){
  const warning=await validateNamed(broken);
  assert(warning?.includes(title)&&warning.includes('Gap 2'),'Missing exercise title or gap number');
 }
 const bad={...example,plan:{...example.plan,blocks:example.plan.blocks.map((block,i)=>i===0?{...block,mediaRequests:[{id:'mismatch',kind:'video',target:'media',name:'Video'}]}:block)}};
 await fill(bad);
 const mediaDiagnostic=`Exercise 1 · ${bad.plan.blocks[0].title}: media request does not match the exercise`;
 assert(button('Import')?.disabled&&document.querySelector('[role=alert]')?.textContent?.includes('An attachment does not match the exercise type.')&&document.querySelector('[role=alert]')?.textContent?.includes(mediaDiagnostic),'Invalid media needs explanation and original diagnostic');
 let clipboard='';const clipboardDescriptor=Object.getOwnPropertyDescriptor(navigator,'clipboard');Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText:async(value:string)=>{clipboard=value;}}});
 button('Copy error for ChatGPT')!.click();await delay();assert(clipboard.includes('Please correct and regenerate')&&clipboard.includes(mediaDiagnostic)&&!clipboard.includes(JSON.stringify(bad)),'Copy should contain repair request and diagnostic only');
 Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText:async()=>{throw Error('denied');}}});button('Copy error for ChatGPT')!.click();await delay();assert(document.querySelector<HTMLTextAreaElement>('.pp-import-error textarea')?.value===clipboard,'Copy fallback must provide the same diagnostic text');
 if(clipboardDescriptor)Object.defineProperty(navigator,'clipboard',clipboardDescriptor);else Reflect.deleteProperty(navigator,'clipboard');
 await fill({...example,kind:'exercises',blocks:example.plan.blocks,plan:undefined});assert(document.querySelector('[role=alert]')?.textContent?.includes('Open the destination lesson, choose Import exercises')&&!button('Copy error for ChatGPT'),'Wrong import kind needs local remedy');
 await fill(example);
 assert(stepOrder()==='1,2,3,4'&&document.querySelector('.pp-import-validation-result')&&document.querySelector('.pp-import-missing'),'missing media must keep four steps and show validation summary');
 assert(!document.querySelector('.pp-import-error'),'A corrected file must clear the old error');
 assert(button('Import')?.disabled,'Import must be disabled until missing attachments are deferred');
 assert(!button('Skip all')&&!button('Skip')&&document.querySelectorAll('.pp-exchange-choose-later').length===1,'Only one choose-later control is allowed');
 button("I'll choose later")!.click();
 await delay();
 assert(!button('Import')?.disabled,'Choose later must enable import');
 document.querySelector<HTMLButtonElement>('.pp-exchange-choose-later')!.click();
 await delay();
 assert(button('Import')?.disabled,'Undoing deferral must disable import again');
 button("I'll choose later")!.click();
 await delay();
 button('Import')!.click();
 button('Import')?.click();
 await delay();
 assert(imports===1,'Import should save once');
 assert(saved!.blocks.length===19,'Expected 19 stored formats');
 assert(document.querySelector('dialog.pp-exchange-dialog > p[role=status]')?.textContent?.includes('skipped: 4'),'Summary should show skipped media');
 button('Close')!.click();
 await delay();
 root.render(<ImportDialog kind="exercises" plan={saved!} initialStage={saved!.stages.at(-1)!.id} onClose={()=>root.render(null)} onImport={async (exchange:Exchange,stage)=>{
  if(exchange.kind!=='exercises')throw Error('wrong mode');
  saved=appendExercises(saved,stage,exchange.blocks);
 }}/>);
 await delay();
 await fill(example);
 const mismatch=document.querySelector('.pp-import-validate + .pp-import-error [role=alert]');
 assert(button('Import')?.disabled&&mismatch?.textContent?.includes('full lesson as an exercise')&&mismatch.textContent.includes('kind: "exercises"')&&mismatch.textContent.includes('Materials → Import')&&!document.querySelector('.pp-import-hint'),'Lesson file must explain the correct entry point directly under Validate');
 await fill({format:example.format,version:example.version,kind:'exercises',blocks:example.plan.blocks.slice(0,2)});
 assert(stepOrder()==='1,2,3'&&!document.querySelector('.pp-exchange-request')&&document.querySelector('.pp-import-validation-result'),'no missing media must omit attachment step and renumber import');
 button('Import')!.click();
 await delay();
 assert(saved!.blocks.length===21,'Expected appended exercises');
 assert(saved!.blocks.at(-1)!.scope==='homework','Expected homework scope');
 button('Close')!.click();
 await delay();
 // Native file chooser cancellation bubbles; it is not dialog dismissal.
 let audioImport:Plan|undefined;
 let audioImportClosed=false;
 root.render(<ImportDialog kind="exercises" plan={saved!} initialStage={saved!.stages.at(-1)!.id} onClose={()=>{audioImportClosed=true;root.render(null);}} onImport={async (exchange,stage)=>{
  if(exchange.kind!=='exercises')throw Error('wrong mode');
  audioImport=appendExercises(saved!,stage,exchange.blocks);
 }}/>);
 await delay();
 const audioBlock=example.plan.blocks.find(block=>block.id==='media')!;
 const audioRequest={id:'link-audio',target:'media',kind:'audio',name:'A New Role, A New Team.mp3',caption:'Test recording'};
 const img=example.plan.blocks.find(block=>block.mediaRequests?.some(request=>request.kind==='image'))!;
 await fill({format:example.format,version:example.version,kind:'exercises',blocks:[{...audioBlock,mediaRequests:[audioRequest]},img]});
 const dialog=document.querySelector<HTMLDialogElement>('dialog.pp-exchange-dialog')!;
 const audioPicker=dialog.querySelector<HTMLInputElement>('input[aria-label="'+audioRequest.name+'"]')!;
 const section=dialog.querySelector('select')!.value;
 const priorJson=dialog.querySelector('textarea')!.value;
 const jsonPicker=dialog.querySelector<HTMLInputElement>('input[accept=".json,application/json"]')!;
 for(const field of [audioPicker,jsonPicker])field.dispatchEvent(new Event('cancel',{bubbles:true}));
 await delay();
 assert(!audioImportClosed&&dialog.open&&dialog.querySelector('textarea')?.value===priorJson&&dialog.querySelector('select')?.value===section&&dialog.querySelector('.pp-import-validation-result'),'Canceling a file chooser must keep the validated import and destination');
 assert(dialog.querySelectorAll('input[type=url]').length===1,'Only the audio request should offer a URL');
 const urlInput=dialog.querySelector<HTMLInputElement>('input[type=url]')!;
 const enterUrl=async(value:string)=>{
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value')!.set!.call(urlInput,value);
  urlInput.dispatchEvent(new Event('input',{bubbles:true}));
  await delay();
 };
 const fileSelection=new DataTransfer();
 fileSelection.items.add(new File(['fixture'],'sample.wav',{type:'audio/wav'}));
 audioPicker.files=fileSelection.files;
 audioPicker.dispatchEvent(new Event('change',{bubbles:true}));
 audioPicker.dispatchEvent(new Event('cancel',{bubbles:true}));
 await delay();
 assert(audioPicker.files?.[0]?.name==='sample.wav'&&dialog.querySelector('.pp-import-missing')?.textContent?.endsWith(': 1'),'Canceling a replacement must preserve the attached file');
 for(const rejected of ['javascript:alert(1)','http://example.test/clip.mp3','https://example.test/clip.mp4','https://example.test/storage/v1/object/sign/media/clip.mp3?token=synthetic',
  'https://example.test/clip.mp3?X-Amz-Signature=test&X-Amz-Expires=300',
  'https://example.test/clip.mp3?X-Goog-Signature=test&X-Goog-Expires=300',
  'https://example.test/clip.mp3?Expires=100&Signature=test',
  'https://example.test/clip.mp3?sv=1&se=100&sig=test']){
  await enterUrl(rejected);
  assert(urlInput.getAttribute('aria-invalid')==='true'&&button('Import')?.disabled,'Invalid or temporary audio URL must not be imported: '+rejected);
 }
 const drive='https://drive.google.com/file/d/synthetic/view?resourcekey=test';
 await enterUrl(drive);
 assert(!urlInput.hasAttribute('aria-invalid'),'Shared Drive file should be accepted');
 const direct='https://example.test/clip.mp3?v=2';
 await enterUrl(direct);
 assert(!urlInput.hasAttribute('aria-invalid')&&!audioPicker.files?.length,'A valid audio URL replaces the file selection');
 button("I'll choose later")!.click();await delay();
 button('Import')!.click();await delay();
 const attachedAudio=audioImport?.blocks.at(-2) as (Plan['blocks'][number]&{externalMedia?:{url:string;kind:string;caption:string}[]})|undefined;
 assert(attachedAudio?.externalMedia?.length===1&&attachedAudio.externalMedia[0].url===direct&&attachedAudio.externalMedia[0].kind==='audio'&&attachedAudio.externalMedia[0].caption===audioRequest.caption&&!attachedAudio.mediaRequests?.length,'Saved exercise must carry the external audio and clear only its own request');
 assert(audioImport?.blocks.at(-1)?.mediaRequests?.length===1,'The unrelated image request must remain deferred');
 button('Close')!.click();await delay();assert(audioImportClosed,'The explicit close button must still close the import');
 // Empty Custom material: validation and section creation share the same import.
 let empty:Plan={...saved!,framework:'Custom',stages:[],blocks:[]};
 let attempts=0,applied=false;
 const exercisePackage={format:example.format,version:example.version,kind:'exercises',blocks:example.plan.blocks.slice(0,2)};
 const showEmpty=()=>root.render(<ImportDialog kind="exercises" plan={empty} onClose={()=>root.render(null)} onImport={async (exchange,stage,name,homework)=>{
  if(exchange.kind!=='exercises')throw Error('wrong mode');
  if(!applied){assert(name==='Homework'&&!stage&&homework===true,'standard Homework must reach import as explicit scope');const created=addSection(empty,name!,homework);empty=appendExercises(created.plan,created.section.id,exchange.blocks);applied=true;}
  if(++attempts===1)throw Error('Simulated save failure');
 }}/>);
 showEmpty();await delay();assert(stepOrder()==='1,2,3,4','exercise import needs four numbered steps');await fill(exercisePackage);
 const selectKind=(value:string)=>{const select=document.querySelector<HTMLSelectElement>('.pp-exchange-section select')!;select.value=value;select.dispatchEvent(new Event('change',{bubbles:true}));};
 const kindField=document.querySelector<HTMLSelectElement>('.pp-exchange-section select')!;
 assert(kindField&&Array.from(kindField.options).some(o=>o.value==='Homework')&&!document.querySelector('.pp-exchange-section input[type=text]'),'empty material must offer standard and custom sections');
 button('Import')!.click();await delay();assert(!attempts&&kindField.getAttribute('aria-invalid')==='true'&&document.activeElement===kindField,'missing section type must explain error before writing');
 selectKind('__custom__');await delay();
 const nameField=document.querySelector<HTMLInputElement>('.pp-exchange-section input[type=text]')!;
 button('Import')!.click();await delay();
 assert(!attempts&&nameField.getAttribute('aria-invalid')==='true'&&document.activeElement===nameField,'blank custom section must explain error before writing');
 const typeName=(value:string)=>{Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value')!.set!.call(nameField,value);nameField.dispatchEvent(new Event('input',{bubbles:true}));};
 typeName('Grammar review');await delay();
 assert(document.querySelector('textarea')?.value.includes('exercises')&&!nameField.hasAttribute('aria-invalid'),'section entry must preserve validated JSON');
 button('Cancel')!.click();await delay();assert(empty.stages.length===0&&empty.blocks.length===0,'cancel must not create an empty section');
 showEmpty();await delay();await fill(exercisePackage);
 selectKind('Homework');await delay();
 assert(!document.querySelector('.pp-exchange-section input[type=text]')&&document.querySelector('.pp-exchange-section [role=status]')?.textContent?.includes('not shown during the lesson'),'Homework must not ask for a custom name');
 const custom=addSection(empty,'Homework',false);assert(!custom.section.homework&&appendExercises(custom.plan,custom.section.id,example.plan.blocks.slice(0,1) as Plan['blocks']).blocks[0].scope==='lesson','custom name must not determine homework scope');
 button('Import')!.click();await delay();assert(attempts===1&&empty.stages.length===1&&empty.blocks.length===2,'first save must create one section and append exercises');
 button('Import')!.click();await delay();assert(attempts===2&&empty.stages.length===1&&empty.blocks.length===2&&empty.blocks.every(b=>b.stage===empty.stages[0].id&&b.scope==='homework'),'retry must not duplicate section or exercises');
 button('Close')!.click();await delay();
 // Actual Builder entry point: retain generated IDs across retry, select the first
 // imported exercise after confirmed ordinary save or live-source draft checkpoint.
 for(const live of [false,true]){
  const body:Plan={...saved!,stages:saved!.stages.slice(0,1),blocks:saved!.blocks.filter(b=>b.stage===saved!.stages[0].id).slice(0,1)};
  assert(body.blocks.length===1,'fixture requires an existing exercise');
  let row:PlanRow={id:crypto.randomUUID(),teacher_id:'teacher-test',body,revision:1,updated_at:new Date().toISOString()};
  let writes=0,nav='',failure=true;
  const repository:StudioRepository={recoveryKey:'import-selection-'+row.id,library:async()=>({drafts:[row],versions:[]}),loadMaterial:async()=>row,savePlan:async(_id,next,revision)=>{writes++;if(failure)throw Error('Simulated save failure');row={...row,body:structuredClone(next),revision:revision+1};return row;}};
  root.render(<MaterialBuilder key={row.id} row={row} repository={repository} folderTitle="Test" onBack={()=>{}} onLegacy={()=>{}} liveSourceEdit={live} liveRecoveryScope="test-snapshot" onApplyLive={live?async draft=>{writes++;row={...draft,revision:draft.revision+1};return row;}:undefined} onNavigate={live?undefined:id=>{nav=id;}}/>);
  await delay();
  document.querySelector<HTMLButtonElement>('.mb-import-action')!.click();await delay();
  if(!live){button('Import exercises')!.click();await delay();}
  await fill(exercisePackage);
  button('Import')!.click();await delay();
  if(live){
   assert(writes===0&&row.body.blocks.length===1&&!document.querySelector('.pp-import-error'),'live import must not commit source before Save and return');
   button('Close')!.click();await delay();
   const selectedId=document.querySelector('.mb-structure-exercise.active')?.getAttribute('data-mb-block');
   assert(selectedId&&selectedId!==body.blocks[0].id,'live import opens first new exercise');
   document.querySelector<HTMLButtonElement>('.mb-builder-toolbar .mb-apply-live')!.click();await delay();
   assert(writes===1&&row.body.blocks.length===3&&row.body.blocks[1].id===selectedId,'live Save and return must commit imported batch once');
  }else{
   assert(writes===1&&row.body.blocks.length===1&&document.querySelector('.pp-import-error'),'failed Builder import must not navigate or persist');
   failure=false;button('Import')!.click();await delay();
   assert(writes===2&&row.body.blocks.length===3,'retry must persist the same two imported exercises once');
   const first=row.body.blocks[1];
   button('Close')!.click();await delay();
   assert(document.querySelector('.mb-structure-exercise.active')?.getAttribute('data-mb-block')===first.id,'Builder must open first imported exercise');
   assert(nav===first.id,'normal Builder navigation must follow first imported exercise');
  }
  root.render(null);await delay();
 }
 // Full import replaces only the editable draft, including a second import before Save.
 {
  const row:PlanRow={id:crypto.randomUUID(),teacher_id:'owner',body:{...saved!,title:'Original'},revision:7,updated_at:new Date().toISOString()};
  const original=JSON.stringify(row);
  const writes:Plan[]=[];
  const repository:StudioRepository={recoveryKey:'replace-'+row.id,library:async()=>({drafts:[row],versions:[]}),savePlan:async(id,body,revision)=>{
   assert(id===row.id&&revision===7,'Replacement must preserve ID and compare the original revision');
   writes.push(body);
   return {...row,body,revision:8};
  }};
  root.render(<MaterialBuilder key={row.id} row={row} repository={repository} folderTitle="Test" onBack={()=>{}} onLegacy={()=>{}}/>);
  await delay();
  const status=document.querySelector<HTMLButtonElement>('.mb-readiness-control')!;
  status.click();await delay();
  const statusMenu=document.querySelector('.mb-picker-menu.mb-readiness-menu:popover-open')!;
  assert(statusMenu.querySelectorAll('[role=option] .mb-exercise-type-icon').length===2,'Status must use the shared picker');
  statusMenu.querySelector<HTMLButtonElement>('[data-type=ready]')!.click();await delay();
  assert(statusMenu.querySelector('[aria-selected=true]')?.getAttribute('data-type')==='ready'&&writes.length===0,'Status should update only the draft');
  async function openReplace(){
   document.querySelector<HTMLButtonElement>('.mb-import-action')!.click();await delay();
   assert(document.querySelectorAll('.mb-picker-menu.mb-import-menu:popover-open [role=menuitem] .mb-exercise-type-icon').length===2,'Import menu must use the shared picker');
   button('Replace lesson from JSON')!.click();await delay();
  }
  await openReplace();
  await fill(exercisePackage);
  assert(button('Import')?.disabled,'Exercise packages cannot replace a lesson');
  button('Cancel')!.click();await delay();
  assert(document.querySelector<HTMLInputElement>('.mb-crumb-material-title')?.value==='Original','Cancel must preserve the open draft');
  for(const title of ['First correction','Final correction']){
   await openReplace();
   await fill({...example,plan:{...example.plan,title,lessonCover:{intro:title},blocks:example.plan.blocks.map((block,i)=>i===1?{...block,reserveForLesson:true}:block)}});
   button("I'll choose later")!.click();await delay();
   button('Import')!.click();await delay();
   assert(document.querySelector('.pp-app-dialog')?.textContent?.includes('Review the imported lesson'),'Review reminder missing');
   button('OK')!.click();await delay();
   assert(document.querySelector<HTMLInputElement>('.mb-crumb-material-title')?.value===title&&writes.length===0&&JSON.stringify(row)===original,'Import must only change the unsaved draft');
  }
  document.querySelector<HTMLButtonElement>('.mb-manual-save')!.click();await delay();
  assert(writes.length===1&&writes[0].title==='Final correction'&&writes[0].blocks.length===example.plan.blocks.length,'Save must persist only the latest full lesson');
  assert(writes[0].lessonCover?.intro==='Final correction','Replacement must persist the last cover');
  assert(writes[0].blocks[1].reserveForLesson&&writes[0].stages.some(s=>s.homework),'Reserve and homework must survive');
  root.render(null);await delay();
 }
 const image='data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7';
 const uploaded:string[]=[];
 const removed:string[]=[];
 let failAt=-1;
 setProfiProfitSupabase({
  auth:{getUser:async()=>({data:{user:{id:'teacher-test'}},error:null})},
  functions:{invoke:async()=>({data:{signedUrl:image},error:null})},
  storage:{from:(bucket:string)=>({
   upload:async(path:string)=>{uploaded.push(bucket+'/'+path);return {error:uploaded.length===failAt?{message:'Test upload failure'}:null};},
   exists:async()=>({data:false,error:null}),
   remove:async(paths:string[])=>{removed.push(...paths);return {error:null};}
  })}
 } as unknown as SupabaseClient);
 const gallery={...example.plan.blocks.find(block=>block.id==='gallery')!,mediaRequests:[],galleryImages:[{id:'sample',name:'sample.gif',caption:'Morning',storagePath:'other-teacher/sample.gif'}]};
 const packed=await packageBlock(gallery as Parameters<typeof packageBlock>[0],'scope');
 assert(packed.mediaRequests?.length===1&&!JSON.stringify(packed).includes('other-teacher'),'Package must use file bytes instead of account paths');
 root.render(<ImportDialog kind="exercises" plan={saved!} initialStage={saved!.stages[0].id} onClose={()=>root.render(null)} onImport={async exchange=>{
  if(exchange.kind!=='exercises')throw Error('wrong mode');
  const media=exchange.blocks[0] as typeof packed;
  assert(media.galleryImages?.[0].caption==='Morning','Expected the exported caption');
  assert(media.galleryImages?.length===2,'Packaged and manually selected files must both be retained');
  assert(media.mediaRequests?.length===1&&media.mediaRequests[0].id==='later-photo','Only the deferred attachment should remain');
  assert(!media.exchangeFiles,'Package bytes must not enter the lesson');
 }}/>);
 await delay();
 const mixed={...packed,mediaRequests:[...packed.mediaRequests!,{id:'selected-photo',kind:'image',target:'gallery',name:'Selected photo'},{id:'later-photo',kind:'image',target:'gallery',name:'Later photo'}]};
 await fill({format:example.format,version:example.version,kind:'exercises',blocks:[mixed]});
 assert(button('Import')?.disabled,'Packaged files alone must not bypass missing-file decision');
 const picker=document.querySelector<HTMLInputElement>('input[aria-label="Selected photo"]')!;
 const selection=new DataTransfer();
 selection.items.add(new File([await (await fetch(image)).blob()],'selected.gif',{type:'image/gif'}));
 picker.files=selection.files;picker.dispatchEvent(new Event('change',{bubbles:true}));
 await delay();
 assert(button('Import')?.disabled,'One remaining attachment must still block import');
 button("I'll choose later")!.click();await delay();
 assert(picker.files?.[0]?.name==='selected.gif','Choose later must preserve already selected files');
 button('Import')!.click();
 for(let i=0;i<60&&!button('Close');i++)await delay();
 assert(uploaded.length===2&&uploaded.every(path=>path.startsWith('classroom-images/teacher-test/')),'Expected both uploads in the current teacher scope');
 assert(button('Close'),'Expected completed packaged import');
 button('Close')!.click();await delay();
 {
  const cover={intro:'Plan your day.',image:{id:'sky',name:'sky.gif',alt:'Clouds'}};
  let draft:Plan|undefined;
  root.render(<ImportDialog kind="lesson" onClose={()=>root.render(null)} onImport={async exchange=>{
   if(exchange.kind==='lesson')draft=importedPlan(exchange.plan);
  }}/>);
  await delay();
  await fill({...example,plan:{...example.plan,blocks:[example.plan.blocks[0]],lessonCover:cover}});
  const preview=document.querySelector<HTMLDetailsElement>('.pp-exchange-cover')!;
  preview.open=true;
  assert(preview.querySelector('[data-lesson-slide="0"]')?.textContent?.includes(cover.intro),'Validate must preview the student cover');
  const coverPicker=document.querySelector<HTMLInputElement>('input[aria-label="sky.gif"]')!;
  assert(coverPicker&&button('Import')?.disabled,'Cover image must require a file or explicit deferral');
  coverPicker.files=selection.files;
  coverPicker.dispatchEvent(new Event('change',{bubbles:true}));await delay();
  button('Import')!.click();
  for(let i=0;i<60&&!button('Close');i++)await delay();
  assert(draft?.lessonCover?.image?.id==='sky'&&draft.lessonCoverAsset?.id==='sky'
   &&draft.lessonCoverAsset.storagePath?.startsWith('teacher-test/'),'Cover upload must use the current teacher scope');
  button('Close')!.click();await delay();
 }
 const request={id:crypto.randomUUID(),kind:'image' as const,target:'inline' as const,name:'Page illustration',source:{textbook:'Sample course',unit:'3',page:'12'}};
 const file=new File([await (await fetch(image)).blob()],'unit3.gif',{type:'image/gif'});
 const batch=new ImportUploads();
 document.getElementById("result")!.textContent="RUNNING batch";
 const before=uploaded.length;
 const first=await batch.upload('first',file,request);
 failAt=before+2;
 try{await batch.upload('second',file,request);throw Error('Expected upload failure');}
 catch(error){assert(String(error).includes('Test upload failure'),'Expected the simulated second-file error');}
 assert((await batch.upload('first',file,request)).id===first.id,'Retry must reuse the uploaded file');
 await batch.upload('second',file,request);
 assert(uploaded[before+1]===uploaded[before+2],'Retry should use the same Storage path');
 assert(uploaded.length===before+3,'Only the failed file should be sent again');
 await batch.cancel();
 assert(removed.length===2,'Cancel must remove only the two recorded uploads');
 const inline={...example.plan.blocks[0],mediaRequests:[request],editorFormatting:{content:{plain:'Text',html:'Text <span data-mec-image="'+request.id+'"></span>'}},content:'Text'};
 localStorage.setItem('pp:exchange:test-reload',JSON.stringify(inline));
 const reopened=JSON.parse(localStorage.getItem('pp:exchange:test-reload')!);
 localStorage.removeItem('pp:exchange:test-reload');
 assert(blockWarnings(reopened).some(warning=>warning.includes('Sample course')),'Saved warning must include its textbook source');
 document.getElementById("result")!.textContent="RUNNING inline";
 const resumed=new ImportUploads();
 assignImportMedia(reopened,request,await resumed.upload('inline',file,request));
 resumed.beginSave();
 assert(!blockWarnings(reopened).length,'Attaching the missing inline file must clear the warning');
 const portable=await packageBlock(reopened,'scope');
 assert(portable.mediaRequests?.[0].source?.textbook==='Sample course','Re-export must preserve inline source');
 await resumed.cancel();
 assert(removed.length===2,'Potentially committed uploads must survive closing');
 document.getElementById("result")!.textContent="RUNNING limit";
 try{await packageBlock(gallery as Parameters<typeof packageBlock>[0],'scope',{remaining:1});throw Error('Expected package limit');}
 catch(error){assert(String(error).includes('32 MB'),'Export should reject before buffering an oversized response');}
 // Test a real imported block with the editor and shared student renderer, not raw HTML alone.
 const markdown=structuredClone(example.plan.blocks[0]) as Plan['blocks'][number]&{editorFormatting?:unknown};
 delete markdown.editorFormatting;
 markdown.content='# Main heading\n\n## Read\n\n- **First**\n  - Nested\n    - Third level\n\n| Word | Hint |\n| --- | --- |\n| *company* | ||customer|| |\n\n[Example](https://example.com)\n<script>';
 const imported=appendExercises(saved!,saved!.stages[0].id,[markdown]).blocks.at(-1)!;
 const html=formatOf(imported,'content',imported.content);
 root.render(<><section id="exchange-markdown-builder"><RichTextField label="QA content" value={imported.content} html={html} onChange={()=>{}}/></section><section id="exchange-markdown-preview"><FormattedText text={imported.content} html={html}/></section></>);
 await delay();
 for(const id of ['exchange-markdown-builder','exchange-markdown-preview']){
  const host=document.getElementById(id)!;
  assert(host.querySelector('h2')?.textContent==='Read','Heading missing in '+id);
  assert(host.querySelector('h1')?.textContent==='Main heading','Heading 1 missing in '+id);
  assert(host.querySelector('ul ul li')?.textContent?.startsWith('Nested')&&host.querySelector('ul ul ul li')?.textContent==='Third level','Nested list missing in '+id);
  assert(host.querySelector('li strong')?.textContent==='First','Formatted list item missing in '+id);
  assert(host.querySelector('table th')?.textContent==='Word','Table header missing in '+id);
  assert(host.querySelector('table td em')?.textContent==='company','Formatted table cell missing in '+id);
  assert(host.querySelector('a')?.getAttribute('href')==='https://example.com','Link missing in '+id);
  assert(!host.querySelector('script')&&host.textContent?.includes('<script>'),'Literal markup was not escaped in '+id);
 }
 const spoiler=document.querySelector<HTMLButtonElement>('#exchange-markdown-preview table button[aria-label="Reveal spoiler"]');
 assert(spoiler,'Spoiler missing in table preview');
 spoiler!.click();await delay();
 assert(spoiler!.getAttribute('aria-pressed')==='true','Table spoiler must open on click');
 // Legacy MARK import, editor save and reopen, with native and Markdown regressions.
 const legacyPlain='Legacy bold native';
 const legacy={...markdown,id:'legacy-mark-regression',content:legacyPlain,editorFormatting:{content:{plain:legacyPlain,html:'<mark id="unsafe" onclick="alert(1)" style="background-color:red" data-spoiler="true">Legacy <strong>bold</strong></mark> <span style="background-color:#F3DFAB">native</span>'}}};
 const markdownHighlight={...markdown,id:'markdown-highlight-regression',content:'**Bold** ==word=='};
 root.render(<ImportDialog kind="exercises" plan={saved!} initialStage={saved!.stages[0].id} onClose={()=>root.render(null)} onImport={async exchange=>{
  if(exchange.kind!=='exercises')throw Error('wrong mode');
  saved=appendExercises(saved!,saved!.stages[0].id,exchange.blocks);
 }}/>);
 await delay();
 await fill({format:example.format,version:example.version,kind:'exercises',blocks:[legacy,markdownHighlight]});
 assert(!button('Import')?.disabled,'Legacy highlight import rejected: '+(document.querySelector('[role=alert]')?.textContent||'no diagnostic'));
 button('Import')!.click();await delay();
 assert(button('Close'),'Legacy highlight import did not complete');
 button('Close')!.click();await delay();
 let legacyBlock=saved!.blocks.at(-2)!;
 const mdBlock=saved!.blocks.at(-1)!;
 assert(legacyBlock.content===legacyPlain,'Legacy plain text changed');
 let legacyEdit:{plain:string;html:string}|undefined;
 root.render(<RichTextField label="Legacy highlight" value={legacyBlock.content} html={formatOf(legacyBlock,'content',legacyBlock.content)} onChange={(plain,html)=>{legacyEdit={plain,html};}}/>);
 await delay();
 const legacyField=document.querySelector<HTMLElement>('.mb-rich-input')!;
 legacyField.dispatchEvent(new Event('input',{bubbles:true}));await delay();
 assert(legacyEdit?.plain===legacyPlain&&legacyEdit.html.includes('background-color'),'Editor save lost legacy highlight');
 legacyBlock={...legacyBlock,content:legacyEdit!.plain,editorFormatting:{...legacyBlock.editorFormatting,content:legacyEdit!}};
 localStorage.setItem('pp:exchange:legacy-mark',JSON.stringify(legacyBlock));
 root.render(null);await delay();
 legacyBlock=JSON.parse(localStorage.getItem('pp:exchange:legacy-mark')!);
 localStorage.removeItem('pp:exchange:legacy-mark');
 root.render(<>{[legacyBlock,mdBlock].map((block,i)=><div key={i}><section id={'highlight-builder-'+i}><RichTextField label="Highlight" value={block.content} html={formatOf(block,'content',block.content)} onChange={()=>{}}/></section><section id={'highlight-preview-'+i}><FormattedText text={block.content} html={formatOf(block,'content',block.content)}/></section></div>)}</>);
 await delay();
 for(const mode of ['builder','preview']){
  const host=document.getElementById('highlight-'+mode+'-0')!;
  const highlights=[...host.querySelectorAll<HTMLElement>('span')].filter(n=>n.style.backgroundColor==='rgb(243, 223, 171)');
  assert(highlights.some(n=>n.textContent==='Legacy bold')&&highlights.some(n=>n.textContent==='native'),'Legacy or native highlight missing in '+mode);
  assert(host.querySelector('strong')?.textContent==='bold','Nested bold missing in '+mode);
  assert(!host.querySelector('mark,#unsafe,[onclick],[data-spoiler]'),'Unsafe legacy attributes survived in '+mode);
  const mdHost=document.getElementById('highlight-'+mode+'-1')!;
  assert(mdHost.querySelector('strong')?.textContent==='Bold'&&[...mdHost.querySelectorAll<HTMLElement>('span')].some(n=>n.textContent==='word'&&!!n.style.backgroundColor),'Markdown highlight or bold missing in '+mode);
 }
 // Check semantic Markdown in both the editor and shared renderer.
 const semanticSource={...markdown,content:'> **Remember** this.\n\n---\n\nUse '+String.fromCharCode(96)+'a*b'+String.fromCharCode(96)+'.\n\n~~~js\n# Literal code\n**literal** <tag>\n~~~\n\n- [x] Read\n- [ ] Discuss'};
 const semantic=appendExercises(saved!,saved!.stages[0].id,[semanticSource]).blocks.at(-1)!;
 const semanticHtml=formatOf(semantic,'content',semantic.content);
 const indicesHtml='x<sup>2</sup> + H<sub>2</sub>O';
 let codeEdit:{plain:string;html:string}|undefined;
 root.render(<><section id="semantic-builder"><RichTextField label="Semantic content" value={semantic.content} html={semanticHtml} onChange={()=>{}}/></section><section id="semantic-preview"><FormattedText text={semantic.content} html={semanticHtml}/><FormattedText text="x2 + H2O" html={indicesHtml}/></section><section id="semantic-toolbar"><RichTextField label="Code selection" value="select me" onChange={(plain,html)=>{codeEdit={plain,html};}}/></section></>);
 await delay();
 for(const id of ['semantic-builder','semantic-preview']){
  const host=document.getElementById(id)!;
  assert(host.querySelector('blockquote strong')?.textContent==='Remember','Quote missing in '+id);
  assert(host.querySelector('hr'),'Divider missing in '+id);
  assert(host.querySelector('code')?.textContent==='a*b','Inline code missing in '+id);
  assert(host.querySelector('pre code')?.textContent==='# Literal code\n**literal** <tag>','Code text changed in '+id);
  assert(!host.querySelector('pre strong,pre h2,pre tag'),'Code was interpreted as markup in '+id);
  assert(host.querySelector('li')?.textContent==='☑ Read','Static checklist missing in '+id);
 }
 assert(document.querySelector('#semantic-preview sup')?.textContent==='2'&&document.querySelector('#semantic-preview sub')?.textContent==='2','Typographic indices missing');
 const codeHost=document.getElementById('semantic-toolbar')!;
 const codeField=codeHost.querySelector<HTMLElement>('.mb-rich-input')!;
 codeField.focus();
 const codeRange=document.createRange();codeRange.selectNodeContents(codeField);
 const codeSelection=getSelection()!;codeSelection.removeAllRanges();codeSelection.addRange(codeRange);
 document.dispatchEvent(new Event('selectionchange'));
 codeHost.querySelector<HTMLButtonElement>('[aria-label="More text formatting"]')!.click();
 await delay();
 const inlineCodeButton=[...codeHost.querySelectorAll<HTMLButtonElement>('button')].find(b=>b.textContent.trim()==='Inline code')!;
 assert(inlineCodeButton,'Additional formatting menu did not open');
 inlineCodeButton.click();await delay();
 assert(codeField.querySelector('code')?.textContent==='select me'&&codeEdit?.plain==='select me'&&codeEdit.html.includes('<code>select me</code>'),'Inline code command changed text or did not save format');
 // Exercise the new paragraph styles via the real toolbar and persisted HTML.
 for(const [label,tag] of [['Heading 1','h1'],['Quote','blockquote']] as const){
  codeField.focus();const range=document.createRange();range.selectNodeContents(codeField);codeSelection.removeAllRanges();codeSelection.addRange(range);document.dispatchEvent(new Event('selectionchange'));
  codeHost.querySelector<HTMLButtonElement>('[aria-label="Paragraph style"]')!.click();await delay();
  const style=[...codeHost.querySelectorAll<HTMLButtonElement>('.mb-paragraph-menu button')].find(b=>b.textContent.trim()===label);
  assert(style,'Missing paragraph style: '+label);style!.click();await delay();
  assert(codeField.querySelector(tag)?.textContent==='select me'&&codeEdit?.html.includes('<'+tag+'>')&&codeEdit.plain.trim()==='select me','Paragraph command did not preserve content: '+label);
 }
 // A real editor must author nested lists using both buttons and Tab, preserving protected answers.
 const answerId='12345678-1234-1234-1234-123456789012';
 const originalList='<ul><li>Parent</li><li><strong>Child</strong> <span data-answer-field="'+answerId+'" data-answer-size="short">□</span></li><li>Next</li></ul>';
 let listEdit:{plain:string;html:string}|undefined;
 root.render(<section id="list-toolbar" className="mb-builder"><RichTextField label="List" value="Parent\nChild □\nNext" html={originalList} onChange={(plain,html)=>{listEdit={plain,html};}}/></section>);await delay();
 const listHost=document.getElementById('list-toolbar')!,listField=listHost.querySelector<HTMLElement>('.mb-rich-input')!;
 const selectList=(node:Node)=>{listField.focus();const r=document.createRange();r.selectNodeContents(node);r.collapse(false);getSelection()!.removeAllRanges();getSelection()!.addRange(r);document.dispatchEvent(new Event('selectionchange'));};
 selectList(listField.querySelector('strong')!);await delay();
 const increase=listHost.querySelector<HTMLButtonElement>('[aria-label="Increase list indent"]')!;
 assert(!increase.disabled,'List indent unavailable');increase.click();await delay();
 assert(listField.querySelector('ul ul li strong')?.textContent==='Child'&&listEdit?.html.includes(answerId),'Indent button lost formatting or answer');
 selectList(listField.querySelector('strong')!);await delay();
 listField.dispatchEvent(new KeyboardEvent('keydown',{key:'Tab',shiftKey:true,bubbles:true,cancelable:true}));await delay();
 assert(!listField.querySelector('ul ul')&&listField.querySelectorAll('ul>li').length===3,'Shift+Tab failed to promote item');
 selectList(listField.querySelector('strong')!);
 listField.dispatchEvent(new KeyboardEvent('keydown',{key:'Tab',bubbles:true,cancelable:true}));await delay();
 assert(listField.querySelector('ul ul li strong')&&listField.querySelectorAll('[data-answer-field]').length===1,'Tab failed to indent or duplicated protected field');
 selectList(listField.querySelector('strong')!);await delay();
 const decrease=listHost.querySelector<HTMLButtonElement>('[aria-label="Decrease list indent"]')!;
 assert(!decrease.disabled,'List outdent unavailable');decrease.click();await delay();
 assert(!listField.querySelector('ul ul')&&listField.textContent==='ParentChild □Next','Outdent button changed content');
 const paragraphTrigger=listHost.querySelector<HTMLButtonElement>('[aria-label="Paragraph style"]')!;paragraphTrigger.click();await delay();
 assert(listHost.querySelector('.mb-paragraph-menu'),'Paragraph popover missing');
 const paragraphGroup=paragraphTrigger.parentElement!;
 paragraphGroup.dispatchEvent(new PointerEvent('pointerout',{pointerType:'mouse',bubbles:true,relatedTarget:document.body}));await delay();
 assert(!listHost.querySelector('.mb-paragraph-menu'),'Paragraph popover did not close on pointer exit');
 const extraTrigger=listHost.querySelector<HTMLButtonElement>('[aria-label="More text formatting"]')!;
 extraTrigger.click();await delay();
 const extraMenu=listHost.querySelector<HTMLElement>('.mb-extra-format-menu')!;
 assert(extraMenu,'Additional formatting popover missing');
 const extraItem=extraMenu.querySelector('button')!;
 extraTrigger.dispatchEvent(new PointerEvent('pointerout',{pointerType:'mouse',bubbles:true,relatedTarget:extraItem}));await delay();
 assert(listHost.querySelector('.mb-extra-format-menu'),'Popover closed when moving into menu');
 extraItem.dispatchEvent(new PointerEvent('pointerout',{pointerType:'mouse',bubbles:true,relatedTarget:document.body}));await delay();
 assert(!listHost.querySelector('.mb-extra-format-menu'),'Additional formatting popover did not close on pointer exit');
 extraTrigger.click();await delay();
 extraTrigger.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}));await delay();
 assert(!listHost.querySelector('.mb-extra-format-menu'),'Additional formatting popover did not close on Escape');
 // Check independent Instructions in the editor and the common preview path.
 const instructionBlock=appendExercises(saved!,saved!.stages[0].id,[{...markdown,instructions:'**Read first.** ||Hint||'}]).blocks.at(-1)!;
 const noInstruction={...instructionBlock,id:'empty-instructions',instructions:''};
 const duplicate={...instructionBlock,id:'duplicate-instructions',instructions:instructionBlock.title};
 let editedInstructions:string|undefined;
 root.render(<><section id="instructions-author"><ExerciseInstructionsEditor block={instructionBlock} onChange={value=>{editedInstructions=value;}}/></section><section id="instructions-preview"><ExerciseInstructions block={instructionBlock}/><ExerciseInstructions block={noInstruction}/><ExerciseInstructions block={duplicate}/></section></>);
 await delay();
 const instructionPreview=document.querySelector('#instructions-preview')!;
 assert(instructionPreview.querySelectorAll('.mb-exercise-instructions').length===1,'Empty or duplicate instructions should not produce a row');
 assert(instructionPreview.querySelector('strong')?.textContent==='Read first.','Instruction formatting lost in preview');
 assert(instructionPreview.querySelector('button[aria-label="Reveal spoiler"]'),'Instruction spoiler missing');
 const toggle=document.querySelector<HTMLButtonElement>('#instructions-author button[aria-expanded="false"]')!;
 toggle.click();await delay();
 const editor=document.querySelector<HTMLElement>('#instructions-author [contenteditable="true"]')!;
 assert(editor?.querySelector('strong')?.textContent==='Read first.','Instruction formatting lost in editor');
 editor.textContent='Updated instruction';
 editor.dispatchEvent(new Event('input',{bubbles:true}));await delay();
 assert(editedInstructions==='Updated instruction','Instruction editor failed to save text');
 root.render(null);await delay();
 await expandedRoundTrip();
 document.getElementById('result')!.textContent='PASS';
}catch(error){
 document.getElementById('result')!.textContent='FAIL '+(error as Error).message;
}
