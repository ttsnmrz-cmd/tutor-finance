import {useEffect,useRef,useState} from 'react';
import {supabase} from '../supabase';
import {exchangeText as tr} from '../exchange/ExchangeDialogs';
import {downloadExchange,type Exchange} from '../exchange/model';
import {lessonLevels,validateGeneratedLesson,type LessonInput} from './lesson';
import './studio.css';

type Status={enabled:true;reserveMicros:number;budgetMicros:number;spentMicros:number};
type Result={status:'running'}|{status:'succeeded';exchange:Exchange;costMicros:number;spentMicros:number};
export const studioStatus=()=>call<Status>({action:'status'});
async function call<T>(body:object):Promise<T>{
 const {data,error}=await supabase.functions.invoke('ai-lesson-studio',{body});
 if(error){
  if(error.context instanceof Response){
   const result=await error.context.json().catch(()=>null);
   if(result?.code)throw Error(result.code);
  }
  throw Error('retry_result');
 }
 return data as T;
}
const money=(micros:number)=>'$'+(micros/1_000_000).toFixed(2);
const blank:LessonInput={topic:'',cefr:'A2',age:'',minutes:60,objectives:'',requirements:'',homework:false,reserve:false};

function message(code:string){
 const localized:Record<string,[string,string]>={
  budget:['Monthly budget is too low for this request.','На этот запрос не хватает месячного бюджета.'],
  busy:['A generation is already running.','Генерация уже выполняется.'],
  rate_limit:['Daily request limit reached.','Достигнут дневной лимит запросов.'],
  generation_failed:['Generation failed validation.','Результат генерации не прошёл проверку.'],
  retry_result:['Connection interrupted. Check the same request before starting another.','Связь прервалась. Проверьте этот запрос, прежде чем начинать новый.'],
  invalid_input:['Check the input fields.','Проверьте поля формы.'],
  not_found:['The server did not receive this request.','Сервер не получил запрос.']
 };
 const pair=localized[code];
 return pair?tr(...pair):tr('AI Studio is unavailable.','AI Studio недоступна.');
}

function useStudioDialog({status,keyPrefix,onClose,onSave}:{status:Status;keyPrefix:string;onClose:()=>void;onSave:(exchange:Extract<Exchange,{kind:'lesson'}>,id:string,folder:string|null)=>Promise<void>}){
 const dialog=useRef<HTMLDialogElement>(null);
 const active=useRef(false);
 const storage=keyPrefix+':ai-studio';
 const checkpoint=storage+':request';
 const [fields,setFields]=useState<LessonInput>(()=>{
  try{return {...blank,...JSON.parse(localStorage.getItem(storage)||'{}')};}catch{return blank;}
 });
 const [pending,setPending]=useState<{id:string;folder:string|null}|null>(()=>{
  try{return JSON.parse(sessionStorage.getItem(checkpoint)||'null');}catch{return null;}
 });
 const [result,setResult]=useState<Extract<Result,{status:'succeeded'}>>();
 const [error,setError]=useState('');
 const [missing,setMissing]=useState(false);
 const [working,setWorking]=useState('');
 const [saved,setSaved]=useState(false);
 const [spent,setSpent]=useState(status.spentMicros);
 useEffect(()=>{dialog.current?.showModal();},[]);
 function update<K extends keyof LessonInput>(key:K,value:LessonInput[K]){setFields(old=>({...old,[key]:value}));}
 function clear(){sessionStorage.removeItem(checkpoint);setPending(null);setResult(undefined);setMissing(false);}
 async function request(record:{id:string;folder:string|null},generate:boolean){
  if(active.current)return;
  active.current=true;
  setWorking(tr('Checking request…','Проверяем запрос…'));
  setError('');
  try{
   const next=await call<Result>(generate?{action:'generate',id:record.id,input:fields}:{action:'result',id:record.id});
   if(next.status==='running'){setError(tr('Generation is still running. Check again in a moment.','Генерация ещё идёт. Проверьте результат позже.'));return;}
   validateGeneratedLesson(JSON.stringify(next.exchange));
   setResult(next);
   setSpent(next.spentMicros);
  }catch(e){
   const code=(e as Error).message;
   setError(message(code));
   if(code==='not_found')setMissing(true);
   if(['generation_failed','budget','busy','rate_limit','invalid_input'].includes(code))clear();
  }finally{active.current=false;setWorking('');}
 }
 async function save(){
  if(!pending||result?.exchange.kind!=='lesson'||active.current)return;
  active.current=true;setWorking(tr('Saving draft…','Сохраняем черновик…'));setError('');
  try{await onSave(result.exchange,pending.id,pending.folder);clear();setSaved(true);}
  catch{setError(tr('Could not confirm the save. Retry to recover the same draft.','Не удалось подтвердить сохранение. Повторите, чтобы получить тот же черновик.'));}
  finally{active.current=false;setWorking('');}
 }
 function start(folder:string|null){
  if(active.current||pending)return;
  const record={id:crypto.randomUUID(),folder};
  try{
   sessionStorage.setItem(checkpoint,JSON.stringify(record));
   localStorage.setItem(storage,JSON.stringify({cefr:fields.cefr,age:fields.age,minutes:fields.minutes,homework:fields.homework,reserve:fields.reserve}));
  }catch{setError(tr('Browser storage is required to recover a request.','Для восстановления запроса требуется хранилище браузера.'));return;}
  setPending(record);
  void request(record,true);
 }
 const plan=result?.exchange.kind==='lesson'?result.exchange.plan:undefined;
 return {dialog,missing,fields,update,pending,result,error,working,saved,spent,clear,request,save,start,plan};
}

export function LessonStudioDialog(props:Parameters<typeof useStudioDialog>[0]&{folder:string|null}){
 const {dialog,missing,fields,update,pending,result,error,working,saved,spent,clear,request,save,start,plan}=useStudioDialog(props);
 const {onClose,status}=props;
 return <dialog ref={dialog} className="pp-exchange-dialog pp-ai-studio" onCancel={event=>{event.preventDefault();onClose();}}>
  <h2>{tr('AI Lesson Studio','AI Lesson Studio')}</h2>
  <p>{tr('Mock provider · no external AI charges','Тестовый генератор · без внешних расходов на ИИ')}</p>
  <p>{tr('Monthly usage','Расходы за месяц')} {money(spent)} / {money(status.budgetMicros)} · {tr('Maximum reserved per request','Резерв на запрос до')} {money(status.reserveMicros)}</p>
  {saved?<p role="status">{tr('Draft created.','Черновик создан.')}</p>:plan?<section>
   <h3>{plan.title}</h3>
   <p>{plan.cefr} · {plan.duration} min</p>
   <p>{plan.outcomes}</p>
   <p>{plan.vocabulary}</p>
   <ul>{plan.stages.map(stage=><li key={stage.id}><strong>{stage.name}</strong> · {stage.minutes} min
    <ul>{plan.blocks.filter(block=>block.stage===stage.id).map(block=><li key={block.id}>{block.instructions} {block.content}</li>)}</ul>
   </li>)}</ul>
   {result&&<p>{tr('Last request','Последний запрос')} {money(result.costMicros)}</p>}
  </section>:pending?<><button type="button" disabled={!!working} onClick={()=>void request(pending,false)}>{tr('Check result','Проверить результат')}</button>{missing&&<button type="button" onClick={clear}>{tr('Return to form','Вернуться к форме')}</button>}</>:
  <form id="pp-ai-lesson-form" onSubmit={event=>{event.preventDefault();start(props.folder);}}>
   <fieldset disabled={!!working}>
    <label>{tr('Topic','Тема')}<input autoFocus required maxLength={120} value={fields.topic} onChange={event=>update('topic',event.target.value)}/></label>
    <div className="pp-ai-main">
     <label>CEFR<select value={fields.cefr} onChange={event=>update('cefr',event.target.value)}>{lessonLevels.map(level=><option key={level}>{level}</option>)}</select></label>
     <label>{tr('Duration (min)','Длительность (мин)')}<input required type="number" min={15} max={120} value={fields.minutes||''} onChange={event=>update('minutes',Number(event.target.value))}/></label>
    </div>
    <label>{tr('Age group','Возрастная группа')}<input maxLength={60} value={fields.age} onChange={event=>update('age',event.target.value)}/></label>
    <label>{tr('Learning objectives','Цели урока')}<textarea rows={2} maxLength={600} value={fields.objectives} onChange={event=>update('objectives',event.target.value)}/></label>
    <label>{tr('Requirements & preferences','Пожелания')}<textarea rows={2} maxLength={800} value={fields.requirements} onChange={event=>update('requirements',event.target.value)}/></label>
    <label><input type="checkbox" checked={fields.homework} onChange={event=>update('homework',event.target.checked)}/>{tr('Include homework','Добавить домашнюю работу')}</label>
    <label><input type="checkbox" checked={fields.reserve} onChange={event=>update('reserve',event.target.checked)}/>{tr('Include reserve activities','Добавить запасные задания')}</label>
   </fieldset>
  </form>}
  {working&&<p role="status">{working}</p>}
  {error&&<p role="alert">{error}</p>}
  <footer>
   <button type="button" onClick={onClose}>{tr('Close','Закрыть')}</button>
   {plan&&!saved&&<><button type="button" disabled={!!working} onClick={()=>downloadExchange(result!.exchange)}>{tr('Download JSON','Скачать JSON')}</button>
    <button type="button" disabled={!!working} onClick={clear}>{tr('Discard result','Отменить результат')}</button>
    <button type="button" className="primary" disabled={!!working} onClick={()=>void save()}>{tr('Create draft','Создать черновик')}</button></>}
   {!pending&&!saved&&!plan&&<button form="pp-ai-lesson-form" className="primary" disabled={!!working} type="submit">{tr('Generate lesson','Сгенерировать урок')}</button>}
  </footer>
 </dialog>;
}
