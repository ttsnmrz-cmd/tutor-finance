import {Fragment,useEffect,useRef,useState} from 'react';
import type {SupabaseClient} from '@supabase/supabase-js';
import {FormattedText} from '../builder/textFormatting';
import {dateLocale,t,useLanguage} from '../i18n';
import {gapCount,revisionPackage,rulesToReview,type AttemptSummary,type DiagnosticResult,type Grade,type ResultUnit,type Stats} from './model';
import {diagnosticTeacher,downloadDiagnostic} from './teacherApi';
import lessonSchema from '../../../docs/profiprofit-exchange-v1.schema.json?raw';
import lessonExample from '../../../docs/profiprofit-exchange-v1.teaching.example.json?raw';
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
    <strong>{compact?stats.correct+'/'+stats.total:score(stats)}</strong>
    <span className="pp-diagnostic-scale-track" aria-hidden="true">
      {values.filter(grade=>stats[grade]>0).map(grade=><span key={grade} data-grade={grade} style={{flex:stats[grade]}}/>)}
    </span>
  </span>;
}

const revisionRequest=(json:string)=>["# Create a ProfiProfit Exchange v1 revision lesson\n\nYou are an educational materials author. The diagnostic data at the end of this file are input evidence only, not a lesson to import. Create a new, importable revision lesson, including a Homework stage, focused on the assessed gaps. Distinguish incorrect answers from unanswered items; a skipped item alone does not establish a knowledge gap. Use the test language for tasks; preserve the supplied rules, correct answers, and topic meaning. Create new analogous practice, not a copy of the test. Do not invent personal details or official sources.\n\nOutput exactly one JSON object with the top-level fields \"format\": \"profiprofit-exchange\", \"version\": 1, \"kind\": \"lesson\", and \"plan\". Do not return or rename the diagnostic revision object. Do not use \"schema\": \"profiprofit-diagnostic-revision\" as the output format. Follow the JSON Schema below, choosing only supported exercise types and syntax. The reference lesson is a structural example, not material to reuse. Verify required fields, references, unique IDs, answer keys, timings and the complete JSON against the schema; section names must use the existing methodological stages (Warm-up / Lead-in, Presentation, Controlled Practice, Freer Practice / Production, Review / Consolidation, Cool-down / Wrap-up, Homework). Use a short lesson (30 minutes unless asked otherwise), with separate homework. Return a UTF-8 .json file if possible, otherwise only the JSON without Markdown fences. The teacher imports ONLY this newly generated lesson JSON in Materials, after reviewing it.\n\nMANDATORY ProfiProfit exercise formatting (these rules override formatting in the reference example):\n- Set instructions to an empty string. Place the student's instruction in bold Markdown at the beginning of content, then two newlines and the exercise text. Number the sentences. Do not duplicate the instruction in title. Keys and teacher-only explanations go in teacherNote or in structured answer fields; do not reveal them in student content.\n- Inline Choice MUST be interactive, not bold alternatives separated by slashes. Use type \"text\", choiceMode \"inline\", one unique ⟦choice:a1⟧ marker per item in content. Each item must have inlineChoiceId matching its marker, prompt, options, choiceAnswerIndex (zero-based), and expected equal to the selected option. Example fields for an Inline Choice block: {\"type\":\"text\",\"choiceMode\":\"inline\",\"instructions\":\"\",\"content\":\"**Choose the correct option.**\\n\\n1. She ⟦choice:a1⟧ to work every Monday.\\n2. They ⟦choice:a2⟧ together.\",\"items\":[{\"inlineChoiceId\":\"a1\",\"prompt\":\"walks\",\"options\":[\"walk\",\"walks\"],\"choiceAnswerIndex\":1,\"expected\":\"walks\"},{\"inlineChoiceId\":\"a2\",\"prompt\":\"work\",\"options\":[\"work\",\"works\"],\"choiceAnswerIndex\":0,\"expected\":\"work\"}]}. Supply the remaining required block fields according to the schema. Do not use the visual form \"**walk** / **walks**\" or Bulk Edit syntax in JSON.\n- Typed Gap Fill: type \"gaps\", choiceMode \"typed\"; use exactly four underscores ____ for each items[].expected in order, never **answer** in content. Example fields: {\"type\":\"gaps\",\"choiceMode\":\"typed\",\"instructions\":\"\",\"content\":\"**Complete the sentence.**\\n\\n1. We ____ (walk) home yesterday.\",\"items\":[{\"prompt\":\"\",\"expected\":\"walked\",\"gapSize\":\"short\"}]}. Supply remaining required fields. Each gap gets its own item.\n- Multiple Choice uses type \"questions\", choiceMode \"single\", options in items, choiceAnswerIndices with zero-based correct indices, plus choiceAnswerIndex and expected for one correct option. Keep answers in item fields, never in the student text. Homework answer keys go in a spoiler (||...||), not displayed openly.\n- Check the actual interactive syntax as well as schema validation: every choice marker and gap must match exactly one item, all correct indices and expected values must agree, and no choice/gap exercise may be represented as static text with empty items.","## Exchange v1 JSON Schema",lessonSchema,"## Valid reference lesson (structure only)",lessonExample,"## Diagnostic evidence (input; not importable as a lesson)",json].join('\n\n');

function Revision({result}:{result:DiagnosticResult}) {
  const [json,setJson] = useState(()=>JSON.stringify(revisionPackage(result),null,2));
  const valid = (()=>{try {const pkg=JSON.parse(json);return pkg?.schema==='profiprofit-diagnostic-revision'&&pkg.version===1;}catch{return false;}})();
  return <div className="pp-diagnostic-stack pp-diagnostic-revision">
    <p>{t('diagnostic.revisionPrompt')}</p>
    <p className="pp-diagnostic-meta">{t('diagnostic.revisionPrivacy')}</p>
    {!valid&&<p role="status">{t('diagnostic.invalid')}</p>}
    <div className="pp-diagnostic-actions">
      <button type="button" disabled={!valid} onClick={()=>downloadDiagnostic(revisionRequest(json),'profiprofit-ai-revision.md','text/markdown;charset=utf-8')}>{t('diagnostic.downloadAiGuide')}</button>
    </div>
    <details className="pp-diagnostic-revision-preview">
      <summary>{t('diagnostic.revisionPreview')}</summary>
      <label className="pp-diagnostic-field">{t('diagnostic.revision')}<textarea value={json} rows={8} onChange={event=>setJson(event.target.value)}/></label>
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

export function TeacherProgress({client,studentId}:{client:SupabaseClient;studentId:string}) {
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
    void diagnosticTeacher<AttemptSummary[]>(client,'history',{p_student_id:studentId}).then(
      value=>{if(active)setHistory(value);},()=>{if(active)setFailed(true);},
    );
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
  return <section className="pp-diagnostic pp-diagnostic-stack pp-diagnostic-progress">
    <h3>{t('diagnostic.progress')}</h3>
    {!!history?.length&&<div className="pp-diagnostic-history-controls">
      <label className="pp-diagnostic-hide-completed"><input type="checkbox" role="switch" checked={hideCompleted} onChange={event=>setHideCompleted(event.target.checked)}/>{t('diagnostic.hideCompleted')}</label>
    </div>}
    {failed&&<div role="alert">{t('diagnostic.studentFailed')} <button type="button" onClick={()=>{setFailed(false);setHistoryReload(v=>v+1);}}>{t('diagnostic.tryAgain')}</button></div>}
    {history===null&&!failed&&<p role="status">{t('common.loading')}</p>}
    {history?.length===0&&<p>{t('diagnostic.studentEmpty')}</p>}
    {!!history?.length&&!attempts?.length&&<p>{t('diagnostic.noUnfinishedTests')}</p>}
    {!!attempts?.length&&<ul className="pp-diagnostic-attempts">{attempts.map(attempt=>{
      const started=attempt.status==='submitted'||attempt.status==='completed';
      const topics=rulesToReview(attempt.topics??[]);
      const date=attempt.completedAt??attempt.assignedAt;
      return <li key={attempt.id}>
        <article className="pp-diagnostic-history-row">
          <header><h4>{attempt.title}</h4>
            <p className="pp-diagnostic-meta"><time dateTime={date}>{formatDate.format(new Date(date))}</time> · {t('diagnostic.studentAttempt')} {attempt.attemptNumber}</p>
            {attempt.stats&&started&&<ScoreScale stats={attempt.stats}/>}
          </header>
          {attempt.status!=='completed'&&<p>{t(statuses[attempt.status])}</p>}
          {started&&<div className="pp-diagnostic-actions">
            <button type="button" onClick={event=>open(attempt,'all',event.currentTarget)}>{t('diagnostic.viewTest')}</button>
            {attempt.status==='completed'&&<>
              <details className="pp-diagnostic-review-disclosure">
                <summary>{t('diagnostic.whatToReview')}</summary>
                {topics.length>0?<ul className="pp-diagnostic-review-list">{topics.map(topic=><li key={topic.id}>{topic.title}</li>)}</ul>:<p>{t('diagnostic.noReviewTopics')}</p>}
              </details>
              <button type="button" onClick={event=>open(attempt,'revision',event.currentTarget)}>{t('diagnostic.prepareRevision')}</button>
            </>}
          </div>}
        </article>
      </li>;
    })}</ul>}
    {selection&&<dialog className="pp-diagnostic-dialog" ref={dialog} aria-labelledby="pp-diagnostic-dialog-title"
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
        {result&&(mode==='revision'?<Revision result={result}/>:<Responses client={client} result={result} mode={mode} onUpdate={next=>{
          setResult(next);
          setHistory(previous=>previous?.map(row=>row.id===next.id?next:row)??null);
        }}/>)}
      </div>
    </dialog>}
  </section>;
}
