import {useEffect,useRef,useState,type ReactNode} from 'react';
import {dateLocale,t,useLanguage} from '../i18n';
import {NavigationArrow} from '../builder/ExercisePreview';
import {TypeIcon} from '../builder/ExerciseTypeSelect';
import {DiagnosticExerciseView} from './DiagnosticExerciseView';
import {supabase} from '../supabase';
import {appDialog,type DraftExitDetail} from '../ui/appDialog';
import {
  gapCount,inspectDiagnostic,newDiagnostic,parseDiagnostic,provenances,serializeDiagnostic,unitKinds,
  type DiagnosticIssue,type DiagnosticPackage,type DiagnosticTest,type AnswerKey,type Topic,type Unit,type Exercise,type UnitKind,
} from './model';
import {diagnosticTeacher,downloadDiagnostic,type MaterialSummary,type SavedDiagnostic} from './teacherApi';
import aiGuide from '../../../docs/diagnostic-ai-guide.md?raw';
import './diagnostics.css';

const nextNumber = (rows:{number:string}[]) => {
  const used = new Set(rows.map(row=>row.number));
  let number = rows.length+1;
  while (used.has(String(number))) number++;
  return String(number);
};
const makeKey = ():AnswerKey=>({provenance:'teacher-verified',accepted:[],caseSensitive:true,ignorePunctuation:false,ignoreDiacritics:false});
const makeUnit = (number:string):Unit=>({id:crypto.randomUUID(),number,prompt:'',kind:'text',key:makeKey()});
const makeOptions = ()=>Array.from({length:2},()=>({id:crypto.randomUUID(),label:''}));
const isChoice = (kind:UnitKind)=>kind==='choice'||kind==='inline-choice';
const kindLabels = {choice:'diagnostic.choice','inline-choice':'diagnostic.inlineChoice',text:'diagnostic.text',manual:'diagnostic.manual'} as const;
const provenanceLabels = {official:'diagnostic.official','AI-generated':'diagnostic.aiGenerated','teacher-verified':'diagnostic.teacherVerified'} as const;
const issueLabels = {
  invalid:'diagnostic.invalid',duplicate:'diagnostic.duplicate',reference:'diagnostic.reference',
  unclassified:'diagnostic.unclassified',unverified:'diagnostic.unverified',noTopics:'diagnostic.noTopics',
} as const;
const confirmDiscard = async ()=>await appDialog(t('diagnostic.materials'),t('diagnostic.discard'),[
  {value:'cancel',label:t('common.cancel')},{value:'discard',label:t('diagnostic.remove'),primary:true},
])==='discard';

function Field({label,value,onChange,multiline=false}:{label:string;value:string;onChange:(value:string)=>void;multiline?:boolean}) {
  return <label className="pp-diagnostic-field">{label}{multiline?
    <textarea rows={2} value={value} onChange={event=>onChange(event.target.value)}/>:
    <input value={value} onChange={event=>onChange(event.target.value)}/>}</label>;
}

function Topics({catalog,selected,onChange}:{catalog:Topic[];selected:string[];onChange:(values:string[])=>void}) {
  if (!catalog.length) return null;
  return <fieldset className="pp-diagnostic-checks"><legend>{t('diagnostic.topics')}</legend>
    {catalog.map((topic,i)=><label key={topic.id}><input type="checkbox" checked={selected.includes(topic.id)} onChange={event=>
      onChange(event.target.checked?[...selected,topic.id]:selected.filter(id=>id!==topic.id))}/>
      {topic.number||i+1} {topic.title}</label>)}
  </fieldset>;
}

function Issues({issues}:{issues:DiagnosticIssue[]}) {
  if (!issues.length) return null;
  return <ul className="pp-diagnostic-issues">{issues.map(({path,code},i)=><li key={i}>{t(issueLabels[code])} <code>{path}</code></li>)}</ul>;
}

function UnitEditor({unit,catalog,inherited,onChange,onRemove,advanced}:{unit:Unit;catalog:Topic[];inherited:string[];onChange:(unit:Unit)=>void;onRemove:()=>void;advanced:string}) {
  const update = (patch:Partial<Unit>)=>onChange({...unit,...patch});
  const choice = isChoice(unit.kind);
  const key = unit.key;
  return <details className="pp-diagnostic-section" open>
    <summary>{unit.number} {unit.prompt||t('diagnostic.unit')} · {t(kindLabels[unit.kind])}</summary>
    <div className="pp-diagnostic-fields">
      <Field label={t('diagnostic.number')} value={unit.number} onChange={number=>update({number})}/>
      <label className="pp-diagnostic-field">{t('diagnostic.kind')}<select value={unit.kind} onChange={event=>{
        const kind = event.target.value as UnitKind;
        const sameGrading = isChoice(kind)&&choice;
        update({kind,options:isChoice(kind)?unit.options??makeOptions():undefined,
          key:kind==='manual'?undefined:sameGrading?unit.key:makeKey()});
      }}>{unitKinds.map(kind=><option key={kind} value={kind}>{t(kindLabels[kind])}</option>)}</select></label>
    </div>
    <Field label={t('diagnostic.prompt')} value={unit.prompt} onChange={prompt=>update({prompt})} multiline/>
    <details className="pp-diagnostic-section"><summary>{advanced}</summary><label><input type="checkbox" checked={unit.topicIds===undefined} onChange={event=>update({topicIds:event.target.checked?undefined:[...inherited]})}/> {t('diagnostic.inheritTopics')}</label>
    {unit.topicIds!==undefined&&<Topics catalog={catalog} selected={unit.topicIds} onChange={topicIds=>update({topicIds})}/>}</details>
    {key&&<div className="pp-diagnostic-stack">
      <label className="pp-diagnostic-field">{t('diagnostic.provenance')}<select value={key.provenance} onChange={event=>update({key:{...key,provenance:event.target.value as AnswerKey['provenance']}})}>
        {provenances.map(value=><option key={value} value={value}>{t(provenanceLabels[value])}</option>)}
      </select></label>
      {choice?<fieldset><legend>{t('diagnostic.options')}</legend>
        {(unit.options??[]).map((option,i)=><div className="pp-diagnostic-actions" key={option.id}>
          <label><input type="checkbox" checked={key.accepted.includes(option.id)} onChange={event=>update({key:{...key,accepted:event.target.checked?
            [...key.accepted,option.id]:key.accepted.filter(id=>id!==option.id)}})}/> {t('diagnostic.accepted')}</label>
          <Field label={t('diagnostic.option')+' '+(i+1)} value={option.label} onChange={label=>update({options:unit.options?.map(entry=>entry.id===option.id?{...entry,label}:entry)})}/>
          <button type="button" onClick={()=>update({options:unit.options?.filter(entry=>entry.id!==option.id),key:{...key,accepted:key.accepted.filter(id=>id!==option.id)}})}>{t('diagnostic.remove')}</button>
        </div>)}
        <button type="button" onClick={()=>update({options:[...(unit.options??[]),{id:crypto.randomUUID(),label:''}]})}>{t('diagnostic.addOption')}</button>
      </fieldset>:<>
        <AnswerFields key={unit.id} answerKey={key} onChange={key=>update({key})}/>
        <div className="pp-diagnostic-actions">
          {(['caseSensitive','ignorePunctuation','ignoreDiacritics'] as const).map(rule=><label key={rule}>
            <input type="checkbox" checked={key[rule]} onChange={event=>update({key:{...key,[rule]:event.target.checked}})}/> {t(`diagnostic.${rule}`)}
          </label>)}
        </div>
      </>}
    </div>}
    <Field label={t('diagnostic.explanation')} value={unit.explanation??''} onChange={explanation=>update({explanation})} multiline/>
    <button type="button" onClick={onRemove}>{t('diagnostic.removeUnit')}</button>
  </details>;
}

function AnswerFields({answerKey,onChange}:{answerKey:AnswerKey;onChange:(key:AnswerKey)=>void}) {
  return <fieldset><legend>{t('diagnostic.acceptedAnswers')}</legend>
    {answerKey.accepted.map((answer,i)=><div className="pp-diagnostic-actions" key={i}>
      <Field label={t('diagnostic.answer')+' '+(i+1)} value={answer} onChange={value=>onChange({...answerKey,accepted:answerKey.accepted.map((entry,j)=>i===j?value:entry)})}/>
      <button type="button" onClick={()=>onChange({...answerKey,accepted:answerKey.accepted.filter((_,j)=>i!==j)})}>{t('diagnostic.remove')}</button>
    </div>)}
    <button type="button" onClick={()=>onChange({...answerKey,accepted:[...answerKey.accepted,'']})}>{t('diagnostic.addAnswer')}</button>
  </fieldset>;
}

function Editor({test,onChange}:{test:DiagnosticTest;onChange:(test:DiagnosticTest)=>void}) {
  const language=useLanguage();
  const labels={
    en:{settings:'Test settings',select:'Select an exercise',overlay:'Show answers and topics',aspect:'Tested aspect',unclassified:'Not classified',correct:'Correct answer',edit:'Edit exercise',done:'Done editing',rules:'Topics and rules',reset:'Reset preview',advanced:'Diagnostic classification'},
    ru:{settings:'Настройки теста',select:'Выберите упражнение',overlay:'Показать ответы и темы',aspect:'Проверяемый аспект',unclassified:'Тема не указана',correct:'Правильный ответ',edit:'Редактировать упражнение',done:'Закончить редактирование',rules:'Темы и правила',reset:'Очистить предпросмотр',advanced:'Диагностическая классификация'},
    pl:{settings:'Ustawienia testu',select:'Wybierz ćwiczenie',overlay:'Pokaż odpowiedzi i tematy',aspect:'Sprawdzany aspekt',unclassified:'Brak tematu',correct:'Poprawna odpowiedź',edit:'Edytuj ćwiczenie',done:'Zakończ edycję',rules:'Tematy i reguły',reset:'Wyczyść podgląd',advanced:'Klasyfikacja diagnostyczna'},
  }[language];
  const [selectedId,setSelectedId]=useState(test.exercises[0]?.id??'');
  const [editing,setEditing]=useState(false);
  const [showOverlay,setShowOverlay]=useState(true);
  const [previewAnswers,setPreviewAnswers]=useState<Record<string,string>>({});
  const selectExercise=(id:string)=>{setSelectedId(id);setEditing(false);setPreviewAnswers({});};
  const update = (patch:Partial<DiagnosticTest>)=>onChange({...test,...patch});
  const editTopic = (next:Topic)=>update({topics:test.topics.map(topic=>topic.id===next.id?next:topic)});
  const editExercise = (next:Exercise)=>update({exercises:test.exercises.map(exercise=>exercise.id===next.id?next:exercise)});
  const removeTopic = (id:string)=>{
    const filter = (ids:string[])=>ids.filter(value=>value!==id);
    update({topics:test.topics.filter(topic=>topic.id!==id),exercises:test.exercises.map(exercise=>({...exercise,topicIds:filter(exercise.topicIds),
      sentences:exercise.sentences?.map(sentence=>sentence.topicIds===undefined?sentence:{...sentence,topicIds:filter(sentence.topicIds)}),
      units:exercise.units.map(unit=>unit.topicIds===undefined?unit:{...unit,topicIds:filter(unit.topicIds)})}))});
  };

  const [settingsOpen,setSettingsOpen]=useState(!test.title.trim());
  const addTopic=()=>{
    const topic:Topic={id:crypto.randomUUID(),number:nextNumber(test.topics),title:'',rule:'',example:'',source:''};
    update({topics:[...test.topics,topic]});

  };
  const addExercise=(topicId?:string)=>{
    const exercise:Exercise={id:crypto.randomUUID(),number:nextNumber(test.exercises),prompt:'',topicIds:topicId?[topicId]:[],units:[makeUnit('1')]};
    update({exercises:[...test.exercises,exercise]});
    setSelectedId(exercise.id);setEditing(true);setPreviewAnswers({});
  };
  const currentExercise=test.exercises.find(exercise=>exercise.id===selectedId)??test.exercises[0];
  const activeIndex=currentExercise?test.exercises.indexOf(currentExercise):0;
  const topicNames=new Map(test.topics.map(topic=>[topic.id,topic.title.trim()||topic.number]));
  const unitById=new Map(currentExercise?.units.map(unit=>[unit.id,unit])??[]);
  const topicsFor=(units:{id:string}[],sentenceTopicIds?:string[])=>{
    const inherited=sentenceTopicIds??currentExercise?.topicIds??[];
    const ids=[...new Set(units.length?units.flatMap(unit=>unitById.get(unit.id)?.topicIds??inherited):inherited)];
    return ids.map(id=>topicNames.get(id)).filter((name):name is string=>!!name);
  };
  const renderExercise=(exercise:Exercise)=>{
        const sentences=exercise.sentences??[];
        const inherited=sentences.flatMap(sentence=>Array.from({length:Math.min(gapCount(sentence.prompt),exercise.units.length)},
          ()=>sentence.topicIds??exercise.topicIds));
        return <section key={exercise.id} className="pp-diagnostic-selected-editor pp-diagnostic-stack">
        <Field label={t('diagnostic.number')} value={exercise.number} onChange={number=>editExercise({...exercise,number})}/>
        <Field label={t('diagnostic.prompt')} value={exercise.prompt} onChange={prompt=>editExercise({...exercise,prompt})} multiline/>
        {exercise.units.length>0&&exercise.units.every(unit=>unit.kind==='text')&&<p>{t('diagnostic.inlineGapsHint')}</p>}
        <details className="pp-diagnostic-section"><summary>{labels.advanced}</summary><Topics catalog={test.topics} selected={exercise.topicIds} onChange={topicIds=>editExercise({...exercise,topicIds})}/></details>
        {sentences.map((sentence,index)=>{
          const edit=(patch:Partial<typeof sentence>)=>editExercise({...exercise,sentences:sentences.map((row,i)=>i===index?{...row,...patch}:row)});
          return <fieldset key={index} className="pp-diagnostic-stack">
            <legend>{t('diagnostic.sentence')} {sentence.number}</legend>
            <Field label={t('diagnostic.number')} value={sentence.number} onChange={number=>edit({number})}/>
            <Field label={t('diagnostic.prompt')} value={sentence.prompt} onChange={prompt=>edit({prompt})} multiline/>
            <details className="pp-diagnostic-section"><summary>{labels.advanced}</summary><label><input type="checkbox" checked={sentence.topicIds===undefined} onChange={event=>edit({topicIds:event.target.checked?undefined:[...exercise.topicIds]})}/> {t('diagnostic.inheritTopics')}</label>
            {sentence.topicIds!==undefined&&<Topics catalog={test.topics} selected={sentence.topicIds} onChange={topicIds=>edit({topicIds})}/>}</details>
            <div><button type="button" onClick={()=>{
              const next=sentences.filter((_,i)=>i!==index);
              editExercise({...exercise,sentences:next.length?next:undefined});
            }}>{t('diagnostic.remove')}</button></div>
          </fieldset>;
        })}
        <div className="pp-diagnostic-stack">{exercise.units.map((unit,index)=><UnitEditor key={unit.id} unit={unit} inherited={inherited[index]??exercise.topicIds}
          catalog={test.topics} advanced={labels.advanced} onChange={next=>editExercise({...exercise,units:exercise.units.map(entry=>entry.id===next.id?next:entry)})}
          onRemove={()=>editExercise({...exercise,units:exercise.units.filter(entry=>entry.id!==unit.id)})}/>)}</div>
        <div className="pp-diagnostic-actions">
          <button type="button" onClick={()=>editExercise({...exercise,sentences:[...sentences,{number:nextNumber(sentences),prompt:''}]})}>{t('diagnostic.addSentence')}</button>
          <button type="button" onClick={()=>editExercise({...exercise,units:[...exercise.units,makeUnit(nextNumber(exercise.units))]})}>{t('diagnostic.addUnit')}</button>
          <button type="button" onClick={()=>{update({exercises:test.exercises.filter(entry=>entry.id!==exercise.id)});setSelectedId('');setEditing(false);setPreviewAnswers({});}}>{t('diagnostic.removeExercise')}</button>
        </div>

      </section>;
  };
  return <>
    <details className="pp-diagnostic-section pp-diagnostic-settings" open={settingsOpen} onToggle={event=>setSettingsOpen(event.currentTarget.open)}>
      <summary>{labels.settings}</summary>
      <div className="pp-diagnostic-fields pp-diagnostic-metadata">
        {(['title','language','explanationLanguage','catalogId','difficultyId'] as const).map(field=><Field key={field}
          label={t(`diagnostic.${field}`)} value={test[field]} onChange={value=>update({[field]:value})}/>)}
      </div>
    <details className="pp-diagnostic-section pp-diagnostic-settings">
      <summary>{labels.rules}</summary>
      <div className="pp-diagnostic-actions"><button type="button" onClick={addTopic}>+ {t('diagnostic.addTopic')}</button></div>
      {test.topics.map(topic=><details key={topic.id} className="pp-diagnostic-section">
        <summary>{topic.number} {topic.title||t('diagnostic.topic')}</summary>
        <div className="pp-diagnostic-fields">{(['number','title','rule','example','source'] as const).map(field=><Field key={field} label={t(`diagnostic.${field}`)}
          value={topic[field]} multiline={field==='rule'||field==='example'||field==='source'} onChange={value=>editTopic({...topic,[field]:value})}/>)}</div>
        <div className="pp-diagnostic-actions"><button type="button" onClick={()=>removeTopic(topic.id)}>{t('diagnostic.removeTopic')}</button></div>
      </details>)}
    </details>
    </details>
    <div className="pp-diagnostic-edit-panel pp-diagnostic-full-preview pp-diagnostic-teacher-nav-host">
          <div className="pp-diagnostic-actions pp-diagnostic-preview-heading">
            <h3>{t('diagnostic.exercises')}</h3>
            <button type="button" className="pp-diagnostic-icon" title={t('diagnostic.addExercise')} aria-label={t('diagnostic.addExercise')} onClick={()=>addExercise()}>+</button>
          </div>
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
            <button type="button" className="pp-diagnostic-primary" aria-expanded={editing} onClick={()=>setEditing(value=>!value)}>{editing?labels.done:labels.edit}</button>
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
          {editing&&renderExercise(currentExercise)}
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
  return <form className="pp-diagnostic-actions" onSubmit={async event=>{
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
    <label className="pp-diagnostic-field">{t('diagnostic.student')}<select disabled={busy||!students?.length} value={student} onChange={event=>{
      setStudent(event.target.value);request.current=null;
    }}><option value="">{t(students?.length===0?'diagnostic.noStudents':'diagnostic.chooseStudent')}</option>
      {students?.map(row=><option key={row.id} value={row.id}>{row.name}</option>)}</select></label>
    <button type="submit" disabled={busy||!student}>{t('diagnostic.assign')}</button>
    <span role="status">{message}</span>
  </form>;
}

export function DiagnosticMaterials({user}:{user:string}) {
  const [rows,setRows] = useState<MaterialSummary[]|null>(null);
  const [draft,setDraft] = useState<SavedDiagnostic|null>(null);
  const [dirty,setDirty] = useState(false);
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
  const edit = (test:DiagnosticTest)=>{
    setDraft(previous=>previous&&({...previous,package:{...previous.package,test}}));
    setDirty(true);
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
    setDirty(true);setShowIssues(false);setReplaceOpen(false);setJson('');
  };
  let body:ReactNode;
  if (draft) body=<>
    <div className="pp-diagnostic-actions">
      <button type="button" disabled={busy} onClick={async()=>{if(!dirty||await confirmDiscard()){setDraft(null);setDirty(false);setMessage('');setReplaceOpen(false);setJson('');setImportErrors([]);}}}>{t('diagnostic.backToMaterials')}</button>
      <button type="button" disabled={busy} onClick={()=>{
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
      }}>{t('diagnostic.save')}</button>
      <button type="button" onClick={()=>{
        if (!validation?.package) {setShowIssues(true);return;}
        downloadDiagnostic(serializeDiagnostic(validation.package),(draft.package.test.title.trim().replace(/[^\p{L}\p{N}_.-]+/gu,'-').slice(0,100)||'profiprofit-diagnostic')+'.json');
      }}>{t('diagnostic.export')}</button>
      <button type="button" disabled={busy} aria-expanded={replaceOpen} onClick={()=>{setReplaceOpen(value=>!value);setJson('');setImportErrors([]);}}>{replaceLabels.open}</button>
    </div>
    {replaceOpen&&<form className="pp-diagnostic-stack" onSubmit={async event=>{event.preventDefault();if(!dirty||await confirmDiscard())replaceImport(json);}}>
      <p>{replaceLabels.notice}</p>
      <label className="pp-diagnostic-field">{t('diagnostic.json')}<textarea rows={8} value={json} onChange={event=>setJson(event.target.value)}/></label>
      <div className="pp-diagnostic-actions"><label className="pp-diagnostic-field">{t('diagnostic.file')}<input type="file" accept=".json,application/json" onChange={event=>{const file=event.target.files?.[0];if(!file)return;if(file.size>256*1024){setImportErrors([{path:'
    {validation&&<Issues issues={[...(showIssues?validation.errors:[]),...validation.warnings]}/>}
    <fieldset className="pp-diagnostic-editor" disabled={busy}><Editor test={draft.package.test} onChange={edit}/></fieldset>
    {!dirty&&<Assignment key={draft.id+':'+draft.revision} id={draft.id} revision={draft.revision} user={user}/>}
  </>;
  else body=<>
    <div className="pp-diagnostic-actions">
      <button type="button" className="pp-diagnostic-primary" aria-expanded={importOpen} onClick={()=>{setImportOpen(!importOpen);setImportErrors([]);}}>{t('diagnostic.import')}</button>
      <button type="button" onClick={()=>downloadDiagnostic(aiGuide,'profiprofit-diagnostic-ai-guide.md','text/markdown;charset=utf-8')}>{t('diagnostic.downloadAiGuide')}</button>
      <button type="button" onClick={()=>{start(newDiagnostic());setImportOpen(false);}}>{t('diagnostic.manualInput')}</button>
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
    <h2>{draft?.package.test.title.trim()||t('diagnostic.materials')}</h2>
    {message&&<p role="status">{message}</p>}
    {body}
  </section>;
}
,code:'invalid'}]);return;}void file.text().then(value=>{setJson(value);setImportErrors([]);},()=>setImportErrors([{path:'
    {validation&&<Issues issues={[...(showIssues?validation.errors:[]),...validation.warnings]}/>}
    <fieldset className="pp-diagnostic-editor" disabled={busy}><Editor test={draft.package.test} onChange={edit}/></fieldset>
    {!dirty&&<Assignment key={draft.id+':'+draft.revision} id={draft.id} revision={draft.revision} user={user}/>}
  </>;
  else body=<>
    <div className="pp-diagnostic-actions">
      <button type="button" className="pp-diagnostic-primary" aria-expanded={importOpen} onClick={()=>{setImportOpen(!importOpen);setImportErrors([]);}}>{t('diagnostic.import')}</button>
      <button type="button" onClick={()=>downloadDiagnostic(aiGuide,'profiprofit-diagnostic-ai-guide.md','text/markdown;charset=utf-8')}>{t('diagnostic.downloadAiGuide')}</button>
      <button type="button" onClick={()=>{start(newDiagnostic());setImportOpen(false);}}>{t('diagnostic.manualInput')}</button>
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
    <h2>{draft?.package.test.title.trim()||t('diagnostic.materials')}</h2>
    {message&&<p role="status">{message}</p>}
    {body}
  </section>;
}
,code:'invalid'}]));}}/></label>
      <button type="submit" disabled={busy}>{replaceLabels.apply}</button></div><Issues issues={importErrors}/>
    </form>
    {validation&&<Issues issues={[...(showIssues?validation.errors:[]),...validation.warnings]}/>}
    <fieldset className="pp-diagnostic-editor" disabled={busy}><Editor test={draft.package.test} onChange={edit}/></fieldset>
    {!dirty&&<Assignment key={draft.id+':'+draft.revision} id={draft.id} revision={draft.revision} user={user}/>}
  </>;
  else body=<>
    <div className="pp-diagnostic-actions">
      <button type="button" className="pp-diagnostic-primary" aria-expanded={importOpen} onClick={()=>{setImportOpen(!importOpen);setImportErrors([]);}}>{t('diagnostic.import')}</button>
      <button type="button" onClick={()=>downloadDiagnostic(aiGuide,'profiprofit-diagnostic-ai-guide.md','text/markdown;charset=utf-8')}>{t('diagnostic.downloadAiGuide')}</button>
      <button type="button" onClick={()=>{start(newDiagnostic());setImportOpen(false);}}>{t('diagnostic.manualInput')}</button>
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
    <h2>{draft?.package.test.title.trim()||t('diagnostic.materials')}</h2>
    {message&&<p role="status">{message}</p>}
    {body}
  </section>;
}
