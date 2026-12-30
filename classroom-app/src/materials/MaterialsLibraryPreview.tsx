import {LibraryTree,LibraryNode,LibraryContext,usePreference} from './LibraryTree';
import {LibraryTools,titleOnOverflow,ToolIcon,ItemMenu,confirmFolder} from './LibraryTools';
import {FolderIcon} from './FolderIcon';
import {TrashButton,TrashFeedback,useTrashMove} from './MaterialTrash';
import {positionActionsMenu} from './positionActionsMenu';
import {ExchangeActionIcon} from '../ui/ExchangeActionIcon';
import {defaultMaterialFilters,searchActive,folderScope,folderPath,matchesMaterial,matchesFolder,filterCount,type MaterialFilters} from './materialSearch';
import {MaterialSearchFilters,SearchSuggestions,MaterialListTags} from './MaterialSearchFilters';
import {ImportDialog} from "../exchange/ExchangeDialogs";
import {importedPlan} from "../exchange/model";
import {appDialog,requestDraftExit} from '../ui/appDialog';
import {useEffect,useLayoutEffect,useMemo,useRef,useState} from 'react';
import {ui,t,dateLocale,getLanguage,useLanguage} from '../i18n';
import {VocabularySets} from '../builder/VocabularySets';
import {FillersPanel} from '../builder/FillersPanel';
import {DiagnosticMaterials} from '../diagnostics/DiagnosticMaterials';
import {MaterialBuilder} from '../builder/MaterialBuilder';
import {recoverNewImport} from '../builder/draftController';
import {ExercisePreview,allowSnapshotExit} from '../builder/ExercisePreview';
import {flushLiveNotes} from '../builder/liveNoteSaving';
import {supabase} from '../supabase';
import {LessonStudio} from '../planning/LessonStudio';
import type {Plan} from '../planning/model';
import type {PlanRow} from '../planning/api';
import {summarizeMaterial} from './repository';
import type {LibraryPlan,LibrarySummary,MaterialSection} from './repository';
import {createProductionRepository,retryLibraryRead} from './productionRepository';
import {FolderDialog} from './FolderDialog';
import type {LibraryAction} from './FolderDialog';
import {materialRank,reconcileMaterialOrder,readMaterialSort,compareMaterialNumbers} from './materialOrder';
import {readMaterialLocation,writeMaterialLocation,clearMaterialLocation,copyMaterialLink,type MaterialLocation} from './materialHistory';
import {bindMaterialPanelDrag} from './materialPanelDrag';
import './materials-library.css';
function countText(n:number,kind:'material'|'folder'|'item'){
 const form=new Intl.PluralRules(getLanguage()).select(n);
 const suffix=form==='one'?'One':form==='few'?'Few':'Many';
 return n+' '+t(`materials.${kind}${suffix}`);
}
export {FolderIcon};
function DocumentIcon(){return <svg aria-hidden="true" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className="ml-outline-icon"><path d="M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9zM14 3v6h6M8 13h8M8 17h6"/></svg>;}
type Section='lessons'|'vocabulary'|'fillers'|'recent'|'diagnostics';
export function MaterialsLibraryPreview({user}:{user:string;onOld:()=>void}){
 useLanguage(); // Re-render the mounted library on a host language change without resetting its state.
 const pref='materials.nav:'+user+':';
 const [vocabularyTarget,setVocabularyTarget]=useState(()=>new URLSearchParams(location.search).get('vocabulary'));
 const [libraryTab,setLibraryTab]=usePreference<Section>(pref+'section','lessons');
 const [expanded,setExpanded]=usePreference<string[]>(pref+'open',['lessons']);
 const [width,resize]=usePreference(pref+'width',268);
 const [treeChoice,setTreeChoice]=usePreference<boolean|null>(pref+'visible',null);
 const [slot,setSlot]=useState<HTMLDivElement|null>(null);
 const [trashTarget,setTrashTarget]=useState<HTMLButtonElement|null>(null);
 const [trashDrop,setTrashDrop]=useState(false);
 const [recentQuery,searchRecent]=useState('');
 const container=useRef<HTMLElement>(null);
 const [treeDrop,setTreeDrop]=useState<{id:string;zone:'in'|'before'|'after';surface:'tree'|'row'}>();
 const [lastFolder,rememberFolder]=usePreference<string|null>(pref+'folder',null);
 const repo=useMemo(()=>createProductionRepository(user),[user]);
 const [sections,setSections]=useState<MaterialSection[]>([]),[drafts,setDrafts]=useState<LibrarySummary[]>([]),[folder,setFolder]=useState<string|null>(lastFolder),[narrow,setNarrow]=useState(false),[search,setSearch]=useState(''),[sort,setSort]=useState(()=>{try{return readMaterialSort(localStorage,user);}catch{return 'number-desc';}}),[grid,setGrid]=useState(false),[editor,setEditor]=useState<LibraryPlan|null>(null),[legacyEditor,setLegacyEditor]=useState(false),[action,setAction]=useState<LibraryAction|null>(null),[menu,setMenu]=useState<string|null>(null),[error,setError]=useState('');
 const [filters,setFilters]=useState<MaterialFilters>({...defaultMaterialFilters});
 const searching=searchActive(search,filters);
 function closeSearch(){setSearch('');setFilters({...defaultMaterialFilters});}
 useEffect(()=>{if(lastFolder!==folder)rememberFolder(folder);},[folder]);
 const [linkNotice,setLinkNotice]=useState<{message:string}|null>(null);
 useEffect(()=>{
  if(!linkNotice)return;
  const timer=window.setTimeout(()=>setLinkNotice(null),3000);
  return ()=>window.clearTimeout(timer);
 },[linkNotice]);
 const [libraryState,setLibraryState]=useState<'loading'|'ready'|'error'>('loading');
 const trash=useTrashMove('lesson',()=>void load());
 const folderTrash=useTrashMove('folder',()=>void load());
 useEffect(()=>{
  if(libraryState==='ready'&&folder&&!sections.some(f=>f.id===folder)){
   setFolder(null);record({folder:null,material:null},true);
  }
 },[sections,folder,libraryState]);

 const loadGeneration=useRef(0);
 const [initialRestore,setInitialRestore]=useState(()=>{if(readMaterialLocation(user)?.material)return true;try{return !!JSON.parse(sessionStorage.getItem('profiprofit:classroom:location:'+user)||'null')?.id;}catch{return false;}});
 const [livePreview,setLivePreview]=useState(false); const [liveSessionId,setLiveSessionId]=useState<string>();
 const [snapshot,setSnapshot]=useState<{id:string;source_plan_id:string;body:LibraryPlan['body'];participants:string[];status?:string;reserve_reveal_enabled?:boolean;videoLesson?:{teacherId:string;calendarLessonId:number;date:string;time:string;timezone:string;sessionStatus:string}}|null>(null);
 const [snapshotLoading,setSnapshotLoading]=useState(false),[progressStudent,setProgressStudent]=useState('');
 const [materialLoading,setMaterialLoading]=useState(false),[paceSource,setPaceSource]=useState<Plan|undefined>();
 function updateSummary(row:LibraryPlan){if(row.revision===0)return;setDrafts(old=>{const current=old.find(x=>x.id===row.id);const summary=summarizeMaterial({...row,library_number:current?.library_number??row.library_number});return current?old.map(x=>x.id===row.id&&x.revision<=row.revision?summary:x):[...old,summary];});}
 const snapshotRef=useRef(snapshot);snapshotRef.current=snapshot;
 const [sourceEdit,setSourceEdit]=useState<{row:LibraryPlan;exercise?:string;snapshotId:string;sessionId:string;generation:number;operationId:string;identity:Record<string,string>}|null>(null);
 const committedReturn=useRef<{saved:PlanRow;material:NonNullable<typeof snapshot>;identity:Record<string,string>}|null>(null);
 const sourceEditRef=useRef(sourceEdit);sourceEditRef.current=sourceEdit;
 const [materialSkeletonVisible,setMaterialSkeletonVisible]=useState(false);
 const keepLibraryWhileOpening=materialLoading&&!editor&&!snapshot&&!sourceEdit&&!initialRestore&&libraryState==='ready';
 useEffect(()=>{
  if(!keepLibraryWhileOpening){setMaterialSkeletonVisible(false);return;}
  // Fast reads should not flash a full skeleton between two complete screens.
  // Keep the existing list visible and inert; show the workspace placeholder
  // only if the same navigation is still waiting after 650 ms.
  const timer=setTimeout(()=>setMaterialSkeletonVisible(true),650);
  return()=>{clearTimeout(timer);setMaterialSkeletonVisible(false);};
 },[keepLibraryWhileOpening]);
 const sourceNavigation=useMemo<MaterialLocation|undefined>(()=>sourceEdit?{folder:sourceEdit.row.section_id,material:sourceEdit.row.id,exercise:sourceEdit.exercise,preview:false}:undefined,[sourceEdit]);
 const openingSource=useRef(false);
 const [participantNames,setParticipantNames]=useState<Record<string,string>>({});
 useEffect(()=>{
  setParticipantNames({});
  if(!snapshot?.participants.length)return;
  let active=true;
  void (async()=>{try{
   const {data,error}=await supabase.from('students').select('id,name').eq('teacher_id',user).in('id',snapshot.participants);
   if(active&&!error&&data)setParticipantNames(Object.fromEntries(data.map(row=>[String(row.id),String(row.name||'')])));
  }catch{/* Generic participant label remains usable if names are unavailable. */}})();
  return()=>{active=false;};
 },[snapshot?.id,user]);
 const orderKey='profiprofit:material-order:'+user;
 const [manualOrders,setManualOrders]=useState<Record<string,string[]>>(()=>{try{return JSON.parse(localStorage.getItem(orderKey)||'{}')||{};}catch{return {};}});
 const effectiveOrders=useMemo(()=>reconcileMaterialOrder(manualOrders,drafts),[manualOrders,drafts]);
 useEffect(()=>{if(libraryState!=='ready')return;if(effectiveOrders!==manualOrders)setManualOrders(effectiveOrders);try{localStorage.setItem(orderKey,JSON.stringify(effectiveOrders));}catch{}},[effectiveOrders,manualOrders,orderKey,libraryState]);
 const dragMaterial=useRef<string|null>(null);
 const folderOrderKey='profiprofit:folder-order:'+user;
 const [folderOrders,setFolderOrders]=useState<Record<string,string[]>>(()=>{try{return JSON.parse(localStorage.getItem(folderOrderKey)||'{}')||{};}catch{return {};}});

 const pointerTarget=(x:number,y:number)=>{const row=document.elementFromPoint(x,y)?.closest<HTMLElement>('[data-material-row]');if(!row||!row.dataset.materialRow||!container.current?.contains(row)||row.dataset.materialRow===dragMaterial.current)return null;if(searching||libraryTab!=='lessons')return null;const from=rows.find(r=>r.id===dragMaterial.current),to=rows.find(r=>r.id===row.dataset.materialRow);if(!from||!to||!!from.folder!==!!to.folder)return null;const bounds=row.getBoundingClientRect();return {id:row.dataset.materialRow,after:grid?x>bounds.left+bounds.width/2:y>bounds.top+bounds.height/2};};
 const [dropTarget,setDropTarget]=useState<{id:string;after:boolean}|null>(null);
 useEffect(()=>{try{localStorage.setItem('profiprofit:material-sort:v3:'+user,sort);}catch{}},[sort,user]);
 const tree=treeChoice??!narrow;
 // Consume a live launch exactly once; an explicit lesson URL wins on reload.
 useEffect(()=>{
  let active=true;
  const consume=()=>{try{sessionStorage.removeItem('profiprofit:pending-live-material');}catch{}};
  const launch=(detail:{materialId?:string;sessionId?:string})=>{consume();void launchLive(detail);};
  try{const raw=sessionStorage.getItem('profiprofit:pending-live-material');if(raw){consume();const route=readMaterialLocation(user);if(!route?.material)void launch(JSON.parse(raw));}}catch{}
  const open=(event:Event)=>{const detail=(event as CustomEvent<{materialId?:string;sessionId?:string}>).detail;if(detail)void launch(detail);};
  window.addEventListener('profiprofit:open-live-material',open);return()=>{active=false;window.removeEventListener('profiprofit:open-live-material',open);};
 },[repo]);
 useEffect(()=>{const leave=(e:Event)=>{const resume=(e as CustomEvent<{resume?:()=>void}>).detail?.resume;if(!resume){if(document.querySelector('[data-snapshot-unsaved],[data-live-note-unsaved]'))e.preventDefault();return;}e.preventDefault();void (async()=>{if(!await allowSnapshotExit()||!await requestDraftExit())return;navigationEpoch.current++;setMaterialLoading(false);setSnapshotLoading(false);setSourceEdit(null);setSnapshot(null);setLivePreview(false);setLiveSessionId(undefined);setNavigation(null);setLibraryTab('lessons');setEditor(null);setLegacyEditor(false);setFolder(null);setMenu(null);setAction(null);rememberLocation(null);resume();})();};window.addEventListener('profiprofit:leave-materials',leave);return()=>window.removeEventListener('profiprofit:leave-materials',leave);},[user]);
 useEffect(()=>{
  if(!snapshot)return;
  const returnToLibrary=async(e:Event)=>{e.preventDefault();if(sourceEditRef.current)return;if(await allowSnapshotExit()&&await requestDraftExit())closeSnapshot();};
  window.addEventListener('profiprofit:return-material-library',returnToLibrary);return()=>window.removeEventListener('profiprofit:return-material-library',returnToLibrary);
 },[snapshot]);
 const locationKey='profiprofit:classroom:location:'+user;
 const [navigation,setNavigation]=useState<MaterialLocation|null>(()=>readMaterialLocation(user));
 const navigationRef=useRef(navigation);navigationRef.current=navigation;
 const navigationEpoch=useRef(0),liveLaunchEpoch=useRef<number|null>(null);
 const editorRef=useRef(editor);editorRef.current=editor;
 const liveRef=useRef(livePreview);liveRef.current=livePreview;
 function record(location:MaterialLocation,replace=false){writeMaterialLocation(user,location,replace);}
 function ensureHistory(){if(!readMaterialLocation(user))record({folder,material:null},true);}

 useEffect(()=>{if(editor&&livePreview&&liveSessionId)rememberLocation(editor.id,'live',liveSessionId);},[editor?.id,livePreview,liveSessionId]);
 function rememberLocation(id:string|null,mode:'builder'|'studio'|'live'='builder',sessionId?:string){try{sessionStorage.removeItem('profiprofit:pending-live-material');if(mode==='live')clearMaterialLocation();if(id)sessionStorage.setItem(locationKey,JSON.stringify({id,mode,sessionId}));else sessionStorage.removeItem(locationKey);}catch{}}
 async function launchLive(detail:{materialId?:string;sessionId?:string}){
  if(!detail.sessionId||!await allowSnapshotExit()||!await requestDraftExit())return;
  if(!window.dispatchEvent(new Event('profiprofit:checkpoint-material-navigation',{cancelable:true})))return;
  const epoch=++navigationEpoch.current;liveLaunchEpoch.current=epoch;setSourceEdit(null);setMaterialLoading(false);setSnapshotLoading(true);setPaceSource(undefined);
  try{
   const {data:material,error:rpcError}=await supabase.rpc('get_teacher_live_snapshot',{p_session_id:detail.sessionId});
   if(epoch!==navigationEpoch.current)return;
   if(rpcError&&rpcError.code!=='PGRST202')throw rpcError;
   if(material){
    if(!material.id||!material.source_plan_id||!material.body||!Array.isArray(material.participants))throw Error('Invalid lesson snapshot');
    if(material.status==='active'){try{const source=await repo.loadMaterial(material.source_plan_id);if(epoch!==navigationEpoch.current)return;setPaceSource(source?.body);}catch{/* Snapshot timing remains usable if the optional source is unavailable. */}}
    if(epoch!==navigationEpoch.current)return;
    let videoLesson;
    if(import.meta.env.VITE_PP149_VIDEO_ENABLED==='true'&&material.status==='active'&&material.participants.length===1){
     // Video is optional. A failed calendar lookup should leave the lesson usable.
     try{
      const {data:session}=await supabase.from('live_sessions').select('calendar_lesson_id,started_at,ended_at').eq('id',detail.sessionId).maybeSingle();
      if(session?.calendar_lesson_id&&session.started_at&&!session.ended_at){
       const {data:lesson}=await supabase.from('lessons').select('date,time,timezone,group_id').eq('id',session.calendar_lesson_id).maybeSingle();
       if(lesson&&!lesson.group_id)videoLesson={teacherId:user,calendarLessonId:Number(session.calendar_lesson_id),date:lesson.date,time:lesson.time,timezone:lesson.timezone,sessionStatus:material.status};
      }
     }catch{/* The lesson can proceed without video. */}
    }
    if(epoch!==navigationEpoch.current)return;
    setSnapshot({...material,videoLesson});setProgressStudent(material.participants.length===1?material.participants[0]:'');setEditor(null);setLegacyEditor(false);setNavigation(null);setLiveSessionId(detail.sessionId);setLivePreview(true);rememberLocation(material.source_plan_id,'live',detail.sessionId);setError('');return;
   }
   const found=detail.materialId?await repo.loadMaterial(detail.materialId):null;if(epoch!==navigationEpoch.current)return;
   if(!found)throw Error('Материал занятия не найден в вашей библиотеке.');
   setSnapshot(null);updateSummary(found);setFolder(found.section_id);setNavigation(null);setLiveSessionId(detail.sessionId);setLivePreview(true);setEditor(found);setLegacyEditor(false);rememberLocation(found.id,'live',detail.sessionId);setError('');
  }catch(e){if(epoch===navigationEpoch.current)setError((e as Error).message);}
  finally{if(liveLaunchEpoch.current===epoch){liveLaunchEpoch.current=null;setSnapshotLoading(false);}}
 }
 async function revealLiveReserve(id:string){
  const current=snapshotRef.current,session=liveSessionId,epoch=navigationEpoch.current;
  if(!current||!session||current.status!=='active'||!current.reserve_reveal_enabled)throw Error('Reserve unavailable');
  const {data,error:rpcError}=await supabase.rpc('pp518_reveal_reserve',{p_session_id:session,p_snapshot_id:current.id,p_block_id:id});
  if(rpcError)throw rpcError;
  if(data?.snapshotId!==current.id||!Array.isArray(data?.body?.blocks)||!data.body.blocks.some((b:Plan['blocks'][number])=>b.id===id&&b.reserveRevealedForLesson===true&&!b.hiddenFromStudent))throw Error('Invalid reserve response');
  if(epoch!==navigationEpoch.current||snapshotRef.current?.id!==current.id)return;
  setSnapshot(old=>old?.id===current.id&&old.status==='active'?{...old,body:data.body}:old);
 }
 async function openSourceBuilder(exercise?:string){
  const current=snapshotRef.current,session=liveSessionId;
  if(!current||!session||current.status!=='active'||openingSource.current)return;
  if(!await flushLiveNotes())return;
  // Do not discard pending lesson answers simply to edit the reusable material.
  if(document.querySelector('[data-snapshot-unsaved]')){setError(t('live.builderProgressPending'));return;}
  const epoch=navigationEpoch.current;
  openingSource.current=true;setError('');
  try{
   const [row,context]=await Promise.all([repo.loadMaterial(current.source_plan_id),supabase.rpc('get_live_revision_context',{p_session_id:session,p_snapshot_id:current.id})]);
   if(epoch!==navigationEpoch.current||snapshotRef.current?.id!==current.id)return;
   if(document.querySelector('[data-snapshot-unsaved]')){setError(t('live.builderProgressPending'));return;}
   if(!row)throw Error(t('live.builderSourceMissing'));
   if(context.error)throw Error(context.error.message||t('live.builderLessonMissing'));
   const c=context.data;
   if(!Number.isInteger(c?.generation)||c.generation<0||c.sourceRevision!==row.revision||!c.identity||typeof c.identity!=='object'||Array.isArray(c.identity))throw Error(t('live.appendRevisionConflict'));
   const sourceId=Object.entries(c.identity).find(([,id])=>id===exercise)?.[0]||exercise;
   committedReturn.current=null;
   setSourceEdit({row,exercise:row.body.blocks.some(b=>b.id===sourceId)?sourceId:row.body.blocks[0]?.id,snapshotId:current.id,sessionId:session,generation:c.generation,operationId:crypto.randomUUID(),identity:c.identity});
  }catch(e){if(epoch===navigationEpoch.current)setError((e as Error).message);}
  finally{openingSource.current=false;}
 }
 function returnFromSource(saved:PlanRow){
  const editing=sourceEditRef.current;
  if(!editing)return;
  const committed=committedReturn.current;
  if(committed){
   const material=committed.material;
   // The live-only identity can change when an exercise is edited. Keep
   // the teacher on the corresponding new version, not an arbitrary step.
   const oldId=editing.exercise?(editing.identity[editing.exercise]||editing.exercise):undefined;
   const newId=editing.exercise?(committed.identity[editing.exercise]||editing.exercise):undefined;
   if(newId&&newId!==oldId&&material.body.blocks.some(b=>b.id===newId)){
    try{sessionStorage.setItem('pp-live-progress:'+editing.sessionId+':teacher:live-snapshot:'+material.id+':'+progressStudent+':exercise',newId);}catch{}
   }
   updateSummary({...editing.row,...saved});setPaceSource(material.body);
   setSnapshot(material);setProgressStudent(old=>material.participants.includes(old)?old:material.participants.length===1?material.participants[0]:'');
  }
  committedReturn.current=null;setSourceEdit(null);setError('');
 }
 async function applyFromSource(draft:PlanRow):Promise<PlanRow>{
  const editing=sourceEditRef.current;
  if(!editing||draft.id!==editing.row.id||draft.revision!==editing.row.revision)throw Error(t('live.builderLessonMissing'));
  const epoch=navigationEpoch.current;
  const uncertain=(message:string)=>Object.assign(Error(message),{uncertain:true});
  let response;
  try{response=await supabase.rpc('save_live_material_revision',{
   p_session_id:editing.sessionId,p_snapshot_id:editing.snapshotId,p_expected_generation:editing.generation,
   p_source_revision:draft.revision,p_body:draft.body,p_operation_id:editing.operationId
  });}catch(e){throw uncertain((e as Error).message||t('live.appendUnknownResult'));}
  if(epoch!==navigationEpoch.current||sourceEditRef.current!==editing)throw uncertain(t('live.builderLessonMissing'));
  if(response.error){
   const code=response.error.code;
   if(code==='PT409'||code==='42501'||code==='22023'||code==='PGRST202')throw Error(response.error.message||t('live.appendRevisionConflict'));
   throw uncertain(response.error.message||t('live.appendUnknownResult'));
  }
  const data=response.data,material=data?.snapshot,saved=data?.source;
  if(!saved||saved.id!==draft.id||!Number.isInteger(saved.revision)||saved.revision<draft.revision||!saved.body
   ||material?.id!==editing.snapshotId||material.source_plan_id!==draft.id||material.status!=='active'||!Array.isArray(material.body?.blocks)||!Array.isArray(material.participants)
   ||!data.identity||typeof data.identity!=='object'||Array.isArray(data.identity))
   throw uncertain(t('live.appendUnknownResult'));
  committedReturn.current={saved,material,identity:data.identity};
  return saved as PlanRow;
 }
 async function showFinishedFeedback(sessionId:string,studentId:string){
  const host=window as Window&{openFinishedLessonFeedback?:(session:string,student:string)=>Promise<boolean>;returnToCalendarAfterLesson?:()=>void};
  if(!host.openFinishedLessonFeedback)return;
  const copy={ru:{title:'Урок завершён',message:'Отзыв не удалось открыть. Можно повторить или написать его позже.',retry:'Повторить',later:'Напишу позже'},en:{title:'Lesson completed',message:'Feedback could not be opened. Retry or write it later.',retry:'Retry',later:'Write later'},pl:{title:'Lekcja zakończona',message:'Nie udało się otworzyć opinii. Spróbuj ponownie lub napisz później.',retry:'Ponów',later:'Napiszę później'}}[getLanguage()];
  for(;;){
   try{if(await host.openFinishedLessonFeedback(sessionId,studentId))return;}catch(error){console.warn('Open completed feedback:',error);}
   if(await appDialog(copy.title,copy.message,[{value:'later',label:copy.later},{value:'retry',label:copy.retry,primary:true}],'later')!=='retry'){host.returnToCalendarAfterLesson?.();return;}
  }
 }
 function closeSnapshot(){navigationEpoch.current++;setMaterialLoading(false);setSnapshotLoading(false);setPaceSource(undefined);setSourceEdit(null);setSnapshot(null);setLivePreview(false);setLiveSessionId(undefined);rememberLocation(null);void load();}
 async function openEditor(row:LibrarySummary|LibraryPlan){
  if(materialLoading)return;
  if(!await allowSnapshotExit()||!await requestDraftExit())return;
  const epoch=++navigationEpoch.current;setMaterialLoading(true);setError('');
  try{
   const fresh=await retryLibraryRead(()=>repo.loadMaterial(row.id),()=>epoch===navigationEpoch.current);
   if(epoch!==navigationEpoch.current)return;if(!fresh)throw Error(getLanguage()==='en'?'Material not found or access denied.':'Материал не найден или нет доступа.');
   updateSummary(fresh);ensureHistory();const next={folder:fresh.section_id,material:fresh.id};record(next);setNavigation(next);setFolder(fresh.section_id);setSourceEdit(null);setSnapshot(null);setSnapshotLoading(false);setLivePreview(false);setLiveSessionId(undefined);setEditor(fresh);setLegacyEditor(false);rememberLocation(fresh.id);setError('');
  }catch(e){if(epoch===navigationEpoch.current)setError((e as Error).message);}
  finally{if(epoch===navigationEpoch.current)setMaterialLoading(false);}
 }

 useEffect(()=>{if(editor||!container.current)return;const observer=new ResizeObserver(entries=>setNarrow(entries[0].contentRect.width<760));observer.observe(container.current);return()=>observer.disconnect();},[editor]);
 
 useLayoutEffect(()=>{
  if(menu===null)return;
  const panel=container.current?.querySelector<HTMLElement>('.ml-menu-wrap > .ml-menu');
  if(panel)return positionActionsMenu(panel,()=>setMenu(null));
 },[menu]);
 useEffect(()=>{const outside=(e:PointerEvent)=>{if(!(e.target as Element).closest('.ml-menu-wrap'))setMenu(null);};document.addEventListener('pointerdown',outside);return()=>document.removeEventListener('pointerdown',outside);},[]);

 async function restoreHistory(location:MaterialLocation,refreshList=true){
  if(snapshotRef.current&&!await allowSnapshotExit()){clearMaterialLocation();return;}
  const epoch=++navigationEpoch.current;
  // A browser traversal cannot be cancelled; checkpoint a dirty editor before changing it.
  if(sourceEditRef.current||editorRef.current?.id!==location.material){
   if(!await requestDraftExit()||!window.dispatchEvent(new Event('profiprofit:checkpoint-material-navigation',{cancelable:true}))){
    const previous=editorRef.current;record(navigationRef.current??{folder:previous?.section_id??null,material:previous?.id??null});return;
   }
  }
  setSourceEdit(null);setSnapshot(null);setSnapshotLoading(false);setMaterialLoading(false);setFolder(location.folder);if(refreshList||location.material)setLibraryTab('lessons');setMenu(null);setAction(null);setNavigation(location);
  if(!location.material){setEditor(null);setLegacyEditor(false);setLivePreview(false);setLiveSessionId(undefined);rememberLocation(null);try{if(refreshList){const data=await repo.listMaterials();if(epoch===navigationEpoch.current)setDrafts(old=>data.map(row=>{const current=old.find(x=>x.id===row.id);return current&&current.revision>row.revision?current:row;}));}}catch(e){if(epoch===navigationEpoch.current)setError((e as Error).message);}return;}
  if(editorRef.current?.id===location.material&&!liveRef.current){rememberLocation(location.material);return;}
  setMaterialLoading(true);try{
   const saved=await retryLibraryRead(()=>repo.loadMaterial(location.material!),()=>epoch===navigationEpoch.current);
   if(epoch!==navigationEpoch.current)return;
   const found=saved??recoverNewImport(repo,location.material,user);
   // Returning to a discarded first import should reopen the folder, not a missing lesson.
   if(!found&&'initialImport' in location&&location.initialImport){
    const next={folder:location.folder,material:null};record(next,true);setNavigation(next);setEditor(null);setLegacyEditor(false);rememberLocation(null);return;
   }
   if(!found)throw Error(getLanguage()==='en'?'Material not found or access denied.':'Материал не найден или нет доступа.');
   updateSummary(found);
   const missing=!!location.exercise&&!found.body.blocks.some(b=>b.id===location.exercise);
   const next={...location,folder:found.section_id,exercise:missing?undefined:location.exercise};
   record(next,true);setNavigation(next);setFolder(found.section_id);setLivePreview(false);setLiveSessionId(undefined);setLegacyEditor(false);setEditor(found);rememberLocation(found.id);setError('');
  }catch(e){if(epoch!==navigationEpoch.current)return;setEditor(null);setError((e as Error).message);rememberLocation(null);const next={folder:location.folder,material:null};record(next,true);setNavigation(next);}
  finally{if(epoch===navigationEpoch.current)setMaterialLoading(false);}
 }
 async function load(){const generation=++loadGeneration.current;setLibraryState('loading');try{setError('');const epoch=navigationEpoch.current;const current=()=>generation===loadGeneration.current;const [data,folders]=await Promise.all([retryLibraryRead(()=>repo.listMaterials(),current),retryLibraryRead(()=>repo.sections(),current)]);if(!current())return;const navigationChanged=epoch!==navigationEpoch.current||liveLaunchEpoch.current!==null;setDrafts(old=>data.map(row=>{const current=old.find(x=>x.id===row.id);return current&&current.revision>row.revision?current:row;}));setSections(folders);setLibraryState('ready');if(!navigationChanged&&!editorRef.current&&!liveRef.current){try{
  if(document.getElementById('classroom-materials-root')?.dataset.tourOwner===user)return;
  if(new URLSearchParams(location.search).has('vocabulary')){
   setLibraryTab('vocabulary');
   const url=new URL(location.href);
   url.searchParams.delete('vocabulary');
   history.replaceState(history.state,'',url);
   rememberLocation(null);
   return;
  }
  const route=readMaterialLocation(user);if(route){await restoreHistory(route,false);}
  else {const saved=JSON.parse(sessionStorage.getItem(locationKey)||'null') as {id?:string;mode?:string;sessionId?:string}|null;if(saved?.mode==='live'&&saved.sessionId){await launchLive({sessionId:saved.sessionId,materialId:saved.id});}else if(saved?.id){const found=await repo.loadMaterial(saved.id);if(!current()||epoch!==navigationEpoch.current)return;if(found){updateSummary(found);setFolder(found.section_id);setLivePreview(saved.mode==='live'&&!!saved.sessionId);setLiveSessionId(saved.mode==='live'?saved.sessionId:undefined);setEditor(found);setLegacyEditor(saved.mode==='studio');if(saved.mode!=='live'){const next={folder:found.section_id,material:found.id};record(next,true);setNavigation(next);}}else rememberLocation(null);}else record({folder,material:null},true);}
 }catch{}}}catch(e){if(generation===loadGeneration.current){setError((e as Error).message);setLibraryState('error');}}finally{if(generation===loadGeneration.current)setInitialRestore(false);}}
 useEffect(()=>{void load();const changed=(e:StorageEvent)=>{if(e.key?.startsWith('mec:materials:mock-preview:v1:'+encodeURIComponent(user)))void load();};const pop=(e:PopStateEvent)=>{const route=readMaterialLocation(user,e.state);if(route)void restoreHistory(route);else if(window.location.pathname.replace(/\/$/,'')==='/materials')void restoreHistory({folder:null,material:null});};window.addEventListener('popstate',pop);window.addEventListener('storage',changed);return()=>{loadGeneration.current++;window.removeEventListener('storage',changed);window.removeEventListener('popstate',pop);};},[repo]);
 useEffect(()=>{const close=(e:KeyboardEvent)=>{if(e.key==='Escape')setMenu(null);};window.addEventListener('keydown',close);return()=>window.removeEventListener('keydown',close);},[]);
 async function copyLink(id:string){setMenu(null);try{await copyMaterialLink(id);setLinkNotice({message:getLanguage()==='en'?'Link copied':'Ссылка скопирована'});}catch{setLinkNotice({message:getLanguage()==='en'?'Could not copy link':'Не удалось скопировать ссылку'});}}
 function go(id:string|null){closeSearch();if(id===folder)return;ensureHistory();record({folder:id,material:null});setNavigation({folder:id,material:null});if(narrow&&(container.current?.clientWidth||0)<=540)setTreeChoice(false);setFolder(id);setMenu(null);
  if(id){
   const path=new Set(['lessons']);
   let cursor:string|null=id;
   while(cursor&&!path.has(cursor)){path.add(cursor);cursor=sections.find(f=>f.id===cursor)?.parent_id??null;}
   reveal([...path]);
  }
 }
 const current=sections.find(f=>f.id===folder);const crumbs:MaterialSection[]=[];let p=folder;const seen=new Set<string>();while(p&&!seen.has(p)){seen.add(p);const f=sections.find(f=>f.id===p);if(!f)break;crumbs.unshift(f);p=f.parent_id;}
 function folderSummary(id:string|null){const visited=new Set<string>();const queue=[id];while(queue.length){const parent=queue.pop();for(const f of sections){if(f.parent_id===parent&&!visited.has(f.id)&&f.id!==id){visited.add(f.id);queue.push(f.id);}}}const total=drafts.filter(d=>d.section_id===id||(d.section_id!==null&&visited.has(d.section_id))).length;return countText(total,'material')+(visited.size?' · '+countText(visited.size,'folder'):'');}
 const scope=filters.location==='folder'?folderScope(sections,folder):null;
 const inScope=(id:string|null)=>!scope||scope.has(id);
 const searchableMaterials=drafts.filter(d=>inScope(d.section_id));
 const children=searching?sections.filter(f=>f.id!==folder&&inScope(f.parent_id)&&matchesFolder(f.title,search,filters)):sections.filter(f=>f.parent_id===folder);
 const materials=searching?searchableMaterials.filter(d=>matchesMaterial(d.body,search,filters)):drafts.filter(d=>d.section_id===folder);
 const rows=[...children.map(f=>({id:f.id,title:f.title,updated:f.updated_at,folder:f,material:null as LibrarySummary|null})),...materials.map(m=>({id:m.id,title:m.body.title,updated:m.updated_at,folder:null as MaterialSection|null,material:m}))].sort((a,b)=>{
  const kind=Number(!!b.folder)-Number(!!a.folder);if(kind)return kind;
  if(a.folder&&b.folder){if(a.folder.parent_id!==b.folder.parent_id)return folderPath(sections,a.folder.parent_id).localeCompare(folderPath(sections,b.folder.parent_id))||a.title.localeCompare(b.title);return materialRank(folderOrders,a.folder.parent_id,a.id)-materialRank(folderOrders,b.folder.parent_id,b.id)||(sort==='name'?a.title.localeCompare(b.title):a.folder.position-b.folder.position||a.title.localeCompare(b.title));}
  if(sort==='manual'&&a.material&&b.material){if(a.material.section_id!==b.material.section_id)return folderPath(sections,a.material.section_id).localeCompare(folderPath(sections,b.material.section_id))||String(a.material.section_id).localeCompare(String(b.material.section_id));return materialRank(effectiveOrders,a.material.section_id,a.id)-materialRank(effectiveOrders,b.material.section_id,b.id)||b.updated.localeCompare(a.updated);}
  return sort==='name'?a.title.localeCompare(b.title):sort==='updated'?b.updated.localeCompare(a.updated):a.material&&b.material?compareMaterialNumbers(a.material,b.material,sort==='number-desc'):a.title.localeCompare(b.title);
 });
 function reorderMaterial(target:string,after:boolean){const source=dragMaterial.current;dragMaterial.current=null;setDropTarget(null);if(!source||source===target||searching)return;const from=rows.find(r=>r.id===source),to=rows.find(r=>r.id===target);if(!from||!to||!!from.folder!==!!to.folder)return;const ids=rows.filter(r=>!!r.folder===!!from.folder).map(r=>r.id).filter(id=>id!==source);const at=ids.indexOf(target);if(at<0)return;ids.splice(at+(after?1:0),0,source);if(from.folder){const next={...folderOrders,[folder||'root']:ids};setFolderOrders(next);try{localStorage.setItem(folderOrderKey,JSON.stringify(next));}catch{}}else{const next={...effectiveOrders,[folder||'root']:ids};setManualOrders(next);try{localStorage.setItem(orderKey,JSON.stringify(next));}catch{}}setSort('manual');}

 // Latest render supplies the current folder, filters and stable order;
 // native touch listeners are mounted once and never recreated mid-drag.
 const dragCallbacks=useRef({start:(id:string)=>{},move:(x:number,y:number)=>{},finish:(x:number,y:number)=>{},cancel:()=>{}});
 function treeTarget(x:number,y:number){
  const node=document.elementFromPoint(x,y)?.closest<HTMLElement>('[data-lesson-drop]');
  if(!node||!container.current?.contains(node)||!dragMaterial.current)return;
  const parent=node.dataset.lessonDrop!;
  const source=dragMaterial.current.replace(/^section:/,'');
  if(parent===source||folderScope(sections,source).has(parent))return;
  const rect=node.getBoundingClientRect();
  const row=node.matches('[data-material-kind="folder"]');
  const ratio=row&&grid?(x-rect.left)/rect.width:(y-rect.top)/rect.height;
  const edge=parent!=='root'&&sections.some(f=>f.id===source)&&(ratio<.25||ratio>.75);
  // List/card edges keep the original sibling reorder; the centre moves into a folder.
  if(row&&edge&&!dragMaterial.current.startsWith('section:')&&rows.some(r=>r.id===source&&r.folder))return;
  return {id:parent,zone:edge?(ratio<.5?'before':'after'):'in',surface:row?'row':'tree'} as const;
 }
 function siblings(parent:string|null){
  return sections.filter(f=>f.parent_id===parent).sort((a,b)=>materialRank(folderOrders,parent,a.id)-materialRank(folderOrders,parent,b.id)||a.position-b.position);
 }
 async function moveInto(source:string,target:NonNullable<typeof treeDrop>){
  const id=source.replace(/^section:/,'');
  const parent=target.zone==='in'?(target.id==='root'?null:target.id):sections.find(f=>f.id===target.id)?.parent_id??null;
  const section=sections.find(f=>f.id===id),material=drafts.find(d=>d.id===id);
  if(!section&&!material)return;
  const moved=(section?section.parent_id:material?.section_id)!==parent;
  try{
   if(moved){
    if(section)await repo.moveFolder(id,parent);else await repo.moveMaterial(id,parent);
    reveal(['lessons',...(parent?[parent]:[])]);
   }
   if(section&&target.zone!=='in'){
    const ids=siblings(parent).map(f=>f.id).filter(k=>k!==id);
    ids.splice(ids.indexOf(target.id)+Number(target.zone==='after'),0,id);
    const next={...folderOrders,[parent||'root']:ids};
    setFolderOrders(next);
    try{localStorage.setItem(folderOrderKey,JSON.stringify(next));}catch{}
   }
   if(moved)await load();
  }catch(e){setError((e as Error).message);}
 }
 function trashHit(x:number,y:number){
  const source=dragMaterial.current?.replace(/^section:/,'');
  if(!source||!trashTarget||trashTarget.disabled||!trashTarget.contains(document.elementFromPoint(x,y)))return false;
  return sections.some(f=>f.id===source)?!folderTrash.busy:drafts.some(d=>d.id===source)&&!trash.busy;
 }
 function clearDrag(){dragMaterial.current=null;setDropTarget(null);setTreeDrop(undefined);setTrashDrop(false);}
 dragCallbacks.current={
  start:id=>{if(libraryTab==='recent'||!searching||id.startsWith('section:'))dragMaterial.current=id;},
  move:(x,y)=>{
   if(!dragMaterial.current)return;
   const inTrash=trashHit(x,y),parent=inTrash?undefined:treeTarget(x,y);
   setTrashDrop(inTrash);setTreeDrop(parent);setDropTarget(inTrash||parent?null:pointerTarget(x,y));
  },
  finish:(x,y)=>{
   const inTrash=trashHit(x,y),parent=inTrash?undefined:treeTarget(x,y),source=dragMaterial.current,target=pointerTarget(x,y);
   if(inTrash&&source){
    const id=source.replace(/^section:/,''),section=sections.find(f=>f.id===id);
    if(section)void removeFolder(section);else void trash.move(id);
   }else if(parent&&source)void moveInto(source,parent);
   else if(target)reorderMaterial(target.id,target.after);
   clearDrag();
  },
  cancel:clearDrag
 };
 useEffect(()=>bindMaterialPanelDrag({root:()=>container.current,start:id=>dragCallbacks.current.start(id),move:(x,y)=>dragCallbacks.current.move(x,y),finish:(x,y)=>dragCallbacks.current.finish(x,y),cancel:()=>dragCallbacks.current.cancel()}),[]);
 function keyboardReorder(id:string,down:boolean){
  if(searching)return;
  const row=rows.find(r=>r.id===id);if(!row)return;
  const peers=rows.filter(r=>!!r.folder===!!row.folder),at=peers.findIndex(r=>r.id===id),target=peers[at+(down?1:-1)];
  if(target){dragMaterial.current=id;reorderMaterial(target.id,down);}
 }

 function reveal(ids:string[]){setExpanded([...new Set([...expanded,...ids])]);}
 async function switchTo(tab:Section,id?:string|null,keepOpen=false){
  if(libraryTab==='diagnostics'&&tab!==libraryTab&&!await requestDraftExit())return false;
  setVocabularyTarget(null);setLibraryTab(tab);setMenu(null);
  if(tab==='lessons'){
   const next=id===undefined?(libraryTab==='lessons'?null:folder):id;
   go(next);if(next===folder||!next)reveal(['lessons']);
  }
  if(tab==='diagnostics')reveal(['diagnostics']);
  if(narrow&&!keepOpen)setTreeChoice(false);
  return true;
 }
 useEffect(()=>{
  const host=document.getElementById('classroom-materials-root');
  if(!host)return;
  const openDiagnostics=()=>{
   if(!host.dataset.openDiagnostics)return;
   delete host.dataset.openDiagnostics;
   navigationEpoch.current++;
   void switchTo('diagnostics');
  };
  host.addEventListener('profiprofit:open-diagnostics',openDiagnostics);
  openDiagnostics();
  return ()=>host.removeEventListener('profiprofit:open-diagnostics',openDiagnostics);
 },[narrow,expanded,libraryTab]);
 async function removeFolder(f:MaterialSection){
  setMenu(null);
  if(await confirmFolder(f.title,sections.some(x=>x.parent_id===f.id)||drafts.some(x=>x.section_id===f.id)))await folderTrash.move(f.id);
 }
 function folderMenu(f:MaterialSection){
  return <>
   <button onClick={()=>setAction({kind:'rename',id:f.id,title:f.title})}>{t('materials.renameFolder')}</button>
   <button onClick={()=>setAction({kind:'move-folder',id:f.id})}>{t('common.move')}</button>
   <button className="ml-trash-danger" disabled={folderTrash.busy} onClick={()=>removeFolder(f)}>{t('trash.move')}</button>
  </>;
 }
 function dropProps(id:string):React.HTMLAttributes<HTMLDivElement>&Record<`data-${string}`,string|undefined>{
  return {'data-lesson-drop':id,'data-drop':treeDrop?.surface==='tree'&&treeDrop.id===id?treeDrop.zone:undefined,
   'data-material-row':id==='root'?undefined:'section:'+id,'data-material-reorderable':id==='root'?undefined:'true'};
 }
 function branch(parent:string|null):React.ReactNode{
  const list=siblings(parent);
  return list.length?list.map(f=><LibraryNode key={f.id} id={f.id} title={f.title} active={libraryTab==='lessons'&&folder===f.id}
   events={dropProps(f.id)} select={()=>switchTo('lessons',f.id)}
   menu={<ItemMenu label={t('materials.actionsFor')+' '+f.title}>{folderMenu(f)}</ItemMenu>}>{branch(f.id)}</LibraryNode>):null;
 }
 const [importTarget,setImportTarget]=useState<{folder:string|null;id:string}|null>(null);
 // A tour can request a destination before the authenticated library has mounted.
 const tour=(window as Window & {ppOnboarding?:{
  take:(id:string)=>'create'|'import'|'lessons'|'vocabulary'|'diagnostics'|undefined;
  beforeImport:(id:string,next:()=>void)=>boolean;
 }}).ppOnboarding;
 function openLessonImport(parent:string|null){
  const next=()=>setImportTarget({folder:parent,id:crypto.randomUUID()});
  if(!tour?.beforeImport(user,next))next();
 }
 useEffect(()=>{
  const host=document.getElementById('classroom-materials-root');
  if(!tour||!host||libraryState!=='ready'||initialRestore||materialLoading||snapshotLoading)return;
  const enter=async()=>{
   const destination=tour.take(user);
   if(!destination||editor||snapshot||sourceEdit||action||importTarget)return;
   const section=destination==='create'||destination==='import'?'lessons':destination;
   if(!await switchTo(section,null))return;
   if(destination==='create')setAction({kind:'draft'});
   if(destination==='import')openLessonImport(null);
  };
  host.addEventListener('profiprofit:tour-library',enter);
  void enter();
  return ()=>host.removeEventListener('profiprofit:tour-library',enter);
 });
 function openImportedDraft(plan:Plan){
  if(!importTarget)return;
  const row:LibraryPlan={id:importTarget.id,teacher_id:user,section_id:importTarget.folder,revision:0,updated_at:new Date().toISOString(),body:importedPlan(plan)};
  const next={folder:row.section_id,material:row.id,initialImport:true};
  navigationEpoch.current++;ensureHistory();record(next);setNavigation(next);
  setImportTarget(null);setError('');setFolder(row.section_id);
  setEditor(row);setLegacyEditor(false);rememberLocation(row.id);
 }
 async function submit(value:string,parent:string|null,plan?:Plan){if(!action)return;if(action.kind==='folder')await repo.createFolder(value,folder);if(action.kind==='rename')await repo.renameFolder(action.id!,value);if(action.kind==='move-folder')await repo.moveFolder(action.id!,parent);if(action.kind==='move-material')await repo.moveMaterial(action.id!,parent);if(action.kind==='draft'){const row=await repo.createDraft(value,folder,plan);setAction(null);await openEditor(row);return;}setAction(null);await load();}
 if(materialLoading&&(!keepLibraryWhileOpening||materialSkeletonVisible)||initialRestore&&!snapshotLoading)return <section className="ml-preview local-materials-preview ml-builder-host ml-material-skeleton" aria-busy="true"><div className="ml-loading-skeleton" role="status" aria-label={getLanguage()==='en'?'Loading material':'Загрузка материала'}><div className="ml-skeleton-row" aria-hidden="true"><i/><span/><b/></div><div className="ml-material-skeleton-columns" aria-hidden="true"><div>{[0,1,2,3,4].map(n=><div key={n} className="ml-skeleton-row"><i/><span/></div>)}</div><div>{[0,1,2,3].map(n=><div key={n} className="ml-skeleton-row"><span/><b/></div>)}</div></div></div></section>;
 if(snapshotLoading)return <section className="ml-preview local-materials-preview ml-builder-host" aria-busy="true"><div className="ml-restore-loading" role="status"><img className="ml-restore-logo" src="/legacy/ProfoProfit_logo%20svg.svg" alt="ProfiProfit"/><span>{getLanguage()==='en'?'Loading…':'Загрузка…'}</span></div></section>;
 if(sourceEdit&&snapshot?.id===sourceEdit.snapshotId&&liveSessionId===sourceEdit.sessionId){
  const row=sourceEdit.row;
  return <section className="ml-preview local-materials-preview ml-builder-host">{error&&<p role="alert">{error}</p>}<MaterialBuilder key={row.id+':live-source'} row={row} repository={repo} folderTitle={sections.find(f=>f.id===row.section_id)?.title||t('navigation.materials')} liveSourceEdit liveRecoveryScope={sourceEdit.snapshotId} navigation={sourceNavigation} onBack={returnFromSource} onApplyLive={applyFromSource} onLegacy={()=>{}}/></section>;
 }
 if(snapshot&&liveSessionId){const leave=async()=>{if(await allowSnapshotExit())closeSnapshot();};return <section className="ml-preview local-materials-preview ml-builder-host">{error&&<p role="alert">{error}</p>}{!progressStudent&&<div className="ml-preview-bar"><button type="button" onClick={leave}>← {t('materials.leaveLesson')}</button></div>}{snapshot.participants.length>1&&<select aria-label={getLanguage()==='en'?'Student progress':'Прогресс ученика'} value={progressStudent} onChange={async event=>{const value=event.target.value;if(await allowSnapshotExit())setProgressStudent(value);}}><option value="">{getLanguage()==='en'?'Select student':'Выберите ученика'}</option>{snapshot.participants.map((id,i)=><option key={id} value={id}>{participantNames[id]||((getLanguage()==='en'?'Student':'Ученик')+' '+(i+1))}</option>)}</select>}{progressStudent?<ExercisePreview key={snapshot.id+':'+progressStudent} plan={snapshot.body} onRevealReserve={snapshot.status==='active'&&snapshot.reserve_reveal_enabled?revealLiveReserve:undefined} paceTimingSource={snapshot.status==='active'?paceSource:undefined} videoLesson={snapshot.status==="active"?snapshot.videoLesson:undefined} selected={snapshot.body.blocks[0]?.id||''} liveSessionId={liveSessionId} scopeKey={'live-snapshot:'+snapshot.id+':'+progressStudent} studentName={participantNames[progressStudent]} assetScope={repo.recoveryKey} lessonActions={<>{snapshot.status==='active'&&<button type="button" className="mb-snapshot-change" title={t('materials.changeMaterial')} aria-label={t('materials.changeMaterial')} onClick={async()=>{const host=window as Window & {openCalendarLivePicker?:(id:string)=>void};if(await allowSnapshotExit())host.openCalendarLivePicker?.(liveSessionId);}}>⇄ {({ru:'Материал',en:'Material',pl:'Materiał'}[getLanguage()])}</button>}{!document.querySelector('#teacher-app>.native-layout>.native-sidebar')&&<button type="button" className="mb-snapshot-leave" title={t('materials.leaveLesson')} aria-label={t('materials.leaveLesson')} onClick={leave}>← {({ru:'Выйти',en:'Leave',pl:'Wyjdź'}[getLanguage()])}</button>}</>} snapshotReadOnly={!!snapshot.status&&snapshot.status!=='active'} onFinished={async confirmed=>{setSnapshot(current=>current?.id===snapshot.id?{...current,status:'completed'}:current);if(confirmed)await showFinishedFeedback(liveSessionId,progressStudent);}} onEditSource={snapshot.status==='active'?id=>void openSourceBuilder(id):null} onBack={leave}/>:<p role="status">{getLanguage()==='en'?'Select a participant to load saved progress.':'Выберите ученика, чтобы загрузить прогресс.'}</p>}</section>;}
 if(editor){const back=(saved?:PlanRow)=>{navigationEpoch.current++;if(saved)updateSummary({...editor,...saved});if(!livePreview){const next={folder:editor.section_id,material:null};record(next);setNavigation(next);setFolder(editor.section_id);}rememberLocation(null);setLivePreview(false);setLiveSessionId(undefined);setEditor(null);setLegacyEditor(false);void load();};const refreshBuilder=async()=>{const epoch=++navigationEpoch.current;setMaterialLoading(true);try{const row=await repo.loadMaterial(editor.id);if(epoch!==navigationEpoch.current)return;if(!row)throw Error('Material not found.');updateSummary(row);setEditor(row);setLegacyEditor(false);rememberLocation(editor.id,'builder');}catch(e){if(epoch===navigationEpoch.current)setError((e as Error).message);}finally{if(epoch===navigationEpoch.current)setMaterialLoading(false);}};return legacyEditor?<section className="ml-preview local-materials-preview"><div className="ml-preview-bar"><span className="ml-badge">{t('materials.connected')}</span><button onClick={()=>void refreshBuilder()}>{t('materials.backBuilder')}</button></div><LessonStudio key={editor.id} user={user} repository={repo} initialDraft={editor} onBack={()=>void refreshBuilder()}/></section>:<section className="ml-preview local-materials-preview ml-builder-host"><MaterialBuilder initialImport={editor.revision===0} previewLessonActions={livePreview&&liveSessionId&&<><button onClick={async()=>{const host=window as Window & {openCalendarLivePicker?:(id:string)=>void};if(await allowSnapshotExit())host.openCalendarLivePicker?.(liveSessionId);}}>⇄ {t('materials.changeMaterial')}</button><button type="button" onClick={async()=>{if(await allowSnapshotExit())back();}}>← {t('materials.leaveLesson')}</button></>} key={editor.id+(livePreview?':live':'')} startInPreview={livePreview} liveSessionId={livePreview?liveSessionId:undefined} row={editor} repository={repo} folderTitle={sections.find(f=>f.id===editor.section_id)?.title||t('navigation.materials')} navigation={livePreview?undefined:navigation?.material===editor.id?navigation:undefined} onNavigate={livePreview?undefined:(exercise,preview,replace)=>{const next={folder:editor.section_id,material:editor.id,exercise,preview,...(editor.revision===0?{initialImport:true}:{})};record(next,replace);}} onBack={back} onLegacy={row=>{setEditor({...editor,...row});setLegacyEditor(true);rememberLocation(editor.id,'studio');}}/></section>;}

 const recent=[...drafts].sort((a,b)=>b.updated_at.localeCompare(a.updated_at)).slice(0,6)
  .filter(r=>r.body.title.toLocaleLowerCase().includes(recentQuery.trim().toLocaleLowerCase()));
 const lessons=t('materials.lessons');
 const lessonPanel=<>
  <LibraryTools title={current?.title||lessons} count={libraryState==='ready'?folderSummary(folder):undefined}
   trail={current&&<nav className="ml-breadcrumbs" aria-label={t('materials.breadcrumbs')}>
    <button type="button" onClick={()=>go(null)}>{lessons}</button>
    {crumbs.map(f=><span key={f.id}>
     <i aria-hidden="true">›</i>
     {f.id===current.id?<span aria-current="page">{f.title}</span>:<button type="button" onClick={()=>go(f.id)}>{f.title}</button>}
    </span>)}
   </nav>}
   actions={<>
    <button className="ml-import-icon" aria-label={t('materials.importLesson')} title={t('materials.importLesson')} onClick={()=>openLessonImport(folder)}><ExchangeActionIcon kind="import"/></button>
    <button className="ml-new-material-icon" aria-label={t('materials.newMaterial')} title={t('materials.newMaterial')} onClick={()=>setAction({kind:'draft'})}><ToolIcon kind="material"/></button>
    <button className="ml-new-folder-icon" aria-label={t('materials.newFolder')} title={t('materials.newFolder')} onClick={()=>setAction({kind:'folder'})}><ToolIcon kind="folder"/></button>
   </>}
   search={search} onSearch={setSearch} suggestions={<SearchSuggestions rows={searchableMaterials} field={filters.field} query={search}/>}
   active={filterCount(filters)>0||grid||sort!=='number-desc'}
   options={<>
    <MaterialSearchFilters filters={filters} onChange={setFilters} rows={searchableMaterials}/>
    <label>{t('materials.sort')}<select aria-label={t('materials.sort')} value={sort} onChange={e=>setSort(e.target.value)}>
     <option value="number-desc">{t('materials.newest')}</option><option value="number-asc">{t('materials.oldest')}</option>
     <option value="manual">{t('materials.manualOrder')}</option><option value="updated">{t('materials.updatedDesc')}</option><option value="name">{t('materials.byTitle')}</option>
    </select></label>
    <button className="ml-view-toggle" aria-label={grid?t('materials.listView'):t('materials.cardView')} onClick={()=>setGrid(!grid)}>{grid?t('materials.listView'):t('materials.cardView')}</button>
    <button className="ul-reset" disabled={!searching&&!filterCount(filters)} onClick={closeSearch}>{t('materials.resetAll')}</button>
   </>} menu={current&&folderMenu(current)}/>
  {error&&<p role="alert">{ui(error)}</p>}{folderTrash.notice}{linkNotice&&<p className="ml-link-notice" role="status">{linkNotice.message}</p>}<div className="ml-list-panel" aria-busy={libraryState==='loading'}>{!grid&&<div className="ml-list-head"><span>{t('materials.name')}</span><span>{t('materials.updated')}</span><span>{t('materials.status')}</span><span/></div>}<div className={'ml-items'+(grid?' ml-grid':'')}>{rows.map(r=><article key={r.id} className="ml-item" data-material-row={r.id} data-material-kind={r.folder?'folder':'material'} data-material-number={r.material?.library_number} data-material-reorderable={!searching?'true':undefined} data-lesson-drop={r.folder&&!searching?r.id:undefined} data-drop={treeDrop?.surface==='row'&&treeDrop.id===r.id?treeDrop.zone:undefined} data-material-drop={dropTarget?.id===r.id?(dropTarget.after?'after':'before'):undefined}><button className="ml-item-open" data-title={r.title} aria-keyshortcuts={!searching?'Alt+ArrowUp Alt+ArrowDown':undefined} onKeyDown={e=>{if(!searching&&e.altKey&&(e.key==='ArrowUp'||e.key==='ArrowDown')){e.preventDefault();keyboardReorder(r.id,e.key==='ArrowDown');}}} onClick={()=>r.folder?go(r.id):openEditor(r.material!)}>{r.folder?<FolderIcon filled/>:<DocumentIcon/>}<span className="ml-material-details"><span className="ml-lesson-heading"><strong onMouseEnter={titleOnOverflow}>{r.title}</strong>{r.material?.body.cefr&&<span className="ml-level-badge" title={t('materials.cefrLevel')+': '+r.material.body.cefr}>{r.material.body.cefr}</span>}</span>{r.folder&&<small>{folderSummary(r.id)}</small>}{searching&&<small className="ml-search-path" title={folderPath(sections,r.folder?r.folder.parent_id:r.material!.section_id)}>{folderPath(sections,r.folder?r.folder.parent_id:r.material!.section_id)||t('navigation.materials')}</small>}{r.material&&<MaterialListTags plan={r.material.body} query={search} field={filters.field}/>}</span></button><time dateTime={r.updated}>{new Date(r.updated).toLocaleDateString(dateLocale(),{day:'numeric',month:'short',year:'numeric'})}</time><span>{!r.folder&&<b style={r.material?.body.readiness==='ready'?{color:'#267343',background:'#e7f4e9'}:undefined} className={'ml-status '+(r.material?.body.readiness==='ready'?'published':'draft')}>{t(r.material?.body.readiness==='ready'?'materials.readyStatus':'materials.draftStatus')}</b>}</span><div className="ml-menu-wrap"><button className="ml-dots" aria-label={t('materials.actionsFor')+' '+r.title} onClick={()=>setMenu(menu===r.id?null:r.id)}>···</button>{menu===r.id&&<div className="ml-menu">{r.folder&&<button onClick={()=>{setMenu(null);setAction({kind:'rename',id:r.id,title:r.title});}}>{t('materials.renameFolder')}</button>}<button onClick={()=>{setMenu(null);setAction({kind:r.folder?'move-folder':'move-material',id:r.id});}}>{t('common.move')}</button>{r.material&&<button type="button" onClick={()=>void copyLink(r.id)}>{t('materials.copyUrl')}</button>}{r.material&&<button type="button" className="ml-trash-danger" title={t('trash.move')} disabled={trash.busy} onClick={()=>{setMenu(null);trash.move(r.id);}}>{t('trash.move')}</button>}{r.folder&&<button className="ml-trash-danger" disabled={folderTrash.busy} onClick={()=>removeFolder(r.folder!)}>{t('trash.move')}</button>}</div>}</div></article>)}</div>{libraryState==='loading'&&!rows.length&&<div className="ml-loading-skeleton" role="status" aria-label={getLanguage()==='en'?'Loading materials':'Загрузка материалов'}>{[0,1,2,3,4].map(n=><div key={n} className="ml-skeleton-row" aria-hidden="true"><i/><span/><b/></div>)}</div>}{libraryState==='error'&&<div className="ml-empty" role="alert"><p>{getLanguage()==='en'?'Could not load materials. Check your connection or sign in again if your session has expired.':'Не удалось загрузить материалы. Проверьте соединение или войдите снова, если сессия истекла.'}</p><button onClick={()=>void load()}>{getLanguage()==='en'?'Retry loading materials':'Повторить загрузку материалов'}</button></div>}{libraryState==='ready'&&!rows.length&&<div className="ml-empty">{t(searching?'diagnostic.catalog.none':'materials.emptyFolder')}</div>}<div className="ml-list-footer">{libraryState==='ready'?countText(rows.length,'item'):''}</div></div>
 </>;
 return <section ref={container} aria-busy={keepLibraryWhileOpening||undefined} inert={keepLibraryWhileOpening||undefined}
   data-material-opening={keepLibraryWhileOpening||undefined} className="ml-preview local-materials-preview ul-library" aria-label={t('materials.library')}>
  <LibraryContext.Provider value={{expanded,reveal,slot,trashTarget,toggle:id=>setExpanded(expanded.includes(id)?expanded.filter(x=>x!==id):[...expanded,id])}}>
   <div className="ul-layout" data-visible={tree} style={{'--tree-width':width+'px'} as React.CSSProperties}>
    <LibraryTree footer={<TrashButton feedback={trash.feedback} dropTargetRef={setTrashTarget} materialDrop={trashDrop}/>} width={width} resize={resize} visible={tree} toggle={()=>setTreeChoice(!tree)}>
     <LibraryNode id="recent" title={t('materials.recent')} active={libraryTab==='recent'} select={()=>switchTo('recent')} icon={<ToolIcon kind="recent"/>}/>
     <LibraryNode id="lessons" title={lessons} active={libraryTab==='lessons'&&(!tree||!folder)} events={dropProps('root')} select={()=>switchTo('lessons')}>{branch(null)}</LibraryNode>
     <LibraryNode id="vocabulary" icon={<ToolIcon kind="vocabulary"/>} title={t('materials.vocabularySets')} active={libraryTab==='vocabulary'} select={()=>switchTo('vocabulary')}/>
     <LibraryNode id="fillers" icon={<ToolIcon kind="fillers"/>} title={t('materials.fillers')} active={libraryTab==='fillers'} select={()=>switchTo('fillers')}/>
     <LibraryNode id="diagnostics" active={!tree&&libraryTab==='diagnostics'} icon={<ToolIcon kind="diagnostics"/>} title={t('materials.diagnostics')} collapsed={libraryTab!=='diagnostics'} expand={()=>switchTo('diagnostics',undefined,true)} select={()=>switchTo('diagnostics')}>
      <div ref={setSlot}/>
     </LibraryNode>
    </LibraryTree>
    <div className="ml-workspace ul-content">
     {trash.notice}
     <TrashFeedback.Provider value={trash.feedback}>
      {libraryTab==='lessons'?lessonPanel:libraryTab==='diagnostics'?<DiagnosticMaterials key={user} user={user} onBackToMaterials={()=>switchTo('lessons')}/>:
       libraryTab==='vocabulary'?<VocabularySets library editId={vocabularyTarget||undefined}/>:libraryTab==='fillers'?<FillersPanel library/>:<>
        <LibraryTools title={t('materials.recent')} search={recentQuery} onSearch={searchRecent} count={recent.length}/>
        <div className="ml-recent">{recent.map(row=><div key={row.id} data-material-row={row.id} data-material-reorderable="true"><button onClick={()=>openEditor(row)}><DocumentIcon/><strong onMouseEnter={titleOnOverflow}>{row.body.title}</strong><small>{sections.find(f=>f.id===row.section_id)?.title||lessons}</small></button>
         <ItemMenu><button className="ml-trash-danger" onClick={()=>trash.move(row.id)}>{t('trash.move')}</button></ItemMenu></div>)}</div>
       </>}
     </TrashFeedback.Provider>
    </div>
   </div>
  </LibraryContext.Provider>
{importTarget&&<ImportDialog kind="lesson" onClose={()=>setImportTarget(null)} onImport={async exchange=>{if(exchange.kind!=='lesson')return;openImportedDraft(exchange.plan);}}/>}{action&&<FolderDialog key={action.kind+(action.id||'')} action={action} sections={sections} current={folder} preferenceScope={repo.recoveryKey} onClose={()=>setAction(null)} onSubmit={submit}/>}</section>;
}
