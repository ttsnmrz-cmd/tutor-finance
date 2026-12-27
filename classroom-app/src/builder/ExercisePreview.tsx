import {CoverSlide} from './LessonCover';
import {LessonHeader} from './LessonHeader';
import {LessonVideoPanel,LessonVideoPlaceholder} from '../live/video/LessonVideoPanel';
import {useDragFeedback} from './dragFeedback';
import {localizedExerciseType} from './exerciseTypeMessages';
import {guardedClassroomChannel} from '../live/guardedChannel';
import {appDialog,confirmAction} from '../ui/appDialog';
import type {ReactNode} from 'react';
import {createPortal} from 'react-dom';
import {ExerciseResetButton} from './ExerciseResetButton';
import {LoadingIndicator} from '../blocks/LoadingIndicator';
import {mountTeacherHints} from './teacherHints';
import {TeacherPrompts} from './TeacherPrompts';
import {TextImageScope} from './inlineImages';
import {VocabularyListPreview} from './VocabularyListExercise';
import {PlannedGameContext,PlannedGamePreview} from './PlannedGameExercise';
import {isGame,gameConfig,validConfig,validProgress,emptyProgress,studentMark,MAX_MISTAKES,acceptsGameSender,acceptsGameProgress,readBingoReadyIds,type GameTurn,type GameProgress} from './plannedGame';
import {MediaPreview} from './MediaExercise';
import {OrderingPreview} from './OrderingExercise';
import {ImageGapPreview,ImageLabelingPreview} from './ImageLabelingExercise';
import {GalleryPreview} from './GalleryExercise';
import {LettersPreview} from './LettersExercise';
import {LessonPuzzlePreview} from './LessonPuzzlePreview';
import {isLessonPuzzle} from './lessonPuzzle';
import {TypedGapPreview} from './TypedGapExercise';
import {SentencePreview} from './SentenceExercise';
import {ColumnsPreview} from './ColumnsExercise';
import {InlineChoicePreview} from './InlineChoiceExercise';
import {TrueFalsePreview} from './TrueFalseExercise';
import {MultipleChoicePreview} from './MultipleChoiceExercise';
import {isImageGap,isVocabularyList,isMultipleChoice,isInlineChoice,isColumns,isSentence,isTypedGap,isLetters,isGallery,isImageLabeling} from './choiceData';
import {MatchingPreview} from './MatchingExercise';
import {LiveAnswerContext,LiveAnswerBlock,useLiveAnswer,useAnswerIntent,useCheckedUnit} from './liveAnswers';
import {writeWithCheckFeedback} from './checkFeedback';
import {useCallback,useEffect,useLayoutEffect,useRef,useState} from 'react';
import type {Block,Plan} from '../planning/model';
import {LessonTextMarks} from './LessonTextMarks';
import {PreviewControls,PreviewNotes,PreviewSelectionActions,type PreviewMarker} from './PreviewWorkspaceTools';
import {flushLiveNotes} from './liveNoteSaving';
import {NotesWidthHandle} from './NotesWidthHandle';
import {ui,t,useLanguage,getLanguage} from '../i18n';
import {FormattedText,formatOf,ChoiceLabelText,teacherNoteDisplayText,teacherNotePreviewHtml} from './textFormatting';
import {exerciseLabel} from './commands';
import {orderedPreviewBlocks,groupPreviewBlocks} from './exerciseGrouping';
import {isReserveExercise,reservePreviewTiming} from '../planning/reservePreview';
import {ReserveIcon} from './ReserveIcon';
import {buildPacePlan,livePaceTiming,type CalendarLessonTiming} from '../planning/lessonPace';
import {calendarLessonDeviceCheckOpen} from '../planning/lessonTiming';
import {supabase} from '../supabase';
import {createSnapshotProgress,type ProgressState} from './snapshotProgress';
import {createSharedSnapshotProgress} from './sharedSnapshotProgress';
import type {AnswerIntent} from './sharedAnswerQueue';
import {createDurableProgressJournal,type ProgressJournal} from './durableProgressJournal';
import {puzzleTurn,sharedPuzzle} from './wordPuzzle';
import {FillersPanel,applyFillerBingoTurn,initialFillerState,type FillerState} from './FillersPanel';

// Presentation hints only. Typed answers and drag/drop retain their existing formats.
export function previewWordBank(block:Block):string[]{
 if(block.type!=='gaps')return [];
 const mode=exerciseLabel(block);
 if(mode.startsWith('Drag & Drop'))return [...new Set(block.items.flatMap(i=>i.options||[]))];
 if(mode!=='Drag into gaps')return [];
 const answers=block.items.map(i=>(i.expected??i.prompt??'').trim()).filter(Boolean);
 const words=[...answers].sort((a,b)=>a.localeCompare(b));
 return words.length>1&&words.every((word,i)=>word===answers[i])?words.reverse():words;
}
/** Temporary interaction in local preview only; no session or persisted answers. */
export function ExercisePresentation({block,assetScope='',teacherHints=true}:{block:Block;assetScope?:string;teacherHints?:boolean}){
 const submit=useAnswerIntent(block.id);
 const mode=exerciseLabel(block),words=previewWordBank(block);
 // Keep the existing bank order and token indices; attach formatting separately.
 const bankFormats=(()=>{
  if(mode.startsWith('Drag & Drop'))return words.map(word=>{
   for(const item of block.items){const index=item.options?.indexOf(word)??-1;if(index>=0){const html=formatOf(item,'option:'+index,word);if(html!==undefined)return html;}}
   return undefined;
  });
  const used=new Set<number>();
  return words.map(word=>{
   const index=block.items.findIndex((item,i)=>!used.has(i)&&(item.expected??item.prompt??'').trim()===word);
   if(index<0)return undefined;
   used.add(index);return formatOf(block.items[index],'bank',word);
  });
 })();
 const bankLabel=(index:number)=><ChoiceLabelText text={words[index]||''} html={bankFormats[index]}/>;
 const [placements,setPlacements]=useLiveAnswer<Record<number,number>>(block.id+':placements',{}),[selectedWord,setSelectedWord]=useLiveAnswer<number|null>(block.id+':selected',null),[checked,setChecked]=useLiveAnswer(block.id+':checked',false);
 const unitChecked=useCheckedUnit(block.id,'placements',checked);
 const nonce=useRef(crypto.randomUUID());
 const gaps=block.content.split(/_{2,}/g);
 const total=gaps.length>1?gaps.length-1:block.items.reduce((n,i)=>n+Math.max(1,(i.prompt.match(/_{2,}/g)||[]).length),0);
 const gapExpected=(index:number)=>block.items[index]?.expected??(mode==='Drag into gaps'?block.items[index]?.prompt:undefined)??'';
 const canCheck=block.type==='gaps'&&words.length>0&&total===block.items.length&&block.items.every((_,i)=>!!gapExpected(i).trim());
 const normalized=(value:string)=>value.normalize('NFKC').trim().replace(/\s+/g,' ').toLocaleLowerCase();
 const correct=(index:number)=>placements[index]!==undefined&&typeof words[placements[index]]==='string'&&normalized(words[placements[index]])===normalized(gapExpected(index));
 const score=block.items.reduce((n,_,i)=>n+(correct(i)?1:0),0);
 function place(token:number,index:number){if(!Number.isInteger(token)||token<0||token>=words.length)return;setChecked(false);submit({kind:'place',field:'placements',item:String(index),value:token,exclusive:'value'},()=>setPlacements(old=>{const next={...old};Object.keys(next).forEach(k=>{if(next[+k]===token)delete next[+k];});next[index]=token;return next;}));setSelectedWord(null);}
 const feedback=useDragFeedback();
 function touchHandlers(token:number){
  return feedback.touchHandlers(words[token]||'',(source,x,y)=>{
   const target=document.elementFromPoint(x,y)?.closest<HTMLElement>('[data-preview-gap]');
   if(target&&source.closest('.mb-student-content')?.contains(target))place(token,Number(target.dataset.previewGap));
  });
 }
 function drag(e:React.DragEvent,token:number){e.dataTransfer.setData('application/x-mec-preview-word',JSON.stringify({nonce:nonce.current,token}));e.dataTransfer.effectAllowed='move';feedback.native(e,words[token]||'');}
 function slot(index:number){const expected=block.items[index]?.expected?.trim();const hint=teacherHints&&expected?<span className="mb-teacher-answer-hint" role="tooltip"><strong>{expected}</strong></span>:null;if(!words.length)return <span className="mb-teacher-hint-anchor"><span className="mb-preview-gap" aria-label={ui('Answer space')}>{mode.startsWith('Dropdown')?'⌄':'\u00a0'}</span>{hint}</span>;const token=placements[index],result=unitChecked(index)?(token===undefined?'empty':correct(index)?'correct':'incorrect'):undefined;return <span className="mb-teacher-hint-anchor"><button type="button" className={'mb-preview-gap'+(token!==undefined?' filled':'')} data-preview-gap={index} data-result={result} aria-label={ui('Answer space')+' '+(index+1)+(result?': '+ui(result==='correct'?'Correct':result==='incorrect'?'Try again':'Not filled'):'')} aria-pressed={token!==undefined} title={ui(token!==undefined?'Click to return the word':'Drop a word here')} draggable={token!==undefined} {...(token!==undefined?touchHandlers(token):{})} onDragStart={e=>{if(token!==undefined)drag(e,token);}} onDragEnd={feedback.clear} onDragOver={e=>{e.preventDefault();e.dataTransfer.dropEffect='move';}} onDrop={e=>{e.preventDefault();try{const data=JSON.parse(e.dataTransfer.getData('application/x-mec-preview-word'));if(data.nonce===nonce.current)place(data.token,index);}catch{}}} onClick={e=>{if(feedback.consumeClick(e.currentTarget))return;if(selectedWord!==null)place(selectedWord,index);else if(token!==undefined){setChecked(false);submit({kind:'remove',field:'placements',item:String(index),exclusive:'value'},()=>setPlacements(old=>{const next={...old};delete next[index];return next;}));}}}>{token!==undefined?bankLabel(token):'\u00a0'}{unitChecked(index)&&token!==undefined&&<span className="mb-answer-mark" aria-hidden="true">{correct(index)?' ✓':' ×'}</span>}</button>{hint}</span>;}
 let fallbackIndex=0;
 const sentence=(item:Block['items'][number])=>{
  const start=fallbackIndex;fallbackIndex+=(item.prompt.match(/_{2,}/g)||[]).length;
  return <FormattedText text={item.prompt} html={formatOf(item,'prompt',item.prompt)} gaps renderGap={index=>slot(start+index)}/>;
 };
 if(isGame(block))return <PlannedGamePreview key={block.id} block={block}/>;
 if(block.type==='video')return <MediaPreview key={block.id} block={block} scope={assetScope}/>;
 if(isVocabularyList(block))return <>{(block.content.trim()||formatOf(block,'content',block.content))&&<div className="mb-student-text"><FormattedText text={block.content} html={formatOf(block,'content',block.content)}/></div>}<VocabularyListPreview key={block.id} block={block} showTitle={false}/></>;
 if(isImageGap(block))return <>{(block.content.trim()||formatOf(block,'content',block.content))&&<div className="mb-student-text"><FormattedText text={block.content} html={formatOf(block,'content',block.content)}/></div>}<ImageGapPreview key={block.id} block={block} scope={assetScope} teacherHints={teacherHints}/></>;
 if(isImageLabeling(block))return <>{(block.content.trim()||formatOf(block,'content',block.content))&&<div className="mb-student-text"><FormattedText text={block.content} html={formatOf(block,'content',block.content)}/></div>}<ImageLabelingPreview key={block.id} block={block} scope={assetScope} teacherHints={teacherHints}/></>;
 if(isGallery(block))return <GalleryPreview key={block.id} block={block} scope={assetScope}/>;
 if(isLessonPuzzle(block))return <LessonPuzzlePreview key={block.id} block={block}/>;
 if(isTypedGap(block))return <TypedGapPreview key={block.id} block={block} teacherHints={teacherHints}/>;
 if(isLetters(block))return <LettersPreview key={block.id} block={block} teacherHints={teacherHints}/>;
 if(isSentence(block))return <SentencePreview key={block.id} block={block} teacherHints={teacherHints}/>;
 if(isColumns(block))return <ColumnsPreview key={block.id} block={block} teacherHints={teacherHints}/>;
 if(isInlineChoice(block))return <InlineChoicePreview key={block.id} block={block} teacherHints={teacherHints}/>;
 if(block.type==='true_false')return <TrueFalsePreview key={block.id} block={block} teacherHints={teacherHints}/>;
 if(isMultipleChoice(block))return <MultipleChoicePreview key={block.id} block={block} teacherHints={teacherHints}/>;
 if(block.type==='matching')return <MatchingPreview key={block.matchingPictures?block.id+':pictures:'+block.items.map(i=>i.expected).join(','):block.id} block={block} teacherHints={teacherHints}/>;
 if(block.type==='ranking')return <OrderingPreview key={block.id} block={block} teacherHints={teacherHints}/>;
 return <div className="mb-student-content">
  {words.length>0&&<div className="mb-word-bank mb-drag-bank" role="group" aria-label={ui('Word bank')}>{words.map((w,i)=>Object.values(placements).includes(i)?null:<button type="button" key={i} data-word-token={i} draggable aria-pressed={selectedWord===i} onDragStart={e=>drag(e,i)} onDragEnd={feedback.clear} {...touchHandlers(i)} onClick={e=>{if(!feedback.consumeClick(e.currentTarget))setSelectedWord(selectedWord===i?null:i);}}>{bankLabel(i)}</button>)}{words.every((_,i)=>Object.values(placements).includes(i))&&<span className="mb-drag-bank-empty">{t('sentence.allPlaced')}</span>}</div>}
  {block.type==='gaps'?<div className="mb-student-text"><FormattedText text={block.content} html={formatOf(block,'content',block.content)} gaps dropdown={mode.startsWith('Dropdown')} renderGap={slot}/></div>:<div className="mb-student-text"><FormattedText text={block.content} html={formatOf(block,'content',block.content)}/></div>}
  {block.type==='gaps'&&gaps.length===1&&block.items.map((it,i)=><p key={i}>{sentence(it)}{!/_{2,}/.test(it.prompt)&&slot(fallbackIndex++)}</p>)}
  {block.type!=='gaps'&&block.items.length>0&&<div className="mb-student-items">{block.items.map((it,i)=><div key={i}><span className="mb-item-number">{i+1}</span><p><FormattedText text={it.prompt} html={formatOf(it,'prompt',it.prompt)}/></p>{['matching','true_false'].includes(block.type)&&<span className="mb-preview-choice">{ui('Choose…')} <span aria-hidden="true">⌄</span></span>}{block.type==='writing'&&<div className="mb-writing-space"/>}</div>)}</div>}
  {canCheck&&<div className="mb-check-actions"><ExerciseResetButton/><button type="button" onClick={()=>setChecked(true)}>{ui('Check')}</button><span role="status">{checked?score+' / '+total+' '+ui('correct'):''}</span></div>}
 </div>;
}
function ReviewExercise({readOnly,children}:{readOnly:boolean;children:React.ReactNode}){
 const root=useRef<HTMLDivElement>(null);
 useLayoutEffect(()=>{
  const el=root.current;
  if(!el||!readOnly)return;
  const blocked:HTMLElement[]=[];
  function lock(parent:HTMLElement){
   for(const child of parent.children){
    if(!(child instanceof HTMLElement)||child.hasAttribute('data-review-spoiler'))continue;
    if(child.querySelector('[data-review-spoiler]'))lock(child);
    else if(!child.inert){child.inert=true;blocked.push(child);}
   }
  }
  lock(el);
  return()=>blocked.forEach(child=>{child.inert=false;});
 },[readOnly,children]);
 return <div className="mb-exercise-presentation" ref={root} onClickCapture={event=>{
  if(readOnly&&!(event.target instanceof Element&&event.target.closest('[data-review-spoiler]'))){event.preventDefault();event.stopPropagation();}
 }}>{children}</div>;
}
const textFlushGuards=new WeakMap<Element,()=>Promise<void>>();
export async function allowSnapshotExit(root:ParentNode|null=document){
 if(root){const nodes=[...(root instanceof Element&&root.matches('[data-shared-text-flush]')?[root]:[]),...Array.from(root.querySelectorAll('[data-shared-text-flush]'))];for(const node of nodes)await textFlushGuards.get(node)?.();}
 if(!await flushLiveNotes(root))return false;
 const pending=root instanceof Element&&root.hasAttribute('data-snapshot-unsaved')||root?.querySelector('[data-snapshot-unsaved]');
 return !pending||await confirmAction(document.documentElement.lang==='ru'?'Прогресс ещё не сохранён. Выйти и потерять несохранённые изменения?':'Progress has not been saved. Leave and discard unsaved changes?');
}
export function NavigationArrow({direction,disabled,onClick}:{direction:'previous'|'next';disabled:boolean;onClick:()=>void}){
 const label=ui(direction==='previous'?'Previous':'Next');
 return <button type="button" className={'mb-student-'+direction+' mb-navigation-arrow'} aria-label={label} title={label} disabled={disabled} onClick={onClick}><svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d={direction==='previous'?'m15 18-6-6 6-6':'m9 18 6-6-6-6'}/></svg></button>;
}
function FinishLessonLoader(){
 const ref=useRef<HTMLDialogElement>(null);
 useLayoutEffect(()=>{const dialog=ref.current;if(dialog&&!dialog.open)dialog.showModal();return()=>{if(dialog?.open)dialog.close();};},[]);
 const label={ru:'Сохраняем урок…',en:'Saving lesson…',pl:'Zapisywanie lekcji…'}[getLanguage()];
 return createPortal(<dialog ref={ref} className="pp-app-dialog mb-dialog pp-finish-lesson-loader" aria-label={label} aria-busy="true" onCancel={e=>e.preventDefault()}><LoadingIndicator label="Loading"/><p role="status">{label}</p></dialog>,document.body);
}
export function ExercisePreview(props:Parameters<typeof ExercisePreviewSession>[0]){useLanguage();return <ExercisePreviewSession key={props.liveSessionId?`live:${props.liveSessionId}:${!!props.studentMode}:${props.scopeKey}`:props.scopeKey} {...props}/>;}
function ExercisePreviewSession({builderPreview,plan,selected,onBack,onEditSource,onNavigate,onFinished,scopeKey,assetScope='',studentMode=false,liveSessionId,studentName,homework,lessonActions,startLesson,previewBreadcrumb,titleInBreadcrumb=false,builderButtonTarget,snapshotReadOnly:historical=false,calendarLesson,videoLesson,paceTimingSource,onRevealReserve}:{builderPreview?:boolean;onRevealReserve?:(id:string)=>Promise<void>;paceTimingSource?:Plan;calendarLesson?:CalendarLessonTiming;videoLesson?:CalendarLessonTiming;previewBreadcrumb?:ReactNode;titleInBreadcrumb?:boolean;builderButtonTarget?:HTMLElement|null;lessonActions?:ReactNode;startLesson?:ReactNode;snapshotReadOnly?:boolean;onFinished?:(confirmedByTeacher?:boolean)=>void|Promise<void>;homework?:{answers:Record<string,unknown>;onChange:(answers:Record<string,unknown>,immediate?:boolean)=>void;readOnly:boolean};liveSessionId?:string;studentName?:string;assetScope?:string;plan:Plan;selected:string;onBack:(exerciseId?:string)=>void;onEditSource?:((exerciseId?:string)=>void)|null;onNavigate?:(exerciseId:string)=>void;scopeKey:string;studentMode?:boolean}){
 const marker=useRef<PreviewMarker|null>(null);
 const compactStudentLive=studentMode&&!homework;
 const innerLessonScroll=!homework&&!scopeKey.startsWith('homework:review:');
 const compactTeacherHeader=!studentMode&&innerLessonScroll;
 const homeworkPreview=!studentMode&&!liveSessionId&&plan.stages.some(s=>s.homework&&plan.blocks.some(b=>b.id===selected&&b.stage===s.id));
 // Only the unscheduled teacher Builder preview may simulate revealing a reserve.
 const teacherReservePreview=!studentMode&&!liveSessionId&&!homework&&!historical&&!homeworkPreview&&scopeKey.includes(':preview-workspace:');
 const teacherLiveReserve=!studentMode&&!!liveSessionId&&!homework&&!historical&&scopeKey.startsWith('live-snapshot:')&&!!onRevealReserve;
 const [includedReserves,setIncludedReserves]=useState<ReadonlySet<string>>(()=>new Set());
 const ordered=orderedPreviewBlocks(plan,homeworkPreview,teacherReservePreview||teacherLiveReserve);
 const steps=groupPreviewBlocks(plan,ordered,teacherReservePreview||teacherLiveReserve);
 const pendingReserve=(b:Block)=>(teacherReservePreview||teacherLiveReserve)&&isReserveExercise(plan,b)&&!includedReserves.has(b.id);
 const [revealing,setRevealing]=useState(false),[revealError,setRevealError]=useState<string|null>(null);
 const revealLock=useRef(false),planRef=useRef(plan);planRef.current=plan;
 // A reveal command can arrive before the existing material read returns.
 const revealBring=useRef<{id:string;expires:number;attempts:number;lastSent:number}|null>(null);
 const pendingRevealPosition=useRef<{id:string;expires:number}|null>(null);
 const pendingLiveId=(id:string)=>!!liveSessionId&&!studentMode&&planRef.current.blocks.some(b=>b.id===id&&isReserveExercise(planRef.current,b));
 async function revealReserve(id:string){if(!teacherLiveReserve){setIncludedReserves(old=>new Set([...old,id]));return;}if(revealLock.current||snapshotReadOnly||finishBusy||!onRevealReserve)return;revealLock.current=true;setRevealing(true);setRevealError(null);try{await onRevealReserve(id);revealBring.current={id,expires:Date.now()+15000,attempts:0,lastSent:0};setFollowEnabled(true);}catch{setRevealError(id);}finally{revealLock.current=false;setRevealing(false);}}
 const previewPacePlan=teacherReservePreview?reservePreviewTiming(plan,includedReserves):plan;
 const textSizeKey='pp-preview-text-size:'+(studentMode?'student':'teacher');
 const [textSize,setTextSize]=useState<100|120|140>(()=>{try{const v=Number(localStorage.getItem(textSizeKey));if(v===120||v===140)return v;}catch{}return 100;});
 const changeTextSize=(value:100|120|140)=>{setTextSize(value);try{localStorage.setItem(textSizeKey,String(value));}catch{}};
 const [lessonBuilderTarget,setLessonBuilderTarget]=useState<HTMLDivElement|null>(null);
 const [paceTarget,setPaceTarget]=useState<HTMLDivElement|null>(null);
 const [notesOpen,setNotesOpen]=useState(false);
 const [mobileToolsOpen,setMobileToolsOpen]=useState(false);
 const hintsKey='pp-preview-teacher-hints:'+assetScope;
 const [savedTeacherHints,setSavedTeacherHints]=useState(()=>{if(studentMode)return false;try{const saved=localStorage.getItem(hintsKey);if(saved==='false'||saved==='true')return saved==='true';}catch{}return true;});
 const teacherHints=!studentMode&&savedTeacherHints;
 function setTeacherHints(value:boolean){if(studentMode)return;setSavedTeacherHints(value);try{localStorage.setItem(hintsKey,String(value));}catch{}}
 const [studentNavOpen,setStudentNavOpen]=useState(false),[followEnabled,setFollowEnabled]=useState(false),[studentExercise,setStudentExercise]=useState<string|null>(null),[fillerOpen,setFillerOpen]=useState(false),[fillerState,setFillerState]=useState<FillerState>(initialFillerState);
 const latestStudentPosition=useRef(0);
 const lastPresence=useRef<number|null>(null);
 const [studentPresent,setStudentPresent]=useState(false);
 const currentExercise=useRef<string|null>(null);
 const scopeParts=scopeKey.split(':');
 const snapshotId=studentMode?(scopeParts[0]==='student'&&scopeParts[2]&&scopeParts[2]!=='legacy'?scopeParts[2]:null):(scopeParts[0]==='live-snapshot'?scopeParts[1]:null);
 const studentId=studentMode?scopeParts[3]:scopeParts[2];
 const snapshotMode=!!(liveSessionId&&snapshotId&&!homework);
 const progressKey=liveSessionId&&!homework?`pp-live-progress:${liveSessionId}:${studentMode?'student':'teacher'}${snapshotMode?':'+scopeKey:''}`:null;
 const stepsRef=useRef(steps);stepsRef.current=steps;
 const [activeStepId,setActiveStepId]=useState(()=>{if(progressKey||studentMode){try{const saved=progressKey?sessionStorage.getItem(progressKey+':exercise'):sessionStorage.getItem(scopeKey+':exercise');const found=steps.find(group=>group.some(b=>b.id===saved));if(found)return found[0].id;}catch{}}return steps.find(group=>group.some(b=>b.id===selected))?.[0]?.id??steps[0]?.[0]?.id??'';});
 const index=Math.max(0,steps.findIndex(group=>group.some(b=>b.id===activeStepId)));
 function setIndex(next:number){const id=stepsRef.current[next]?.[0]?.id;if(id)setActiveStepId(id);}
 useEffect(()=>{if(!onNavigate)return;const next=steps.findIndex(group=>group.some(b=>b.id===selected));if(next>=0)setIndex(next);},[selected]);
 function goIndex(next:number){if(studentFinishRequest.current||revealLock.current)return;const id=steps[next]?.[0]?.id;if(id&&next!==index){// Moving past a pending reserve suspends the send, never the Follow setting.
  revealBring.current=null;pendingRevealPosition.current=null;void sharedTransport.current?.flushText();onNavigate?.(id);setIndex(next);}}
 // Slide zero is local presentation state, never a step, answer key or navigation event.
 const [showCover,setShowCover]=useState(()=>!!builderPreview&&!homeworkPreview&&index===0);
 const canShowCover=innerLessonScroll&&!homeworkPreview;
 const coverActivity=useRef({activeStepId,fillerOpen});
 useEffect(()=>{const previous=coverActivity.current;if(previous.activeStepId!==activeStepId||previous.fillerOpen!==fillerOpen)setShowCover(false);coverActivity.current={activeStepId,fillerOpen};},[activeStepId,fillerOpen]);
 const safeIndex=Math.min(index,Math.max(0,steps.length-1)),block=steps[safeIndex]?.[0],stage=block?plan.stages.find(s=>s.id===block.stage):undefined;
 currentExercise.current=block?.id??null;
 const livePending=!!block&&teacherLiveReserve&&pendingReserve(block);
 useLayoutEffect(()=>{
  const pending=pendingRevealPosition.current;if(!studentMode||!pending)return;
  if(historical||pending.expires<Date.now()||studentFinishRequest.current){pendingRevealPosition.current=null;return;}
  if(!plan.blocks.some(b=>b.id===pending.id&&b.reserveRevealedForLesson===true&&!b.hiddenFromStudent))return;
  const next=stepsRef.current.findIndex(group=>group.some(b=>b.id===pending.id));
  if(next>=0){pendingRevealPosition.current=null;setFillerOpen(false);setIndex(next);}
 },[plan,studentMode,historical]);
 const timerDuration=liveSessionId?Math.max(0,plan.duration-plan.blocks.filter(b=>b.reserveRevealedForLesson).reduce((sum,b)=>sum+(Number(b.minutes)||0),0)):plan.duration;
 // A teacher navigation command takes time to reach the learner and return
 // a position acknowledgement. Do not show a warning during that normal trip.
 const [followSettling,setFollowSettling]=useState(false);
 useLayoutEffect(()=>{
  if(studentMode||!liveSessionId||!followEnabled||!block?.id||livePending){setFollowSettling(false);return;}
  setFollowSettling(true);
  const timer=window.setTimeout(()=>setFollowSettling(false),3000);
  return()=>window.clearTimeout(timer);
 },[studentMode,liveSessionId,followEnabled,block?.id,livePending]);
 useLayoutEffect(()=>{
  if(studentExercise===block?.id)setFollowSettling(false);
 },[studentExercise,block?.id,followEnabled]);
 const [teacherPassed,setTeacherPassed]=useState<string[]>(()=>{if(progressKey&&!studentMode)try{const v=JSON.parse(sessionStorage.getItem(progressKey+':teacher-passed')||'[]');if(Array.isArray(v))return v.filter(x=>typeof x==='string');}catch{}return [];});
 useEffect(()=>{if(progressKey&&!studentMode)try{sessionStorage.setItem(progressKey+':teacher-passed',JSON.stringify(teacherPassed));}catch{}},[progressKey,studentMode,teacherPassed]);
 const [passedSteps,setPassedSteps]=useState<string[]>(()=>{if(progressKey)try{const v=JSON.parse(sessionStorage.getItem(progressKey+':passed')||'[]');if(Array.isArray(v))return v.filter(x=>typeof x==='string');}catch{}return [];});
 useEffect(()=>{if(progressKey)try{sessionStorage.setItem(progressKey+':passed',JSON.stringify(passedSteps));}catch{}},[progressKey,passedSteps]);
 // Author-only preview answers stay local to this tab, never in live or assigned homework.
 const previewOrderingKey=!liveSessionId&&!homework&&!studentMode&&!historical&&scopeKey.includes(':preview-workspace:')?'pp-preview-ordering:v1:'+scopeKey:null;
 const puzzleBlocks=plan.blocks.filter(isLessonPuzzle);
 const orderingBlocks=plan.blocks.filter(b=>b.type==='ranking'&&!isSentence(b)&&!isLetters(b));
 const orderingSignature=(b:Block)=>JSON.stringify([b.freeOrdering===true,b.items]);
 const validOrder=(value:unknown,count:number):value is number[]=>Array.isArray(value)&&value.length===count&&new Set(value).size===count&&value.every(n=>Number.isInteger(n)&&n>=0&&n<count);
 const [remoteAnswers,setRemoteAnswers]=useState<Record<string,unknown>>(()=>{if(homework)return homework.answers||{};if(previewOrderingKey)try{const saved=JSON.parse(sessionStorage.getItem(previewOrderingKey)||'{}');const restored:Record<string,unknown>={};
  for(const b of puzzleBlocks){
   const entry=saved?.[b.id];
   if(entry?.signature===JSON.stringify(b.items)&&entry.answers)restored[b.id+':answers']=entry.answers;
  }
  for(const b of orderingBlocks){const entry=saved?.[b.id];if(entry?.signature===orderingSignature(b)&&validOrder(entry.order,b.items.length)){restored[b.id+':order']=entry.order;restored[b.id+':checked']=entry.checked===true;}}return restored;}catch{};if(progressKey)try{const saved=JSON.parse(sessionStorage.getItem(progressKey+':answers')||'{}');if(saved&&typeof saved==='object'&&!Array.isArray(saved))return saved;}catch{}return {};});
 useEffect(()=>{if(progressKey)try{sessionStorage.setItem(progressKey+':answers',JSON.stringify(remoteAnswers));}catch{}},[progressKey,remoteAnswers]);
 useEffect(()=>{if(!previewOrderingKey)return;try{const saved:Record<string,unknown>={};
  for(const b of puzzleBlocks)saved[b.id]={signature:JSON.stringify(b.items),answers:remoteAnswers[b.id+':answers']};
  for(const b of orderingBlocks){const order=remoteAnswers[b.id+':order'];if(validOrder(order,b.items.length))saved[b.id]={signature:orderingSignature(b),order,checked:remoteAnswers[b.id+':checked']===true};}sessionStorage.setItem(previewOrderingKey,JSON.stringify(saved));}catch{}},[previewOrderingKey,remoteAnswers,plan.blocks]);
 const token=studentMode?new URLSearchParams(location.search).get('token'):null;
 const serverEnabled=!!(liveSessionId&&snapshotId&&studentId&&studentId!=='unknown'&&(!studentMode||token)&&!homework);
 const videoLessonId=Number(videoLesson?.calendarLessonId);
 const videoEligible=!studentMode&&import.meta.env.VITE_PP149_VIDEO_ENABLED==='true'&&Number.isSafeInteger(videoLessonId)&&videoLessonId>0&&videoLesson?.sessionStatus==='active'&&serverEnabled&&!homework&&!historical;
 const deviceCheckAvailable=videoEligible&&calendarLessonDeviceCheckOpen(videoLesson?.date,videoLesson?.time,videoLesson?.timezone);
 const videoEnabled=deviceCheckAvailable;
 const admitVideo=async()=>{
  if(!videoEnabled||snapshotReadOnly)throw Error('Video call unavailable');
  const {data,error}=await supabase!.functions.invoke('classroom-video',{body:{action:'join',lessonId:videoLessonId}});
  if(error||typeof data?.url!=='string'||typeof data?.token!=='string')throw Error('Video call unavailable');
  return {url:data.url,token:data.token};
 };
 const [progressStatus,setProgressStatus]=useState('loading');
 const [finished,setFinished]=useState(false);
 const snapshotReadOnly=historical||finished;
 useEffect(()=>{
  if(studentMode||!liveSessionId||snapshotReadOnly)return;
  const timer=window.setInterval(()=>{if(lastPresence.current!==null&&Date.now()-lastPresence.current>=12000){lastPresence.current=null;setStudentPresent(false);}},1000);
  return()=>window.clearInterval(timer);
 },[studentMode,liveSessionId,snapshotReadOnly]);
 const [finishMessage,setFinishMessage]=useState('');
 const [finishBusy,setFinishBusy]=useState(false);
 const finishLock=useRef(false);
 const finishChannel=useRef<ReturnType<typeof guardedClassroomChannel>|null>(null);
 const finishConnected=useRef(false);
 const finishReplies=useRef<{id:string;ready:Map<string,number>}|null>(null);
 const studentFinishRequest=useRef<string|null>(null);
 const [finishPaused,setFinishPaused]=useState(false);
 const [hydrated,setHydrated]=useState(false);
 const [localDraftAvailable,setLocalDraftAvailable]=useState(false);
 const [retryLoad,setRetryLoad]=useState(0);
 const transport=useRef<ReturnType<typeof createSnapshotProgress>|ReturnType<typeof createSharedSnapshotProgress>|null>(null);
 const sharedTransport=useRef<ReturnType<typeof createSharedSnapshotProgress>|null>(null);
 const [sharedMode,setSharedMode]=useState(false),[checkedBlocks,setCheckedBlocks]=useState<ReadonlySet<string>>(new Set()),[checkUnavailable,setCheckUnavailable]=useState(false);
 const [syncRetryBusy,setSyncRetryBusy]=useState(false);
 const syncRetryLock=useRef<ReturnType<typeof createSharedSnapshotProgress>|null>(null);
 async function retrySharedSync(){
  const client=sharedTransport.current;
  if(!client||syncRetryLock.current||snapshotReadOnly||finishLock.current||studentFinishRequest.current)return;
  syncRetryLock.current=client;setSyncRetryBusy(true);
  try{await client.retry();}
  catch{if(sharedTransport.current===client)setProgressStatus('error');}
  finally{if(syncRetryLock.current===client){syncRetryLock.current=null;setSyncRetryBusy(false);}}
 }
 const lastState=useRef('');
 const finishingDrafts=useRef<unknown[]>([]);
 const ru=document.documentElement.lang==='ru';
 async function finishLesson(){
  if(studentMode||finishLock.current||!serverEnabled||snapshotReadOnly)return;
  const progress=transport.current;
  if(!progress)return;
  finishLock.current=true;
  let requestId:string|null=null,completed=false;
  try{
   const copy={
    ru:{title:'Завершить урок?',message:'Заметки и синхронизированные ответы будут сохранены. Занятие станет доступно только для просмотра. Если ученик уже отключился или потерял связь, в историю попадут только ответы, полученные сервером; остальные могут остаться в его браузере.',cancel:'Отмена',finish:'Завершить урок'},
    en:{title:'Finish lesson?',message:'Notes and synced answers will be saved. The lesson will become read-only. If a student has left or lost connection, only answers received by the server will be included in the lesson history; other answers may remain in their browser.',cancel:'Cancel',finish:'Finish lesson'},
    pl:{title:'Zakończyć lekcję?',message:'Notatki i zsynchronizowane odpowiedzi zostaną zapisane. Lekcja będzie dostępna tylko do odczytu. Jeśli uczeń wyszedł lub utracił połączenie, historia obejmie tylko odpowiedzi odebrane przez serwer; pozostałe mogą zostać w jego przeglądarce.',cancel:'Anuluj',finish:'Zakończ lekcję'}
   }[getLanguage()];
   if(await appDialog(copy.title,copy.message,[{value:'cancel',label:copy.cancel},{value:'ok',label:copy.finish,primary:true}])!=='ok')return;
   if(transport.current!==progress)return;
   setFinishBusy(true);
   setFinishMessage('');
   if(marker.current&&!await marker.current.flush()){setFinishMessage(t('live.marksSaveError'));return;}
   if(!await flushLiveNotes(viewportRef.current)){setFinishMessage(ru?'Не удалось сохранить заметки. Повторите сохранение перед завершением урока.':'Could not save notes. Retry saving before finishing the lesson.');return;}
   if(progress.hasPending())await progress.retry();
   const revision=progress.confirmedRevision();
   if(revision===null||progress.exportPending().length){
    setFinishMessage(sharedMode?(ru?'Не удалось подтвердить синхронизацию ответов. Проверьте соединение и повторите.':'Could not confirm answer sync. Check the connection and retry.'):(ru?'Сначала сохраните ответы или скачайте черновики.':'Save your answers or download your drafts first.'));
    return;
   }
   const {data:review,error:reviewError}=await supabase.rpc('get_snapshot_finish_state',{p_session_id:liveSessionId});
   if(reviewError)throw reviewError;
   if(review?.snapshot_id!==snapshotId)throw {code:'PT409'};
   if(review.status!=='completed'){
    const initial=review.revisions??{};
    const ids=Object.keys(initial);
    if(!ids.length)throw {code:'PT412'};
    requestId=crypto.randomUUID();
    const replies={id:requestId,ready:new Map<string,number>()};
    finishReplies.current=replies;
    const deadline=Date.now()+10000;
    let lastSent=0;
    while(Date.now()<deadline&&!ids.every(id=>replies.ready.has(id))){
     const channel=finishChannel.current;
     if(channel&&finishConnected.current&&Date.now()-lastSent>=1000){lastSent=Date.now();void channel.send({type:'broadcast',event:'finish-sync',payload:{type:'prepare',id:requestId}});}
     await new Promise(resolve=>setTimeout(resolve,150));
    }
    const unconfirmed=ids.filter(id=>!replies.ready.has(id));
    // The initial confirmation explicitly covers the offline fallback.
    // Keep revision checks and the server's acknowledgement contract intact.
    if(transport.current!==progress||finishReplies.current!==replies)throw {code:'PT409'};
    const {data:latest,error:latestError}=await supabase.rpc('get_snapshot_finish_state',{p_session_id:liveSessionId});
    if(latestError)throw latestError;
    if(transport.current!==progress||finishReplies.current!==replies||latest?.snapshot_id!==snapshotId||Object.keys(latest?.revisions??{}).length!==ids.length||
      !ids.every(id=>latest.revisions[id]===(replies.ready.get(id)??initial[id]))||progress.hasPending()||progress.exportPending().length)throw {code:'PT409'};
    const fallback=unconfirmed.filter(id=>!replies.ready.has(id));
    const args={p_session_id:liveSessionId,p_snapshot_id:snapshotId,p_revisions:latest.revisions};
    const {error}=fallback.length
     ?await supabase.rpc('finish_calendar_live_session_with_saved_progress',{...args,p_unconfirmed_students:fallback})
     :await supabase.rpc('finish_calendar_live_session',args);
    if(error)throw error;
   }
   completed=true;
   if(videoEnabled&&!studentMode)void supabase!.functions.invoke('classroom-video',{body:{action:'finish',lessonId:videoLessonId}}).catch(()=>{});
   // Release the student before entering the post-finish UI or disposing the channel.
   if(requestId){void finishChannel.current?.send({type:'broadcast',event:'finish-sync',payload:{type:'completed',id:requestId}});requestId=null;}
   setFinished(true);
   // Notify the host after the confirmed write, never during the prepare phase.
   try{await onFinished?.(true);}catch(error){console.warn('Post-finish feedback:',error);}
  }catch(error){
   const code=(error as {code?:string}).code;
   setFinishMessage(code==='PT412'
    ?(ru?'Не удалось автоматически сохранить прогресс всех учеников. Проверьте, что они подключены, и повторите.':'Could not verify every student’s saved progress. Check that they are connected and retry.')
    :code==='PT409'
    ?(ru?'Прогресс или материал изменился. Проверьте данные и повторите.':'Progress or material changed. Review it and retry.')
    :(ru?'Не удалось подтвердить состояние урока. Проверьте соединение и повторите.':'Could not confirm the lesson status. Check the connection and retry.'));
  }finally{if(requestId)void finishChannel.current?.send({type:'broadcast',event:'finish-sync',payload:{type:completed?'completed':'cancel',id:requestId}});finishReplies.current=null;finishLock.current=false;setFinishBusy(false);}
 }
 useEffect(()=>{
  if(!serverEnabled||!liveSessionId||!snapshotId)return;
  let alive=true;setHydrated(false);setLocalDraftAvailable(false);setProgressStatus('loading');setSharedMode(false);setCheckedBlocks(new Set());setCheckUnavailable(false);syncRetryLock.current=null;setSyncRetryBusy(false);
  let storage:ProgressJournal|undefined;
  try{storage=createDurableProgressJournal(localStorage);}catch{}
  const scope={sessionId:liveSessionId,snapshotId,studentId,accessToken:token??undefined};
  const onStatus=(status:'saving'|'saved'|'error'|'conflict')=>{if(alive)setProgressStatus(status);};
  const onRebase=(state:ProgressState)=>{
   if(!alive)return;
   const latest=stepsRef.current;const found=latest.findIndex(group=>group.some(b=>b.id===state.position));
   const position=studentMode?(found>=0?latest[found]?.[0]?.id??null:currentProgress.current.position):null;
   lastState.current=JSON.stringify({answers:state.answers,position,passed:state.passed});
   currentProgress.current={answers:state.answers,position,passed:state.passed};
   setRemoteAnswers(state.answers);setPassedSteps(state.passed);
   if(studentMode&&found>=0)setIndex(found);
    if(!studentMode&&Date.now()-latestStudentPosition.current>5000)setStudentExercise(state.position??null);
  };
  const onCompleted=()=>{
   if(!alive||snapshotReadOnly)return;
   finishingDrafts.current=client.exportPending();
   setFinished(true);
   if(!finishLock.current)void onFinished?.(false);
  };
  const legacy=createSnapshotProgress(supabase,scope,onStatus,storage,onRebase,onCompleted);
  let client:ReturnType<typeof createSnapshotProgress>|ReturnType<typeof createSharedSnapshotProgress>=legacy;
  transport.current=client;
  void legacy.load().then(async saved=>{if(!alive)return;
   if(!snapshotReadOnly&&!legacy.isCompleted()&&legacy.protocol()){
    if(legacy.protocol()!=='shared-answers-v1')throw Error('Unsupported shared answer protocol');
    const next=createSharedSnapshotProgress(supabase,scope,onStatus,localStorage,onRebase,onCompleted,blocks=>{if(alive)setCheckedBlocks(blocks);},()=>{if(alive)setCheckUnavailable(true);});
    client=next;sharedTransport.current=next;transport.current=next;setSharedMode(true);
    saved=await next.load();if(!alive)return;
   }else setProgressStatus('saved');
   const state=snapshotReadOnly||client.isCompleted()?saved:client.resume()??saved;const storedDrafts=client.exportPending().map(draft=>JSON.stringify(draft));finishingDrafts.current=finishingDrafts.current.filter(draft=>!storedDrafts.includes(JSON.stringify(draft)));setLocalDraftAvailable(finishingDrafts.current.length>0||storedDrafts.length>0);const latest=stepsRef.current;const found=latest.findIndex(group=>group.some(b=>b.id===state.position));const next=studentMode?(found>=0?found:0):Math.max(0,latest.findIndex(group=>group.some(b=>b.id===currentExercise.current)));if(!studentMode)setStudentExercise(state.position??null);setRemoteAnswers(state.answers);setPassedSteps(state.passed);setIndex(next);lastState.current=JSON.stringify({answers:state.answers,position:studentMode?(latest[next]?.[0]?.id??null):null,passed:state.passed});setHydrated(true);}).catch(()=>{if(alive)setProgressStatus('load-error');});
  const disconnect=()=>sharedTransport.current?.disconnect();
  const visibility=()=>{if(document.hidden)disconnect();};
  window.addEventListener('offline',disconnect);document.addEventListener('visibilitychange',visibility);
  return()=>{alive=false;sharedTransport.current?.close();sharedTransport.current=null;transport.current=null;window.removeEventListener('offline',disconnect);document.removeEventListener('visibilitychange',visibility);};
 },[serverEnabled,liveSessionId,snapshotId,studentId,token,retryLoad,snapshotReadOnly]);
 useLayoutEffect(()=>{
  if(!serverEnabled||!hydrated||snapshotReadOnly)return;
  const state:ProgressState={answers:remoteAnswers,position:studentMode?(block?.id??null):null,passed:passedSteps};
  const serialized=JSON.stringify(state);if(serialized===lastState.current)return;
  lastState.current=serialized;void transport.current?.enqueue(state);
 },[serverEnabled,hydrated,remoteAnswers,block?.id,passedSteps,snapshotReadOnly,studentMode]);
 const currentProgress=useRef<ProgressState>({answers:remoteAnswers,position:studentMode?(block?.id??null):null,passed:passedSteps});
 currentProgress.current={answers:remoteAnswers,position:studentMode?(block?.id??null):null,passed:passedSteps};
 useEffect(()=>{
  if(!serverEnabled||!hydrated||snapshotReadOnly||finished)return;
  let alive=true;
  let running=false;
  let catchUp=false;
  let timer:ReturnType<typeof setTimeout>;
  const canPoll=()=>alive&&!document.hidden&&navigator.onLine!==false;
  const schedule=(delay:number)=>{
   clearTimeout(timer);
   if(canPoll()&&!running)timer=setTimeout(poll,delay);
  };
  const wake=()=>{
   clearTimeout(timer);
   catchUp=canPoll();
   if(catchUp&&!running)schedule(0);
  };
  const poll=async()=>{
   if(!canPoll())return;
   running=true;
   const recovering=catchUp;
   catchUp=false;
   try{
    const client=transport.current;
    if(recovering&&client&&(sharedTransport.current||client.hasPending())){
     await client.retry();
     if(sharedTransport.current===client||!canPoll())return;
    }
    const before=JSON.stringify(currentProgress.current);
    const next=await client?.refresh(()=>alive&&client===transport.current&&before===lastState.current&&before===JSON.stringify(currentProgress.current));
    if(!alive||!next||client!==transport.current)return;
    if(before!==JSON.stringify(currentProgress.current)||client?.hasWritesPending())return;
    if(!studentMode&&Date.now()-latestStudentPosition.current>5000)setStudentExercise(next.position??null);
    const state={answers:next.answers,position:currentProgress.current.position,passed:next.passed};
    lastState.current=JSON.stringify(state);
    setRemoteAnswers(state.answers);setPassedSteps(state.passed);
   }catch{/* Local save status remains authoritative; retry polling. */}
   finally{running=false;schedule(catchUp?0:1500);}
  };
  document.addEventListener('visibilitychange',wake);
  window.addEventListener('online',wake);
  window.addEventListener('offline',wake);
  schedule(1500);
  return()=>{
   alive=false;
   clearTimeout(timer);
   document.removeEventListener('visibilitychange',wake);
   window.removeEventListener('online',wake);
   window.removeEventListener('offline',wake);
  };
 },[serverEnabled,hydrated,snapshotReadOnly,finished]);
 useEffect(()=>{if(!serverEnabled)return;const warn=(e:BeforeUnloadEvent)=>{if(transport.current?.hasPending()||finishingDrafts.current.length){e.preventDefault();e.returnValue='';}};window.addEventListener('beforeunload',warn);return()=>window.removeEventListener('beforeunload',warn);},[serverEnabled]);
 // A fresh completion request is acknowledged only after this student's local queue drains.
 useEffect(()=>{
  if(!serverEnabled||!hydrated||snapshotReadOnly)return;
  const channel=guardedClassroomChannel(liveSessionId!,'finish-sync',studentMode);
  finishChannel.current=channel;
  let alive=true,lease:ReturnType<typeof setTimeout>|undefined,acknowledging=false,readyRevision:number|null=null;
  const release=()=>{clearTimeout(lease);studentFinishRequest.current=null;readyRevision=null;setFinishPaused(false);};
  const reply=(id:string,revision:number)=>void channel.send({type:'broadcast',event:'finish-sync',payload:{type:'ready',id,studentId,revision}});
  channel.on('broadcast',{event:'finish-sync'},({payload})=>{
   if(!alive||!payload||typeof payload.id!=='string')return;
   if(!studentMode){const pending=finishReplies.current;if(payload.type==='ready'&&pending&&pending.id===payload.id&&typeof payload.studentId==='string'&&Number.isSafeInteger(payload.revision))pending.ready.set(payload.studentId,payload.revision);return;}
   if(payload.type==='cancel'||payload.type==='completed'){
    if(studentFinishRequest.current!==payload.id)return;
    // Only the authenticated material refresh in the student cabinet may switch to historical mode.
    // A broadcast is a hint, not proof that the database closed this lesson.
    if(payload.type==='cancel')release();return;
   }
   if(payload.type!=='prepare')return;
   if(studentFinishRequest.current&&studentFinishRequest.current!==payload.id)return;
   if(studentFinishRequest.current===payload.id&&readyRevision!==null){const client=transport.current;if(client?.confirmedRevision()===readyRevision&&!client.exportPending().length){reply(payload.id,readyRevision);return;}readyRevision=null;}
   if(acknowledging)return;
   const id=payload.id;studentFinishRequest.current=id;setFinishPaused(true);acknowledging=true;
   clearTimeout(lease);lease=setTimeout(()=>{if(alive&&studentFinishRequest.current===id)release();},30000);
   void (async()=>{
    try{
     // Let any already queued React updates reach the layout-effect save queue.
     await new Promise(resolve=>setTimeout(resolve,0));
     const client=transport.current;if(!client||!alive||studentFinishRequest.current!==id)return;
     if(client.hasPending())await client.retry();
     const revision=client.confirmedRevision();
     if(revision===null||client.exportPending().length||!alive||studentFinishRequest.current!==id)return;
     const {error}=await supabase.rpc('acknowledge_snapshot_finish',{p_session_id:liveSessionId,p_snapshot_id:snapshotId,p_student_id:studentId,p_revision:revision,p_access_token:token});
     if(!error&&alive&&studentFinishRequest.current===id&&client.confirmedRevision()===revision&&!client.exportPending().length){readyRevision=revision;reply(id,revision);}
    }finally{acknowledging=false;}
   })().catch(()=>{});
  }).subscribe(status=>{finishConnected.current=status==='SUBSCRIBED';});
  return()=>{alive=false;clearTimeout(lease);studentFinishRequest.current=null;finishConnected.current=false;finishChannel.current=null;channel.close();};
 },[serverEnabled,hydrated,snapshotReadOnly,studentMode,liveSessionId,snapshotId,studentId,token]);
 const workspaceRef=useRef<HTMLDivElement>(null);
 const [unifiedHeader,setUnifiedHeader]=useState<HTMLElement|null>(null);
 useLayoutEffect(()=>{
  if(!compactTeacherHeader||(serverEnabled&&!hydrated))return;
  const workspace=workspaceRef.current,header=document.querySelector<HTMLElement>('#teacher-app #teacher-header');
  if(!workspace||!header)return;
  const media=window.matchMedia('(min-width:1000px)');
  const slot=document.createElement('div');slot.className='pp-classroom-header-content';
  const measure=()=>{
   const card=workspace.querySelector<HTMLElement>(':scope > .mb-student-card');
   const width=card?.getBoundingClientRect().width??0;
   if(media.matches&&width>=620){
    if(!slot.isConnected)header.append(slot);
    header.dataset.ppUnifiedClassroom='true';setUnifiedHeader(slot);
    header.style.setProperty('--pp-classroom-main-width',width+'px');
    workspace.style.setProperty('--pp-classroom-header-offset',Math.max(0,workspace.getBoundingClientRect().top-header.getBoundingClientRect().top)+'px');
   }else{
    delete header.dataset.ppUnifiedClassroom;setUnifiedHeader(null);slot.remove();
    header.style.removeProperty('--pp-classroom-main-width');workspace.style.removeProperty('--pp-classroom-header-offset');
   }
  };
  const update=measure;
  const observer=new ResizeObserver(measure);observer.observe(workspace);observer.observe(header);
  const card=workspace.querySelector<HTMLElement>(':scope > .mb-student-card');if(card)observer.observe(card);
  const rail=workspace.querySelector<HTMLElement>(':scope > .pp-teacher-video-rail');if(rail)observer.observe(rail);
  media.addEventListener('change',update);update();
  return()=>{observer.disconnect();media.removeEventListener('change',update);delete header.dataset.ppUnifiedClassroom;header.style.removeProperty('--pp-classroom-main-width');workspace.style.removeProperty('--pp-classroom-header-offset');slot.remove();};
 },[compactTeacherHeader,serverEnabled,hydrated]);

 useLayoutEffect(()=>{
  if(!innerLessonScroll)return;
  const card=workspaceRef.current?.querySelector<HTMLElement>('.mb-student-card');
  if(card)card.scrollTop=0;
 },[innerLessonScroll,block?.id,fillerOpen]);
 useLayoutEffect(()=>{
  if(!innerLessonScroll)return;
  const el=workspaceRef.current;if(!el)return;
  const host=el.closest('#student-live-material[data-compact-student-live]');
  const resize=()=>{
   if(host)return; // The student shell already has a bounded flex height.
   const top=el.getBoundingClientRect().top;
   const height=Math.max(80,Math.floor(window.innerHeight-top-16));
   const next=height+'px';
   if(el.style.getPropertyValue('--mb-inner-lesson-height')!==next)el.style.setProperty('--mb-inner-lesson-height',next);
  };
  if(!studentMode&&el.closest('#teacher-app'))window.scrollTo({top:0,behavior:'instant'});
  resize();
  const observer=new ResizeObserver(resize);
  const root=el.parentElement;
  if(root){observer.observe(root);if(root.parentElement)observer.observe(root.parentElement);}
  if(el.previousElementSibling)observer.observe(el.previousElementSibling);
  const teacherHeader=document.getElementById('teacher-header');if(teacherHeader)observer.observe(teacherHeader);
  window.addEventListener('resize',resize);
  // A toolbar/breadcrumb can change vertical position without resizing the workspace.
  const reconcile=window.setInterval(()=>{if(!document.hidden&&el.isConnected)resize();},120);
  return()=>{observer.disconnect();window.removeEventListener('resize',resize);window.clearInterval(reconcile);el.style.removeProperty('--mb-inner-lesson-height');};
 },[innerLessonScroll,studentMode,hydrated,fillerOpen]);
 const homeworkAnswers=useRef(remoteAnswers);
 const submitShared=(intent:AnswerIntent,deferText=false)=>{if(studentFinishRequest.current||snapshotReadOnly||pendingLiveId(intent.block))return;setCheckUnavailable(false);sharedTransport.current?.submit(intent,deferText);};
 const checkShared=(id:string)=>{if(studentFinishRequest.current||snapshotReadOnly||pendingLiveId(id))return;setCheckUnavailable(false);void sharedTransport.current?.check(id);};
 const resetExercise=(id:string)=>{if(studentFinishRequest.current||homework?.readOnly||snapshotReadOnly||pendingLiveId(id)||transport.current?.hasConflict(id))return;if(sharedTransport.current){submitShared({block:id,kind:'reset'});return;}const epoch=crypto.randomUUID();const clear=(old:Record<string,unknown>)=>({...Object.fromEntries(Object.entries(old).filter(([k])=>!k.startsWith(id+':'))),[id+':reset-epoch']:epoch});if(homework){const next=clear(homeworkAnswers.current);homeworkAnswers.current=next;setRemoteAnswers(next);homework.onChange(next);}else{setRemoteAnswers(clear);if(!snapshotMode)void navChannel.current?.send({type:'broadcast',event:'lesson-navigation',payload:{type:'reset-exercise',id,epoch}});}};
 const navChannel=useRef<ReturnType<typeof guardedClassroomChannel>|null>(null),followRef=useRef(false);
 // Planned games use the existing lesson channel, but never the global filler state
 // or durable graded-answer RPC. The teacher owns round/draw state; turns are per cell.
 const gameSeed=liveSessionId||scopeKey,gameKey='pp-planned-games:v1:'+scopeKey;
 const [gameStates,setGameStates]=useState<Record<string,GameProgress>>(()=>{try{const raw=JSON.parse(sessionStorage.getItem(gameKey)||'{}');return raw&&typeof raw==='object'&&!Array.isArray(raw)?raw:{};}catch{return {};}});
 const gameRef=useRef(gameStates);gameRef.current=gameStates;
 const pendingGameMarks=useRef(new Map<string,GameTurn>());
 // Readiness is ephemeral UI state, piggybacked on the existing position heartbeat.
 const localBingoReady=useRef(new Set<string>());
 const [remoteBingoReady,setRemoteBingoReady]=useState<string[]>([]);
 const setBingoReady=useCallback((id:string,ready:boolean)=>{if(ready)localBingoReady.current.add(id);else localBingoReady.current.delete(id);},[]);
 const localFillerBingoReady=useRef<string|null>(null);
 const [remoteFillerBingoReady,setRemoteFillerBingoReady]=useState<string|null>(null);
 const setFillerBingoReady=useCallback((round:string,ready:boolean)=>{if(ready)localFillerBingoReady.current=round;else if(localFillerBingoReady.current===round)localFillerBingoReady.current=null;},[]);
 const fillerSync=useRef({open:fillerOpen,state:fillerState});
 fillerSync.current={open:fillerOpen,state:fillerState};
 const gamePlan=useRef(plan);gamePlan.current=plan;
 function gameFor(id:string){const b=gamePlan.current.blocks.find(b=>b.id===id&&isGame(b)&&(!liveSessionId||!b.hiddenFromStudent));const g=b&&gameConfig(b);return g&&validConfig(g)?g:null;}
 function gameProgress(id:string){const g=gameFor(id),p=gameRef.current[id];return g&&validProgress(g,gameSeed+':'+id,p)?p:emptyProgress();}
 function sendGame(payload:Record<string,unknown>){if(liveSessionId&&!snapshotReadOnly)return navChannel.current?.send({type:'broadcast',event:'lesson-navigation',payload:{...payload,snapshotId,studentId}});}
 function storeGame(id:string,p:GameProgress){const next={...gameRef.current,[id]:p};gameRef.current=next;setGameStates(next);try{sessionStorage.setItem(gameKey,JSON.stringify(next));}catch{}}
 function changeGame(id:string,next:GameProgress,turn?:GameTurn){
  if(snapshotReadOnly||studentFinishRequest.current||homework?.readOnly)return;
  const g=gameFor(id);if(!g||!validProgress(g,gameSeed+':'+id,next))return;
  if(liveSessionId&&studentMode){
   if(!turn)return;
   storeGame(id,next);
   const delivery=sendGame({type:'planned-game-turn',id,turn});
   if(!turn.mistake){
    pendingGameMarks.current.set(id,turn);
    void Promise.resolve(delivery).then(status=>{
     if(status==='ok'||pendingGameMarks.current.get(id)!==turn)return;
     pendingGameMarks.current.delete(id);
     const current=gameProgress(id);
     storeGame(id,{...current,studentMarks:current.studentMarks.filter(index=>index!==turn.index)});
    });
   }
   return;
  }
  if(liveSessionId){const old=gameProgress(id);if(next.round===old.round&&g.lives&&(old.studentMistakes??0)>=MAX_MISTAKES)return;if(next.round===old.round)next={...next,studentMarks:old.studentMarks,studentMistakes:old.studentMistakes};}
  storeGame(id,next);if(liveSessionId)sendGame({type:'planned-game-state',id,state:next});
 }
 function receiveGame(payload:any){
  if(snapshotReadOnly||studentFinishRequest.current||payload.snapshotId!==snapshotId)return;
  // The guarded RPC replaces studentId with the authenticated sender, not the recipient.
  if(!acceptsGameSender(payload,studentMode,studentId))return;
  if(payload.type==='planned-game-request'&&!studentMode){for(const b of gamePlan.current.blocks)if(isGame(b)&&gameFor(b.id))sendGame({type:'planned-game-state',id:b.id,state:gameProgress(b.id)});return;}
  const id=payload.id;if(typeof id!=='string')return;const g=gameFor(id);if(!g)return;
  if(payload.type==='planned-game-state'&&studentMode&&validProgress(g,gameSeed+':'+id,payload.state)&&acceptsGameProgress(gameProgress(id),payload.state)){
   const state=payload.state,pending=pendingGameMarks.current.get(id);
   // A delayed copy of the same draw can arrive before the teacher acknowledges the mark.
   if(pending&&pending.round===state.round&&pending.calledCount===state.called.length&&!state.finished
    &&(state.studentMistakes??0)<MAX_MISTAKES&&!state.studentMarks.includes(pending.index)){
    storeGame(id,{...state,studentMarks:[...state.studentMarks,pending.index]});
   }else{
    pendingGameMarks.current.delete(id);
    storeGame(id,state);
   }
  }
  if(payload.type==='planned-game-turn'&&!studentMode&&payload.turn&&typeof payload.turn==='object'){const old=gameProgress(id),next=studentMark(g,gameSeed+':'+id,old,payload.turn);storeGame(id,next);sendGame({type:'planned-game-state',id,state:next});}
 }
 useEffect(()=>{if(studentMode&&liveSessionId&&!snapshotReadOnly&&block&&isGame(block))sendGame({type:'planned-game-request'});},[block?.id,studentMode,liveSessionId,snapshotReadOnly]);
 const sendAnswer=useCallback((key:string,value:unknown)=>{if(studentFinishRequest.current||snapshotReadOnly||pendingLiveId(key.split(':',1)[0]))return;if(sharedTransport.current){if(/^[^:]+:media:[^:]+$/.test(key))sharedTransport.current.publishMedia(key,value);return;}if(homework){if(homework.readOnly)return;const next=writeWithCheckFeedback(homeworkAnswers.current,key,value);homeworkAnswers.current=next;setRemoteAnswers(next);homework.onChange(next,value===true&&/:(?:checked|imageGapChecked)$/.test(key));return;}setRemoteAnswers(old=>writeWithCheckFeedback(old,key,value));if(!snapshotMode&&navChannel.current)void navChannel.current.send({type:'broadcast',event:'lesson-navigation',payload:{type:'live-answer',key,value}});},[homework,snapshotMode,snapshotReadOnly]);
 useEffect(()=>{followRef.current=followEnabled;if(!followEnabled)revealBring.current=null;},[followEnabled]);
 function publishTeacherPosition(id:string){
  if(!navChannel.current||pendingLiveId(id))return;
  const request=revealBring.current;
  if(request?.id===id&&request.expires>Date.now()){
   if(request.attempts>=4||Date.now()-request.lastSent<1000&&request.attempts>0)return;
   request.attempts++;request.lastSent=Date.now();
   void navChannel.current.send({type:'broadcast',event:'lesson-navigation',payload:{type:'teacher-position',exerciseId:id,force:true,snapshotId,reserveReveal:true}});
  }else{revealBring.current=null;void navChannel.current.send({type:'broadcast',event:'lesson-navigation',payload:{type:'teacher-position',exerciseId:id,force:true,snapshotId}});}
 }
 useEffect(()=>{if(!liveSessionId||snapshotReadOnly||(snapshotMode&&!hydrated))return;const channel=guardedClassroomChannel(liveSessionId,'lesson-navigation',studentMode,studentId);navChannel.current=channel;let connected=false;lastPresence.current=null;setStudentPresent(false);setRemoteBingoReady([]);setRemoteFillerBingoReady(null);const publishPosition=(requestFiller=false)=>{if(connected&&currentExercise.current)void channel.send({type:'broadcast',event:'lesson-navigation',payload:{type:'student-position',exerciseId:currentExercise.current,snapshotId,studentId,bingoReadyIds:[...localBingoReady.current],fillerBingoReadyRound:localFillerBingoReady.current,requestFiller}});};channel.on('broadcast',{event:'lesson-navigation'},({payload})=>{if(!payload)return;if(typeof payload.type==='string'&&payload.type.startsWith('planned-game-')){receiveGame(payload);return;}if(snapshotMode&&payload.snapshotId&&payload.snapshotId!==snapshotId)return;if(studentMode&&payload.type==='request-student-position'){publishPosition();return;}if(!snapshotMode&&payload.type==='reset-exercise'&&typeof payload.id==='string'&&typeof payload.epoch==='string'){setRemoteAnswers(old=>({...Object.fromEntries(Object.entries(old).filter(([k])=>!k.startsWith(payload.id+':'))),[payload.id+':reset-epoch']:payload.epoch}));return;}if(!snapshotMode&&payload.type==='live-answer'&&typeof payload.key==='string'){setRemoteAnswers(old=>writeWithCheckFeedback(old,payload.key,payload.value));return;}if(studentMode&&!studentFinishRequest.current&&payload.type==='teacher-position'&&typeof payload.exerciseId==='string'&&payload.force!==false){pendingRevealPosition.current=null;const next=stepsRef.current.findIndex(group=>group.some(b=>b.id===payload.exerciseId));if(next>=0){setFillerOpen(false);setIndex(next);}else if(snapshotMode&&payload.snapshotId===snapshotId&&payload.reserveReveal===true){pendingRevealPosition.current={id:payload.exerciseId,expires:Date.now()+15000};}}else if(studentMode&&payload.type==='filler'&&acceptsGameSender(payload,true,studentId)){setFillerState(payload.state||initialFillerState);setFillerOpen(!!payload.open);}else if(!studentMode&&payload.type==='bingo-turn'&&acceptsGameSender(payload,false,studentId)){if(fillerSync.current.open)setFillerState(old=>applyFillerBingoTurn(old,payload.state?.bingo));}else if(!studentMode&&payload.type==='memory-turn'&&payload.state?.kind==='puzzle'){
    if(fillerSync.current.open&&acceptsGameSender(payload,false,studentId)){
     setFillerState(old=>old.kind==='puzzle'&&old.puzzle?{...old,puzzle:puzzleTurn(old.puzzle,payload.state.puzzle)}:old);
    }
   }else if(!studentMode&&payload.type==='memory-turn'&&followRef.current){setFillerState(old=>{if(old.kind!=='memory'||!old.memory||!payload.state?.memory)return old;return {...old,memory:payload.state.memory};});}else if(!studentMode&&payload.type==='student-position'&&payload.exerciseId&&(!snapshotMode||payload.studentId===studentId)){latestStudentPosition.current=Date.now();setStudentExercise(payload.exerciseId);const request=revealBring.current;if(request){if(payload.exerciseId===request.id||request.expires<Date.now()||currentExercise.current!==request.id||!followRef.current)revealBring.current=null;else if(connected)publishTeacherPosition(request.id);}if(connected&&(!snapshotMode||(payload.snapshotId===snapshotId&&payload.studentId===studentId))){lastPresence.current=Date.now();setStudentPresent(true);if(payload.snapshotId===snapshotId&&acceptsGameSender(payload,false,studentId)){const group=stepsRef.current.find(items=>items.some(item=>item.id===payload.exerciseId))??[];const ids=readBingoReadyIds(payload.bingoReadyIds,group.filter(isGame).map(item=>item.id));setRemoteBingoReady(old=>old.length===ids.length&&old.every((id,i)=>id===ids[i])?old:ids);setRemoteFillerBingoReady(typeof payload.fillerBingoReadyRound==='string'&&payload.fillerBingoReadyRound.length<=64?payload.fillerBingoReadyRound:null);const filler=fillerSync.current;if(payload.requestFiller===true&&filler.open&&(filler.state.kind==='bingo'||filler.state.kind==='puzzle'))syncFiller(true,filler.state);}}}}).subscribe(status=>{connected=status==='SUBSCRIBED';if(!connected){lastPresence.current=null;setStudentPresent(false);setRemoteBingoReady([]);setRemoteFillerBingoReady(null);return;}if(studentMode){publishPosition(true);if(gamePlan.current.blocks.some(isGame))sendGame({type:'planned-game-request'});}else{void channel.send({type:'broadcast',event:'lesson-navigation',payload:{type:'request-student-position',snapshotId}});const filler=fillerSync.current;if(filler.open&&(filler.state.kind==='bingo'||filler.state.kind==='puzzle'))syncFiller(true,filler.state);}});const heartbeat=studentMode?window.setInterval(publishPosition,2500):undefined;return()=>{connected=false;lastPresence.current=null;if(heartbeat!==undefined)window.clearInterval(heartbeat);navChannel.current=null;channel.close();};},[liveSessionId,studentMode,snapshotMode,hydrated,snapshotReadOnly,snapshotId,studentId]);
 useEffect(()=>{if(snapshotMode&&!hydrated)return;const exerciseId=steps[safeIndex]?.[0]?.id;if(!exerciseId)return;if(progressKey)try{sessionStorage.setItem(progressKey+':exercise',exerciseId);}catch{}if(studentMode){try{if(!progressKey)sessionStorage.setItem(scopeKey+':exercise',exerciseId);}catch{}if(navChannel.current)void navChannel.current.send({type:'broadcast',event:'lesson-navigation',payload:{type:'student-position',exerciseId,snapshotId,studentId}});}else if(followEnabled&&!livePending&&!revealing&&!pendingLiveId(exerciseId)){publishTeacherPosition(exerciseId);}},[block?.id,studentMode,scopeKey,followEnabled,progressKey,hydrated,snapshotMode,livePending,revealing]);
 function bringStudentHere(){if(snapshotReadOnly||finishBusy||livePending||revealing)return;const exerciseId=steps[safeIndex]?.[0]?.id;if(!exerciseId||!navChannel.current)return;revealBring.current=null;publishTeacherPosition(exerciseId);}
 function fillerPayload(state:FillerState){
  if(state.kind==='puzzle'&&state.puzzle)return {kind:state.kind,puzzle:sharedPuzzle(state.puzzle,studentMode)};
  if(!state.puzzle)return state;
  const {puzzle,...rest}=state;
  return rest;
 }
 function syncFiller(open:boolean,state=fillerState){if(navChannel.current)void navChannel.current.send({type:'broadcast',event:'lesson-navigation',payload:{type:'filler',open,state:fillerPayload(state)}});}
 useEffect(()=>{if(!studentMode&&fillerOpen&&(fillerState.kind==='memory'||fillerState.kind==='bingo'))syncFiller(true,fillerState);},[fillerState,fillerOpen,followEnabled,studentMode]);
 function toggleFiller(){void sharedTransport.current?.flushText();const next=!fillerOpen;setFillerOpen(next);syncFiller(next);}
 const viewportRef=useRef<HTMLElement>(null);
 // Mobile teacher disclosure keeps the original mounted controls and their state.
 useEffect(()=>{
  if(!mobileToolsOpen)return;
  const closeOutside=(event:PointerEvent)=>{
   const toolbar=viewportRef.current?.querySelector('.mb-preview-tools-row');
   if(event.target instanceof Node&&!toolbar?.contains(event.target))setMobileToolsOpen(false);
  };
  const closeEscape=(event:KeyboardEvent)=>{
   if(event.key!=='Escape'||!window.matchMedia('(max-width:700px)').matches)return;
   setMobileToolsOpen(false);
   viewportRef.current?.querySelector<HTMLButtonElement>('.mb-mobile-tools-toggle')?.focus();
  };
  document.addEventListener('pointerdown',closeOutside);
  document.addEventListener('keydown',closeEscape);
  return()=>{document.removeEventListener('pointerdown',closeOutside);document.removeEventListener('keydown',closeEscape);};
 },[mobileToolsOpen]);
 useEffect(()=>{const el=viewportRef.current;if(!el||!sharedMode)return;textFlushGuards.set(el,async()=>{await sharedTransport.current?.flushText();});return()=>{textFlushGuards.delete(el);};},[sharedMode]);
 useLayoutEffect(()=>{const root=viewportRef.current;if(!root||studentMode||!teacherHints||fillerOpen)return;return mountTeacherHints(root);},[studentMode,teacherHints,block?.id,fillerOpen]);
 useEffect(()=>{
  const el=viewportRef.current;if(!el||innerLessonScroll||scopeKey.startsWith("homework:review:"))return;
  const resize=()=>{const top=el.getBoundingClientRect().top+window.scrollY;el.style.setProperty('min-height',Math.max(320,window.innerHeight-top-16)+'px','important');};
  resize();window.addEventListener('resize',resize);const observer=new ResizeObserver(resize);if(el.parentElement)observer.observe(el.parentElement);return()=>{window.removeEventListener('resize',resize);observer.disconnect();};
 },[hydrated,innerLessonScroll]);
 function downloadSnapshotDrafts(){
  const records=[...finishingDrafts.current,...transport.current?.exportPending()??[]];
  const drafts=[...new Map(records.map(draft=>[JSON.stringify(draft),draft])).values()];
  if(!drafts.length)return;
  // Include exact recovery scope, but never the cabinet access token.
  const backup={format:'profiprofit-snapshot-progress-drafts-v1',sessionId:liveSessionId,snapshotId,studentId,role:studentMode?'student':'teacher',drafts};
  const url=URL.createObjectURL(new Blob([JSON.stringify(backup,null,2)],{type:'application/json'}));const link=document.createElement('a');link.href=url;link.download='lesson-progress-drafts.json';link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
 }
 const studentAway=!snapshotReadOnly&&!studentMode&&studentPresent&&!!studentExercise&&studentExercise!==block?.id&&!(followEnabled&&followSettling);
 if(snapshotMode&&!serverEnabled)return <div role="alert">{lessonActions}<p>{document.documentElement.lang==='ru'?'Для сохранения прогресса нужна актуальная персональная ссылка ученика.':'A current personal student link is required for saved progress.'}</p></div>;
 if(serverEnabled&&!hydrated){
  if(studentMode)return <div className="mb-student-lesson-loading" aria-busy={progressStatus!=='load-error'}>{progressStatus==='load-error'?<div role="alert"><button type="button" onClick={()=>setRetryLoad(x=>x+1)}>{{ru:'Не удалось загрузить урок. Повторить',en:'Could not load lesson. Retry',pl:'Nie udało się wczytać lekcji. Ponów'}[getLanguage()]}</button></div>:<><LoadingIndicator label="Loading"/><span aria-hidden="true">{{ru:'Обновляем урок…',en:'Updating lesson…',pl:'Aktualizowanie lekcji…'}[getLanguage()]}</span></>}</div>;
  return <div role="status" className="mb-snapshot-toolbar">{lessonActions}{progressStatus==='load-error'?<button onClick={()=>setRetryLoad(x=>x+1)}>{document.documentElement.lang==='ru'?'Не удалось загрузить прогресс. Повторить':'Could not load progress. Retry'}</button>:document.documentElement.lang==='ru'?'Загрузка прогресса…':'Loading progress…'}</div>;
 }
 const showSaveProblem=serverEnabled&&(snapshotReadOnly||!sharedMode&&(progressStatus==='error'||progressStatus==='conflict'));
 const syncCopy={
  ru:{saved:'Сохранено',saving:'Сохранение…',error:'Нет синхронизации',check:'Check недоступен',retry:'Повторить',retrying:'Повторяем…',help:'Не удалось синхронизировать ответы. Проверьте соединение и повторите. Не закрывайте страницу, пока сохранение не подтверждено.',checkHelp:'Не удалось проверить ответы. После восстановления связи нажмите Check в упражнении ещё раз.'},
  en:{saved:'Synced',saving:'Syncing…',error:'Not synced',check:'Check unavailable',retry:'Retry',retrying:'Retrying…',help:'Could not sync answers. Check your connection and retry. Keep this page open until saving is confirmed.',checkHelp:'Could not check answers. Once connected, press Check in the exercise again.'},
  pl:{saved:'Zapisano',saving:'Zapisywanie…',error:'Brak synchronizacji',check:'Sprawdzenie niedostępne',retry:'Ponów',retrying:'Ponawianie…',help:'Nie udało się zsynchronizować odpowiedzi. Sprawdź połączenie i ponów próbę. Nie zamykaj strony przed potwierdzeniem zapisu.',checkHelp:'Nie udało się sprawdzić odpowiedzi. Po odzyskaniu połączenia ponownie naciśnij przycisk sprawdzania w ćwiczeniu.'}
 }[getLanguage()];
 const syncFailed=progressStatus==='error'||progressStatus==='conflict';
 const sharedLabel=checkUnavailable?syncCopy.check:syncFailed?syncCopy.error:progressStatus==='saving'?syncCopy.saving:compactStudentLive?t('common.saved'):syncCopy.saved;
 const syncHelp=syncFailed?syncCopy.help+(checkUnavailable?' '+syncCopy.checkHelp:''):checkUnavailable?syncCopy.checkHelp:sharedLabel;
 const studentSaveState=compactStudentLive&&serverEnabled&&(progressStatus==='saved'||progressStatus==='saving');
 const sharedIndicator=(sharedMode||studentSaveState)&&!snapshotReadOnly?<span className="mb-shared-sync" data-status={checkUnavailable?'check-error':syncFailed?'error':progressStatus} data-retry={syncFailed?'true':undefined} role="status" title={syncHelp}><span aria-hidden="true"/>{syncFailed?<button type="button" className="mb-sync-retry" aria-label={sharedLabel+' — '+syncCopy.retry+'. '+syncHelp} title={syncHelp} disabled={syncRetryBusy||finishBusy||finishPaused} onClick={()=>void retrySharedSync()}><span className="mb-sync-retry-label">{sharedLabel}</span><span className="mb-sync-retry-action">{syncRetryBusy?syncCopy.retrying:syncCopy.retry}</span></button>:<span className="mb-sync-label">{sharedLabel}</span>}</span>:null;
 const showFinish=!studentMode&&serverEnabled&&hydrated&&!snapshotReadOnly;
 const showHeaderSaveProblem=showSaveProblem&&(!snapshotReadOnly||studentMode||localDraftAvailable);
 const readOnlyCopy={en:{saved:'Saved lesson',mode:'Read only'},ru:{saved:'Сохранённое занятие',mode:'Только просмотр'},pl:{saved:'Zapisana lekcja',mode:'Tylko do odczytu'}}[getLanguage()];
 const readOnlyLabel=<span className="mb-snapshot-readonly-label">{!compactStudentLive&&<span>{readOnlyCopy.saved}</span>}<span className="mb-snapshot-readonly-pill"><svg aria-hidden="true" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="4" y="11" width="16" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/></svg>{readOnlyCopy.mode}</span></span>;
 const snapshotToolbar=((lessonActions)||showHeaderSaveProblem||(studentMode&&sharedIndicator)||showFinish)&&<div className={"mb-snapshot-toolbar"+(studentMode?" mb-snapshot-student-toolbar":"")}>{lessonActions}{studentMode&&!compactStudentLive&&sharedIndicator}{showHeaderSaveProblem&&<div className="mb-snapshot-save-state" role="status">{snapshotReadOnly?<>{studentMode&&readOnlyLabel}{localDraftAvailable&&<div role="alert">{document.documentElement.lang==='ru'?'В этом браузере остались несохранённые ответы. Они не изменяют историю занятия.':'This browser has unsaved answers. They do not modify the recorded lesson.'} <button type="button" onClick={downloadSnapshotDrafts}>{document.documentElement.lang==='ru'?'Скачать черновики':'Download drafts'}</button></div>}</>:progressStatus==='conflict'?<><span role="alert">{transport.current?.hasIsolatedConflict()?(ru?'Конфликт синхронизации: спорное упражнение в черновике. Остальные задания синхронизируются.':'Sync conflict: exercise kept in a draft. Other activities continue syncing.'):(ru?'Конфликт синхронизации. Можно продолжать ввод: изменения остаются в черновике.':'Sync conflict. Keep typing: your changes are retained in a local draft.')}</span>{transport.current?.canResolveLocal()&&<button type="button" onClick={async()=>{if(!await confirmAction(transport.current?.hasIsolatedConflict()?(ru?'Использовать ваш вариант конфликтного упражнения целиком? Остальные упражнения сохранятся.':'Use your entire version of the conflicting exercise? Other exercises will be preserved.'):(ru?'Сохранить мои изменения? В полях, изменённых с обеих сторон, будет использован ваш вариант. Другие ответы сохранятся.':'Save my changes? Your version will be used for fields edited on both sides. Other answers will be preserved.')))return;const client=transport.current;await client?.resolveLocal();}}>{ru?'Сохранить мои изменения':'Save my changes'}</button>}<button onClick={async()=>{if(!await confirmAction(document.documentElement.lang==='ru'?'Загрузить сохранённую версию? Несохранённые изменения будут потеряны.':'Load saved version? Unsaved changes will be lost.'))return;try{const client=transport.current;const state=await client?.recoverRemote();if(!state||client!==transport.current)return;const found=steps.findIndex(group=>group.some(b=>b.id===state.position));const next=studentMode&&found>=0?found:safeIndex;lastState.current=JSON.stringify({answers:state.answers,position:studentMode?(steps[next]?.[0]?.id??null):null,passed:state.passed});setRemoteAnswers(state.answers);setPassedSteps(state.passed);setIndex(next);}catch{setProgressStatus('conflict');}}}>{document.documentElement.lang==='ru'?'Конфликт сохранения — загрузить сохранённую версию':'Save conflict — load saved version'}</button><button type="button" onClick={downloadSnapshotDrafts}>{document.documentElement.lang==='ru'?'Скачать черновики':'Download drafts'}</button></>:progressStatus==='error'?<><button onClick={()=>void transport.current?.retry()}>{document.documentElement.lang==='ru'?'Не сохранено. Повторить':'Not saved. Retry'}</button><button type="button" onClick={downloadSnapshotDrafts}>{document.documentElement.lang==='ru'?'Скачать черновики':'Download drafts'}</button></>:progressStatus==='saving'?(document.documentElement.lang==='ru'?'Сохранение…':'Saving…'):(document.documentElement.lang==='ru'?'Сохранено':'Saved')}</div>}
  {showFinish&&<div className="mb-snapshot-finish">
   <button type="button" className="mb-snapshot-finish-button" disabled={finishBusy} title={{ru:'Завершить урок',en:'Finish lesson',pl:'Zakończ lekcję'}[getLanguage()]} aria-label={{ru:'Завершить урок',en:'Finish lesson',pl:'Zakończ lekcję'}[getLanguage()]} onClick={()=>void finishLesson()}>{{ru:'Завершить',en:'Finish',pl:'Zakończ'}[getLanguage()]}</button>
   {finishMessage&&<span role="status">{finishMessage}</span>}
  </div>}</div>;
 const studentStatusTarget=compactStudentLive?document.querySelector<HTMLElement>('#student-live-material[data-compact-student-live] [data-pp-live-status]'):null;
 const studentStatusLabel=snapshotReadOnly?(localDraftAvailable?(ru?'Только просмотр · Черновики':'Read only · Drafts'):(ru?'Сохранено · Только просмотр':'Saved lesson · Read only')):progressStatus==='conflict'?(ru?'Конфликт сохранения':'Sync conflict'):progressStatus==='error'?(ru?'Не сохранено':'Not saved'):(ru?'Статус занятия':'Lesson status');
 const studentStatus=studentStatusTarget&&sharedIndicator?createPortal(sharedIndicator,studentStatusTarget):studentStatusTarget&&snapshotReadOnly&&snapshotToolbar?createPortal(<div className="pp-live-readonly-status">{snapshotToolbar}</div>,studentStatusTarget):studentStatusTarget&&snapshotToolbar?createPortal(<details className="pp-live-status" data-warning={progressStatus==='conflict'||progressStatus==='error'||localDraftAvailable?'true':undefined} open={progressStatus==='conflict'||progressStatus==='error'||localDraftAvailable}><summary title={studentStatusLabel} aria-label={studentStatusLabel}><svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="9"/><path d="M12 11v5m0-8h.01"/></svg><span role="status">{studentStatusLabel}</span></summary><div className="pp-live-status-popover">{snapshotToolbar}</div></details>,studentStatusTarget):null;
 const teacherPresence=!studentMode&&liveSessionId&&!homework&&!snapshotReadOnly&&<span className="mb-student-presence" data-present={studentPresent} role="status" title={studentPresent?(ru?'Ученик подключён к странице урока':'Student connected to this lesson'):(ru?'Нет сигнала со страницы ученика':'No signal from the student lesson page')}><span className="mb-presence-dot" aria-hidden="true"/><span className="mb-presence-name">{studentName||(ru?'Ученик':'Student')}</span><span className="mb-presence-sr">{studentPresent?(ru?' — на уроке':' — connected'):(ru?' — не подключён':' — not connected')}</span></span>;
 const teacherTools=!studentMode&&<div className="mb-preview-tools-row" data-mobile-tools-open={!compactTeacherHeader&&!homework&&!scopeKey.startsWith("homework:review:")?String(mobileToolsOpen):undefined}>{!unifiedHeader&&document.querySelector('#teacher-app>.native-layout>.native-sidebar')&&<button type="button" className="mb-builder-nav-toggle" data-builder-menu aria-label={ru?'Меню':'Menu'} aria-haspopup="true" aria-expanded={document.querySelector('#teacher-app>.native-layout')?.classList.contains('pp-mobile-open')||false} title={ru?'Меню':'Menu'}><svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><path d="M4 6h16M4 12h16M4 18h16"/></svg></button>}
    {!compactTeacherHeader&&!homework&&<button type="button" className="mb-mobile-tools-toggle" aria-expanded={mobileToolsOpen} aria-label={t('live.exerciseActions')} title={t('live.exerciseActions')} onClick={()=>setMobileToolsOpen(v=>!v)}><svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><circle cx="5" cy="12" r="1.8"/><circle cx="12" cy="12" r="1.8"/><circle cx="19" cy="12" r="1.8"/></svg></button>}
    {!studentMode&&serverEnabled&&snapshotReadOnly&&<div className="mb-snapshot-save-state mb-snapshot-readonly-inline" role="status">{readOnlyLabel}</div>}
    {!unifiedHeader&&teacherPresence}
    {!studentMode&&!unifiedHeader&&sharedIndicator}
    {!studentMode&&<TeacherPrompts compact={!!unifiedHeader} key={stage?.name||''} scope={assetScope} section={stage?.name||''}/>}
    {!studentMode&&<label className="mb-teacher-hints-toggle" title={compactTeacherHeader?t('live.teacherHints'):undefined}><input type="checkbox" aria-label={compactTeacherHeader?t('live.teacherHints'):undefined} checked={teacherHints} onChange={e=>setTeacherHints(e.target.checked)}/>{compactTeacherHeader?<svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M9 18h6m-5 4h4M8 15c0-2-3-3-3-7a7 7 0 1 1 14 0c0 4-3 5-3 7l-.5 1h-7z"/></svg>:ru?'Подсказки':'Hints'}</label>}
    {!unifiedHeader&&startLesson}
    {!studentMode&&!homework&&<PreviewControls lessonNavigationEnabled={!snapshotReadOnly&&!finishBusy&&!livePending&&!revealing} calendarLesson={calendarLesson} paceTarget={paceTarget} paceScope={assetScope} pacePlan={!homeworkPreview&&!historical?buildPacePlan(snapshotMode&&!snapshotReadOnly?livePaceTiming(plan,paceTimingSource):previewPacePlan,steps,safeIndex,snapshotMode?teacherPassed:passedSteps,finished,fillerOpen):null} autoStartAllowed={!snapshotReadOnly} durationMinutes={timerDuration} scopeKey={scopeKey} studentMode={studentMode} liveSessionId={liveSessionId} onNotes={()=>setNotesOpen(true)} followEnabled={followEnabled} studentAway={studentAway} studentPositionKnown={studentPresent&&!!studentExercise} onToggleFollow={()=>{const next=!followEnabled;setFollowEnabled(next);if(next)bringStudentHere();}} onBringHere={()=>{setFollowEnabled(true);bringStudentHere();}} onFillers={toggleFiller} fillersOpen={fillerOpen} compactLessonHeader={compactTeacherHeader} builderButtonTarget={compactTeacherHeader?lessonBuilderTarget:builderButtonTarget} onBuilder={onEditSource===null||onEditSource&&snapshotReadOnly?undefined:onEditSource?async()=>{await sharedTransport.current?.flushText();if(await flushLiveNotes(viewportRef.current))onEditSource(block?.id);}:async()=>{if(await allowSnapshotExit(viewportRef.current))onBack(block?.id);}}/>}
    {homework&&<button type="button" className="mb-preview-back" onClick={async()=>{if(await allowSnapshotExit(viewportRef.current))onBack(block?.id);}}>✎ {ui('Builder')}</button>}
   </div>;
 const lessonHeader=!compactStudentLive&&!scopeKey.startsWith("homework:review:")&&<LessonHeader className="mb-preview-top" data-compact-lesson-header={compactTeacherHeader?'expanded':undefined}
   heading={compactTeacherHeader?{
    title:plan.title,section:stage?.name,cefr:plan.cefr,duration:plan.duration,breadcrumb:previewBreadcrumb,
    titleControl:plan.title,
    extra:<div className="pp149-teacher-header">
    {!unifiedHeader&&!showHeaderSaveProblem&&!finishMessage&&snapshotToolbar}
    {!document.querySelector("#teacher-app #teacher-header")&&<div className="pp-lesson-header-actions" ref={setLessonBuilderTarget}/>}
    </div>
   }:undefined}>
   {!compactTeacherHeader&&(studentMode||!titleInBreadcrumb)&&<div className="mb-preview-heading-row">
    <h1>{plan.title}{studentMode&&stage&&<><span className="mb-preview-crumb-separator" aria-hidden="true">›</span><span className="mb-preview-section-crumb">{stage.name}</span></>}</h1>
    {studentMode&&snapshotToolbar}
    {studentMode&&!homework&&<PreviewControls autoStartAllowed={!snapshotReadOnly} durationMinutes={timerDuration} scopeKey={scopeKey} studentMode={studentMode} liveSessionId={liveSessionId} onNotes={()=>setNotesOpen(true)} followEnabled={followEnabled} studentAway={studentAway} studentPositionKnown={studentPresent&&!!studentExercise} onToggleFollow={()=>{const next=!followEnabled;setFollowEnabled(next);if(next)bringStudentHere();}} onBringHere={()=>{setFollowEnabled(true);bringStudentHere();}} onFillers={toggleFiller} fillersOpen={fillerOpen}/>}
   </div>}
   {!unifiedHeader&&!studentMode&&(!compactTeacherHeader||showHeaderSaveProblem||finishMessage)&&snapshotToolbar}
   {teacherTools}
   {unifiedHeader&&<div className="pp-classroom-live-actions">{startLesson}{snapshotToolbar}{teacherPresence}{sharedIndicator}</div>}
  </LessonHeader>;
 return <PlannedGameContext.Provider value={{seed:gameSeed,live:!!liveSessionId,student:studentMode,readOnly:!!homework?.readOnly||snapshotReadOnly||livePending,states:gameStates,readyIds:studentPresent?remoteBingoReady:[],setReady:setBingoReady,update:changeGame}}><TextImageScope.Provider value={assetScope}><LiveAnswerContext.Provider value={{student:studentMode,vocabularySource:studentMode?(homework&&/^homework:[0-9a-f-]{36}$/i.test(scopeKey)?{kind:'homework',ref:scopeKey.slice(9)}:!homework&&liveSessionId&&snapshotId?{kind:'lesson',ref:liveSessionId,snapshotId}:undefined):undefined,homeworkAssignmentId:studentMode&&homework&&/^homework:[0-9a-f-]{36}$/i.test(scopeKey)?scopeKey.slice(9):undefined,shuffleSeed:liveSessionId||scopeKey,review:scopeKey.startsWith('homework:review:'),readOnly:!!homework?.readOnly||snapshotReadOnly||livePending,enabled:!livePending,values:remoteAnswers,send:sendAnswer,submitIntent:sharedMode?submitShared:undefined,checkBlock:sharedMode?checkShared:undefined,checkedBlocks:sharedMode?checkedBlocks:undefined,reset:homework?.readOnly||snapshotReadOnly?undefined:resetExercise}}><section ref={viewportRef} data-shared-text-flush={sharedMode?'':undefined} onBlurCapture={e=>{if(e.target instanceof HTMLInputElement||e.target instanceof HTMLTextAreaElement)void sharedTransport.current?.flushText();}} onKeyDownCapture={e=>{if(e.key==='Enter'&&!e.nativeEvent.isComposing&&(e.target instanceof HTMLInputElement||e.target instanceof HTMLTextAreaElement&&(e.ctrlKey||e.metaKey)))void sharedTransport.current?.flushText();}} style={{display:"flex",flexDirection:"column"}} className="mb-builder mb-student-preview" data-builder-surface={builderPreview?"preview":undefined} data-sticky-lesson-tools={!studentMode&&!homework&&!scopeKey.startsWith("homework:review:")?"true":undefined} data-snapshot-readonly={serverEnabled&&snapshotReadOnly?'true':undefined} data-snapshot-unsaved={serverEnabled&&(finishingDrafts.current.length>0||(!snapshotReadOnly&&['saving','error','conflict'].includes(progressStatus)))?'true':undefined} data-student-live-compact={compactStudentLive?"true":undefined} data-lesson-inner-scroll={innerLessonScroll?"true":undefined} data-homework-mode={homework?"true":undefined} data-homework-review={scopeKey.startsWith("homework:review:")?"true":undefined} aria-label={ui('Student preview')}>
  {!homework&&<LessonTextMarks marker={marker} session={liveSessionId} snapshot={snapshotId} participant={studentId} token={token} student={studentMode} readOnly={snapshotReadOnly} activity={block?.id||'empty'} filler={fillerOpen}/>}
  <PreviewSelectionActions marker={!studentMode&&!homework&&!snapshotReadOnly&&!finishBusy&&!livePending?marker:undefined} key={block?.id||'empty'} studentMode={studentMode}/>
  {compactStudentLive&&<><PreviewControls calendarLesson={calendarLesson} autoStartAllowed={!snapshotReadOnly} durationMinutes={timerDuration} scopeKey={scopeKey} studentMode liveSessionId={liveSessionId} onNotes={()=>setNotesOpen(true)}/>{studentStatusTarget?studentStatus:sharedIndicator||snapshotToolbar}</>}
  {unifiedHeader?createPortal(<div className="mb-builder mb-student-preview pp-unified-header-inner">{lessonHeader}</div>,unifiedHeader):lessonHeader}{finishBusy&&!studentMode&&<FinishLessonLoader/>}{finishPaused&&<div role="status">{ru?'Завершение занятия…':'Finishing lesson…'}</div>}<div inert={finishPaused||finishBusy||undefined} ref={workspaceRef} className="mb-preview-workspace" data-unified-classroom={unifiedHeader?'true':undefined} style={{flex:innerLessonScroll?"1 1 0":"1 0 auto",alignItems:"stretch"}}>
  {fillerOpen?<article id="activity" className="mb-student-card mb-filler-card"><FillersPanel studentMode={studentMode} live={!!liveSessionId&&!snapshotReadOnly} bingoReadyRound={studentPresent?remoteFillerBingoReady:null} onBingoStartedChange={setFillerBingoReady} state={fillerState} onState={next=>{setFillerState(next);if(studentMode){if(navChannel.current)void navChannel.current.send({type:'broadcast',event:'lesson-navigation',payload:{type:next.kind==='bingo'?'bingo-turn':'memory-turn',state:fillerPayload(next)}});}else syncFiller(true,next);}} onClose={()=>{setFillerOpen(false);syncFiller(false);}}/></article>:block?<article id="activity" className="mb-student-card" key={block.id} data-cover-open={showCover||undefined}>
  {showCover&&!builderPreview&&<div className="pp-cover-page">
   <CoverSlide plan={plan} scope={assetScope}/>
   <button type="button" autoFocus onClick={()=>setShowCover(false)}>{block.title||localizedExerciseType(exerciseLabel(block))} →</button>
  </div>}<div className={"mb-preview-footer"+(innerLessonScroll?" mb-lesson-navigation":"")} style={{marginTop:0,borderTop:0,borderBottom:"1px solid var(--border-color,#ddd)"}}><NavigationArrow direction="previous" disabled={!!builderPreview&&showCover||!canShowCover&&safeIndex===0} onClick={()=>safeIndex===0?setShowCover(true):goIndex(safeIndex-1)}/><div ref={!studentMode&&!homework&&!homeworkPreview&&!historical?setPaceTarget:undefined} className="mb-preview-progress" aria-label={`${builderPreview&&showCover?0:safeIndex+1} / ${steps.length}`}>{steps.map((group,i)=><button type="button" key={group[0].id} className={i===safeIndex&&!(builderPreview&&showCover)?'current':(passedSteps.includes(group[0].id)||(!studentMode&&teacherPassed.includes(group[0].id)))?'passed':''} data-preview-reserve={pendingReserve(group[0])?'true':undefined} aria-current={i===safeIndex&&!(builderPreview&&showCover)?'step':undefined} aria-label={`${i+1}. ${group[0].title.trim()||localizedExerciseType(exerciseLabel(group[0]))}${pendingReserve(group[0])?' · '+t('builder.reserveTeacherOnly'):''} ` .trim()} title={`${i+1}. ${group[0].title.trim()||localizedExerciseType(exerciseLabel(group[0]))}${pendingReserve(group[0])?' · '+t('builder.reserveTeacherOnly'):''}`} onClick={()=>{if(builderPreview&&showCover)setShowCover(false);goIndex(i);}}/>)}</div><NavigationArrow direction="next" disabled={!(builderPreview&&showCover)&&safeIndex===steps.length-1} onClick={()=>{if(builderPreview&&showCover){setShowCover(false);goIndex(0);return;}const id=steps[safeIndex]?.[0]?.id;if(id&&!studentFinishRequest.current&&!snapshotReadOnly&&!livePending&&!revealing){if(snapshotMode&&!studentMode)setTeacherPassed(old=>old.includes(id)?old:[...old,id]);else setPassedSteps(old=>old.includes(id)?old:[...old,id]);}goIndex(safeIndex+1);}}/>{canShowCover&&!builderPreview&&<button type="button" className="pp-cover-button" onClick={()=>setShowCover(true)}>{t('cover.title')}</button>}</div>{builderPreview&&showCover&&<div className="pp-cover-page"><CoverSlide plan={plan} scope={assetScope}/></div>}<div className="mb-student-body" data-reserve-pending={pendingReserve(block)?'true':undefined} data-preview-text-size={textSize} style={{flex:"1 0 auto"}}><div className="mb-preview-text-size" role="group" aria-label="100% / 120% / 140%">{([100,120,140] as const).map(value=><button type="button" key={value} aria-label={`${value}%`} title={`${value}%`} aria-pressed={textSize===value} style={{fontSize:value===100?13:value===120?16:19}} onClick={()=>changeTextSize(value)}>A</button>)}</div>{homework?.readOnly&&<p role="status" className="mb-homework-readonly">{ui("Submitted")} · {ui("Read only")}</p>}{steps[safeIndex].map(element=><section className="mb-combined-element" key={element.id} data-preview-element={element.id} data-preview-reserve={pendingReserve(element)?'true':undefined}>{!isLessonPuzzle(element)&&element.title.trim()&&<h2 className="mb-preview-instruction">{element.title}</h2>}{pendingReserve(element)&&<div className="mb-reserve-preview-bar"><span title={t('builder.reserveTeacherOnly')}>{t('structure.visibilityReserve')} · {element.minutes||0} {t('calendar.minutes')}</span><button type="button" className="mb-reserve-preview-include" title={teacherLiveReserve?({ru:'Показать только на текущем занятии',en:'Reveal in this lesson only',pl:'Pokaż tylko na tej lekcji'}[getLanguage()]):t('builder.reservePreviewHint')} disabled={revealing||snapshotReadOnly||finishBusy} onClick={()=>void revealReserve(element.id)}><ReserveIcon/><span>{t('builder.reservePreviewInclude')}</span></button>{revealError===element.id&&<span role="alert">{{ru:'Не удалось подтвердить показ. Повторите.',en:'Could not confirm reveal. Retry.',pl:'Nie udało się potwierdzić. Ponów.'}[getLanguage()]}</span>}</div>}{!studentMode&&element.teacherNote?.trim()&&<TeacherNoteText key={element.id} block={element}/>}<LiveAnswerBlock.Provider value={element.id}><ReviewExercise key={element.id} readOnly={livePending||((!!homework?.readOnly||snapshotReadOnly)&&!isVocabularyList(element)&&element.type!=='video')}><ExercisePresentation key={String(remoteAnswers[element.id+':reset-epoch']||'initial')} block={element} assetScope={assetScope} teacherHints={!studentMode&&teacherHints}/></ReviewExercise></LiveAnswerBlock.Provider></section>)}</div>
  <div className={"mb-preview-footer"+(innerLessonScroll?" mb-lesson-navigation":"")} style={{marginTop:"auto"}}><NavigationArrow direction="previous" disabled={!!builderPreview&&showCover||!canShowCover&&safeIndex===0} onClick={()=>safeIndex===0?setShowCover(true):goIndex(safeIndex-1)}/><div className="mb-preview-progress" aria-label={`${builderPreview&&showCover?0:safeIndex+1} / ${steps.length}`}>{steps.map((group,i)=><button type="button" key={group[0].id} className={i===safeIndex&&!(builderPreview&&showCover)?'current':(passedSteps.includes(group[0].id)||(!studentMode&&teacherPassed.includes(group[0].id)))?'passed':''} data-preview-reserve={pendingReserve(group[0])?'true':undefined} aria-current={i===safeIndex&&!(builderPreview&&showCover)?'step':undefined} aria-label={`${i+1}. ${group[0].title.trim()||localizedExerciseType(exerciseLabel(group[0]))}${pendingReserve(group[0])?' · '+t('builder.reserveTeacherOnly'):''} ` .trim()} title={`${i+1}. ${group[0].title.trim()||localizedExerciseType(exerciseLabel(group[0]))}${pendingReserve(group[0])?' · '+t('builder.reserveTeacherOnly'):''}`} onClick={()=>{if(builderPreview&&showCover)setShowCover(false);goIndex(i);}}/>)}</div><NavigationArrow direction="next" disabled={!(builderPreview&&showCover)&&safeIndex===steps.length-1} onClick={()=>{if(builderPreview&&showCover){setShowCover(false);goIndex(0);return;}const id=steps[safeIndex]?.[0]?.id;if(id&&!studentFinishRequest.current&&!snapshotReadOnly&&!livePending&&!revealing){if(snapshotMode&&!studentMode)setTeacherPassed(old=>old.includes(id)?old:[...old,id]);else setPassedSteps(old=>old.includes(id)?old:[...old,id]);}goIndex(safeIndex+1);}}/>{canShowCover&&!builderPreview&&<button type="button" className="pp-cover-button" onClick={()=>setShowCover(true)}>{t('cover.title')}</button>}</div></article>:<article className="mb-student-card mb-preview-empty-card"><div className="mb-student-body"><p>{ui('Choose an exercise or add your first one. No planning form is required.')}</p></div></article>}
 {!studentMode&&<>{innerLessonScroll&&<NotesWidthHandle/>}{compactTeacherHeader?<div className="pp-teacher-video-rail">{deviceCheckAvailable?<div className="pp149-student-call pp149-teacher-call"><LessonVideoPanel key={`video:${videoLessonId}`} role="teacher" ownName="Teacher" peerName={studentName||'Student'} admit={videoEnabled?admitVideo:undefined} finished={finished}/></div>:unifiedHeader&&<LessonVideoPlaceholder/>}<PreviewNotes readOnly={snapshotReadOnly} key={liveSessionId||scopeKey} liveSessionId={liveSessionId} scopeKey={scopeKey} open={notesOpen} onClose={()=>setNotesOpen(false)}/></div>:<PreviewNotes readOnly={snapshotReadOnly} key={liveSessionId||scopeKey} liveSessionId={liveSessionId} scopeKey={scopeKey} open={notesOpen} onClose={()=>setNotesOpen(false)}/>}</>}</div></section></LiveAnswerContext.Provider></TextImageScope.Provider></PlannedGameContext.Provider>;
}


/** One shared presentation path for Preview, Live Classroom and Homework. */
export function ExerciseInstructions({block}:{block:Block}){
 const value=block.instructions||'';
 if(!value.trim())return null;
 // Legacy lessons may have copied the same instruction into the body or title.
 const normalize=(text:string)=>text.trim().replace(/\s+/g,' ');
 const firstLine=block.content.trim().split(/\r?\n/,1)[0]||'';
 if(normalize(value)===normalize(block.title)||normalize(value)===normalize(firstLine))return null;
 return <div className="mb-student-text mb-exercise-instructions" style={{marginBottom:8}}>
  <LiveAnswerBlock.Provider value={block.id+':instructions'}><FormattedText text={value} html={formatOf(block,'instructions',value)}/></LiveAnswerBlock.Provider>
 </div>;
}

/** Teacher-only local disclosure. Static sanitized formatting; no answer controls or shared writes. */
export function TeacherNoteText({block}:{block:Block}){
 const [open,setOpen]=useState(false);
 const raw=block.teacherNote||'';
 const html=formatOf(block,'teacherNote',raw);
 const value=teacherNoteDisplayText(raw,html);
 const rich=open?teacherNotePreviewHtml(raw,html):undefined;
 if(!value)return null;
 return <aside className="mb-preview-teacher-note mb-preview-teacher-note-foldable" data-note-expanded={open?'true':undefined} aria-label={t('exercise.teacherNote')}>
  <button type="button" className="mb-preview-teacher-note-toggle mb-teacher-note-toggle" aria-expanded={open} aria-label={t('exercise.teacherNote')} title={t('exercise.teacherNote')} onClick={()=>setOpen(v=>!v)}>
   <span className="mb-preview-teacher-note-heading"><span className="mb-teacher-note-icon" aria-hidden="true"><svg aria-hidden="true" width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><path d="M8 3h13v13h-9M15 7h3m-3 4h3M3 21v-4a4 4 0 0 1 4-4h5l4-4"/><circle cx="7" cy="8" r="3"/></svg></span>{!open&&<span className="mb-teacher-note-summary">{value.replace(/\s+/g,' ')}</span>}</span>
  </button>
  {open&&(rich!==undefined?<div className="mb-teacher-note-text mb-teacher-note-rich" dangerouslySetInnerHTML={{__html:rich}}/>:<div className="mb-teacher-note-text">{value}</div>)}
 </aside>;
}
