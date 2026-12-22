import {TrashButton,TrashFeedback,useTrashMove} from './MaterialTrash';
import {positionActionsMenu} from './positionActionsMenu';
import {ExchangeActionIcon} from '../ui/ExchangeActionIcon';
import {defaultMaterialFilters,searchActive,folderScope,folderPath,matchesMaterial,matchesFolder,filterCount,type MaterialFilters} from './materialSearch';
import {MaterialSearchFilters,SearchFilterButton,SearchSuggestions,MaterialListTags} from './MaterialSearchFilters';
import {ImportDialog,exchangeText} from "../exchange/ExchangeDialogs";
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
function countText(n:number,kind:'material'|'folder'|'item'){if(getLanguage()==='en')return n+' '+kind+(n===1?'':'s');const words={material:['материал','материала','материалов'],folder:['папка','папки','папок'],item:['элемент','элемента','элементов']}[kind];const last=n%10,teen=n%100;return n+' '+words[last===1&&teen!==11?0:last>=2&&last<=4&&(teen<12||teen>14)?1:2];}
function PanelIcon({collapsed=false}:{collapsed?:boolean}){return <svg aria-hidden="true" width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="4" width="18" height="16" rx="2"/><path d="M9 4v16"/><path d={collapsed?'m13 9 3 3-3 3':'m17 9-3 3 3 3'}/></svg>;}
export function FolderIcon({filled=false}:{filled?:boolean}){return <svg aria-hidden="true" width="24" height="24" viewBox="0 0 24 24" fill={filled?'#ffda43':'none'} stroke={filled?'#edbd28':'currentColor'} strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className="ml-outline-icon"><path d="M3 7V5a2 2 0 0 1 2-2h5l2 3h7a2 2 0 0 1 2 2v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7Z"/><path d="M3 9h18"/></svg>;}
function DocumentIcon(){return <svg aria-hidden="true" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className="ml-outline-icon"><path d="M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9zM14 3v6h6M8 13h8M8 17h6"/></svg>;}
function LibraryActionIcon({kind}:{kind:'material'|'folder'}){return <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">{kind==='material'?<path d="M12 5v14M5 12h14"/>:<><path d="M3 7V5a2 2 0 0 1 2-2h5l2 3h7a2 2 0 0 1 2 2v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2Z"/><path d="M12 10v7m-3.5-3.5h7"/></>}</svg>;}
export function MaterialsLibraryPreview({user}:{user:string;onOld:()=>void}){
 useLanguage(); // Re-render the mounted library on a host language change without resetting its state.
 const [libraryTab,setLibraryTab]=useState<'lessons'|'vocabulary'|'fillers'|'recent'|'diagnostics'>('lessons');
 const container=useRef<HTMLElement>(null);
 const [libraryToolsOpen,setLibraryToolsOpen]=useState(false);
 const libraryToolsButton=useRef<HTMLButtonElement>(null);
 useEffect(()=>{
  if(!libraryToolsOpen)return;
  const close=(e:KeyboardEvent)=>{
   if(e.key==='Escape'&&libraryToolsButton.current?.getClientRects().length){
    // Leave nested menus/dialogs to their existing handlers first.
    if(container.current?.querySelector('.ml-menu,dialog[open]'))return;
    setLibraryToolsOpen(false);libraryToolsButton.current.focus();
   }
  };
  document.addEventListener('keydown',close);
  return()=>document.removeEventListener('keydown',close);
 },[libraryToolsOpen]);
 const repo=useMemo(()=>createProductionRepository(user),[user]);
 const [sections,setSections]=useState<MaterialSection[]>([]),[drafts,setDrafts]=useState<LibrarySummary[]>([]),[folder,setFolder]=useState<string|null>(null),[open,setOpen]=useState(new Set<string>()),[treeChoice,setTreeChoice]=useState<boolean|null>(null),[narrow,setNarrow]=useState(false),[search,setSearch]=useState(''),[sort,setSort]=useState(()=>{try{return readMaterialSort(localStorage,user);}catch{return 'number-desc';}}),[grid,setGrid]=useState(false),[editor,setEditor]=useState<LibraryPlan|null>(null),[legacyEditor,setLegacyEditor]=useState(false),[action,setAction]=useState<LibraryAction|null>(null),[menu,setMenu]=useState<string|null>(null),[error,setError]=useState('');
 const [filters,setFilters]=useState<MaterialFilters>({...defaultMaterialFilters});
 const [filtersOpen,setFiltersOpen]=useState(false);
 const searchInput=useRef<HTMLInputElement>(null);
 const searching=searchActive(search,filters);
 const searchExpanded=searching||filtersOpen||filterCount(filters)>0;
 function closeSearch(){setSearch('');setFilters({...defaultMaterialFilters});setFiltersOpen(false);}
 const [linkNotice,setLinkNotice]=useState<{message:string}|null>(null);
 useEffect(()=>{
  if(!linkNotice)return;
  const timer=window.setTimeout(()=>setLinkNotice(null),3000);
  return ()=>window.clearTimeout(timer);
 },[linkNotice]);
 const trash=useTrashMove('lesson',()=>void load());
 const [libraryState,setLibraryState]=useState<'loading'|'ready'|'error'>('loading');
 const loadGeneration=useRef(0);
 const [initialRestore,setInitialRestore]=useState(()=>{if(readMaterialLocation(user)?.material)return true;try{return !!JSON.parse(sessionStorage.getItem('profiprofit:classroom:location:'+user)||'null')?.id;}catch{return false;}});
 const [livePreview,setLivePreview]=useState(false); const [liveSessionId,setLiveSessionId]=useState<string>();
 const [snapshot,setSnapshot]=useState<{id:string;source_plan_id:string;body:LibraryPlan['body'];participants:string[];status?:string;reserve_reveal_enabled?:boolean}|null>(null);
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
 function folderRank(id:string){return materialRank(folderOrders,folder,id);}
 const pointerTarget=(x:number,y:number)=>{const row=document.elementFromPoint(x,y)?.closest<HTMLElement>('[data-material-row]');if(!row||!row.dataset.materialRow||!container.current?.contains(row)||row.dataset.materialRow===dragMaterial.current)return null;if(searching)return null;const from=rows.find(r=>r.id===dragMaterial.current),to=rows.find(r=>r.id===row.dataset.materialRow);if(!from||!to||!!from.folder!==!!to.folder)return null;const bounds=row.getBoundingClientRect();return {id:row.dataset.materialRow,after:grid?x>bounds.left+bounds.width/2:y>bounds.top+bounds.height/2};};
 const [dropTarget,setDropTarget]=useState<{id:string;after:boolean}|null>(null);
 useEffect(()=>{try{localStorage.setItem('profiprofit:material-sort:v3:'+user,sort);}catch{}},[sort,user]);
 const tree=treeChoice===true && false;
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
    setSnapshot(material);setProgressStudent(material.participants.length===1?material.participants[0]:'');setEditor(null);setLegacyEditor(false);setNavigation(null);setLiveSessionId(detail.sessionId);setLivePreview(true);rememberLocation(material.source_plan_id,'live',detail.sessionId);setError('');return;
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

 useEffect(()=>{if(editor||!container.current)return;const observer=new ResizeObserver(entries=>setNarrow(entries[0].contentRect.width<1040));observer.observe(container.current);return()=>observer.disconnect();},[editor]);
 
 useLayoutEffect(()=>{
  if(menu===null)return;
  const panel=container.current?.querySelector<HTMLElement>('.ml-menu-wrap > .ml-menu');
  if(panel)return positionActionsMenu(panel,()=>setMenu(null));
 },[menu]);
 useEffect(()=>{const outside=(e:PointerEvent)=>{if(!(e.target as Element).closest('.ml-menu-wrap'))setMenu(null);};document.addEventListener('pointerdown',outside);return()=>document.removeEventListener('pointerdown',outside);},[]);
 useEffect(()=>{const close=(e:KeyboardEvent)=>{if(e.key==='Escape')setTreeChoice(false);};document.addEventListener('keydown',close);return()=>document.removeEventListener('keydown',close);},[]);
 async function restoreHistory(location:MaterialLocation,refreshList=true){
  if(snapshotRef.current&&!await allowSnapshotExit()){clearMaterialLocation();return;}
  const epoch=++navigationEpoch.current;
  // A browser traversal cannot be cancelled; checkpoint a dirty editor before changing it.
  if(sourceEditRef.current||editorRef.current?.id!==location.material){
   if(!await requestDraftExit()||!window.dispatchEvent(new Event('profiprofit:checkpoint-material-navigation',{cancelable:true}))){
    const previous=editorRef.current;record(navigationRef.current??{folder:previous?.section_id??null,material:previous?.id??null});return;
   }
  }
  setSourceEdit(null);setSnapshot(null);setSnapshotLoading(false);setMaterialLoading(false);setFolder(location.folder);setLibraryTab('lessons');setMenu(null);setAction(null);setNavigation(location);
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
  const route=readMaterialLocation(user);if(route){await restoreHistory(route,false);}
  else {const saved=JSON.parse(sessionStorage.getItem(locationKey)||'null') as {id?:string;mode?:string;sessionId?:string}|null;if(saved?.mode==='live'&&saved.sessionId){await launchLive({sessionId:saved.sessionId,materialId:saved.id});}else if(saved?.id){const found=await repo.loadMaterial(saved.id);if(!current()||epoch!==navigationEpoch.current)return;if(found){updateSummary(found);setFolder(found.section_id);setLivePreview(saved.mode==='live'&&!!saved.sessionId);setLiveSessionId(saved.mode==='live'?saved.sessionId:undefined);setEditor(found);setLegacyEditor(saved.mode==='studio');if(saved.mode!=='live'){const next={folder:found.section_id,material:found.id};record(next,true);setNavigation(next);}}else rememberLocation(null);}else record({folder:null,material:null},true);}
 }catch{}}}catch(e){if(generation===loadGeneration.current){setError((e as Error).message);setLibraryState('error');}}finally{if(generation===loadGeneration.current)setInitialRestore(false);}}
 useEffect(()=>{void load();const changed=(e:StorageEvent)=>{if(e.key?.startsWith('mec:materials:mock-preview:v1:'+encodeURIComponent(user)))void load();};const pop=(e:PopStateEvent)=>{const route=readMaterialLocation(user,e.state);if(route)void restoreHistory(route);else if(window.location.pathname.replace(/\/$/,'')==='/materials')void restoreHistory({folder:null,material:null});};window.addEventListener('popstate',pop);window.addEventListener('storage',changed);return()=>{loadGeneration.current++;window.removeEventListener('storage',changed);window.removeEventListener('popstate',pop);};},[repo]);
 useEffect(()=>{const close=(e:KeyboardEvent)=>{if(e.key==='Escape')setMenu(null);};window.addEventListener('keydown',close);return()=>window.removeEventListener('keydown',close);},[]);
 async function copyLink(id:string){setMenu(null);try{await copyMaterialLink(id);setLinkNotice({message:getLanguage()==='en'?'Link copied':'Ссылка скопирована'});}catch{setLinkNotice({message:getLanguage()==='en'?'Could not copy link':'Не удалось скопировать ссылку'});}}
 function go(id:string|null){closeSearch();setLibraryToolsOpen(false);if(id===folder)return;ensureHistory();record({folder:id,material:null});setNavigation({folder:id,material:null});if(narrow&&(container.current?.clientWidth||0)<=540)setTreeChoice(false);setFolder(id);setMenu(null);}
 const current=sections.find(f=>f.id===folder);const crumbs:MaterialSection[]=[];let p=folder;const seen=new Set<string>();while(p&&!seen.has(p)){seen.add(p);const f=sections.find(f=>f.id===p);if(!f)break;crumbs.unshift(f);p=f.parent_id;}
 function folderSummary(id:string|null){const visited=new Set<string>();const queue=[id];while(queue.length){const parent=queue.pop();for(const f of sections){if(f.parent_id===parent&&!visited.has(f.id)&&f.id!==id){visited.add(f.id);queue.push(f.id);}}}const total=drafts.filter(d=>d.section_id===id||(d.section_id!==null&&visited.has(d.section_id))).length;return countText(total,'material')+' · '+countText(visited.size,'folder');}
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
 dragCallbacks.current={
  start:id=>{if(!searching)dragMaterial.current=id;},
  move:(x,y)=>{if(dragMaterial.current)setDropTarget(pointerTarget(x,y));},
  finish:(x,y)=>{const target=pointerTarget(x,y);if(target)reorderMaterial(target.id,target.after);else{dragMaterial.current=null;setDropTarget(null);}},
  cancel:()=>{dragMaterial.current=null;setDropTarget(null);}
 };
 useEffect(()=>bindMaterialPanelDrag({root:()=>container.current,start:id=>dragCallbacks.current.start(id),move:(x,y)=>dragCallbacks.current.move(x,y),finish:(x,y)=>dragCallbacks.current.finish(x,y),cancel:()=>dragCallbacks.current.cancel()}),[]);
 function keyboardReorder(id:string,down:boolean){
  if(searching)return;
  const row=rows.find(r=>r.id===id);if(!row)return;
  const peers=rows.filter(r=>!!r.folder===!!row.folder),at=peers.findIndex(r=>r.id===id),target=peers[at+(down?1:-1)];
  if(target){dragMaterial.current=id;reorderMaterial(target.id,down);}
 }

 function toggle(id:string){setOpen(old=>{const next=new Set(old);next.has(id)?next.delete(id):next.add(id);return next;});}
 function branch(parent:string|null,ancestors=new Set<string>()):React.ReactNode{return sections.filter(f=>f.parent_id===parent).sort((a,b)=>a.position-b.position).filter(f=>!ancestors.has(f.id)).map(f=>{const kids=sections.some(x=>x.parent_id===f.id);return <div key={f.id} className="ml-branch"><div style={{marginLeft:Math.min(ancestors.size,7)*10}} className={'ml-tree-row'+(folder===f.id?' active':'')}><button className="ml-expander" aria-label={ui(open.has(f.id)?'Collapse folder':'Expand folder')+' '+f.title} disabled={!kids} aria-expanded={kids?open.has(f.id):undefined} onClick={()=>toggle(f.id)}>{kids&&<svg aria-hidden="true" width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d={open.has(f.id)?'m4 6 4 4 4-4':'m6 4 4 4-4 4'}/></svg>}</button><button className="ml-tree-link" title={f.title} onClick={()=>go(f.id)} aria-current={folder===f.id?'page':undefined}><FolderIcon/><span>{f.title}</span></button></div>{kids&&open.has(f.id)&&<div className="ml-tree-children">{branch(f.id,new Set([...ancestors,f.id]))}</div>}</div>;});}
 const [importTarget,setImportTarget]=useState<{folder:string|null;id:string}|null>(null);
 function openImportedDraft(plan:Plan){
  if(!importTarget)return;
  const row:LibraryPlan={id:importTarget.id,teacher_id:user,section_id:importTarget.folder,revision:0,updated_at:new Date().toISOString(),body:importedPlan(plan)};
  const next={folder:row.section_id,material:row.id,initialImport:true};
  navigationEpoch.current++;ensureHistory();record(next);setNavigation(next);
  setImportTarget(null);setLibraryToolsOpen(false);setError('');setFolder(row.section_id);
  setEditor(row);setLegacyEditor(false);rememberLocation(row.id);
 }
 async function submit(value:string,parent:string|null,plan?:Plan){if(!action)return;if(action.kind==='folder')await repo.createFolder(value,folder);if(action.kind==='rename')await repo.renameFolder(action.id!,value);if(action.kind==='move-folder')await repo.moveFolder(action.id!,parent);if(action.kind==='move-material')await repo.moveMaterial(action.id!,parent);if(action.kind==='draft'){const row=await repo.createDraft(value,folder,plan);setAction(null);await openEditor(row);return;}setAction(null);await load();}
 if(materialLoading&&(!keepLibraryWhileOpening||materialSkeletonVisible)||initialRestore&&!snapshotLoading)return <section className="ml-preview local-materials-preview ml-builder-host ml-material-skeleton" aria-busy="true"><div className="ml-loading-skeleton" role="status" aria-label={getLanguage()==='en'?'Loading material':'Загрузка материала'}><div className="ml-skeleton-row" aria-hidden="true"><i/><span/><b/></div><div className="ml-material-skeleton-columns" aria-hidden="true"><div>{[0,1,2,3,4].map(n=><div key={n} className="ml-skeleton-row"><i/><span/></div>)}</div><div>{[0,1,2,3].map(n=><div key={n} className="ml-skeleton-row"><span/><b/></div>)}</div></div></div></section>;
 if(snapshotLoading)return <section className="ml-preview local-materials-preview ml-builder-host" aria-busy="true"><div className="ml-restore-loading" role="status"><img className="ml-restore-logo" src="/legacy/ProfoProfit_logo%20svg.svg" alt="ProfiProfit"/><span>{getLanguage()==='en'?'Loading…':'Загрузка…'}</span></div></section>;
 if(sourceEdit&&snapshot?.id===sourceEdit.snapshotId&&liveSessionId===sourceEdit.sessionId){
  const row=sourceEdit.row;
  return <section className="ml-preview local-materials-preview ml-builder-host">{error&&<p role="alert">{error}</p>}<MaterialBuilder key={row.id+':live-source'} row={row} repository={repo} folderTitle={sections.find(f=>f.id===row.section_id)?.title||t('navigation.materials')} liveSourceEdit liveRecoveryScope={sourceEdit.snapshotId} navigation={sourceNavigation} onBack={returnFromSource} onApplyLive={applyFromSource} onLegacy={()=>{}}/></section>;
 }
 if(snapshot&&liveSessionId){const leave=async()=>{if(await allowSnapshotExit())closeSnapshot();};return <section className="ml-preview local-materials-preview ml-builder-host">{error&&<p role="alert">{error}</p>}{!progressStudent&&<div className="ml-preview-bar"><button type="button" onClick={leave}>← {t('materials.leaveLesson')}</button></div>}{snapshot.participants.length>1&&<select aria-label={getLanguage()==='en'?'Student progress':'Прогресс ученика'} value={progressStudent} onChange={async event=>{const value=event.target.value;if(await allowSnapshotExit())setProgressStudent(value);}}><option value="">{getLanguage()==='en'?'Select student':'Выберите ученика'}</option>{snapshot.participants.map((id,i)=><option key={id} value={id}>{participantNames[id]||((getLanguage()==='en'?'Student':'Ученик')+' '+(i+1))}</option>)}</select>}{progressStudent?<ExercisePreview key={snapshot.id+':'+progressStudent} plan={snapshot.body} onRevealReserve={snapshot.status==='active'&&snapshot.reserve_reveal_enabled?revealLiveReserve:undefined} paceTimingSource={snapshot.status==='active'?paceSource:undefined} selected={snapshot.body.blocks[0]?.id||''} liveSessionId={liveSessionId} scopeKey={'live-snapshot:'+snapshot.id+':'+progressStudent} studentName={participantNames[progressStudent]} assetScope={repo.recoveryKey} lessonActions={<>{snapshot.status==='active'&&<button type="button" className="mb-snapshot-change" title={t('materials.changeMaterial')} aria-label={t('materials.changeMaterial')} onClick={async()=>{const host=window as Window & {openCalendarLivePicker?:(id:string)=>void};if(await allowSnapshotExit())host.openCalendarLivePicker?.(liveSessionId);}}>⇄ {({ru:'Материал',en:'Material',pl:'Materiał'}[getLanguage()])}</button>}{!document.querySelector('#teacher-app>.native-layout>.native-sidebar')&&<button type="button" className="mb-snapshot-leave" title={t('materials.leaveLesson')} aria-label={t('materials.leaveLesson')} onClick={leave}>← {({ru:'Выйти',en:'Leave',pl:'Wyjdź'}[getLanguage()])}</button>}</>} snapshotReadOnly={!!snapshot.status&&snapshot.status!=='active'} onFinished={async confirmed=>{setSnapshot(current=>current?.id===snapshot.id?{...current,status:'completed'}:current);if(confirmed)await showFinishedFeedback(liveSessionId,progressStudent);}} onEditSource={snapshot.status==='active'?id=>void openSourceBuilder(id):null} onBack={leave}/>:<p role="status">{getLanguage()==='en'?'Select a participant to load saved progress.':'Выберите ученика, чтобы загрузить прогресс.'}</p>}</section>;}
 if(editor){const back=(saved?:PlanRow)=>{navigationEpoch.current++;if(saved)updateSummary({...editor,...saved});if(!livePreview){const next={folder:editor.section_id,material:null};record(next);setNavigation(next);setFolder(editor.section_id);}rememberLocation(null);setLivePreview(false);setLiveSessionId(undefined);setEditor(null);setLegacyEditor(false);void load();};const refreshBuilder=async()=>{const epoch=++navigationEpoch.current;setMaterialLoading(true);try{const row=await repo.loadMaterial(editor.id);if(epoch!==navigationEpoch.current)return;if(!row)throw Error('Material not found.');updateSummary(row);setEditor(row);setLegacyEditor(false);rememberLocation(editor.id,'builder');}catch(e){if(epoch===navigationEpoch.current)setError((e as Error).message);}finally{if(epoch===navigationEpoch.current)setMaterialLoading(false);}};return legacyEditor?<section className="ml-preview local-materials-preview"><div className="ml-preview-bar"><span className="ml-badge">{t('materials.connected')}</span><button onClick={()=>void refreshBuilder()}>{t('materials.backBuilder')}</button></div><LessonStudio key={editor.id} user={user} repository={repo} initialDraft={editor} onBack={()=>void refreshBuilder()}/></section>:<section className="ml-preview local-materials-preview ml-builder-host"><MaterialBuilder initialImport={editor.revision===0} previewLessonActions={livePreview&&liveSessionId&&<><button onClick={async()=>{const host=window as Window & {openCalendarLivePicker?:(id:string)=>void};if(await allowSnapshotExit())host.openCalendarLivePicker?.(liveSessionId);}}>⇄ {t('materials.changeMaterial')}</button><button type="button" onClick={async()=>{if(await allowSnapshotExit())back();}}>← {t('materials.leaveLesson')}</button></>} key={editor.id+(livePreview?':live':'')} startInPreview={livePreview} liveSessionId={livePreview?liveSessionId:undefined} row={editor} repository={repo} folderTitle={sections.find(f=>f.id===editor.section_id)?.title||t('navigation.materials')} navigation={livePreview?undefined:navigation?.material===editor.id?navigation:undefined} onNavigate={livePreview?undefined:(exercise,preview,replace)=>{const next={folder:editor.section_id,material:editor.id,exercise,preview,...(editor.revision===0?{initialImport:true}:{})};record(next,replace);}} onBack={back} onLegacy={row=>{setEditor({...editor,...row});setLegacyEditor(true);rememberLocation(editor.id,'studio');}}/></section>;}

 const recent=[...drafts].sort((a,b)=>b.updated_at.localeCompare(a.updated_at)).slice(0,6);
 const tabs=<nav aria-label="Materials sections" className="ml-library-tabs">{(['lessons','vocabulary','fillers','recent','diagnostics'] as const).map((tab,i)=><button key={tab} type="button" aria-pressed={libraryTab===tab} onClick={async()=>{if(tab===libraryTab || (libraryTab==='diagnostics'&&!await requestDraftExit()))return;setLibraryTab(tab);setMenu(null);setLibraryToolsOpen(false);}}>{tab==='diagnostics'?t('diagnostic.materials'):tab==='recent'?(getLanguage()==='en'?'Recently edited':'Недавние материалы'):ui(['Lessons','Vocabulary Sets','Fillers'][i])}</button>)}</nav>;
 if(libraryTab!=='lessons')return <section className="ml-preview local-materials-preview" aria-busy={keepLibraryWhileOpening||undefined} inert={keepLibraryWhileOpening||undefined} data-material-opening={keepLibraryWhileOpening||undefined}><div className="ml-workspace">{libraryTab!=='diagnostics'&&<div className="ml-topline ml-library-topline"><nav className="ml-breadcrumbs" aria-label={t('materials.breadcrumbs')}><button type="button" onClick={async()=>{if(await requestDraftExit())setLibraryTab('lessons');}}>{t('navigation.materials')}</button></nav>{tabs}</div>}{trash.notice}<TrashFeedback.Provider value={trash.feedback}>{libraryTab==='diagnostics'?<DiagnosticMaterials key={user} user={user} tabs={tabs} onBackToMaterials={async()=>{if(await requestDraftExit())setLibraryTab('lessons');}}/>:libraryTab==='recent'?<><section className="ml-recent"><h2>{getLanguage()==='en'?'Recently edited':'Недавние материалы'}</h2><div>{recent.map(row=><button key={row.id} onClick={()=>openEditor(row)}><DocumentIcon/><span><strong>{row.body.title}</strong><small>{sections.find(f=>f.id===row.section_id)?.title||t('navigation.materials')} · {new Date(row.updated_at).toLocaleString(dateLocale(),{day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'})}</small></span></button>)}</div></section>{recent.length===0&&<p>{getLanguage()==='en'?'No recent materials':'Нет недавних материалов'}</p>}</>:libraryTab==='vocabulary'?<><h1>{t('materials.vocabularySets')}</h1><VocabularySets/></>:<FillersPanel/>}</TrashFeedback.Provider></div><TrashButton key="trash" feedback={trash.feedback}/></section>;
 return <section ref={container} aria-busy={keepLibraryWhileOpening||undefined} inert={keepLibraryWhileOpening||undefined} data-material-opening={keepLibraryWhileOpening||undefined} onKeyDown={e=>{if(e.key==='Escape'&&tree){setTreeChoice(false);}}} data-narrow={narrow} className={'ml-preview local-materials-preview'+(!tree?' ml-tree-collapsed':'')} aria-label={t('materials.library')}><div className="ml-layout">{tree&&<aside className="ml-folders"><div className="ml-folders-heading"><h2>{t('navigation.materials')}</h2><button type="button" className="ml-panel-toggle" aria-label={t('materials.hideFolders')} title={t('materials.hideFolders')} onClick={()=>setTreeChoice(false)}><PanelIcon/></button></div><button className={"ml-tree-root"+(folder===null?" active":"")} onClick={()=>go(null)}><FolderIcon/><span>{t('navigation.materials')}</span></button><div className="ml-tree" role="navigation" aria-label={t('materials.folderTree')}>{branch(null)}</div></aside>}<div className="ml-workspace ml-library-browse" data-library-tools-open={String(libraryToolsOpen)}>{folder!==null&&<div className="ml-topline ml-library-topline"><nav className="ml-breadcrumbs" aria-label={t('materials.breadcrumbs')}><button onClick={()=>go(null)}>{t('navigation.materials')}</button>{crumbs.map((f,i)=><span key={f.id}><i aria-hidden="true">›</i><button aria-current={i===crumbs.length-1?'page':undefined} onClick={()=>go(f.id)}>{f.title}</button></span>)}</nav>{tabs}</div>}<div className={"ml-title-row"+(folder===null?" ml-root-title-row":"")}><div><h1>{current?.title||t('navigation.materials')}</h1><p>{libraryState==='ready'?folderSummary(folder):libraryState==='loading'?(getLanguage()==='en'?'Loading materials…':'Загрузка материалов…'):''}</p></div>{folder===null&&tabs}<div className="ml-actions ml-library-actions"><button type="button" className="ml-new-material-icon" aria-label={t('materials.newMaterial')} title={t('materials.newMaterial')} onClick={()=>setAction({kind:'draft'})}><LibraryActionIcon kind="material"/></button><button type="button" className="ml-new-folder-icon" aria-label={t('materials.newFolder')} title={t('materials.newFolder')} onClick={()=>setAction({kind:'folder'})}><LibraryActionIcon kind="folder"/></button><button type="button" className="ml-import-icon" aria-label={exchangeText('Import','Импорт')} title={exchangeText('Import','Импорт')} onClick={()=>setImportTarget({folder,id:crypto.randomUUID()})}><ExchangeActionIcon kind="import"/></button>{current&&<div className="ml-menu-wrap ml-current-folder-actions"><button aria-label={t('materials.libraryActions')} title={t('materials.libraryActions')} aria-expanded={menu==='current'} onClick={()=>setMenu(menu==='current'?null:'current')}>···</button>{menu==='current'&&<div className="ml-menu">{current&&<><button onClick={()=>{setMenu(null);setAction({kind:'rename',id:current.id,title:current.title});}}>{t('materials.renameFolder')}</button><button onClick={()=>{setMenu(null);setAction({kind:'move-folder',id:current.id});}}>{t('common.move')}</button></>}</div>}</div>}<button ref={libraryToolsButton} type="button" className="ml-mobile-library-tools" aria-label={t('materials.libraryActions')} title={t('materials.libraryActions')} aria-expanded={libraryToolsOpen} data-active={searchExpanded?'true':undefined} onClick={()=>{setMenu(null);setLibraryToolsOpen(v=>!v);}}><svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="currentColor"><circle cx="5" cy="12" r="1.8"/><circle cx="12" cy="12" r="1.8"/><circle cx="19" cy="12" r="1.8"/></svg></button></div></div><div className="ml-controls"><div className="ml-search-input-wrap"><input ref={searchInput} aria-label={t('materials.search')} placeholder={t('materials.searchPlaceholder')} value={search} list="ml-search-tags" onChange={e=>setSearch(e.target.value)}/>{search.length>0&&<button type="button" className="ml-search-clear" aria-label={getLanguage()==='en'?'Clear search text':'Очистить поле поиска'} title={getLanguage()==='en'?'Clear search text':'Очистить поле поиска'} onClick={()=>{setSearch('');searchInput.current?.focus();}}><svg aria-hidden="true" width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round"><path d="m4 4 8 8M12 4l-8 8"/></svg></button>}</div><SearchSuggestions rows={searchableMaterials} field={filters.field} query={search}/><SearchFilterButton open={filtersOpen} filters={filters} onClick={()=>setFiltersOpen(v=>!v)}/><button type="button" className="ml-view-toggle ml-control-icon" aria-label={(grid?t('materials.listView'):t('materials.cardView'))} title={(grid?t('materials.listView'):t('materials.cardView'))} onClick={()=>setGrid(v=>!v)}><svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">{grid?<><path d="M9 5h11M9 12h11M9 19h11"/><path d="M4 5h1M4 12h1M4 19h1"/></>:<><rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/></>}</svg></button><label className="ml-sort-icon ml-control-icon" title={t('materials.sort')}><svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><path d="M7 4v16m-4-4 4 4 4-4M17 20V4m-4 4 4-4 4 4"/></svg><select aria-label={t('materials.sort')} value={sort} onChange={e=>setSort(e.target.value)}><option value="number-desc">{getLanguage()==='en'?'Number: newest first ↓':'Номер: новые сверху ↓'}</option><option value="number-asc">{getLanguage()==='en'?'Number: oldest first ↑':'Номер: старые сверху ↑'}</option><option value="manual">{getLanguage()==='en'?'Sort: Manual':'Сортировка: вручную'}</option><option value="updated">{t('materials.sortUpdated')}</option><option value="name">{t('materials.sortName')}</option></select></label></div>{filtersOpen&&<MaterialSearchFilters filters={filters} onChange={setFilters} rows={searchableMaterials}/>}{searchExpanded&&<div className="ml-search-summary"><span>{searching&&<>{countText(materials.length,'material')} · {filters.location==='library'?(getLanguage()==='en'?'All materials':'Вся библиотека'):(getLanguage()==='en'?'Current folder & subfolders':'Текущая папка и подпапки')}</>}</span><button type="button" className="ml-search-close" onClick={closeSearch} title={getLanguage()==='en'?'Reset search and filters and return to the folder':'Сбросить поиск и фильтры и вернуться к папке'}><svg aria-hidden="true" width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round"><path d="m4 10 4-4 4 4"/></svg>{getLanguage()==='en'?'Close search':'Закрыть поиск'}</button></div>}{error&&<p role="alert">{ui(error)}</p>}{trash.notice}{linkNotice&&<p className="ml-link-notice" role="status">{linkNotice.message}</p>}<div className="ml-list-panel" aria-busy={libraryState==='loading'}>{!grid&&<div className="ml-list-head"><span>{t('materials.name')}</span><span>{t('materials.updated')}</span><span>{t('materials.status')}</span><span/></div>}<div className={'ml-items'+(grid?' ml-grid':'')}>{rows.map(r=><article key={r.id} className="ml-item" data-material-row={r.id} data-material-kind={r.folder?'folder':'material'} data-material-number={r.material?.library_number} data-material-reorderable={!searching?'true':undefined} data-material-drop={dropTarget?.id===r.id?(dropTarget.after?'after':'before'):undefined}><button className="ml-item-open" title={r.title} aria-keyshortcuts={!searching?'Alt+ArrowUp Alt+ArrowDown':undefined} onKeyDown={e=>{if(!searching&&e.altKey&&(e.key==='ArrowUp'||e.key==='ArrowDown')){e.preventDefault();keyboardReorder(r.id,e.key==='ArrowDown');}}} onClick={()=>r.folder?go(r.id):openEditor(r.material!)}>{r.folder?<FolderIcon filled/>:<DocumentIcon/>}<span className="ml-material-details"><span className="ml-lesson-heading"><strong>{r.title}</strong>{r.material?.body.cefr&&<span className="ml-level-badge" title={t('materials.cefrLevel')+': '+r.material.body.cefr}>{r.material.body.cefr}</span>}</span>{r.folder&&<small>{folderSummary(r.id)}</small>}{searching&&<small className="ml-search-path" title={folderPath(sections,r.folder?r.folder.parent_id:r.material!.section_id)}>{folderPath(sections,r.folder?r.folder.parent_id:r.material!.section_id)||t('navigation.materials')}</small>}{r.material&&<MaterialListTags plan={r.material.body} query={search} field={filters.field}/>}</span></button><time dateTime={r.updated}>{new Date(r.updated).toLocaleDateString(dateLocale(),{day:'numeric',month:'short',year:'numeric'})}</time><span>{!r.folder&&<b style={r.material?.body.readiness==='ready'?{color:'#267343',background:'#e7f4e9'}:undefined} className={'ml-status '+(r.material?.body.readiness==='ready'?'published':'draft')}>{ui(r.material?.body.readiness==='ready'?'Ready':'Draft')}</b>}</span><div className="ml-menu-wrap"><button className="ml-dots" aria-label={t('materials.actionsFor')+' '+r.title} onClick={()=>setMenu(menu===r.id?null:r.id)}>···</button>{menu===r.id&&<div className="ml-menu">{r.folder&&<button onClick={()=>{setMenu(null);setAction({kind:'rename',id:r.id,title:r.title});}}>{t('materials.renameFolder')}</button>}<button onClick={()=>{setMenu(null);setAction({kind:r.folder?'move-folder':'move-material',id:r.id});}}>{t('common.move')}</button>{r.material&&<button type="button" onClick={()=>void copyLink(r.id)}>{getLanguage()==='en'?'Copy link':'Копировать ссылку'}</button>}{r.material&&<button type="button" className="ml-trash-danger" title={t('trash.move')} disabled={trash.busy} onClick={()=>{setMenu(null);trash.move(r.id);}}>{t('common.delete')}</button>}</div>}</div></article>)}</div>{libraryState==='loading'&&!rows.length&&<div className="ml-loading-skeleton" role="status" aria-label={getLanguage()==='en'?'Loading materials':'Загрузка материалов'}>{[0,1,2,3,4].map(n=><div key={n} className="ml-skeleton-row" aria-hidden="true"><i/><span/><b/></div>)}</div>}{libraryState==='error'&&<div className="ml-empty" role="alert"><p>{getLanguage()==='en'?'Could not load materials. Check your connection or sign in again if your session has expired.':'Не удалось загрузить материалы. Проверьте соединение или войдите снова, если сессия истекла.'}</p><button onClick={()=>void load()}>{getLanguage()==='en'?'Retry loading materials':'Повторить загрузку материалов'}</button></div>}{libraryState==='ready'&&!rows.length&&<div className="ml-empty">{ui(searching?'No matching materials.':'This folder is empty. Create a material or folder.')}</div>}<div className="ml-list-footer">{libraryState==='ready'?countText(rows.length,'item'):''}</div></div></div></div>{importTarget&&<ImportDialog kind="lesson" onClose={()=>setImportTarget(null)} onImport={async exchange=>{if(exchange.kind!=='lesson')return;openImportedDraft(exchange.plan);}}/>}{action&&<FolderDialog key={action.kind+(action.id||'')} action={action} sections={sections} current={folder} preferenceScope={repo.recoveryKey} onClose={()=>setAction(null)} onSubmit={submit}/>}<TrashButton key="trash" feedback={trash.feedback}/></section>;
}
