import {StudentPreview} from './StudentPreview';
import {DiagnosticDropdown} from './DiagnosticDropdown';
import {DiagnosticCatalog,type CatalogPath} from './DiagnosticCatalog';
import {AudioAttachment} from './DiagnosticAudio';
import {retainDiagnosticAudio,type AudioIndex} from './audioIndex';
import {useTrashMove} from '../materials/MaterialTrash';
import {useEffect,useId,useLayoutEffect,useRef,useState,type ReactNode} from 'react';
import {dateLocale,t,useLanguage} from '../i18n';
import {NavigationArrow} from '../builder/ExercisePreview';
import {ExchangeActionIcon} from '../ui/ExchangeActionIcon';
import {TypeIcon} from '../builder/ExerciseTypeSelect';
import {editQuestion} from './questionText';
import {DiagnosticExerciseView} from './DiagnosticExerciseView';
import {supabase} from '../supabase';
import {appDialog,type DraftExitDetail} from '../ui/appDialog';
import {
  inspectDiagnostic,parseDiagnostic,serializeDiagnostic,
  type Exercise,type DiagnosticIssue,type DiagnosticPackage,type DiagnosticTest,type UnitKind,
} from './model';
import {diagnosticTeacher,downloadDiagnostic,type MaterialSummary,type SavedDiagnostic} from './teacherApi';
import aiGuide from '../../../docs/diagnostic-ai-guide.md?raw';
import './diagnostics.css';

const isChoice = (kind:UnitKind)=>kind==='choice'||kind==='inline-choice';
const issueLabels = {
  invalid:'diagnostic.invalid',duplicate:'diagnostic.duplicate',reference:'diagnostic.reference',
  unclassified:'diagnostic.unclassified',unverified:'diagnostic.unverified',noTopics:'diagnostic.noTopics',
} as const;
const confirmDiscard = async ()=>await appDialog(t('diagnostic.materials'),t('diagnostic.discard'),[
  {value:'cancel',label:t('common.cancel')},{value:'discard',label:t('diagnostic.remove'),primary:true},
])==='discard';

function Issues({issues}:{issues:DiagnosticIssue[]}) {
  issues=issues.filter(issue=>issue.code!=='unverified');
  if (!issues.length) return null;
  return <ul className="pp-diagnostic-issues">{issues.map(({path,code},i)=><li key={i}>{t(issueLabels[code])} <code>{path}</code></li>)}</ul>;
}

function DiagnosticAIInstructions(){
  const language=useLanguage();
  const labels={
    en:{button:'AI Instructions',md:'Download AI instructions (.md)',zip:'Download full kit (.zip)',link:'Copy link for AI',text:'Copy instruction text',copied:'Copied',manual:'Copy manually'},
    ru:{button:'AI-инструкции',md:'Скачать AI-инструкцию (.md)',zip:'Скачать полный комплект (.zip)',link:'Копировать ссылку для ИИ',text:'Копировать текст инструкции',copied:'Скопировано',manual:'Скопируйте вручную'},
    pl:{button:'Instrukcje AI',md:'Pobierz instrukcję AI (.md)',zip:'Pobierz pełny pakiet (.zip)',link:'Kopiuj link dla AI',text:'Kopiuj tekst instrukcji',copied:'Skopiowano',manual:'Skopiuj ręcznie'},
  }[language];
  const root=useRef<HTMLDivElement>(null),trigger=useRef<HTMLButtonElement>(null);
  const [open,setOpen]=useState(false),[copied,setCopied]=useState(false),[manual,setManual]=useState('');
  const id=useId();
  const base=location.hostname==='ttsnmrz-cmd.github.io'&&location.pathname.startsWith('/profiprofit-staging/')?'/profiprofit-staging/diagnostics/ai/diagnostics/':'/ai/diagnostics/';
  const md=new URL(base+'diagnostic-ai-guide.md',location.origin).href;
  const close=()=>{setOpen(false);trigger.current?.focus();};
  useEffect(()=>{
    if(!open)return;
    const outside=(event:PointerEvent)=>{if(!root.current?.contains(event.target as Node))setOpen(false);};
    document.addEventListener('pointerdown',outside);
    return ()=>document.removeEventListener('pointerdown',outside);
  },[open]);
  async function copy(value:string){
    try{await navigator.clipboard.writeText(value);setCopied(true);close();}
    catch{setManual(value);}
  }
  return <div ref={root} className="pp-diagnostic-ai-menu" onBlur={event=>{if(!event.currentTarget.contains(event.relatedTarget))setOpen(false);}}
    onKeyDown={event=>{if(open&&event.key==='Escape'){event.preventDefault();event.stopPropagation();close();}}}>
    <button type="button" ref={trigger} aria-expanded={open} aria-controls={id} onClick={()=>{setCopied(false);setManual('');setOpen(!open);}}>{labels.button} <span aria-hidden="true">▾</span></button>
    <div id={id} className="pp-diagnostic-ai-actions" hidden={!open}>
      <button type="button" onClick={()=>{downloadDiagnostic(aiGuide,'diagnostic-ai-guide.md','text/markdown;charset=utf-8');close();}}>{labels.md}</button>
      <a href={base+'profiprofit-diagnostic-ai-kit.zip'} download="profiprofit-diagnostic-ai-kit.zip" onClick={close}>{labels.zip}</a>
      <button type="button" onClick={()=>void copy(md)}>{labels.link}</button>
      <button type="button" onClick={()=>void copy(aiGuide)}>{labels.text}</button>
      {manual&&<label>{labels.manual}<textarea readOnly autoFocus rows={3} value={manual} onFocus={event=>event.target.select()}/></label>}
    </div>
    {copied&&<span role="status" className="pp-diagnostic-ai-copied">{labels.copied}</span>}
  </div>;
}

function DiagnosticImportDialog({replacing,onClose,onImport}:{replacing:boolean;onClose:()=>void;onImport:(value:DiagnosticPackage)=>void|Promise<void>}){
  const locale=useLanguage();
  const labels={
    en:{title:'Import diagnostic test',replace:'Import revised diagnostic test',upload:'Upload file or paste JSON',file:'JSON file',paste:'Or paste JSON',validate:'Validate',validated:'Validated',import:'Import',preview:'Preview replacement',notice:'Replaces the open test after Save test. Existing assigned attempts stay unchanged.',checked:'Exercises checked',reviewTitle:'Review AI-generated answers',reviewText:'The JSON format is valid. Please check the exercises and answer key yourself before assigning this test.'},
    ru:{title:'Импорт диагностического теста',replace:'Импорт исправленного теста',upload:'Загрузите файл или вставьте JSON',file:'Файл JSON',paste:'Или вставьте JSON',validate:'Проверить',validated:'Проверено',import:'Импортировать',preview:'Предпросмотр замены',notice:'Тест будет заменён после сохранения. Уже назначенные попытки не изменятся.',checked:'Проверено упражнений',reviewTitle:'Проверьте ответы ИИ',reviewText:'Формат JSON корректен. Перед назначением теста самостоятельно проверьте задания и правильные ответы.'},
    pl:{title:'Import testu diagnostycznego',replace:'Import poprawionego testu',upload:'Wczytaj plik lub wklej JSON',file:'Plik JSON',paste:'Lub wklej JSON',validate:'Sprawdź',validated:'Sprawdzono',import:'Importuj',preview:'Podgląd zamiany',notice:'Test zostanie zastąpiony po zapisie. Przypisane próby pozostaną bez zmian.',checked:'Sprawdzone ćwiczenia',reviewTitle:'Sprawdź odpowiedzi AI',reviewText:'Format JSON jest poprawny. Przed przypisaniem testu samodzielnie sprawdź ćwiczenia i poprawne odpowiedzi.'},
  }[locale];
  const ref=useRef<HTMLDialogElement>(null),generation=useRef(0);
  const titleId=useId();
  const [text,setText]=useState('');
  const [result,setResult]=useState<ReturnType<typeof parseDiagnostic>|null>(null);
  const [reading,setReading]=useState(false),[submitting,setSubmitting]=useState(false);
  useEffect(()=>{const dialog=ref.current;dialog?.showModal();return ()=>{generation.current++;dialog?.close();};},[]);
  const close=()=>{if(!submitting)onClose();};
  const change=(value:string)=>{generation.current++;setText(value);setResult(null);setReading(false);};
  return <dialog ref={ref} className="mb-dialog pp-exchange-dialog pp-diagnostic-import-dialog" aria-labelledby={titleId} onCancel={event=>{event.preventDefault();close();}}>
    <div className="pp-import-heading"><h2 id={titleId}>{replacing?labels.replace:labels.title}</h2><DiagnosticAIInstructions/></div>
    <fieldset disabled={submitting}>
      <h3 className="pp-import-step" data-import-step={1}><span>1</span>{labels.upload}</h3>
      <label>{labels.file}<input type="file" accept=".json,application/json" onChange={async event=>{
        const file=event.target.files?.[0];if(!file)return;
        const run=++generation.current;setText('');setResult(null);setReading(true);
        try{if(file.size>256*1024)throw Error();const value=await file.text();if(run===generation.current)setText(value);}
        catch{if(run===generation.current)setResult({package:null,errors:[{path:'$',code:'invalid'}],warnings:[]});}
        finally{if(run===generation.current)setReading(false);}
      }}/></label>
      <label>{labels.paste}<textarea rows={5} value={text} onChange={event=>change(event.target.value)}/></label>
      <h3 className="pp-import-step" data-import-step={2}><span>2</span>{labels.validate}</h3>
      <button type="button" className="pp-import-validate" disabled={reading||!text.trim()} onClick={()=>{const checked=parseDiagnostic(text);setResult(checked);if(checked.package&&checked.warnings.some(issue=>issue.code==='unverified'))void appDialog(labels.reviewTitle,labels.reviewText,[{value:'ok',label:'OK',primary:true}],'ok');}}>{labels.validate}</button>
      {result?.package&&<div className="pp-import-validation-result" role="status"><div className="pp-import-validated"><strong>✓ {labels.validated}</strong><span>{labels.checked}: {result.package.test.exercises.length}</span></div></div>}
      {result&&<Issues issues={[...result.errors,...result.warnings]}/>}
      <h3 className="pp-import-step" data-import-step={3}><span>3</span>{labels.import}</h3>
      {replacing&&<p>{labels.notice}</p>}
    </fieldset>
    <footer className="mb-dialog-actions"><button type="button" disabled={submitting} onClick={close}>{t('common.cancel')}</button><button type="button" className="primary" disabled={!result?.package||submitting||reading} onClick={async()=>{if(!result?.package)return;setSubmitting(true);try{await onImport(result.package);}finally{setSubmitting(false);}}}>{replacing?labels.preview:labels.import}</button></footer>
  </dialog>;
}

function Editor({studentPreview,onReturn,onList,initialExercise,test,settingsOpen,showOverlay,onDescriptionChange,onExerciseChange,audio,onAudio,onUploading}:{studentPreview:boolean;onList:()=>void;onReturn:()=>void;initialExercise?:string;onExerciseChange:(exercise:Exercise)=>void;audio?:AudioIndex;onAudio:(value:AudioIndex)=>void;onUploading:(value:boolean)=>void;test:DiagnosticTest;settingsOpen:boolean;showOverlay:boolean;onDescriptionChange:(description:string)=>void}) {
  const language=useLanguage();
  const labels={
    en:{edit:'Edit questions and options',question:'Question',option:'Option',settings:'Topics and rules',description:'Description (optional)',select:'Select an exercise',aspect:'Tested aspect',unclassified:'Not classified',correct:'Correct answer',rules:'Topics and rules'},
    ru:{edit:'Изменить вопросы и варианты',question:'Вопрос',option:'Вариант',settings:'Темы и правила',description:'Описание (необязательно)',select:'Выберите упражнение',aspect:'Проверяемый аспект',unclassified:'Тема не указана',correct:'Правильный ответ',rules:'Темы и правила'},
    pl:{edit:'Edytuj pytania i opcje',question:'Pytanie',option:'Opcja',settings:'Tematy i reguły',description:'Opis (opcjonalnie)',select:'Wybierz ćwiczenie',aspect:'Sprawdzany aspekt',unclassified:'Brak tematu',correct:'Poprawna odpowiedź',rules:'Tematy i reguły'},
  }[language];
  const [selectedId,setSelectedId]=useState(initialExercise??test.exercises[0]?.id??'');
  const [previewAnswers,setPreviewAnswers]=useState<Record<string,string>>({});
  const previewTop=useRef<HTMLDivElement>(null);
  const pendingScroll=useRef(false);
  const scrollToTop=()=>previewTop.current?.scrollIntoView({block:'start',behavior:'auto'});
  const selectExercise=(id:string)=>{if(id===selectedId){scrollToTop();return;}pendingScroll.current=true;setSelectedId(id);setPreviewAnswers({});};
  useLayoutEffect(()=>{if(pendingScroll.current){pendingScroll.current=false;scrollToTop();}},[selectedId]);
  const currentExercise=test.exercises.find(exercise=>exercise.id===selectedId)??test.exercises[0];
  const activeIndex=currentExercise?test.exercises.indexOf(currentExercise):0;
  const topicNames=new Map(test.topics.map(topic=>[topic.id,topic.title.trim()||topic.number]));
  const unitById=new Map(currentExercise?.units.map(unit=>[unit.id,unit])??[]);
  const topicsFor=(units:{id:string}[],sentenceTopicIds?:string[])=>{
    const inherited=sentenceTopicIds??currentExercise?.topicIds??[];
    const ids=[...new Set(units.length?units.flatMap(unit=>unitById.get(unit.id)?.topicIds??inherited):inherited)];
    return ids.map(id=>topicNames.get(id)).filter((name):name is string=>!!name);
  };
  const exerciseNavigation=(bottom=false)=>test.exercises.length>0?(<nav className={"pp-tests-step-nav pp-diagnostic-teacher-nav"+(bottom?" pp-tests-step-nav-bottom":"")} aria-label={t('diagnostic.exercises')}>
            <NavigationArrow direction="previous" disabled={activeIndex<=0} onClick={()=>selectExercise(test.exercises[activeIndex-1].id)}/>
            <div className="pp-tests-step-track" role="group" aria-label={(activeIndex+1)+' / '+test.exercises.length}>
              {test.exercises.map((exercise,index)=><button type="button" key={exercise.id} className={index===activeIndex?'current':''} aria-current={index===activeIndex?'step':undefined} aria-label={t('diagnostic.exercise')+' '+exercise.number} title={t('diagnostic.exercise')+' '+exercise.number} onClick={()=>selectExercise(exercise.id)}/>)}
            </div>
            <span className="pp-tests-step-count" aria-hidden="true">{activeIndex+1}/{test.exercises.length}</span>
            <NavigationArrow direction="next" disabled={activeIndex>=test.exercises.length-1} onClick={()=>selectExercise(test.exercises[activeIndex+1].id)}/>
          </nav>):null;
  return <>
    {studentPreview&&currentExercise&&<StudentPreview test={test} initialIndex={activeIndex} audio={audio} onReturn={onReturn} onList={onList}/>}
    {settingsOpen&&<section className="pp-diagnostic-section pp-diagnostic-topics-panel">
      <h3>{labels.rules}</h3>
      <label className="pp-diagnostic-field">{labels.description}<textarea rows={2} maxLength={2000} value={test.description??''} onChange={event=>onDescriptionChange(event.target.value)}/></label>
      <table className="pp-diagnostic-topics-table">
        <thead><tr><th scope="col">{t('diagnostic.topic')}</th><th scope="col">{t('diagnostic.rule')}</th></tr></thead>
        <tbody>{test.topics.map(topic=><tr key={topic.id}><th scope="row">{topic.number} {topic.title}</th><td><div>{topic.rule}</div>{topic.example.trim()&&<em>{topic.example}</em>}</td></tr>)}</tbody>
      </table>
      {[...new Set(test.topics.map(topic=>topic.source.trim()).filter(Boolean))].map((source,index)=><p key={source} className="pp-diagnostic-topic-source">{index===0&&<strong>{t('diagnostic.source')}: </strong>}{source}</p>)}
    </section>}
    <div ref={previewTop} className="pp-diagnostic-edit-panel pp-diagnostic-full-preview pp-diagnostic-teacher-nav-host">
          {exerciseNavigation()}
        {currentExercise?<div className="pp-diagnostic-stack">
          <details key={currentExercise.id} className="pp-diagnostic-copy">
            <summary>{labels.edit}</summary>
            {currentExercise.units.map(unit=><div key={unit.id} className="pp-diagnostic-fields">
              <label className="pp-diagnostic-field">{labels.question} {unit.number}
                <textarea rows={2} maxLength={5000} value={unit.prompt}
                  onChange={event=>onExerciseChange(editQuestion(currentExercise,unit.id,event.target.value))}/>
              </label>
              {unit.options?.map((option,index)=><label key={option.id} className="pp-diagnostic-field">
                {labels.option} {unit.number}.{index+1}
                <input type="text" maxLength={500} value={option.label}
                  onChange={event=>onExerciseChange(editQuestion(currentExercise,unit.id,event.target.value,option.id))}/>
              </label>)}
            </div>)}
          </details>
          <div className="pp-diagnostic-teacher-preview">
            <div className="pp-student-tests">
              <div className="pp-tests-body">
                <DiagnosticExerciseView key={currentExercise.id} exercise={{...currentExercise,units:currentExercise.units.map(unit=>({...unit,choiceCount:isChoice(unit.kind)?unit.key?.accepted.length:undefined}))}}
                  audio={!studentPreview&&<AudioAttachment exerciseId={currentExercise.id} audio={audio} onChange={onAudio} onUploading={onUploading}/>}
                  valueFor={unit=>previewAnswers[unit.id]??''}
                  onChange={(id,answer)=>setPreviewAnswers(previous=>({...previous,[id]:answer}))}
                  teacher={showOverlay?{topicsFor,acceptedFor:unit=>unitById.get(unit.id)?.key?.accepted??[],unclassified:labels.unclassified,correctAnswer:labels.correct,aspectLabel:labels.aspect}:undefined}/>
              </div>
            </div>
          </div>
        </div>:<p className="pp-diagnostic-meta">{labels.select}</p>}
      {test.exercises.length>1&&exerciseNavigation(true)}
    </div>
  </>;
}

function Assignment({id,revision,user}:{id:string;revision:number;user:string}) {
  const [students,setStudents] = useState<{id:string;name:string}[]|null>(null);
  const [student,setStudent] = useState('');
  const [message,setMessage] = useState('');
  const [busy,setBusy] = useState(false);
  const request = useRef<string|null>(null);
  useEffect(()=>{
    let active = true;
    void supabase.from('students').select('id,name').eq('teacher_id',user).eq('archived',false).order('name').then(({data,error})=>{
      if (!active) return;
      if (error) setMessage(t('diagnostic.studentFailed'));
      else setStudents(data??[]);
    });
    return ()=>{active=false;};
  },[user]);
  return <form className="pp-diagnostic-actions pp-diagnostic-assignment" onSubmit={async event=>{
    event.preventDefault();
    if (busy||!student) return;
    setBusy(true);
    setMessage('');
    request.current ??= crypto.randomUUID();
    try {
      await diagnosticTeacher(supabase,'assign',{p_id:id,p_student_id:student,p_payload:{requestId:request.current,revision}});
      setMessage(t('diagnostic.assignedSuccess'));
      setStudent('');
      request.current=null;
    } catch (error) {
      setMessage(t((error as {code?:string})?.code==='PT409'?'diagnostic.materialConflict':'diagnostic.studentFailed'));
    }
    finally {setBusy(false);}
  }}>
    <DiagnosticDropdown label={t('diagnostic.student')} disabled={busy||!students?.length}
      value={student} onChange={value=>{setStudent(value);request.current=null;}}
      options={[['',t(students?.length===0?'diagnostic.noStudents':'diagnostic.chooseStudent')],
        ...(students??[]).map((row):[string,string]=>[row.id,row.name])]}/>
    <button type="submit" disabled={busy||!student}>{t('diagnostic.assign')}</button>
    {message&&<span role="status">{message}</span>}
  </form>;
}

export function DiagnosticMaterials({user,onBackToMaterials,tabs}:{user:string;onBackToMaterials?:()=>void;tabs?:ReactNode}) {
  const [catalog,setCatalog]=useState(false);
  const [path,setPath]=useState<CatalogPath>({language:'',aspect:'all'});
  const [initialExercise,setInitialExercise]=useState<string>();
  const [rows,setRows] = useState<MaterialSummary[]|null>(null);
  const [draft,setDraft] = useState<SavedDiagnostic|null>(null);
  const [dirty,setDirty] = useState(false);
  const [previewVersion,setPreviewVersion]=useState(0);
  const [showIssues,setShowIssues] = useState(false);
  const [importOpen,setImportOpen] = useState(false);
  const [replaceOpen,setReplaceOpen] = useState(false);
  const [settingsOpen,setSettingsOpen]=useState(false);
  const [studentPreview,setStudentPreview]=useState(false);
  const [showOverlay,setShowOverlay]=useState(true);
  const language=useLanguage();
  const replaceLabels={en:{open:'Import revised JSON',apply:'Preview replacement',notice:'Replaces the open test after Save test. Existing assigned attempts stay unchanged.'},ru:{open:'Импорт исправленного JSON',apply:'Предпросмотр замены',notice:'Открытый тест будет заменён после сохранения. Уже назначенные попытки не изменятся.'},pl:{open:'Import poprawionego JSON',apply:'Podgląd zamiany',notice:'Otwarty test zostanie zastąpiony po zapisie. Przypisane próby pozostaną bez zmian.'}}[language];
  const [busy,setBusy] = useState(false);
  const [message,setMessage] = useState('');
  const [loadVersion,reload] = useState(0);
  const trash=useTrashMove('diagnostic',()=>reload(value=>value+1));
  useEffect(()=>{
    if (!dirty) return;
    const request = (event:Event)=>{
      (event as CustomEvent<DraftExitDetail>).detail.waitUntil(busy?Promise.resolve(false):confirmDiscard());
    };
    const beforeUnload = (event:BeforeUnloadEvent)=>{event.preventDefault();};
    window.addEventListener('profiprofit:resolve-draft-exit',request);
    window.addEventListener('beforeunload',beforeUnload);
    return ()=>{
      window.removeEventListener('profiprofit:resolve-draft-exit',request);
      window.removeEventListener('beforeunload',beforeUnload);
    };
  },[dirty,busy]);
  useEffect(()=>{
    let active=true;
    void diagnosticTeacher<MaterialSummary[]>(supabase,'list').then(value=>{if(active)setRows(value);},()=>{
      if(active)setMessage(t('diagnostic.studentFailed'));
    });
    return ()=>{active=false;};
  },[user,loadVersion]);
  const start = (value:DiagnosticPackage)=>{
    setShowOverlay(true);
    setInitialExercise(undefined);
    setDraft({id:crypto.randomUUID(),revision:0,package:value});
    setDirty(true);
    setShowIssues(false);
    setMessage('');
  };
  const act = async (action:()=>Promise<void>)=>{
    if (busy) return;
    setBusy(true);
    setMessage('');
    try {await action();}
    catch (error) {setMessage(t((error as {code?:string})?.code==='PT409'?'diagnostic.materialConflict':'diagnostic.studentFailed'));}
    finally {setBusy(false);}
  };
  const backToList=async()=>{
    setStudentPreview(false);
    if(dirty&&!await confirmDiscard())return;
    setDraft(null);
    setDirty(false);
    setMessage('');
    setReplaceOpen(false);
    setSettingsOpen(false);
  };
  const openMaterial=(id:string,exercise?:string)=>void act(async()=>{
    const saved=await diagnosticTeacher<SavedDiagnostic>(supabase,'get',{p_id:id});
    if(exercise&&!saved.package.test.exercises.some(e=>e.id===exercise))throw {code:'PT409'};
    setInitialExercise(exercise);
    setDraft(saved);
    setShowOverlay(true);
    setDirty(false);
    setShowIssues(false);
  });
  const validation = draft&&inspectDiagnostic(draft.package);
  const replaceImport=async(value:DiagnosticPackage)=>{
    if(!draft||dirty&&!await confirmDiscard())return;
    if(value.test.description===undefined&&draft.package.test.description!==undefined)value={...value,test:{...value.test,description:draft.package.test.description}};
    setDraft({...draft,package:value,audio:retainDiagnosticAudio(draft.package.test,value.test,draft.audio)});
    setPreviewVersion(count=>count+1);
    setDirty(true);setShowIssues(false);setReplaceOpen(false);
  };
  const changeTest=(test:DiagnosticTest)=>{
    setDraft(previous=>previous&&({...previous,package:{...previous.package,test}}));
    setMessage('');
    setDirty(true);
  };
  const catalogTabs=rows&&rows.length>0&&<div className="dc-tabs">
      <button disabled={busy} aria-pressed={!catalog} onClick={()=>setCatalog(false)}>{t('diagnostic.catalog.tests')}</button>
      <button disabled={busy} aria-pressed={catalog} onClick={()=>setCatalog(true)}>{t('diagnostic.catalog.open')}</button>
    </div>;
  let body:ReactNode;
  if (draft) body=<>
    <div className="pp-diagnostic-topbar">
      {!dirty&&<Assignment key={draft.id+':'+draft.revision} id={draft.id} revision={draft.revision} user={user}/>}
      <div className="pp-diagnostic-actions pp-diagnostic-top-actions">
      <button type="button" className="pp-diagnostic-as-student" aria-haspopup="dialog"
        disabled={busy||!draft.package.test.exercises.length} onClick={()=>setStudentPreview(true)}>
        {{en:'Preview',ru:'Предпросмотр',pl:'Podgląd'}[language]}
      </button>
      <button type="button" className="pp-diagnostic-hints" aria-pressed={showOverlay}
        disabled={busy} onClick={()=>setShowOverlay(value=>!value)}>
        <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M9 18h6m-5 4h4M8 15c0-2-3-3-3-7a7 7 0 1 1 14 0c0 4-3 5-3 7l-.5 1h-7z"/></svg>
        {{en:'Answers',ru:'Ответы',pl:'Odpowiedzi'}[language]}
      </button>
      {dirty&&<button type="button" className="pp-diagnostic-primary" disabled={busy} onClick={()=>{
        setShowIssues(true);
        if (!validation?.package) return;
        void act(async()=>{
          const saved = await diagnosticTeacher<SavedDiagnostic>(supabase,'save',{
            p_id:draft.id,p_payload:{revision:draft.revision,package:draft.package,...(draft.audio?{audio:draft.audio}:{})},
          });
          setDraft(saved);
          setDirty(false);
          setMessage(t('diagnostic.saved'));
          setRows(previous=>[{id:saved.id,title:saved.package.test.title,updatedAt:new Date().toISOString()},
            ...(previous??[]).filter(row=>row.id!==saved.id)]);
        });
      }}>{t('diagnostic.save')}</button>}
      <button type="button" className="mb-exchange-action mb-import-action pp-diagnostic-toolbar-icon" title={replaceLabels.open} aria-label={replaceLabels.open} disabled={busy} aria-expanded={replaceOpen} onClick={()=>{setReplaceOpen(true);}}><ExchangeActionIcon kind="import"/></button>
      <button type="button" className="mb-exchange-action mb-export-action pp-diagnostic-toolbar-icon" aria-label={t('diagnostic.export')} title={t('diagnostic.export')} disabled={busy} onClick={()=>{
        if (!validation?.package) {setShowIssues(true);return;}
        downloadDiagnostic(serializeDiagnostic(validation.package),(draft.package.test.title.trim().replace(/[^\p{L}\p{N}_.-]+/gu,'-').slice(0,100)||'profiprofit-diagnostic')+'.json');
      }}><ExchangeActionIcon kind="export"/></button>
      <button type="button" className="mb-builder-settings-toggle pp-diagnostic-toolbar-icon" aria-label={t('diagnostic.topics')} title={t('diagnostic.topics')} aria-pressed={settingsOpen} onClick={()=>setSettingsOpen(value=>!value)}><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 2h2l.6 2.4 2 .9 2.2-1.1 1.4 1.4-1.1 2.2.9 2 2.4.6v2l-2.4.6-.9 2 1.1 2.2-1.4 1.4-2.2-1.1-2 .9L14 22h-2l-.6-2.4-2-.9-2.2 1.1-1.4-1.4 1.1-2.2-.9-2L3.6 14v-2l2.4-.6.9-2-1.1-2.2 1.4-1.4 2.2 1.1 2-.9L12 2Z" transform="translate(-.6 -.4)"/><circle cx="12" cy="12" r="3"/></svg></button>
      </div>
    </div>
    {replaceOpen&&<DiagnosticImportDialog replacing onClose={()=>setReplaceOpen(false)} onImport={replaceImport}/>}
    {validation&&<Issues issues={[...(showIssues?validation.errors:[]),...validation.warnings]}/>}
    <fieldset className="pp-diagnostic-editor" disabled={busy}><Editor onList={backToList} studentPreview={studentPreview} onReturn={()=>setStudentPreview(false)} initialExercise={initialExercise} key={draft.id+':'+draft.revision+':'+previewVersion} test={draft.package.test}
      audio={draft.audio} onUploading={setBusy} onAudio={audio=>{
        setDraft(previous=>previous&&({...previous,audio}));
        setDirty(true);
        setMessage('');
      }} settingsOpen={settingsOpen} showOverlay={showOverlay} onDescriptionChange={description=>changeTest({...draft.package.test,description})}
      onExerciseChange={edited=>changeTest({...draft.package.test,exercises:draft.package.test.exercises.map(
        exercise=>exercise.id===edited.id?edited:exercise
      )})}/></fieldset>
  </>;
  else body=<>

    {importOpen&&<DiagnosticImportDialog replacing={false} onClose={()=>setImportOpen(false)} onImport={value=>{start(value);setImportOpen(false);}}/>}
    {rows===null&&!message&&<p role="status">{t('common.loading')}</p>}
    {rows===null&&message&&<button type="button" onClick={()=>{setMessage('');reload(value=>value+1);}}>{t('diagnostic.tryAgain')}</button>}
    {rows?.length===0&&<p>{t('diagnostic.empty')}</p>}
    {catalog&&rows?.length?<DiagnosticCatalog tabs={catalogTabs} path={path} navigate={setPath} busy={busy} open={openMaterial}/>:<>{catalogTabs}<div className="pp-diagnostic-material-list">{rows?.map(row=><div className="pp-diagnostic-trash-row" key={row.id}><button type="button" disabled={busy||trash.busy}onClick={()=>openMaterial(row.id)}><TypeIcon type="multiple_choice"/><strong>{row.title}</strong><time dateTime={row.updatedAt}>{new Date(row.updatedAt).toLocaleDateString(dateLocale())}</time><span aria-hidden="true">›</span></button>
      <button type="button" className="ml-trash-danger" disabled={busy||trash.busy} onClick={()=>trash.move(row.id)}>{t('trash.move')}</button>
    </div>)}</div></>}
  </>;
  return <section className="pp-diagnostic pp-diagnostic-stack pp-diagnostic-materials" aria-busy={busy||undefined}>
    {!draft?<div className="ml-title-row ml-root-title-row pp-diagnostic-library-header">
      <div><h1>{t('navigation.materials')}</h1>{rows&&<p>{{en:'Tests',ru:'Тесты',pl:'Testy'}[language]}: {rows.length}</p>}</div>
      {tabs}
      <div className="ml-actions ml-library-actions"><button type="button" className="ml-import-icon" aria-label={t('diagnostic.import')} title={t('diagnostic.import')} aria-expanded={importOpen} onClick={()=>setImportOpen(true)}><ExchangeActionIcon kind="import"/></button></div>
    </div>:<div className="ml-topline ml-library-topline pp-diagnostic-detail-header"><div className="pp-diagnostic-heading">
      <h1 title={draft.package.test.title.trim()}>{draft.package.test.title.trim()}</h1>
      <nav className="pp-diagnostic-breadcrumbs" aria-label={t('materials.breadcrumbs')}>
        {onBackToMaterials?<button type="button" disabled={busy} onClick={onBackToMaterials}>{t('navigation.materials')}</button>:<span>{t('navigation.materials')}</span>}
        <span aria-hidden="true">›</span>
        <button type="button" disabled={busy} onClick={backToList}>{t('diagnostic.materials')}</button>
      </nav>
    </div>{tabs}</div>}
    {message&&<p role="status">{message}</p>}
    {trash.notice}
    {body}
  </section>;
}
