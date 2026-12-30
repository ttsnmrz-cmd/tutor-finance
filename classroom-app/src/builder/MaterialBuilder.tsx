import {useRefreshLinks} from './WordSource';
import {resolveSets} from './gameSources';
import {isGame,linkedBingo,validConfig} from './plannedGame';
import {InlineTitle} from './InlineTitle';
import {LessonImportMenu,LessonReadiness} from './LessonImportMenu';
import {LessonHeader} from './LessonHeader';
import {ModeIcon,TeacherModeSwitch} from './TeacherModeSwitch';
import {localizedExerciseType} from './exerciseTypeMessages';
import {sectionChoices,sectionGuidance,localized} from '../planning/methodology';
import '../planning/methodology.css';
import {ExchangeActionIcon} from '../ui/ExchangeActionIcon';
import {ImportDialog,ExportDialog,exchangeText} from "../exchange/ExchangeDialogs";
import {appendExercises,importedPlan,downloadExchange,reconcileMediaRequests} from "../exchange/model";
import {GuidedExercisePicker} from './GuidedExercisePicker';
import {materialRank,reconcileMaterialOrder,readMaterialSort,compareMaterialNumbers,type MaterialOrder} from '../materials/materialOrder';
import {TeacherPromptsDialog} from './TeacherPrompts';
import {supabase} from '../supabase';
import {TextImageScope} from './inlineImages';
import {bindTypingShortcuts} from './typingShortcuts';
import type {ComponentProps,ReactNode} from 'react';
import type {BuilderExerciseType} from './choiceData';
import {useEffect,useLayoutEffect,useRef,useState} from 'react';
import {ui,t,dateLocale,useLanguage} from '../i18n';
import type {Block,Plan} from '../planning/model';
import type {PlanRow} from '../planning/api';
import type {MaterialsRepository,LibrarySummary,MaterialSection,StudioRepository} from '../materials/repository';
import {listMaterialSummaries,loadMaterialRow} from '../materials/repository';
import {useDraftAutosave} from './useDraftAutosave';
import {appDialog,askDraftExit,confirmAction,showError,type DraftExitDetail} from '../ui/appDialog';
import {addExercise,addSection,copyExercise,copyExerciseToStage,deleteExercise,deleteSection,moveExercise,reorderSection,prepareNewSectionTransfer,type TransferSection} from './commands';
import {ExerciseEditor} from './ExerciseEditor';
import {canJoinExercise} from './exerciseGrouping';
import {MaterialSettings} from './MaterialSettings';
import {MaterialStructure} from './MaterialStructure';
import {setExerciseVisibility} from '../planning/reservePreview';
import {StructureWidthHandle} from './NotesWidthHandle';
import {SectionOverview} from './SectionOverview';
import {ExercisePreview,NavigationArrow} from './ExercisePreview';
import {copyMaterialLink,type MaterialLocation} from '../materials/materialHistory';
import './builder.css';
import './preview-shared.css';
import './editor-and-role.css';
import './preview-layout.css';

type Action={kind:'section'|'exercise'|'move'|'delete'|'rename-section';id?:string;initialType?:BuilderExerciseType};
type Drag={kind:'section'|'exercise';id:string};
const types=([{type:'free_board',label:'Free Board'},{type:'game',label:'Bingo'},{type:'spot',label:'Spot the difference'},{type:'word_puzzle',label:'Word Puzzle'},{type:'vocabulary_list',label:'Vocabulary List'},{type:'matching',label:'Matching'},{type:'multiple_choice',label:'Multiple Choice'},{type:'inline_choice',label:'Inline Choice'},{type:'columns',label:'Sort into Columns'},{type:'sentence',label:'Build a Sentence'},{type:'typed_gap',label:'Type in gaps'},{type:'letters',label:'Build a Word'},{type:'video',label:'Media / YouTube'}, {type:'gallery',label:'Image / Gallery'},{type:'image_gap',label:'Image Gap Fill'},{type:'image_labeling',label:'Image Labeling'},{type:'text',label:'Text / Reading'},{type:'true_false',label:'True / False'},{type:'gaps',label:'Drag into gaps'},{type:'ranking',label:'Ordering'}] satisfies {type:BuilderExerciseType;label:string}[]).sort((a,b)=>a.label.localeCompare(b.label,'en'));
export function MaterialBuilder(props:ComponentProps<typeof MaterialBuilderInner>){return <TextImageScope.Provider value={props.repository.recoveryKey}><MaterialBuilderInner {...props}/></TextImageScope.Provider>;}
type UpcomingLesson={delay:number;label?:string;open?:()=>void};
function StartLesson({materialId}:{materialId:string}){
 const [lesson,setLesson]=useState<UpcomingLesson>();
 useEffect(()=>{
  const lookup=(window as Window & {ppUpcomingLesson?:(id:string)=>UpcomingLesson}).ppUpcomingLesson;
  if(!lookup)return;
  let timer:number;
  function refresh(){
   const next=lookup!(materialId);
   setLesson(next);
   timer=window.setTimeout(refresh,Math.min(next.delay,30000));
  }
  refresh();
  return ()=>window.clearTimeout(timer);
 },[materialId]);
 return lesson?.label?<button type="button" className="primary mb-start-lesson" onClick={lesson.open}>{lesson.label}</button>:null;
}

function MaterialBuilderInner({initialImport=false,row,repository,folderTitle,onBack,onLegacy,startInPreview,liveSessionId,navigation,onNavigate,liveSourceEdit=false,onApplyLive,liveRecoveryScope,previewLessonActions}:{initialImport?:boolean;previewLessonActions?:ReactNode;liveRecoveryScope?:string;onApplyLive?:(draft:PlanRow)=>Promise<PlanRow>;liveSourceEdit?:boolean;navigation?:MaterialLocation;onNavigate?:(exercise:string,preview:boolean,replace?:boolean)=>void;row:PlanRow;repository:StudioRepository;folderTitle:string;onBack:(saved:PlanRow)=>void;onLegacy:(row:PlanRow)=>void;startInPreview?:boolean;liveSessionId?:string}){
 const pendingExchange=useRef<{firstId:string;stageId:string}|null>(null);
 const applyFlight=useRef(false);
 const [applyingLive,setApplyingLive]=useState(false),[uncertainLive,setUncertainLive]=useState(false);
 useLanguage();
 const [exchange,setExchange]=useState<"import"|"replace"|"export"|null>(null);
 const [deleteStage,setDeleteStage]=useState<string|null>(null);
 const [linkNotice,setLinkNotice]=useState('');
 const [assignStage,setAssignStage]=useState<string|null>(null);
 const [transfer,setTransfer]=useState<{id:string;move:boolean}|null>(null);
 const {controller,state}=useDraftAutosave(row,repository,liveSourceEdit?':live:'+liveRecoveryScope:''),plan=state.body;
 useEffect(()=>{if(!liveSessionId)return;const prefix='profiprofit:builder:recovery:';if(!repository.recoveryKey.startsWith(prefix))return;const key='profiprofit:classroom:location:'+repository.recoveryKey.slice(prefix.length);const checkpoint=()=>{try{sessionStorage.setItem(key,JSON.stringify({id:row.id,mode:'live',sessionId:liveSessionId}));}catch{}};checkpoint();window.addEventListener('pagehide',checkpoint);return()=>window.removeEventListener('pagehide',checkpoint);},[row.id,repository.recoveryKey,liveSessionId]);
 const [reviewImport,setReviewImport]=useState(initialImport);
 useEffect(()=>{
  if(!reviewImport)return;
  setReviewImport(false);
  void appDialog(plan.title,t('exchange.reviewLesson'),[{value:'ok',label:'OK',primary:true}],'ok');
 },[reviewImport,plan.title]);
 function needsImportSave(){
  if(!controller.awaitingImportSave)return false;
  void appDialog(plan.title,t('exchange.saveFirst'),[{value:'ok',label:'OK',primary:true}],'ok');
  return true;
 }
 const resumeKey='profiprofit:classroom:exercise:'+repository.recoveryKey+':'+row.id;
 const resume=(()=>{try{return JSON.parse(sessionStorage.getItem(resumeKey)||'null') as {selected?:string;stage?:string;preview?:boolean;structure?:boolean}|null;}catch{return null;}})();
 const [promptStage,setPromptStage]=useState<string|null>(null);
 // The Builder focus preference is independent of the lesson-panel disclosure.
 const [selected,setSelected]=useState(()=>!liveSessionId&&(navigation?.exercise===''||(!navigation?.exercise&&resume?.selected===''&&row.body.stages.some(s=>s.id===resume.stage)))?'':!liveSessionId&&row.body.blocks.some(b=>b.id===(navigation?.exercise??resume?.selected))?(navigation?.exercise??resume!.selected!):row.body.blocks[0]?.id||''),[stage,setStage]=useState(()=>row.body.blocks.find(b=>b.id===(navigation?.exercise??resume?.selected))?.stage||(!liveSessionId&&resume?.stage&&row.body.stages.some(s=>s.id===resume.stage)?resume.stage:row.body.blocks[0]?.stage||row.body.stages[0]?.id||'')),[collapsed,setCollapsed]=useState(new Set<string>()),[structure,setStructure]=useState(()=>resume?.structure??true),[tab,setTab]=useState<'builder'|'settings'>('builder'),[menu,setMenu]=useState<string|null>(null),[overflow,setOverflow]=useState(false),[action,setAction]=useState<Action|null>(null),[operationError,setOperationError]=useState(''),[preview,setPreview]=useState(()=>startInPreview===true?true:navigation?.preview??resume?.preview??false);
 useEffect(()=>{if(navigation?.exercise===undefined&&onNavigate)onNavigate(selected,preview,true);},[]);
 useEffect(()=>{if(!navigation)return;const next=plan.blocks.find(b=>b.id===navigation.exercise);if(next){setSelected(next.id);setStage(next.stage);}else if(navigation.exercise===''&&!navigation.preview){setSelected('');}if(navigation.preview!==undefined)setPreview(navigation.preview);setTab('builder');},[navigation]);
 useEffect(()=>{const checkpoint=(e:Event)=>{controller.checkpoint();if(controller.dirty&&!controller.hasRecovery)e.preventDefault();};window.addEventListener('profiprofit:checkpoint-material-navigation',checkpoint);return()=>window.removeEventListener('profiprofit:checkpoint-material-navigation',checkpoint);},[controller]);
 useEffect(()=>{try{sessionStorage.setItem(resumeKey,JSON.stringify({selected,stage,preview,structure}));}catch{}},[resumeKey,selected,stage,preview,structure]);
 useEffect(()=>{const outside=(e:PointerEvent)=>{if(!(e.target as Element).closest('.mb-menu-wrap,.mb-structure-floating-menu')){setMenu(null);setOverflow(false);}};document.addEventListener('pointerdown',outside);return()=>document.removeEventListener('pointerdown',outside);},[]);
 const block=plan.blocks.find(b=>b.id===selected),section=plan.stages.find(s=>s.id===stage);
 const editorLayoutRef=useRef<HTMLDivElement>(null),editorFooterRef=useRef<HTMLDivElement>(null);
 useEffect(()=>{if(!preview&&editorLayoutRef.current)return bindTypingShortcuts(editorLayoutRef.current);},[preview]);
 useLayoutEffect(()=>{
  if(preview)return;
  const layout=editorLayoutRef.current,footer=editorFooterRef.current;
  if(!layout||!footer)return;
  const root=layout.parentElement!;
  // Cap the sticky tree at the viewport edge while the grid row limits it on short lessons.
  const fitStructure=()=>{
   const inset=Math.max(10,layout.getBoundingClientRect().top);
   const limit=Math.max(0,Math.floor(document.documentElement.clientHeight-inset-10))+'px';
   if(layout.style.getPropertyValue('--mb-tree-limit')!==limit)layout.style.setProperty('--mb-tree-limit',limit);
  };
  const measure=()=>{
   const top=layout.getBoundingClientRect().top+window.scrollY;
   fitStructure();
   const footerHeight=footer.getBoundingClientRect().height;
   const px=(value:string)=>parseFloat(value)||0;
   const footerStyle=getComputedStyle(footer);
   // Reserve the entire host shell's trailing box spacing, not just Builder padding.
   // Use document coordinates so scrolling a long exercise cannot shrink the gap.
   let bottomInset=px(footerStyle.marginTop)+px(footerStyle.marginBottom);
   for(let node:HTMLElement|null=root;node;node=node.parentElement){
    const style=getComputedStyle(node);
    bottomInset+=px(style.paddingBottom)+px(style.borderBottomWidth)+px(style.marginBottom);
   }
   const available=Math.max(0,Math.floor(document.documentElement.clientHeight-top-footerHeight-bottomInset));
   const value=available+'px';
   if(layout.style.getPropertyValue('--mb-editor-available')!==value)layout.style.setProperty('--mb-editor-available',value);
  };
  measure();
  const observer=new ResizeObserver(measure);
  observer.observe(footer);
  for(const child of root.children){if(child!==layout&&child!==footer&&child instanceof HTMLElement&&child.tagName!=='DIALOG')observer.observe(child);}
  window.addEventListener('resize',measure);
  window.addEventListener('scroll',fitStructure,{passive:true});
  return()=>{observer.disconnect();window.removeEventListener('resize',measure);window.removeEventListener('scroll',fitStructure);};
 },[preview,structure,tab,selected,state.status,operationError,state.recovered]);

 useEffect(()=>{const close=(e:KeyboardEvent)=>{if(e.key==='Escape'){setMenu(null);setOverflow(false);}};window.addEventListener('keydown',close);return()=>window.removeEventListener('keydown',close);},[]);
 // Only editable plans follow set changes. Classroom renders its captured body.
 const links=liveSessionId||liveSourceEdit?[]:plan.blocks.flatMap(b=>isGame(b)?b.game.sources||[]:[]);
 const [invalidLinks,setInvalidLinks]=useState(false);
 const failedLinks=useRefreshLinks(links,sets=>{
  let changed=false,invalid=false;
  const blocks=plan.blocks.map(b=>{
   if(!isGame(b)||!b.game.sources?.length)return b;
   const next=linkedBingo(resolveSets(b.game.sources,sets));
   if(!validConfig({...b.game,...next},false)){invalid=true;return b;}
   if(JSON.stringify([b.game.sources,b.game.pairs])===JSON.stringify([next.sources,next.pairs]))return b;
   changed=true;
   return {...b,game:{...b.game,...next}};
  });
  setInvalidLinks(invalid);
  if(changed)change({...plan,blocks});
 });
 function change(next:Plan){if(!applyFlight.current&&!uncertainLive)controller.update(next);}
 async function flushDraft(){if(liveSourceEdit){controller.checkpoint();return !controller.snapshot().conflict;}return controller.flush();}
 async function copyLink(exercise?:string){try{await copyMaterialLink(row.id,exercise,!!exercise&&preview);setLinkNotice(document.documentElement.lang==='ru'?'Ссылка скопирована':'Link copied');}catch{setLinkNotice(document.documentElement.lang==='ru'?'Не удалось скопировать ссылку':'Could not copy link');}}

 function execute(fn:()=>void){try{fn();setOperationError('');setMenu(null);}catch(e){setOperationError((e as Error).message);}}
 function select(b:Block){onNavigate?.(b.id,preview);setSelected(b.id);setStage(b.stage);setTab('builder');setMenu(null);}
 function newBlock(type:BuilderExerciseType,title='',target=stage){let current=plan;if(!current.stages.some(s=>s.id===target)){target=current.stages[0]?.id;if(!target){const next=addSection(current,ui('New section'));current=next.plan;target=next.section.id;}}const next=addExercise(current,target,type,title);change(next.plan);onNavigate?.(next.block.id,false);setSelected(next.block.id);setStage(target);setTab('builder');setCollapsed(old=>new Set([...old].filter(x=>x!==target)));}
 function removeSection(id:string,destination?:string,deleteContents=false){execute(()=>{const next=deleteSection(plan,id,destination,deleteContents);change(next);if(stage===id||block?.stage===id){const retained=next.blocks.find(b=>b.id===selected);const nextStage=retained?.stage||destination||next.stages[0]?.id||'';const nextBlock=retained||next.blocks.find(b=>b.stage===nextStage);setStage(nextStage);setSelected(nextBlock?.id||'');onNavigate?.(nextBlock?.id||'',false,true);}setCollapsed(old=>new Set([...old].filter(x=>x!==id&&x!==destination)));setDeleteStage(null);});}
 function copy(id:string){execute(()=>{const original=plan.blocks.find(b=>b.id===id);if(!original)throw Error('Exercise not found.');const next=copyExercise(plan,id,original.title.trim()?original.title+' ('+ui('copy')+')':'');change(next.plan);select(next.block);});}
 function drop(d:Drag,target:string,before?:string){execute(()=>{change(d.kind==='section'?reorderSection(plan,d.id,target):moveExercise(plan,d.id,target,before));if(d.kind==='exercise'){onNavigate?.(d.id,false);setSelected(d.id);setStage(target);setCollapsed(old=>new Set([...old].filter(x=>x!==target)));}});}
 const exitFlight=useRef<Promise<boolean>|null>(null);
 function resolveDraftExit(){
  if(applyFlight.current||uncertainLive)return Promise.resolve(false);
  if(liveSourceEdit)return Promise.resolve(!controller.dirty);
  if(exitFlight.current)return exitFlight.current;
  const resolve=async()=>{
   try{
    await controller.waitForSave();
    if(!controller.dirty)return true;
    const choice=await askDraftExit();
    if(choice==='cancel')return false;
    if(choice==='discard'){await controller.discardUnsaved();return true;}
    if(choice==='save'&&await flushDraft())return true;
    await showError(ui(controller.snapshot().error)||t('builder.couldNotSave'));return false;
   }catch(e){await showError((e as Error).message);return false;}
  };
  exitFlight.current=resolve().finally(()=>{exitFlight.current=null;});return exitFlight.current;
 }
 useEffect(()=>{const handler=(event:Event)=>(event as CustomEvent<DraftExitDetail>).detail.waitUntil(resolveDraftExit());window.addEventListener('profiprofit:resolve-draft-exit',handler);return()=>window.removeEventListener('profiprofit:resolve-draft-exit',handler);},[controller]);
 async function leave(legacy=false){if(liveSourceEdit&&!legacy){await cancelLive();return;}if(await resolveDraftExit()){const saved={...row,body:controller.snapshot().body,revision:controller.snapshot().revision,updated_at:controller.snapshot().savedAt};if(legacy)onLegacy(saved);else onBack(saved);}}
 async function cancelLive(){
  if(applyFlight.current||uncertainLive)return;
  try{await controller.discardUnsaved();onBack(row);}catch(e){setOperationError((e as Error).message);}
 }
 async function applyLive(){
  if(!onApplyLive||applyFlight.current||exitFlight.current)return;
  applyFlight.current=true;setApplyingLive(true);setOperationError('');
  try{
   controller.checkpoint();
   const draft=controller.snapshot();
   if(draft.conflict||!draft.body.title.trim())throw Error(t('builder.couldNotSave'));
   const saved=await onApplyLive({...row,body:draft.body,revision:draft.revision,updated_at:draft.savedAt});
   controller.acceptCommitted(saved);setUncertainLive(false);onBack(saved);
  }catch(e){if((e as {uncertain?:boolean}).uncertain)setUncertainLive(true);setOperationError((e as Error).message);}
  finally{applyFlight.current=false;setApplyingLive(false);}
 }
 function download(){const blob=new Blob([JSON.stringify({id:row.id,revision:state.revision,body:plan},null,2)],{type:'application/json'}),url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download='material-recovery.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}
 const submit=(value:string,type:BuilderExerciseType,target:string,homework?:boolean)=>{if(!action)return '';try{if(action.kind==='rename-section'){change({...plan,stages:plan.stages.map(s=>s.id===action.id?{...s,name:value}:s)});}if(action.kind==='section'){const next=addSection(plan,value,homework);change(next.plan);setStage(next.section.id);onNavigate?.('',false);setSelected('');setTab('builder');}if(action.kind==='exercise')newBlock(type,value,target);if(action.kind==='move'){change(moveExercise(plan,action.id!,target));onNavigate?.(action.id!,false);setSelected(action.id!);setStage(target);setCollapsed(old=>new Set([...old].filter(x=>x!==target)));}if(action.kind==='delete'){change(deleteExercise(plan,action.id!));if(selected===action.id){onNavigate?.('',false,true);setSelected('');}}setAction(null);return '';}catch(e){return (e as Error).message;}};
 const [addingNext,setAddingNext]=useState(false);
 const addingNextLock=useRef(false);
 async function saveAndAddExercise(){
  if(addingNextLock.current||state.conflict)return;
  addingNextLock.current=true;setAddingNext(true);
  try{
   if(await flushDraft()){setOperationError('');setAction({kind:'exercise'});}
   else setOperationError(document.documentElement.lang==='ru'?'Не удалось сохранить упражнение. Повторите сохранение.':'Could not save exercise. Retry saving.');
  }catch(e){setOperationError((e as Error).message);}
  finally{addingNextLock.current=false;setAddingNext(false);}
 }
 const saveButton=()=> <button type="button" className={liveSourceEdit?'mb-source-save':'primary mb-manual-save'} title={liveSourceEdit?t('live.saveSourceHint'):undefined} disabled={state.status==='saving'||state.conflict||state.status==='saved'} onClick={()=>void flushDraft()}>{liveSourceEdit?t(state.status==='saving'?'live.savingSource':'live.saveSource'):t(state.status==='saving'?'payments.saving':'settings.save')}</button>;
 const liveActions=()=> <><button type="button" className="mb-builder-exit mb-live-cancel" disabled={applyingLive||uncertainLive} onClick={()=>void cancelLive()}>{t('common.cancel')}</button><button type="button" className="primary mb-apply-live" title={t('live.applyAdditionsHint')} disabled={applyingLive||state.conflict} onClick={()=>void applyLive()}>{t(applyingLive?'live.applyingAdditions':'live.applyAdditions')}</button></>;
 const status={saved:'Saved',pending:'Unsaved changes',saving:'Saving…',error:'Could not save'}[state.status];
 useEffect(()=>{const handler=(event:Event)=>{event.preventDefault();void leave();};window.addEventListener('profiprofit:return-material-library',handler);return()=>window.removeEventListener('profiprofit:return-material-library',handler);});
 const structureControl=<button type="button" className="mb-structure-toggle" aria-expanded={structure} title={ui(structure?'Hide structure':'Show structure')} aria-label={ui(structure?'Hide structure':'Show structure')} onClick={()=>{setTab('builder');setStructure(v=>!v);}}><svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="4" width="18" height="16" rx="2"/><path d={structure?"M9 4v16m7-11-3 3 3 3":"M9 4v16m4-11 3 3-3 3"}/></svg></button>;
 const materialControls=<div className="mb-editor-material-controls">{!liveSessionId&&<><LessonImportMenu disabled={state.status==='saving'||state.conflict} exercisesOnly={liveSourceEdit} onChoose={mode=>{pendingExchange.current=null;setExchange(mode);}}/><button type="button" className="mb-exchange-action mb-export-action" aria-label={exchangeText("Export","Экспорт")} title={exchangeText("Export","Экспорт")} onClick={()=>setExchange("export")}><ExchangeActionIcon kind="export"/></button></>}<button type="button" className="mb-builder-settings-toggle" aria-pressed={tab==='settings'} aria-label={t('settings.title')} title={t('settings.title')} onClick={()=>setTab(current=>current==='settings'?'builder':'settings')}><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 2h2l.6 2.4 2 .9 2.2-1.1 1.4 1.4-1.1 2.2.9 2 2.4.6v2l-2.4.6-.9 2 1.1 2.2-1.4 1.4-2.2-1.1-2 .9L14 22h-2l-.6-2.4-2-.9-2.2 1.1-1.4-1.4 1.1-2.2-.9-2L3.6 14v-2l2.4-.6.9-2-1.1-2.2 1.4-1.4 2.2 1.1 2-.9L12 2Z" transform="translate(-.6 -.4)"/><circle cx="12" cy="12" r="3"/></svg></button><LessonReadiness value={plan.readiness||'draft'} onChange={readiness=>change({...plan,readiness})}/></div>;
 const orderedExercises=plan.stages.flatMap(s=>plan.blocks.filter(b=>b.stage===s.id));
 const exerciseIndex=orderedExercises.findIndex(b=>b.id===selected);
 const previousExercise=exerciseIndex>0?orderedExercises[exerciseIndex-1]:undefined;
 const nextExercise=exerciseIndex>=0?orderedExercises[exerciseIndex+1]:undefined;
 const editorNavigation=tab==='builder'&&block?<nav className="mb-builder-exercise-navigation" aria-label={document.documentElement.lang==='ru'?'Навигация по упражнениям':'Exercise navigation'}><NavigationArrow direction="previous" disabled={!previousExercise} onClick={()=>{if(previousExercise)select(previousExercise);}}/><NavigationArrow direction="next" disabled={!nextExercise} onClick={()=>{if(nextExercise)select(nextExercise);}}/></nav>:null;
 const previewingHomework=plan.stages.some(s=>s.homework&&plan.blocks.some(b=>b.id===selected&&b.stage===s.id));
 const startLesson=!controller.awaitingImportSave&&!liveSessionId&&!liveSourceEdit&&<StartLesson key={row.id} materialId={row.id}/>;
 const sharedHeader=!liveSourceEdit&&!!document.querySelector('#teacher-app #teacher-header');
 const breadcrumb=<><button type="button" title={folderTitle} onClick={()=>void leave()}>{liveSourceEdit?t('common.cancel'):folderTitle}</button><span aria-hidden="true">›</span>{linkNotice&&<span role="status">{linkNotice}</span>}</>;
 const titleControl=<InlineTitle lesson onCancel={controller.reconcileTitleCancel} label={t('builder.materialTitle')} value={plan.title} onChange={title=>change({...plan,title})}/>;
 const headerActions=<div className="mb-builder-header-actions" style={{marginInlineStart:"auto",display:"flex",alignItems:"center",gap:8}}>{startLesson}<span role="status" className={'mb-save-state '+state.status} data-save-state={state.status}>{state.status==='saved'?'✓ ':''}{t(({pending:'common.unsavedChanges',saved:'common.saved',saving:'payments.saving',error:'builder.couldNotSave'} as const)[state.status])}{state.status==='saved'&&state.savedAt?' · '+new Date(state.savedAt).toLocaleTimeString(dateLocale(),{hour:'2-digit',minute:'2-digit'}):''}</span>{liveSourceEdit?liveActions():<>{saveButton()}<TeacherModeSwitch><button type="button" className="mb-mode-switch" aria-label={t('builder.preview')} title={t('builder.preview')} onClick={()=>{onNavigate?.(selected,true);setPreview(true);}}><ModeIcon preview/><span>{t('builder.preview')}</span></button></TeacherModeSwitch></>}</div>;
 if(preview)return <ExercisePreview builderPreview={!liveSessionId&&!liveSourceEdit} startLesson={startLesson} lessonActions={previewLessonActions} previewBreadcrumb={breadcrumb} key={onNavigate?'material-preview':selected} liveSessionId={previewingHomework?undefined:liveSessionId} assetScope={repository.recoveryKey} scopeKey={repository.recoveryKey+':preview-workspace:'+row.id} plan={plan} selected={selected} onNavigate={onNavigate?(id)=>{setSelected(id);const next=plan.blocks.find(b=>b.id===id);if(next)setStage(next.stage);onNavigate(id,true);}:undefined} onBack={id=>{const current=plan.blocks.find(b=>b.id===id);if(current){setSelected(current.id);setStage(current.stage);setTab('builder');setCollapsed(old=>new Set([...old].filter(x=>x!==current.stage)));setStructure(true);}onNavigate?.(current?.id||selected,false);setPreview(false);}}/>;
 return <section className="mb-builder mb-authoring" data-builder-surface={!liveSessionId&&!liveSourceEdit?"editor":undefined} inert={applyingLive||undefined} aria-busy={applyingLive||undefined} aria-label={t('builder.title')}>
  {links.length>0&&(failedLinks||invalidLinks)&&<p role="alert">{failedLinks?t('game.setLoadError'):t('ws.limit')}</p>}
  {sharedHeader?<LessonHeader className="mb-builder-toolbar" heading={{
   title:plan.title,titleControl,breadcrumb,section:plan.stages.find(s=>s.id===block?.stage)?.name,
   cefr:plan.cefr,duration:plan.duration
  }}><div className="mb-builder-actions">{headerActions}</div></LessonHeader>:
  <div className="mb-builder-toolbar" data-builder-header-layout="two-row">{document.querySelector('#teacher-app>.native-layout>.native-sidebar')&&<button type="button" className="mb-builder-nav-toggle" data-builder-menu aria-label={document.documentElement.lang==='ru'?'Меню':'Menu'} aria-haspopup="true" aria-expanded="false" title={document.documentElement.lang==='ru'?'Меню':'Menu'}><svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><path d="M4 6h16M4 12h16M4 18h16"/></svg></button>}<div className="mb-builder-actions" style={{display:"flex",width:"100%",flexWrap:"wrap",alignItems:"center"}}><div className="mb-breadcrumb mb-builder-breadcrumb"><nav className="mb-builder-crumb-path" aria-label={t('materials.breadcrumbs')}>{liveSourceEdit?<><button type="button" onClick={()=>void leave()}>‹ {t('common.cancel')}</button><span aria-hidden="true">›</span><span>{folderTitle}</span></>:<button type="button" onClick={()=>void leave()}>{folderTitle}</button>}<span aria-hidden="true">›</span>{titleControl}</nav><div className="mb-builder-material-meta"><small>{t('builder.lesson')} · {plan.cefr} · {plan.duration} {t('calendar.minutes')}</small>{linkNotice&&<span role="status">{linkNotice}</span>}</div></div>{headerActions}</div></div>}
  {state.recovered&&<p className="mb-notice">{t('builder.recovered')}</p>}
  {state.status==='error'&&<div className="mb-error" role="alert"><p>{ui(state.error)}</p><div><button onClick={()=>void flushDraft()} disabled={state.conflict}>{t('builder.retrySave')}</button><button onClick={download}>{t('builder.downloadRecovery')}</button>{(!controller.isNew||state.conflict)&&<button onClick={async()=>{if(await confirmAction(t('builder.reloadConfirm')))try{await controller.reloadSaved();}catch(e){await showError((e as Error).message);}}}>{t('builder.reloadDraft')}</button>}</div></div>}
  {operationError&&<p className="mb-error" role="alert">{ui(operationError)}</p>}
  {promptStage&&<TeacherPromptsDialog key={promptStage} scope={repository.recoveryKey} section={plan.stages.find(s=>s.id===promptStage)?.name||''} onClose={()=>setPromptStage(null)}/>}
  {exchange==='replace'&&<ImportDialog kind="lesson" title={t('exchange.replaceLesson')} plan={plan} savedPlan={controller.savedBody}
   onClose={()=>setExchange(null)} onImport={async value=>{
    if(value.kind!=='lesson')return;
    const next=importedPlan(value.plan);
    // Older plans can still hold private preparation notes in the lesson body.
    if('teacherNotes' in plan&&typeof plan.teacherNotes==='string')Object.assign(next,{teacherNotes:plan.teacherNotes});
    controller.importLesson(next);
    const first=next.blocks[0];
    setSelected(first?.id||'');setStage(first?.stage||next.stages[0]?.id||'');
    setCollapsed(new Set());setStructure(true);setPreview(false);setTab('builder');
    setMenu(null);setOperationError('');setLinkNotice('');setExchange(null);
    onNavigate?.(first?.id||'',false,true);
    setReviewImport(true);
   }}/>}
  {exchange==="import"&&<ImportDialog kind="exercises" plan={plan} initialStage={stage} onClose={()=>setExchange(null)} onImport={async (value,target,newSectionName,newSectionHomework)=>{if(value.kind!=="exercises")return;if(!pendingExchange.current){let current=controller.snapshot().body;if(newSectionName){const created=addSection(current,newSectionName,newSectionHomework);current=created.plan;target=created.section.id;}const next=appendExercises(current,target,value.blocks);const firstId=next.blocks[current.blocks.length]?.id||'';change(next);pendingExchange.current={firstId,stageId:target};}if(!controller.awaitingImportSave&&!await flushDraft())throw Error(exchangeText("Changes await saving. Retry import to save the same exercises.","Изменения ожидают сохранения. Повторите импорт, чтобы сохранить те же упражнения."));const imported=pendingExchange.current;pendingExchange.current=null;if(imported){const first=controller.snapshot().body.blocks.find(b=>b.id===imported.firstId);const targetStage=first?.stage||imported.stageId;setStage(targetStage);setSelected(first?.id||'');setTab('builder');setPreview(false);setStructure(true);setCollapsed(old=>new Set([...old].filter(id=>id!==targetStage)));setMenu(null);onNavigate?.(first?.id||'',false,true);}}}/>}{exchange==="export"&&<ExportDialog plan={plan} selected={selected} scope={repository.recoveryKey} onClose={()=>setExchange(null)} onExport={downloadExchange}/>}
  <div ref={editorLayoutRef} inert={uncertainLive||undefined} className={'mb-layout'+(!structure?' mb-structure-hidden':'')}>{structure&&<MaterialStructure coverEditor={!liveSourceEdit&&!liveSessionId?{scope:repository.recoveryKey,edit:change}:undefined} liveEditing={liveSourceEdit} plan={plan} active={selected} section={stage} collapsed={collapsed} menu={menu} onMenu={setMenu} onToggle={id=>setCollapsed(old=>{const n=new Set(old);n.has(id)?n.delete(id):n.add(id);return n;})} onSelect={select} onSection={id=>{onNavigate?.('',false);setStage(id);setSelected('');setTab('builder');setMenu(null);}} onEditPrompts={id=>{setMenu(null);setPromptStage(id);}} onDeleteSection={id=>{setMenu(null);if(plan.blocks.some(b=>b.stage===id))setDeleteStage(id);else removeSection(id);}} onRename={id=>{setMenu(null);setAction({kind:'rename-section',id});}} onAddSection={()=>setAction({kind:'section'})} onAddExercise={id=>{setStage(id);setAction({kind:'exercise'});}} onCopyLink={!liveSessionId&&onNavigate&&state.status==='saved'?id=>{setMenu(null);void copyLink(id);}:undefined} onCopy={id=>{setMenu(null);if(liveSourceEdit||controller.awaitingImportSave)copy(id);else setTransfer({id,move:false});}} onMove={id=>{setMenu(null);if(liveSourceEdit||controller.awaitingImportSave)setAction({kind:'move',id});else setTransfer({id,move:true});}} onVisibilityChange={(id,value)=>{change(setExerciseVisibility(plan,id,value));setMenu(null);}} onDelete={id=>{setMenu(null);setAction({kind:'delete',id});}} onDrop={drop} onAssignHomework={id=>{setMenu(null);if(!needsImportSave())setAssignStage(id);}}/>}{structure&&<StructureWidthHandle/>}
   {tab==='settings'?<MaterialSettings hideCover={!liveSourceEdit&&!liveSessionId} headingStart={structureControl} headingEnd={materialControls} key={row.id} plan={plan} onChange={change} notesKey={repository.recoveryKey+':material-notes:'+row.id} preferenceScope={repository.recoveryKey} onSave={()=>void flushDraft()} saveStatus={status}/>:block?<ExerciseEditor onTitleCancel={controller.reconcileTitleCancel} headingStart={structureControl} headingEnd={<>{materialControls}</>} canJoinPrevious={canJoinExercise(plan,block)} assetScope={repository.recoveryKey} key={block.id} block={block} onChange={next=>change({...plan,blocks:plan.blocks.map(b=>b.id===next.id?reconcileMediaRequests(b,next):b)})} onSave={()=>void flushDraft()} saveStatus={status}/>:<section className="mb-editor mb-empty"><div className="mb-editor-heading mb-material-control-heading">{structureControl}<h2>{section?.name||t('builder.title')}</h2>{materialControls}</div>{section?<SectionOverview plan={plan} section={section} onReorder={(id,before)=>execute(()=>change(moveExercise(plan,id,section.id,before)))} onTimingChange={minutes=>change({...plan,stages:plan.stages.map(s=>s.id===section.id?{...s,minutes}:s)})} scope={repository.recoveryKey} options={types} onSelect={select} onAdd={initialType=>setAction({kind:'exercise',initialType})}/>:<div className="mb-empty-content"><p>{t('builder.empty')}</p><button type="button" className="primary mb-empty-add-exercise" onClick={()=>setAction({kind:'section'})}>+ {t('builder.addSection')}</button></div>}</section>}
  </div>
  <div ref={editorFooterRef} className="mb-builder-actions mb-builder-bottom-actions">{editorNavigation}{liveSourceEdit?liveActions():<><button type="button" className="mb-builder-exit" onClick={()=>void leave()}>{t('builder.exit')}</button>{saveButton()}{tab==='builder'&&block&&<button type="button" className="primary mb-save-add-exercise" disabled={addingNext||state.status==='saving'||state.conflict} onClick={()=>void saveAndAddExercise()}>{addingNext?t('payments.saving'):t('builder.saveAddExercise')}</button>}</>}</div>
  {assignStage&&<HomeworkAssignDialog onClose={()=>setAssignStage(null)} onAssign={async(student,due,instructions)=>{if(!await controller.flush())throw Error('Could not save material');const {error}=await supabase.rpc('assign_homework',{p_student_id:student,p_plan_id:row.id,p_section_id:assignStage,p_due_date:due||null,p_instructions:instructions});if(error)throw error;}}/>}
  {transfer&&<TransferDialog repository={repository} currentId={row.id} move={transfer.move} onClose={()=>setTransfer(null)} onTransfer={async(destination,target,newSection)=>{if(!await controller.flush())throw Error('Save the source material first.');const source=controller.snapshot().body;const original=source.blocks.find(b=>b.id===transfer.id);if(!original)throw Error('Exercise not found');if(destination.id===row.id){if(newSection){change(prepareNewSectionTransfer(source,original,newSection,transfer.move));if(!await controller.flush())throw Error('Could not save material');}else{const targetStage=source.stages.find(s=>s.id===target);if(!targetStage)throw Error('Destination changed. Reopen the dialog.');change(transfer.move?moveExercise(source,original.id,target):{...source,blocks:[...source.blocks,copyExerciseToStage(original,targetStage)]});if(!await controller.flush())throw Error('Could not save material');}}else{const latest=await loadMaterialRow(repository,destination.id);if(!latest)throw Error('Destination changed. Reopen the dialog.');if(newSection){const next=prepareNewSectionTransfer(latest.body,original,newSection,false);if(next!==latest.body)await repository.savePlan(latest.id,next,latest.revision);}else{const targetStage=latest.body.stages.find(s=>s.id===target);if(!targetStage)throw Error('Destination changed. Reopen the dialog.');await repository.savePlan(latest.id,{...latest.body,blocks:[...latest.body.blocks,copyExerciseToStage(original,targetStage)]},latest.revision);}if(transfer.move){change(deleteExercise(controller.snapshot().body,original.id));if(!await controller.flush())throw Error('Copied to destination, but source removal could not be saved. Do not retry the transfer.');}}setTransfer(null);}}/>}
  {deleteStage&&<DeleteSectionDialog key={deleteStage} plan={plan} id={deleteStage} onClose={()=>setDeleteStage(null)} onDelete={(target,all)=>removeSection(deleteStage,target,all)}/>}
  {action&&<BuilderDialog key={action.kind+(action.id||'')} action={action} plan={plan} stage={stage} onClose={()=>setAction(null)} onSubmit={submit}/>}
 </section>;
}


export function BuilderDialog({action,plan,stage,onClose,onSubmit}:{action:Action;plan:Plan;stage:string;onClose:()=>void;onSubmit:(title:string,type:BuilderExerciseType,stage:string,homework?:boolean)=>string}){
 const ref=useRef<HTMLDialogElement>(null),[title,setTitle]=useState(action.kind==='rename-section'?(plan.stages.find(s=>s.id===action.id)?.name||''):(action.kind==='section'?sectionChoices(plan.framework,false)[0]:'')),[customSection,setCustomSection]=useState(false),[type,setType]=useState<BuilderExerciseType>(action.initialType??'text'),[target,setTarget]=useState(plan.stages.some(s=>s.id===stage)?stage:plan.stages[0]?.id||''),[error,setError]=useState('');
 useEffect(()=>{const opener=document.activeElement as HTMLElement;ref.current?.showModal();const input=ref.current?.querySelector<HTMLInputElement>('input[autofocus],input[type=text],input:not([type])');input?.focus({preventScroll:true});if(action.kind==='rename-section')input?.select();return()=>{if(opener?.isConnected)opener.focus({preventScroll:true});};},[]);
 const [showAll,setShowAll]=useState(false);
 const locale=useLanguage(),guideName=customSection?'':title,guide=sectionGuidance[guideName];
 const choices=sectionChoices(plan.framework,showAll),recommended=sectionChoices(plan.framework,false),hasOtherSections=sectionChoices(plan.framework,true).length>recommended.length;
 const heading={section:t('builder.addSection'),exercise:t('structure.addExercise'),move:t('methodology.moveExercise'),delete:t('methodology.deleteExercise'),'rename-section':t('methodology.renameSection')}[action.kind];
 const disabled=(['section','rename-section'].includes(action.kind)&&!title.trim())||(['exercise','move'].includes(action.kind)&&!target);
 const submitLabel=action.kind==='delete'?t('common.delete'):action.kind==='move'?t('common.move'):action.kind==='rename-section'?t('settings.save'):t('methodology.create');
 const actionButtons=()=><><button type="button" onClick={onClose}>{t('common.cancel')}</button><button type="submit" className="primary" disabled={disabled}>{submitLabel}</button></>;
 return <dialog className={"mb-dialog"+(action.kind==="section"||action.kind==="exercise"?" pp-section-guide-dialog pp-stable-picker-dialog":"")+(action.kind==='exercise'?' pp-add-exercise-dialog':action.kind==='section'?' pp-add-section-dialog':'')} ref={ref} aria-labelledby="mb-dialog-title" onCancel={e=>{e.preventDefault();onClose();}}><div className="mb-dialog-heading"><h2 id="mb-dialog-title">{heading}</h2>{action.kind!=='exercise'&&action.kind!=='section'&&<button type="button" aria-label={t('calendar.close')} onClick={onClose}>×</button>}</div><form id="mb-builder-action-form" onSubmit={e=>{e.preventDefault();const message=onSubmit(title.trim(),type,target,action.kind==='section'?(!customSection&&title==='Homework'):undefined);if(message)setError(message);}}>
  {action.kind==='section'&&<div className="pp-section-guide-layout"><div className="pp-section-choice-list" role="group" aria-label={t('builder.lessonStage')}>{<small>{plan.framework==='Custom'?(t('methodology.commonStages')):(t('methodology.recommendedStages'))}</small>}{hasOtherSections&&<button type="button" className="pp-show-all-sections" aria-expanded={showAll} onClick={()=>{if(showAll&&!customSection&&!recommended.includes(title))setTitle(recommended[0]);setShowAll(v=>!v);}}>{showAll?(t('methodology.hideSections')):(t('methodology.showSections'))}</button>}{choices.filter(n=>n!=='Homework').map(name=><button type="button" key={name} aria-pressed={title===name&&!customSection} className={title===name&&!customSection?'selected':''} onClick={()=>{setCustomSection(false);setTitle(name);}}>{localized(sectionGuidance[name].name,locale)}</button>)}<button type="button" data-custom-section="true" aria-pressed={customSection} className={customSection?'selected':''} onClick={()=>{setCustomSection(true);setTitle('');}}>＋ {t('builder.customSection')}</button><button type="button" aria-pressed={title==='Homework'&&!customSection} className={title==='Homework'&&!customSection?'selected':''} onClick={()=>{setCustomSection(false);setTitle('Homework');}}>{localized(sectionGuidance.Homework.name,locale)}</button></div><aside className="pp-section-guide" aria-label={t('methodology.guide')}><small>{t('methodology.guide')}{plan.framework!=='Custom'?' · '+plan.framework:''}</small>{guide?<><h3>{localized(guide.name,locale)}</h3><strong>{t('methodology.aim')}</strong><p>{localized(guide.aim,locale)}</p><strong>{t('methodology.procedure')}</strong><p>{localized(guide.how,locale)}</p><strong>{t('methodology.suggestedTypes')}</strong><p>{guide.activities.map(localizedExerciseType).join(' · ')}</p><strong>{t('methodology.example')}</strong><p lang="en">{guide.example}</p></>:<><h3>{t('builder.customSection')}</h3><p>{t('methodology.customSectionAim')}</p></>}{customSection&&<label className="mb-field">{t('builder.sectionName')}<input autoFocus required maxLength={160} placeholder={t('builder.enterSectionName')} value={title} onChange={e=>setTitle(e.target.value)}/></label>}</aside></div>}
  {['exercise','rename-section'].includes(action.kind)&&<label className="mb-field">{action.kind==='exercise'?(t('methodology.optionalTitle')):t('common.title')}<input autoFocus required={action.kind!=='exercise'} maxLength={160} value={title} onChange={e=>setTitle(e.target.value)}/></label>}
  {['exercise','move'].includes(action.kind)&&<label className="mb-field">{t('builder.destinationSection')}<select value={target} onChange={e=>setTarget(e.target.value)}>{plan.stages.map(s=><option value={s.id} key={s.id}>{s.name}</option>)}</select></label>}
  {action.kind==='exercise'&&<GuidedExercisePicker key={target} options={types} value={type} onChange={setType} section={plan.stages.find(s=>s.id===target)?.name||''} homework={plan.stages.find(s=>s.id===target)?.homework}/>}
  {action.kind==='delete'&&<p>{t('builder.deleteExerciseConfirm')}<strong> {plan.blocks.find(b=>b.id===action.id)?.title}</strong></p>}
  {error&&<p role="alert">{ui(error)}</p>}<div className="mb-dialog-actions">{actionButtons()}</div></form></dialog>;
}

export function TransferDialog({repository,currentId,move,onClose,onTransfer}:{repository:StudioRepository;currentId:string;move:boolean;onClose:()=>void;onTransfer:(row:PlanRow,stage:string,newSection?:TransferSection)=>Promise<void>}){
 const ref=useRef<HTMLDialogElement>(null),[rows,setRows]=useState<LibrarySummary[]>([]),[folders,setFolders]=useState<MaterialSection[]>([]),[expanded,setExpanded]=useState<Set<string>>(new Set()),[query,setQuery]=useState(''),[selected,setSelected]=useState(''),[stage,setStage]=useState(''),[busy,setBusy]=useState(false),[loading,setLoading]=useState(true),[error,setError]=useState('');
 useEffect(()=>{ref.current?.showModal();const repo=repository as MaterialsRepository;Promise.all([listMaterialSummaries(repo),typeof repo.sections==='function'?repo.sections():Promise.resolve([])]).then(([lib,sections])=>{setRows(lib);setFolders(sections);const parents=new Map(sections.map(f=>[f.id,f.parent_id]));const open=new Set<string>();let parent=lib.find(r=>r.id===currentId)?.section_id;while(parent&&parents.has(parent)&&!open.has(parent)){open.add(parent);parent=parents.get(parent);}setExpanded(open);}).catch(e=>setError(String(e.message||e))).finally(()=>setLoading(false));},[repository]);
 const locale=useLanguage(),[addingSection,setAddingSection]=useState(false),[sectionKind,setSectionKind]=useState(''),[sectionName,setSectionName]=useState('');
 const pendingSection=useRef<TransferSection|null>(null);
 const [destination,setDestination]=useState<PlanRow|null>(null),[destinationLoading,setDestinationLoading]=useState(false);
 const selectionEpoch=useRef(0);
 useEffect(()=>()=>{selectionEpoch.current++;},[]);
 async function selectDestination(id:string){
  const epoch=++selectionEpoch.current;setSelected(id);setStage('');setAddingSection(false);setSectionKind('');setSectionName('');pendingSection.current=null;setDestination(null);setDestinationLoading(true);setError('');
  try{const row=await loadMaterialRow(repository,id);if(epoch!==selectionEpoch.current)return;if(!row)throw Error('Destination unavailable.');setDestination(row);setStage(row.body.stages[0]?.id||'');setAddingSection(!row.body.stages.length);}
  catch(e){if(epoch===selectionEpoch.current)setError((e as Error).message);}finally{if(epoch===selectionEpoch.current)setDestinationLoading(false);}
 }
 const user=repository.recoveryKey.replace(/^profiprofit:builder:recovery:/,'');
 const readOrder=(key:string):MaterialOrder=>{try{return JSON.parse(localStorage.getItem(key+user)||'{}')||{};}catch{return {};}};
 const folderOrder=readOrder('profiprofit:folder-order:'),materialOrder=reconcileMaterialOrder(readOrder('profiprofit:material-order:'),rows);
 let sort='number-desc';try{sort=readMaterialSort(localStorage,user);}catch{}
 const orderedFolders=(parent:string|null)=>folders.filter(f=>(f.parent_id||null)===parent).sort((a,b)=>materialRank(folderOrder,parent,a.id)-materialRank(folderOrder,parent,b.id)||(sort==='name'?a.title.localeCompare(b.title):a.position-b.position||a.title.localeCompare(b.title)));
 const orderedRows=(parent:string|null)=>rows.filter(r=>(r.section_id||null)===parent).sort((a,b)=>sort==='manual'?materialRank(materialOrder,parent,a.id)-materialRank(materialOrder,parent,b.id)||b.updated_at.localeCompare(a.updated_at):sort==='name'?a.body.title.localeCompare(b.body.title):sort==='updated'?b.updated_at.localeCompare(a.updated_at):compareMaterialNumbers(a,b,sort==='number-desc'));
 const q=query.trim().toLocaleLowerCase(),folderIds=new Set(folders.map(f=>f.id));
 const matches=(r:LibrarySummary)=>!q||(r.library_number===undefined?'':r.library_number+'. ' ).concat(r.body.title).toLocaleLowerCase().includes(q);
 const visibleFolders=new Set<string>();if(q)for(const r of rows.filter(matches)){let id=r.section_id;while(id&&folderIds.has(id)&&!visibleFolders.has(id)){visibleFolders.add(id);id=folders.find(f=>f.id===id)?.parent_id||null;}}
 function tree(parent:string|null,ancestors=new Set<string>()):React.ReactNode{if(ancestors.size>30)return null;return <>{orderedFolders(parent).filter(f=>!ancestors.has(f.id)&&(!q||visibleFolders.has(f.id))).map(f=>{const open=!!q||expanded.has(f.id);return <div className="pp-material-tree-folder" key={f.id}><button type="button" className="pp-material-tree-toggle" aria-expanded={open} disabled={busy} onClick={()=>{if(q)return;setExpanded(old=>{const next=new Set(old);next.has(f.id)?next.delete(f.id):next.add(f.id);return next;});}}><span className="pp-material-folder-icon" data-folder-state={open?'open':'closed'} aria-hidden="true"><svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">{open?<><path d="M3 17V7a2 2 0 0 1 2-2h5l2 3h7a2 2 0 0 1 2 2v1"/><path d="M5 11h15a1 1 0 0 1 1 1.3l-2 5.5a2 2 0 0 1-1.9 1.2H5a2 2 0 0 1-1.9-2.7l1-4.5A1 1 0 0 1 5 11z"/></>:<path d="M3 7a2 2 0 0 1 2-2h5l2 3h7a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>}</svg></span><span>{f.title}</span></button>{open&&<div className="pp-material-tree-children">{tree(f.id,new Set([...ancestors,f.id]))}</div>}</div>;})}{orderedRows(parent).filter(matches).map(r=><button type="button" key={r.id} className="pp-material-tree-option" data-plan-id={r.id} aria-pressed={selected===r.id} aria-current={r.id===currentId?'true':undefined} disabled={busy} onClick={()=>void selectDestination(r.id)}><span className="pp-material-tree-icon" aria-hidden="true"><svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><rect x="5" y="3" width="14" height="18" rx="2"/><path d="M8 8h8M8 12h8M8 16h6"/></svg></span><span className="pp-material-tree-title">{r.library_number===undefined?'':r.library_number+'. '}{r.body.title}{r.id===currentId?' (current)':''}</span></button>)}</>;}

 const creatingSection=!!destination&&(addingSection||!destination.body.stages.length);
 const newName=sectionKind==='__custom__'?sectionName.trim():sectionKind;
 const choices=sectionChoices(destination?.body.framework??'Custom',true);
 const ready=!!destination&&(creatingSection?!!newName:!!stage);
 function newTarget(){if(!creatingSection)return undefined;const homework=sectionKind==='Homework';const old=pendingSection.current;if(old&&old.name===newName&&old.homework===homework)return old;return pendingSection.current={id:crypto.randomUUID(),copyId:crypto.randomUUID(),name:newName,homework};}
 return <dialog ref={ref} className="mb-dialog mb-transfer-dialog" onCancel={e=>{e.preventDefault();if(!busy)onClose();}}><div className="mb-dialog-heading"><h2>{move?t('structure.moveTo'):t('structure.copyTo')}</h2></div><div className="pp-material-dropdown"><label className="mb-transfer-material-label" htmlFor="mb-transfer-search">{t('navigation.materials')}</label><input id="mb-transfer-search" type="search" aria-label={t('materials.search')} placeholder={t('materials.searchPlaceholder')} value={query} disabled={busy||loading} onChange={e=>setQuery(e.target.value)}/><div className="pp-material-tree" role="group" aria-label={t('materials.library')}>{loading?t('common.loading'):rows.some(matches)||(!q&&folders.length)?tree(null):<p role="status">{t('homework.noMatchingMaterials')}</p>}</div></div>{destinationLoading&&<div className="ml-loading-skeleton" role="status" aria-label={t('common.loading')}><div className="ml-skeleton-row" aria-hidden="true"><i/><span/><b/></div></div>}{destination&&<div className="mb-transfer-section"><div className="mb-transfer-section-heading"><label htmlFor="mb-transfer-stage">{t('builder.destinationSection')}</label>{destination.body.stages.length>0&&<button type="button" className="mb-transfer-add-section" disabled={busy} aria-expanded={creatingSection} onClick={()=>{setAddingSection(v=>!v);setError('');}}>{creatingSection?t('common.cancel'):'+ '+t('builder.addSection')}</button>}</div>{creatingSection?<><select id="mb-transfer-stage" aria-label={t('builder.lessonStage')} value={sectionKind} disabled={busy} onChange={e=>{setSectionKind(e.target.value);setError('');}}><option value="">{t('builder.lessonStage')}</option>{choices.map(name=><option key={name} value={name}>{localized(sectionGuidance[name].name,locale)}</option>)}<option value="__custom__">＋ {t('builder.customSection')}</option></select>{sectionKind==='__custom__'&&<label className="mb-field">{t('builder.sectionName')}<input maxLength={160} value={sectionName} disabled={busy} placeholder={t('builder.enterSectionName')} onChange={e=>setSectionName(e.target.value)}/></label>}</>:<label className="mb-field mb-transfer-existing-stage"><select id="mb-transfer-stage" aria-label={t('builder.destinationSection')} disabled={busy} value={stage} onChange={e=>setStage(e.target.value)}>{destination.body.stages.map(s=><option key={s.id} value={s.id}>{s.name}</option>)}</select></label>}</div>}{error&&<p role="alert">{error}</p>}<div className="mb-dialog-actions"><button disabled={busy} onClick={onClose}>{t('common.cancel')}</button><button className="primary" disabled={busy||!ready} onClick={async()=>{if(!destination||!ready)return;const newSection=newTarget();setBusy(true);setError('');try{await onTransfer(destination,newSection?.id||stage,newSection);}catch(e){setError(String((e as Error).message));}finally{setBusy(false);}}}>{busy?t('live.savingSource'):move?t('common.move'):t('common.copy')}</button></div></dialog>;
}

function HomeworkAssignDialog({onClose,onAssign}:{onClose:()=>void;onAssign:(student:string,due:string,instructions:string)=>Promise<void>}){
 const ref=useRef<HTMLDialogElement>(null),[students,setStudents]=useState<{id:string;name:string}[]>([]),[student,setStudent]=useState(''),[instructions,setInstructions]=useState(''),[error,setError]=useState(''),[busy,setBusy]=useState(false),[done,setDone]=useState(false);
 const tr=(en:string,ru:string)=>document.documentElement.lang==='ru'?ru:en;
 useEffect(()=>{ref.current?.showModal();let active=true;void (async()=>{const {data,error}=await supabase.from('students').select('id,name').eq('archived',false).order('name');if(active){if(error)setError(error.message);else setStudents(data||[]);}})();return()=>{active=false;};},[]);
 return <dialog ref={ref} className="mb-dialog pp-homework-assign-dialog" onCancel={e=>{e.preventDefault();if(!busy)onClose();}}><div className="mb-dialog-heading"><h2>{tr('Assign homework','Назначить домашнюю работу')}</h2><button disabled={busy} onClick={onClose}>×</button></div>{done?<div className="pp-homework-assigned-result"><p role="status">{tr('Homework assigned','Домашняя работа назначена')}</p><div className="mb-dialog-actions"><button className="primary" onClick={onClose}>{t('calendar.close')}</button></div></div>:<form onSubmit={async e=>{e.preventDefault();if(busy||!student)return;setBusy(true);setError('');try{await onAssign(student,'',instructions);setDone(true);}catch(e){setError((e as Error).message);}finally{setBusy(false);}}}><label className="mb-field">{tr('Student','Ученик')}<select required value={student} onChange={e=>setStudent(e.target.value)}><option value="">{tr('Choose student','Выберите ученика')}</option>{students.map(s=><option key={s.id} value={s.id}>{s.name}</option>)}</select></label><label className="mb-field">{tr('Comment','Комментарий')}<textarea value={instructions} onChange={e=>setInstructions(e.target.value)}/></label>{error&&<p role="alert">{error}</p>}<div className="mb-dialog-actions"><button type="button" disabled={busy} onClick={onClose}>{t('common.cancel')}</button><button className="primary" disabled={busy||!student}>{tr('Assign','Назначить')}</button></div></form>}</dialog>;
}

function DeleteSectionDialog({plan,id,onClose,onDelete}:{plan:Plan;id:string;onClose:()=>void;onDelete:(target?:string,all?:boolean)=>void}){
 const ref=useRef<HTMLDialogElement>(null),[target,setTarget]=useState(''),[removeAll,setRemoveAll]=useState(false);
 const ru=document.documentElement.lang==='ru',tr=(en:string,rus:string)=>ru?rus:en;
 const section=plan.stages.find(s=>s.id===id),count=plan.blocks.filter(b=>b.stage===id).length;
 useEffect(()=>{ref.current?.showModal();},[]);
 return <dialog ref={ref} className="mb-dialog" onCancel={e=>{e.preventDefault();onClose();}}><div className="mb-dialog-heading"><h2>{tr('Delete section','Удалить секцию')}</h2></div><p><strong>{section?.name}</strong> · {count} {tr('exercises','упражнений')}</p><label className="mb-field">{tr('Move exercises to another section','Перенести упражнения в другую секцию')}<select value={target} onChange={e=>{setTarget(e.target.value);setRemoveAll(false);}}><option value="">{tr('Choose section','Выберите секцию')}</option>{plan.stages.filter(s=>s.id!==id).map(s=><option key={s.id} value={s.id}>{s.name}</option>)}</select></label><label><input type="checkbox" checked={removeAll} onChange={e=>{setRemoveAll(e.target.checked);if(e.target.checked)setTarget('');}}/> {tr('Delete all exercises in this section from the draft','Удалить все упражнения этой секции из черновика')}</label><div className="mb-dialog-actions"><button type="button" onClick={onClose}>{t('common.cancel')}</button><button type="button" className="primary" disabled={!target&&!removeAll} onClick={()=>onDelete(target||undefined,removeAll)}>{t('common.delete')}</button></div></dialog>;
}
