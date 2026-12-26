import {createPortal} from 'react-dom';
import {Fragment,useEffect,useRef,useState} from 'react';
import type {SupabaseClient} from '@supabase/supabase-js';
import {defaultLessonDuration} from '../planning/model';
import {FormattedText} from '../builder/textFormatting';
import {dateLocale,t,useLanguage} from '../i18n';
import {gapCount,revisionPackage,rulesToReview,type AttemptSummary,type DiagnosticResult,type Grade,type ResultUnit,type Stats} from './model';
import {diagnosticTeacher,downloadDiagnostic} from './teacherApi';
import exchangeGuide from '../../../ai/lesson-instructions.md?raw';
import {ListState} from '../ui/ListState';
import {ToolIcon} from '../materials/LibraryTools';
import './diagnostics.css';

const grades = {
  correct:'diagnostic.studentCorrect',incorrect:'diagnostic.studentIncorrect',
  unanswered:'diagnostic.studentUnanswered',manual:'diagnostic.studentManual',
} as const;
const statuses = {
  assigned:'diagnostic.statusAssigned',in_progress:'homework.inProgress',submitted:'diagnostic.studentSubmitted',
} as const;
const score = ({correct,total}:Stats)=>t('diagnostic.correctOutOf')
  .replace('{correct}',correct.toLocaleString(dateLocale())).replace('{total}',total.toLocaleString(dateLocale()));
const displayAnswer = (unit:ResultUnit,value:string)=>unit.options?value.split(',').map(id=>unit.options?.find(option=>option.id===id)?.label??id).join(' / '):value;
type Mode='all'|'errors'|'revision';

function ScoreScale({stats,compact=false}:{stats:Stats;compact?:boolean}) {
  const values:Grade[]=['correct','incorrect','unanswered','manual'];
  const label=values.map(grade=>t(grades[grade])+': '+stats[grade]).join(' · ');
  return <span className="pp-diagnostic-scale" title={label} aria-label={score(stats)+' · '+label}>
    <strong>{compact?stats.correct+'/'+stats.total:score(stats)}
      {!compact&&stats.total>0&&stats.manual===0&&' · '+(stats.correct/stats.total).toLocaleString(dateLocale(),{style:'percent'})}
    </strong>
    <span className="pp-diagnostic-scale-track" aria-hidden="true">
      {values.filter(grade=>stats[grade]>0).map(grade=><span key={grade} data-grade={grade} style={{flex:stats[grade]}}/>)}
    </span>
  </span>;
}

const revisionGuide = exchangeGuide
  .replace('Сразу выполни задание.', '')
  .replace('В уроке по умолчанию 60 минут.', '');

function Revision({topics}:{topics:DiagnosticResult['topics']}) {
  const [kind,setKind]=useState('exercises');
  const [count,setCount]=useState(5);
  const [minutes,setMinutes]=useState(defaultLessonDuration);
  const lesson=kind==='lesson';
  const options=Array.from({length:lesson?16:15},(_,i)=>lesson?15+i*5:i+1);
  const request=lesson
    ? `Подготовь целый урок для импорта в «Материалы» (kind="lesson"). Длительность в минутах — ${minutes}.`
    :kind==='exercises'
    ? `Подготовь отдельные упражнения для импорта в выбранную секцию существующего урока (kind="exercises"). Точное количество упражнений — ${count}.`
    : 'Сначала спроси, нужен ли целый урок (kind="lesson", импорт в «Материалы») или отдельные упражнения (kind="exercises", импорт в выбранную секцию существующего урока). Уточни длительность урока в минутах или количество упражнений.';
  const markdown = [
    '# Повторение после диагностики',
    request,
    'Если параметры не указаны в пакете или сообщении преподавателя, уточни их до генерации JSON. Не выбирай значения по умолчанию.',
    'Создай новые задания по темам с ошибками, не копируй тест. Пропуск сам по себе не доказывает пробел. Если тема с ошибками обозначена только номером, уточни название правила. Если ошибок или данных по темам нет, спроси, что повторить.',
    '## Итоги по темам',
    'correct — верно, incorrect — неверно, unanswered — пропущено.',
    JSON.stringify(revisionPackage(topics??[]),null,2),
    revisionGuide.trim(),
  ].join('\n\n');
  return <div className="pp-diagnostic-stack pp-diagnostic-revision">
    <div className="pp-diagnostic-fields">
      <label className="pp-diagnostic-field">{t('diagnostic.revisionKind')}
        <select value={kind} onChange={event=>setKind(event.target.value)}>
          <option value="exercises">{t('diagnostic.revisionExercises')}</option>
          <option value="lesson">{t('diagnostic.revisionLesson')}</option>
          <option value="">{t('diagnostic.revisionAsk')}</option>
        </select>
      </label>
      {kind&&<label className="pp-diagnostic-field">
        {t(lesson?'diagnostic.revisionMinutes':'diagnostic.revisionCount')}
        <select value={lesson?minutes:count} onChange={event=>(lesson?setMinutes:setCount)(Number(event.target.value))}>
          {options.map(value=><option key={value} value={value}>{value}</option>)}
        </select>
      </label>}
    </div>
    <p>{t(!kind?'diagnostic.revisionPrompt':lesson?'diagnostic.revisionImportLesson':'diagnostic.revisionImportExercises')}</p>
    <div className="pp-diagnostic-actions">
      <button type="button" onClick={()=>downloadDiagnostic(markdown,'profiprofit-ai-revision.md','text/markdown;charset=utf-8')}>{t('diagnostic.downloadAiGuide')}</button>
    </div>
    <details className="pp-diagnostic-revision-preview">
      <summary>{t('diagnostic.revisionPreview')}</summary>
      <label className="pp-diagnostic-field">{t('diagnostic.revision')}<textarea value={markdown} rows={8} readOnly/></label>
    </details>
  </div>;
}

type ResponseLine={prompt:string;units:ResultUnit[];inline:boolean};

function responseLines(units:ResultUnit[],prompt:string):ResponseLine[] {
  // The result returns sentence text per gap in scoring order. Consume one
  // sentence's markers at a time, even when consecutive sentences repeat.
  if (!units.some(unit=>unit.sentencePrompt)&&prompt&&gapCount(prompt)===units.length&&units.every(unit=>!unit.options?.length)) {
    return [{prompt,units,inline:true}];
  }
  const lines:ResponseLine[]=[];
  for(let offset=0;offset<units.length;){
    const unit=units[offset];
    const sentence=unit.sentencePrompt;
    const count=sentence?gapCount(sentence):0;
    const group=units.slice(offset,offset+count);
    if(sentence&&count&&group.length===count&&group.every(gap=>gap.sentencePrompt===sentence)){
      lines.push({prompt:sentence,units:group,inline:true});
      offset+=count;
    }else{
      const text=sentence??unit.prompt;
      lines.push({prompt:text,units:[unit],inline:gapCount(text)===1});
      offset++;
    }
  }
  return lines;
}

function Answer({unit}:{unit:ResultUnit}) {
  const label=t(grades[unit.status]);
  const answer=unit.status==='unanswered'?'':unit.answer?displayAnswer(unit,unit.answer):label;
  return <span className="pp-diagnostic-answer" data-grade={unit.status}>{answer}
    {(unit.answer||unit.status==='unanswered')&&<span className="pp-diagnostic-sr">{label}</span>}
  </span>;
}

function Responses({client,result,mode,onUpdate}:{client:SupabaseClient;result:DiagnosticResult;mode:Mode;onUpdate:(result:DiagnosticResult)=>void}) {
  const [review,setReview] = useState<Record<string,'correct'|'incorrect'>>({});
  const [busy,setBusy] = useState(false);
  const [error,setError] = useState(false);
  const onlyErrors=mode==='errors';
  const display=(unit:ResultUnit)=>!onlyErrors||unit.status==='incorrect';
  const groups=new Map<number|undefined,ResultUnit[]>();
  for (const unit of result.units) {
    const group=groups.get(unit.exerciseRef)??[];
    group.push(unit);
    groups.set(unit.exerciseRef,group);
  }
  return <form className="pp-diagnostic-stack" onSubmit={async event=>{
    event.preventDefault();
    if (busy||!Object.keys(review).length) return;
    setBusy(true);
    setError(false);
    try {
      const next = await diagnosticTeacher<DiagnosticResult>(client,'review',{p_id:result.id,p_payload:review});
      setReview({});
      onUpdate(next);
    } catch {setError(true);}
    finally {setBusy(false);}
  }}>
    {!onlyErrors&&result.topics.length>0&&<section>
      <h4>{t('diagnostic.topics')}</h4>
      <ul className="pp-diagnostic-review-list">{result.topics.map(topic=><li className="pp-diagnostic-topic-row" key={topic.id}><span>{topic.title}</span><ScoreScale stats={topic} compact/></li>)}</ul>
    </section>}
    {onlyErrors&&!result.units.some(display)&&<p>{t('diagnostic.noIncorrectAnswers')}</p>}
    {[...groups].filter(([,units])=>units.some(display)).map(([ref,units])=>{
      const prompt=result.exercises?.find(exercise=>exercise.ref===ref)?.prompt??'';
      const lines=responseLines(units,prompt);
      return <section className="pp-diagnostic-stack" key={ref??'units'}>
        {ref!==undefined&&<h4 className="pp-diagnostic-exercise-heading">{t('diagnostic.exercise')} {ref}</h4>}
        {prompt&&lines[0]?.prompt!==prompt&&<p className="pp-diagnostic-instruction"><FormattedText text={prompt}/></p>}
        {lines.filter(line=>line.units.some(display)).map(line=>{
          const visible=line.units.filter(display);
          return <div className="pp-diagnostic-response" data-incorrect={visible.some(unit=>unit.status==='incorrect')} key={line.units[0].id}>
            <p><strong>{visible.map(unit=>unit.number).join(', ')} </strong>
              {line.inline?<FormattedText text={line.prompt} gaps renderGap={index=>{
                const unit=line.units[index];
                return unit&&display(unit)?<Answer unit={unit}/>:'__';
              }}/>:<><FormattedText text={line.prompt}/> <Answer unit={visible[0]}/></>}
              {visible.filter(unit=>unit.status==='incorrect'&&unit.accepted.length>0).map(unit=><span className="pp-diagnostic-correction" key={unit.id}> → {line.units.length>1&&<>{unit.number}: </>}{unit.accepted.map(answer=>displayAnswer(unit,answer)).join(' · ')}</span>)}
            </p>
            {visible.map(unit=><Fragment key={unit.id}>
              {unit.status==='incorrect'&&unit.explanation&&<p className="pp-diagnostic-response-note">{unit.explanation}</p>}
              {unit.status==='manual'&&result.status==='submitted'&&<label className="pp-diagnostic-field">{t('diagnostic.reviewDecision')}<select
                disabled={busy} value={review[unit.id]??''} onChange={event=>{
                  const value=event.target.value;
                  setReview(previous=>{
                    const next={...previous};
                    if(value==='correct'||value==='incorrect')next[unit.id]=value;
                    else delete next[unit.id];
                    return next;
                  });
                }}>
                <option value="">{t('diagnostic.studentManual')}</option>
                <option value="correct">{t(grades.correct)}</option>
                <option value="incorrect">{t(grades.incorrect)}</option>
              </select></label>}
            </Fragment>)}
          </div>;
        })}
      </section>;
    })}
    {!onlyErrors&&result.status==='submitted'&&<div className="pp-diagnostic-actions">
      <button type="submit" disabled={busy||!Object.keys(review).length}>{t('diagnostic.saveReview')}</button>
      {error&&<span role="alert">{t('diagnostic.studentFailed')}</span>}
    </div>}

  </form>;
}

type ProgressProps={filterSlot?:HTMLElement|null;client:SupabaseClient;studentId:string;openTests?:()=>void};
export function TeacherProgress(props:ProgressProps){
  return <ProgressHistory key={props.studentId} {...props}/>;
}

function ProgressHistory({client,studentId,openTests,filterSlot}:ProgressProps) {
  useLanguage();
  const [history,setHistory] = useState<AttemptSummary[]|null>(null);
  const [result,setResult] = useState<DiagnosticResult|null>(null);
  const [selection,setSelection] = useState<AttemptSummary|null>(null);
  const [mode,setMode] = useState<Mode>('all');
  const [hideCompleted,setHideCompleted] = useState(false);
  const [failed,setFailed] = useState(false);
  const [resultFailed,setResultFailed] = useState(false);
  const [historyReload,setHistoryReload] = useState(0);
  const [resultReload,setResultReload] = useState(0);
  const dialog=useRef<HTMLDialogElement>(null);
  const trigger=useRef<HTMLButtonElement|null>(null);
  const selectedId=selection?.id;
  useEffect(()=>{
    let active=true;
    void diagnosticTeacher<AttemptSummary[]>(client,'history',{p_student_id:studentId}).then(value=>{
      if(!active)return;
      if(!Array.isArray(value))throw new TypeError();
      setHistory(value);
    }).catch(error=>{
      if(!active)return;
      const code=error?.code;
      console.warn('diagnostic_teacher history',typeof code==='string'&&/^(PGRST[0-9]{3}|[A-Z0-9]{5})$/.test(code)?code:'failed');
      setFailed(true);
    });
    return ()=>{active=false;};
  },[client,studentId,historyReload]);
  useEffect(()=>{
    if (!selectedId) return;
    let active=true;
    void diagnosticTeacher<DiagnosticResult>(client,'result',{p_id:selectedId,p_student_id:studentId}).then(
      value=>{if(active)setResult(value);},()=>{if(active)setResultFailed(true);},
    );
    return ()=>{active=false;};
  },[client,studentId,selectedId,resultReload]);
  useEffect(()=>{
    const modal=dialog.current;
    if(!modal||!selectedId)return;
    modal.showModal();
    return ()=>modal.close();
  },[selectedId]);

  function open(attempt:AttemptSummary,nextMode:Mode,button:HTMLButtonElement){
    trigger.current=button;
    setResult(null);
    setResultFailed(false);
    setSelection(attempt);
    setMode(nextMode);
  }
  function close(){
    setSelection(null);
    requestAnimationFrame(()=>trigger.current?.focus());
  }

  const attempts=history?.filter(attempt=>!hideCompleted||attempt.status!=='completed')
    .sort((a,b)=>Number(b.status==='completed')-Number(a.status==='completed'));
  const formatDate=new Intl.DateTimeFormat(dateLocale(),{day:'2-digit',month:'2-digit',year:'numeric'});
  useEffect(()=>{
    const tabs=filterSlot?.previousElementSibling;
    if(!tabs||typeof ResizeObserver==='undefined')return;
    // Keep the active (last) tab visible when the filter appears or its label changes width.
    const observer=new ResizeObserver(()=>{tabs.scrollLeft=tabs.scrollWidth;});
    observer.observe(tabs);
    return ()=>observer.disconnect();
  },[filterSlot]);
  const filterLabel=t('diagnostic.hideCompleted');
  const filter=!!history?.length&&<button type="button" className="pp-diagnostic-hide-completed"
    title={filterLabel} aria-label={filterLabel} aria-pressed={hideCompleted} onClick={()=>setHideCompleted(value=>!value)}>
    <ToolIcon kind="filter"/><span>{filterLabel}</span>
  </button>;
  return <section className="pp-diagnostic pp-diagnostic-stack pp-diagnostic-progress" aria-busy={history===null&&!failed}>
    <h3>{t('diagnostic.progress')}</h3>
    {filterSlot?createPortal(filter,filterSlot):filter}
    {failed?<ListState kind="error" title={t('diagnostic.progressFailed')}
      action={{label:t('diagnostic.tryAgain'),onClick:()=>{setFailed(false);setHistoryReload(v=>v+1);}}}/>:
      history===null?<ListState kind="loading" label={t('common.loading')}/>:
      history.length===0?<ListState kind="empty" icon={<ToolIcon kind="diagnostics"/>}
        title={t('diagnostic.progressHint')} description={t('diagnostic.progressAdvice')}
        action={openTests&&{label:t('diagnostic.openTests')+' →',onClick:openTests}}/>:
      !attempts?.length?<ListState kind="filtered" icon={<ToolIcon kind="filter"/>}
        title={t('diagnostic.noUnfinishedTests')}
        action={{label:t('diagnostic.showAllTests'),onClick:()=>setHideCompleted(false)}}/>:null}
    {!!attempts?.length&&<ul className="pp-diagnostic-attempts">{attempts.map(attempt=>{
      const canView=attempt.status==='submitted'||attempt.status==='completed';
      const topics=rulesToReview(attempt.topics??[]);
      const date=attempt.completedAt??attempt.assignedAt;
      return <li key={attempt.id}>
        <article className="pp-diagnostic-history-row">
          <header>
            <h4>{canView?<button type="button" className="pp-diagnostic-test-title" aria-haspopup="dialog"
              onClick={event=>open(attempt,'all',event.currentTarget)}>{attempt.title}</button>:attempt.title}</h4>
            <p className="pp-diagnostic-meta"><time dateTime={date}>{formatDate.format(new Date(date))}</time> · {t('diagnostic.studentAttempt')} {attempt.attemptNumber}</p>
            <div className="pp-diagnostic-outcome">
              {attempt.status!=='completed'&&<span data-status={attempt.status}>{t(statuses[attempt.status])}</span>}
              {attempt.stats&&canView&&<ScoreScale stats={attempt.stats}/>}
            </div>
          </header>
          {attempt.status==='completed'&&<div className="pp-diagnostic-actions">
              <details className="pp-diagnostic-review-disclosure">
                <summary>{t('diagnostic.whatToReview')}</summary>
                {topics.length>0?<ul className="pp-diagnostic-review-list">{topics.map(topic=><li key={topic.id}>{topic.title}</li>)}</ul>:<p>{t('diagnostic.noReviewTopics')}</p>}
              </details>
              <button type="button" onClick={event=>open(attempt,'revision',event.currentTarget)}>
                <svg aria-hidden="true" width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round">
                  <path d="M10 3Q10 13 1 13Q10 13 10 23Q10 13 19 13Q10 13 10 3Z"/><circle cx="19" cy="5" r="3"/>
                </svg>
                {t('diagnostic.prepareRevision')}
              </button>
          </div>}
        </article>
      </li>;
    })}</ul>}
    {selection&&<dialog className="pp-diagnostic-dialog" style={mode==='revision'?{width:'min(480px, 94vw)'}:undefined} ref={dialog} aria-labelledby="pp-diagnostic-dialog-title"
      onCancel={event=>{event.preventDefault();close();}}>
      <div className="pp-diagnostic-stack">
        <header className="pp-diagnostic-dialog-heading">
          <h3 id="pp-diagnostic-dialog-title">{mode==='revision'?t('diagnostic.prepareRevision'):selection.title}</h3>
          <button type="button" aria-label={t('guide.closeLabel')} onClick={close}>×</button>
        </header>
        {mode!=='revision'&&<div className="pp-diagnostic-actions">
          <button type="button" aria-pressed={mode==='all'} onClick={()=>setMode('all')}>{t('diagnostic.allAnswers')}</button>
          <button type="button" aria-pressed={mode==='errors'} onClick={()=>setMode('errors')}>{t('diagnostic.onlyErrors')}</button>
        </div>}
        {resultFailed&&<div role="alert">{t('diagnostic.studentFailed')} <button type="button" onClick={()=>{setResultFailed(false);setResultReload(v=>v+1);}}>{t('diagnostic.tryAgain')}</button></div>}
        {!result&&!resultFailed&&<p role="status">{t('common.loading')}</p>}
        {result&&(mode==='revision'?<Revision topics={result.topics}/>:<Responses client={client} result={result} mode={mode} onUpdate={next=>{
          setResult(next);
          setHistory(previous=>previous?.map(row=>row.id===next.id?next:row)??null);
        }}/>)}
      </div>
    </dialog>}
  </section>;
}
