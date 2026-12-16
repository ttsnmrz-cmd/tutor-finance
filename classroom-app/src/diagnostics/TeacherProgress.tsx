import {useEffect,useState} from 'react';
import type {SupabaseClient} from '@supabase/supabase-js';
import {dateLocale,t,useLanguage} from '../i18n';
import {revisionPackage,rulesToReview,topicTimeline,type AttemptSummary,type DiagnosticResult,type Grade,type Stats} from './model';
import {diagnosticTeacher,downloadDiagnostic} from './teacherApi';
import './diagnostics.css';

const gradeMessages = {
  correct:'diagnostic.studentCorrect',incorrect:'diagnostic.studentIncorrect',
  unanswered:'diagnostic.studentUnanswered',manual:'diagnostic.studentManual',
} as const;
const statusMessages = {
  assigned:'diagnostic.statusAssigned',in_progress:'diagnostic.statusInProgress',
  submitted:'diagnostic.statusSubmitted',completed:'diagnostic.studentCompleted',
} as const;
const formatDate = (date:string)=>new Intl.DateTimeFormat(dateLocale(),{dateStyle:'medium',timeStyle:'short'}).format(new Date(date));
const age = (date:string)=>new Intl.RelativeTimeFormat(dateLocale(),{numeric:'auto'}).format(
  Math.min(0,-Math.floor((Date.now()-new Date(date).getTime())/86_400_000)),'day',
);

function Score({stats,overall=false}:{stats:Stats;overall?:boolean}) {
  const scored = stats.correct+stats.incorrect;
  return <dl className="pp-diagnostic-score" data-overall={overall||undefined}>
    {overall?<div><dt>{t('diagnostic.studentCorrect')}</dt><dd>{t('diagnostic.correctOutOf')
      .replace('{correct}',stats.correct.toLocaleString(dateLocale())).replace('{total}',stats.total.toLocaleString(dateLocale()))}</dd></div>:<>
      <div><dt>{t('diagnostic.score')}</dt><dd>{scored?new Intl.NumberFormat(dateLocale(),{style:'percent',maximumFractionDigits:0}).format(stats.correct/scored):'—'}</dd></div>
      <div><dt>{t('diagnostic.sample')}</dt><dd>{scored} / {stats.total}</dd></div>
    </>}
    {(Object.keys(gradeMessages) as Grade[]).filter(grade=>!overall||grade!=='correct'&&(grade!=='manual'||!!stats.manual)).map(grade=><div key={grade}><dt>{t(gradeMessages[grade])}</dt><dd>{stats[grade]}</dd></div>)}
  </dl>;
}

function Revision({result}:{result:DiagnosticResult}) {
  const [preview,setPreview] = useState(false);
  const [json,setJson] = useState(()=>JSON.stringify(revisionPackage(result)));
  const valid = (()=>{try {return JSON.parse(json)?.schema==='profiprofit-diagnostic-revision';}catch{return false;}})();
  return <details className="pp-diagnostic-section">
    <summary>{t('diagnostic.revision')}</summary>
    <p>{t('diagnostic.revisionPrivacy')}</p>
    <div className="pp-diagnostic-actions">
      <button type="button" aria-expanded={preview} onClick={()=>setPreview(!preview)}>{t('diagnostic.revisionPreview')}</button>
      <button type="button" disabled={!preview||!valid} onClick={()=>downloadDiagnostic(json,'profiprofit-diagnostic-revision.json')}>{t('diagnostic.export')}</button>
    </div>
    {preview&&<>
      <label className="pp-diagnostic-field">{t('diagnostic.revision')}<textarea value={json} rows={8} onChange={event=>setJson(event.target.value)}/></label>
      {!valid&&<p role="status">{t('diagnostic.invalid')}</p>}
      <p>{t('diagnostic.revisionPrompt')}</p>
    </>}
  </details>;
}

function Result({client,result,onUpdate}:{client:SupabaseClient;result:DiagnosticResult;onUpdate:(result:DiagnosticResult)=>void}) {
  const [review,setReview] = useState<Record<string,'correct'|'incorrect'>>({});
  const [busy,setBusy] = useState(false);
  const [error,setError] = useState(false);
  const topics = result.topics??[];
  const reviewTopics=rulesToReview(topics);
  const otherTopics=topics.filter(topic=>!topic.incorrect);
  return <article className="pp-diagnostic-stack pp-diagnostic-result">
    <header>
      <h3>{result.title}</h3>
      <p className="pp-diagnostic-meta">{t(statusMessages[result.status])} · {t('diagnostic.studentAttempt')} {result.attemptNumber} · <time>{formatDate(result.completedAt??result.assignedAt)}</time></p>
    </header>
    {result.stats&&<Score stats={result.stats} overall/>}
    <section className="pp-diagnostic-stack">
      <h4>{t('diagnostic.whatToReview')}</h4>
      {reviewTopics.length===0&&<p>{t('diagnostic.noReviewTopics')}</p>}
      {reviewTopics.map(topic=><details key={topic.id} className="pp-diagnostic-section">
        <summary><strong>{topic.title}</strong> <span className="pp-diagnostic-meta">{t('diagnostic.studentIncorrect')} {topic.incorrect} · {t('diagnostic.sample')} {topic.correct+topic.incorrect} / {topic.total}</span></summary>
        <Score stats={topic}/>
        <TopicNotes topic={topic}/>
      </details>)}
      {!!reviewTopics.length&&<p className="pp-diagnostic-meta">{t('diagnostic.sharedTopicErrors')}</p>}
      {!!otherTopics.length&&<details className="pp-diagnostic-section">
        <summary>{t('diagnostic.otherTopics')}</summary>
        {otherTopics.map(topic=><details key={topic.id} className="pp-diagnostic-section">
          <summary>{topic.title} · {topic.total?t('diagnostic.sample')+' '+(topic.correct+topic.incorrect)+' / '+topic.total:t('diagnostic.untested')}</summary>
          {topic.total>0&&<Score stats={topic}/>}
          <TopicNotes topic={topic}/>
        </details>)}
      </details>}
    </section>
    <details className="pp-diagnostic-section">
    <summary>{t('diagnostic.unitResults')}</summary>
    <form className="pp-diagnostic-stack" onSubmit={async event=>{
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
      {(result.units??[]).map(unit=>{
        const display = (answer:string)=>unit.options?.find(option=>option.id===answer)?.label??answer;
        const graded = unit.status!=='manual'||result.status!=='submitted';
        return <details key={unit.id} className="pp-diagnostic-section">
          <summary>{unit.number} · {t(gradeMessages[unit.status])}</summary>
          <dl className="pp-diagnostic-details">
            <dt>{t('diagnostic.prompt')}</dt><dd>{unit.sentencePrompt??unit.prompt}</dd>
            <dt>{t('diagnostic.studentResponse')}</dt><dd>{unit.answer?display(unit.answer):'—'}</dd>
            <dt>{t('diagnostic.acceptedAnswers')}</dt><dd>{unit.accepted?.map(display).join(' · ')||'—'}</dd>
            {unit.explanation&&<><dt>{t('diagnostic.explanation')}</dt><dd>{unit.explanation}</dd></>}
          </dl>
          {topics.filter(topic=>unit.topicIds.includes(topic.id)).map(topic=><div key={topic.id}>
            <strong>{topic.number} {topic.title}</strong><TopicNotes topic={topic}/>
          </div>)}
          {!graded&&<label className="pp-diagnostic-field">{t('diagnostic.reviewDecision')}<select value={review[unit.id]??''}
            onChange={event=>{
              const value = event.target.value;
              setReview(previous=>{
                const next = {...previous};
                if (value==='correct'||value==='incorrect') next[unit.id]=value;
                else delete next[unit.id];
                return next;
              });
            }}>
            <option value="">{t('diagnostic.studentManual')}</option>
            <option value="correct">{t('diagnostic.studentCorrect')}</option>
            <option value="incorrect">{t('diagnostic.studentIncorrect')}</option>
          </select></label>}
        </details>;
      })}
      {result.status==='submitted'&&<div className="pp-diagnostic-actions">
        <button type="submit" disabled={busy||!Object.keys(review).length}>{t('diagnostic.saveReview')}</button>
        {error&&<span role="alert">{t('diagnostic.studentFailed')}</span>}
      </div>}
    </form>
    </details>
    {result.status==='completed'&&<Revision result={result}/>}
  </article>;
}

function TopicNotes({topic}:{topic:{rule:string;example:string;source:string}}) {
  return <dl className="pp-diagnostic-details">
    <dt>{t('diagnostic.rule')}</dt><dd>{topic.rule}</dd>
    <dt>{t('diagnostic.example')}</dt><dd>{topic.example}</dd>
    <dt>{t('diagnostic.source')}</dt><dd>{topic.source}</dd>
  </dl>;
}

export function TeacherProgress({client,studentId}:{client:SupabaseClient;studentId:string}) {
  useLanguage();
  const [history,setHistory] = useState<AttemptSummary[]|null>(null);
  const [result,setResult] = useState<DiagnosticResult|null>(null);
  const [selection,setSelection] = useState<string|null>(null);
  const [failed,setFailed] = useState(false);
  const [resultFailed,setResultFailed] = useState(false);
  const [reload,setReload] = useState(0);
  useEffect(()=>{
    let active=true;
    void diagnosticTeacher<AttemptSummary[]>(client,'history',{p_student_id:studentId}).then(
      value=>{if(active)setHistory(value);},()=>{if(active)setFailed(true);},
    );
    return ()=>{active=false;};
  },[client,studentId,reload]);
  useEffect(()=>{
    if (!selection) return;
    let active=true;
    void diagnosticTeacher<DiagnosticResult>(client,'result',{p_id:selection,p_student_id:studentId}).then(
      value=>{if(active)setResult(value);},()=>{if(active)setResultFailed(true);},
    );
    return ()=>{active=false;};
  },[client,studentId,selection,reload]);
  return <section className="pp-diagnostic pp-diagnostic-stack">
    <h3>{t('diagnostic.progress')}</h3>
    {failed&&<div role="alert">{t('diagnostic.studentFailed')} <button type="button" onClick={()=>{setFailed(false);setReload(v=>v+1);}}>{t('diagnostic.tryAgain')}</button></div>}
    {history===null&&!failed&&<p role="status">{t('common.loading')}</p>}
    {history?.length===0&&<p>{t('diagnostic.studentEmpty')}</p>}
    {!!history?.length&&<ul className="pp-diagnostic-attempts">{history.map(attempt=>
      <li key={attempt.id}>
        {attempt.status==='submitted'||attempt.status==='completed'?
        <button type="button" aria-pressed={selection===attempt.id} onClick={()=>{
          if (selection===attempt.id&&!resultFailed) return;
          if (selection===attempt.id) setReload(v=>v+1);
          setResult(null);setResultFailed(false);setSelection(attempt.id);
        }}>{attempt.title} · {t('diagnostic.studentAttempt')} {attempt.attemptNumber}</button>:
        <strong>{attempt.title} · {t('diagnostic.studentAttempt')} {attempt.attemptNumber}</strong>}
        <span className="pp-diagnostic-meta">{t(statusMessages[attempt.status])} · {formatDate(attempt.completedAt??attempt.assignedAt)}</span>
      </li>)}
    </ul>}
    {resultFailed&&<p role="alert">{t('diagnostic.studentFailed')}</p>}
    {selection&&!result&&!resultFailed&&<p role="status">{t('common.loading')}</p>}
    {result&&<Result key={result.id} client={client} result={result} onUpdate={next=>{
      setResult(next);
      setHistory(previous=>previous?.map(row=>row.id===next.id?next:row)??null);
    }}/>}
    {!!history?.length&&<section className="pp-diagnostic-stack"><h4>{t('diagnostic.timeline')}</h4>
      {history.length===1&&<p className="pp-diagnostic-meta">{formatDate(history[0].assignedAt)} · {t('diagnostic.firstAttempt')}</p>}
      {topicTimeline(history).map(group=><details key={group.key} className="pp-diagnostic-section">
        <summary>{group.topic.title} · {group.language} · {group.difficultyId}</summary>
        <ol className="pp-diagnostic-stack">{group.points.map(point=><li key={point.attemptId}>
          <time dateTime={point.date}>{formatDate(point.date)}</time> · {age(point.date)}
          <Score stats={point.stats}/>
        </li>)}</ol>
      </details>)}
    </section>}
  </section>;
}
