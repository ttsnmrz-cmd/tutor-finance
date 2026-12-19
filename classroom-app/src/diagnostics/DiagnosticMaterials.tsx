import {useEffect,useId,useRef,useState,type ReactNode} from 'react';
import {dateLocale,t,useLanguage} from '../i18n';
import {NavigationArrow} from '../builder/ExercisePreview';
import {TypeIcon} from '../builder/ExerciseTypeSelect';
import {DiagnosticExerciseView} from './DiagnosticExerciseView';
import {supabase} from '../supabase';
import {appDialog,type DraftExitDetail} from '../ui/appDialog';
import {
  inspectDiagnostic,parseDiagnostic,serializeDiagnostic,
  type DiagnosticIssue,type DiagnosticPackage,type DiagnosticTest,type UnitKind,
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
  if (!issues.length) return null;
  return <ul className="pp-diagnostic-issues">{issues.map(({path,code},i)=><li key={i}>{t(issueLabels[code])} <code>{path}</code></li>)}</ul>;
}

function DiagnosticAIInstructions({onExport}:{onExport?:()=>void}){
  const language=useLanguage();
  const labels={
    en:{button:'AI Instructions',md:'Download AI instructions (.md)',zip:'Download full kit (.zip)',link:'Copy link for AI',text:'Copy instruction text',export:'Export test JSON',copied:'Copied',manual:'Copy manually'},
    ru:{button:'AI-инструкции',md:'Скачать AI-инструкцию (.md)',zip:'Скачать полный комплект (.zip)',link:'Копировать ссылку для ИИ',text:'Копировать текст инструкции',export:'Экспорт JSON теста',copied:'Скопировано',manual:'Скопируйте вручную'},
    pl:{button:'Instrukcje AI',md:'Pobierz instrukcję AI (.md)',zip:'Pobierz pełny pakiet (.zip)',link:'Kopiuj link dla AI',text:'Kopiuj tekst instrukcji',export:'Eksport JSON testu',copied:'Skopiowano',manual:'Skopiuj ręcznie'},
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
      {onExport&&<button type="button" className="pp-diagnostic-export-test" onClick={()=>{onExport();close();}}>{labels.export}</button>}
      {manual&&<label>{labels.manual}<textarea readOnly autoFocus rows={3} value={manual} onFocus={event=>event.target.select()}/></label>}
    </div>
    {copied&&<span role="status" className="pp-diagnostic-ai-copied">{labels.copied}</span>}
  </div>;
}

function Editor({test}:{test:DiagnosticTest}) {
  const language=useLanguage();
  const labels={
    en:{settings:'Test settings',select:'Select an exercise',overlay:'Show answers and topics',aspect:'Tested aspect',unclassified:'Not classified',correct:'Correct answer',rules:'Topics and rules',reset:'Reset preview'},
    ru:{settings:'Настройки теста',select:'Выберите упражнение',overlay:'Показать ответы и темы',aspect:'Проверяемый аспект',unclassified:'Тема не указана',correct:'Правильный ответ',rules:'Темы и правила',reset:'Очистить предпросмотр'},
    pl:{settings:'Ustawienia testu',select:'Wybierz ćwiczenie',overlay:'Pokaż odpowiedzi i tematy',aspect:'Sprawdzany aspekt',unclassified:'Brak tematu',correct:'Poprawna odpowiedź',rules:'Tematy i reguły',reset:'Wyczyść podgląd'},
  }[language];
  const [selectedId,setSelectedId]=useState(test.exercises[0]?.id??'');
  const [showOverlay,setShowOverlay]=useState(true);
  const [previewAnswers,setPreviewAnswers]=useState<Record<string,string>>({});
  const selectExercise=(id:string)=>{setSelectedId(id);setPreviewAnswers({});};
  const currentExercise=test.exercises.find(exercise=>exercise.id===selectedId)??test.exercises[0];
  const activeIndex=currentExercise?test.exercises.indexOf(currentExercise):0;
  const topicNames=new Map(test.topics.map(topic=>[topic.id,topic.title.trim()||topic.number]));
  const unitById=new Map(currentExercise?.units.map(unit=>[unit.id,unit])??[]);
  const topicsFor=(units:{id:string}[],sentenceTopicIds?:string[])=>{
    const inherited=sentenceTopicIds??currentExercise?.topicIds??[];
    const ids=[...new Set(units.length?units.flatMap(unit=>unitById.get(unit.id)?.topicIds??inherited):inherited)];
    return ids.map(id=>topicNames.get(id)).filter((name):name is string=>!!name);
  };
  return <>
    <details className="pp-diagnostic-section pp-diagnostic-settings">
      <summary>{labels.settings}</summary>
      <dl className="pp-diagnostic-readonly">
        {(['title','language','explanationLanguage','catalogId','difficultyId'] as const).map(field=><div key={field}><dt>{t(`diagnostic.${field}`)}</dt><dd>{test[field]}</dd></div>)}
      </dl>
      <details className="pp-diagnostic-section pp-diagnostic-settings">
        <summary>{labels.rules}</summary>
        {test.topics.map(topic=><details key={topic.id} className="pp-diagnostic-section">
          <summary>{topic.number} {topic.title||t('diagnostic.topic')}</summary>
          <dl className="pp-diagnostic-readonly">{(['rule','example','source'] as const).map(field=><div key={field}><dt>{t(`diagnostic.${field}`)}</dt><dd>{topic[field]}</dd></div>)}</dl>
        </details>)}
      </details>
    </details>
    <div className="pp-diagnostic-edit-panel pp-diagnostic-full-preview pp-diagnostic-teacher-nav-host">
          {test.exercises.length>0&&<nav className="pp-tests-step-nav pp-diagnostic-teacher-nav" aria-label={t('diagnostic.exercises')}>
            <NavigationArrow direction="previous" disabled={activeIndex<=0} onClick={()=>selectExercise(test.exercises[activeIndex-1].id)}/>
            <div className="pp-tests-step-track" role="group" aria-label={(activeIndex+1)+' / '+test.exercises.length}>
              {test.exercises.map((exercise,index)=><button type="button" key={exercise.id} className={index===activeIndex?'current':''} aria-current={index===activeIndex?'step':undefined} aria-label={t('diagnostic.exercise')+' '+exercise.number} title={t('diagnostic.exercise')+' '+exercise.number} onClick={()=>selectExercise(exercise.id)}/>)}
            </div>
            <span className="pp-tests-step-count" aria-hidden="true">{activeIndex+1}/{test.exercises.length}</span>
            <NavigationArrow direction="next" disabled={activeIndex>=test.exercises.length-1} onClick={()=>selectExercise(test.exercises[activeIndex+1].id)}/>
          </nav>}
        {currentExercise?<div className="pp-diagnostic-stack">
          <div className="pp-diagnostic-actions pp-diagnostic-preview-heading"><label className="pp-diagnostic-overlay-toggle"><input type="checkbox" checked={showOverlay} onChange={event=>setShowOverlay(event.target.checked)}/> {labels.overlay}</label>
            <button type="button" onClick={()=>setPreviewAnswers({})}>{labels.reset}</button>
          </div>
          <div className="pp-diagnostic-teacher-preview">
            <div className="pp-student-tests">
              <div className="pp-tests-body">
                <DiagnosticExerciseView key={currentExercise.id} exercise={{...currentExercise,units:currentExercise.units.map(unit=>({...unit,choiceCount:isChoice(unit.kind)?unit.key?.accepted.length:undefined}))}}
                  valueFor={unit=>previewAnswers[unit.id]??''}
                  onChange={(id,answer)=>setPreviewAnswers(previous=>({...previous,[id]:answer}))}
                  teacher={showOverlay?{topicsFor,acceptedFor:unit=>unitById.get(unit.id)?.key?.accepted??[],unclassified:labels.unclassified,correctAnswer:labels.correct,aspectLabel:labels.aspect}:undefined}/>
              </div>
            </div>
          </div>
        </div>:<p className="pp-diagnostic-meta">{labels.select}</p>}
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
    <label className="pp-diagnostic-field"><span className="pp-diagnostic-sr">{t('diagnostic.student')}</span><select aria-label={t('diagnostic.student')} disabled={busy||!students?.length} value={student} onChange={event=>{
      setStudent(event.target.value);request.current=null;
    }}><option value="">{t(students?.length===0?'diagnostic.noStudents':'diagnostic.chooseStudent')}</option>
      {students?.map(row=><option key={row.id} value={row.id}>{row.name}</option>)}</select></label>
    <button type="submit" disabled={busy||!student}>{t('diagnostic.assign')}</button>
    {message&&<span role="status">{message}</span>}
  </form>;
}

export function DiagnosticMaterials({user,onBackToMaterials}:{user:string;onBackToMaterials?:()=>void}) {
  const [rows,setRows] = useState<MaterialSummary[]|null>(null);
  const [draft,setDraft] = useState<SavedDiagnostic|null>(null);
  const [dirty,setDirty] = useState(false);
  const [previewVersion,setPreviewVersion]=useState(0);
  const [showIssues,setShowIssues] = useState(false);
  const [importOpen,setImportOpen] = useState(false);
  const [replaceOpen,setReplaceOpen] = useState(false);
  const language=useLanguage();
  const replaceLabels={en:{open:'Import revised JSON',apply:'Preview replacement',notice:'Replaces the open test after Save test. Existing assigned attempts stay unchanged.'},ru:{open:'Импорт исправленного JSON',apply:'Предпросмотр замены',notice:'Открытый тест будет заменён после сохранения. Уже назначенные попытки не изменятся.'},pl:{open:'Import poprawionego JSON',apply:'Podgląd zamiany',notice:'Otwarty test zostanie zastąpiony po zapisie. Przypisane próby pozostaną bez zmian.'}}[language];
  const [json,setJson] = useState('');
  const [importErrors,setImportErrors] = useState<DiagnosticIssue[]>([]);
  const [busy,setBusy] = useState(false);
  const [message,setMessage] = useState('');
  const [loadVersion,reload] = useState(0);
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
  const validation = draft&&inspectDiagnostic(draft.package);
  const doImport = (input:string)=>{
    const parsed = parseDiagnostic(input);
    setImportErrors(parsed.errors);
    if (!parsed.package) return;
    start(parsed.package);
    setImportOpen(false);
    setJson('');
  };
  const replaceImport=(input:string)=>{
    const parsed=parseDiagnostic(input);
    setImportErrors(parsed.errors);
    if(!parsed.package||!draft)return;
    setDraft({...draft,package:parsed.package});
    setPreviewVersion(value=>value+1);
    setDirty(true);setShowIssues(false);setReplaceOpen(false);setJson('');
  };
  let body:ReactNode;
  if (draft) body=<>
    <div className="pp-diagnostic-topbar">
      {!dirty&&<Assignment key={draft.id+':'+draft.revision} id={draft.id} revision={draft.revision} user={user}/>}
      <div className="pp-diagnostic-actions pp-diagnostic-top-actions">
      {dirty&&<button type="button" className="pp-diagnostic-primary" disabled={busy} onClick={()=>{
        setShowIssues(true);
        if (!validation?.package) return;
        void act(async()=>{
          const saved = await diagnosticTeacher<SavedDiagnostic>(supabase,'save',{
            p_id:draft.id,p_payload:{revision:draft.revision,package:draft.package},
          });
          setDraft(saved);
          setDirty(false);
          setMessage(t('diagnostic.saved'));
          setRows(previous=>[{id:saved.id,title:saved.package.test.title,updatedAt:new Date().toISOString()},
            ...(previous??[]).filter(row=>row.id!==saved.id)]);
        });
      }}>{t('diagnostic.save')}</button>}
      <DiagnosticAIInstructions onExport={()=>{
        if (!validation?.package) {setShowIssues(true);return;}
        downloadDiagnostic(serializeDiagnostic(validation.package),(draft.package.test.title.trim().replace(/[^\p{L}\p{N}_.-]+/gu,'-').slice(0,100)||'profiprofit-diagnostic')+'.json');
      }}/>
      <button type="button" disabled={busy} aria-expanded={replaceOpen} onClick={()=>{setReplaceOpen(value=>!value);setJson('');setImportErrors([]);}}>{replaceLabels.open}</button>
      </div>
    </div>
    {replaceOpen&&<form className="pp-diagnostic-stack" onSubmit={async event=>{event.preventDefault();if(!dirty||await confirmDiscard())replaceImport(json);}}>
      <p>{replaceLabels.notice}</p>
      <label className="pp-diagnostic-field">{t('diagnostic.json')}<textarea rows={8} value={json} onChange={event=>setJson(event.target.value)}/></label>
      <div className="pp-diagnostic-actions"><label className="pp-diagnostic-field">{t('diagnostic.file')}<input type="file" accept=".json,application/json" onChange={event=>{
        const file=event.target.files?.[0];
        if(!file)return;
        if(file.size>256*1024){setImportErrors([{path:'$',code:'invalid'}]);return;}
        void file.text().then(value=>{setJson(value);setImportErrors([]);},()=>setImportErrors([{path:'$',code:'invalid'}]));
      }}/></label>
      <button type="submit" disabled={busy}>{replaceLabels.apply}</button></div><Issues issues={importErrors}/>
    </form>}
    {validation&&<Issues issues={[...(showIssues?validation.errors:[]),...validation.warnings]}/>}
    <fieldset className="pp-diagnostic-editor" disabled={busy}><Editor key={draft.id+':'+draft.revision+':'+previewVersion} test={draft.package.test}/></fieldset>
  </>;
  else body=<>
    <div className="pp-diagnostic-actions">
      <button type="button" className="pp-diagnostic-primary" aria-expanded={importOpen} onClick={()=>{setImportOpen(!importOpen);setImportErrors([]);}}>{t('diagnostic.import')}</button>
      <DiagnosticAIInstructions/>
    </div>
    {importOpen&&<form className="pp-diagnostic-stack" onSubmit={event=>{event.preventDefault();doImport(json);}}>
      <label className="pp-diagnostic-field">{t('diagnostic.json')}<textarea rows={8} value={json} onChange={event=>setJson(event.target.value)}/></label>
      <div className="pp-diagnostic-actions">
        <label className="pp-diagnostic-field">{t('diagnostic.file')}<input type="file" accept=".json,application/json" onChange={event=>{
          const file=event.target.files?.[0];
          if (!file) return;
          if (file.size>256*1024) {setImportErrors([{path:'$',code:'invalid'}]);return;}
          void file.text().then(value=>{setJson(value);setImportErrors([]);},()=>setImportErrors([{path:'$',code:'invalid'}]));
        }}/></label>
        <button type="submit">{t('diagnostic.import')}</button>
      </div>
      <Issues issues={importErrors}/>
    </form>}
    {rows===null&&!message&&<p role="status">{t('common.loading')}</p>}
    {rows===null&&message&&<button type="button" onClick={()=>{setMessage('');reload(value=>value+1);}}>{t('diagnostic.tryAgain')}</button>}
    {rows?.length===0&&<p>{t('diagnostic.empty')}</p>}
    <div className="pp-diagnostic-material-list">{rows?.map(row=><button type="button" disabled={busy} key={row.id} onClick={()=>void act(async()=>{
      setDraft(await diagnosticTeacher<SavedDiagnostic>(supabase,'get',{p_id:row.id}));
      setDirty(false);
      setShowIssues(false);
    })}><TypeIcon type="multiple_choice"/><strong>{row.title}</strong><time dateTime={row.updatedAt}>{new Date(row.updatedAt).toLocaleDateString(dateLocale())}</time><span aria-hidden="true">›</span></button>)}</div>
  </>;
  return <section className="pp-diagnostic pp-diagnostic-stack pp-diagnostic-materials" aria-busy={busy||undefined}>
    <nav className="ml-breadcrumbs pp-diagnostic-breadcrumbs" aria-label={t('materials.breadcrumbs')}>
      {onBackToMaterials&&<><button type="button" disabled={busy} onClick={onBackToMaterials}>{t('navigation.materials')}</button><i aria-hidden="true">›</i></>}
      {draft?<><button type="button" disabled={busy} onClick={async()=>{if(!dirty||await confirmDiscard()){setDraft(null);setDirty(false);setMessage('');setReplaceOpen(false);setJson('');setImportErrors([]);}}}>{t('diagnostic.materials')}</button><span><i aria-hidden="true">›</i><span aria-current="page">{draft.package.test.title.trim()}</span></span></>:<span aria-current="page">{t('diagnostic.materials')}</span>}
    </nav>
    {message&&<p role="status">{message}</p>}
    {body}
  </section>;
}
