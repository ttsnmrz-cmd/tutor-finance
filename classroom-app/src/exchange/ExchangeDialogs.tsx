import {MAX_PACKAGE_BYTES,MAX_PACKAGE_MEDIA_BYTES,PACKAGE_LIMIT_MESSAGE} from '../planning/assetLimits';
import {useEffect,useRef,useState} from 'react';
import {getLanguage} from '../i18n';
import type {Block,Plan} from '../planning/model';
import {assignImportMedia,ImportUploads} from './importUploads';
import {blockWarnings,parseExchange,type Exchange,type ExchangeBlock,type MediaRequest} from './model';
import {packageBlock,packagedFile,type PackagedBlock} from './packageMedia';
import './exchange.css';

export const exchangeText=(en:string,ru:string)=>getLanguage()==='ru'?ru:en;

const exchangeDocs='https://github.com/ttsnmrz-cmd/tutor-finance/blob/refactor-modules/docs/';
function ImportAiGuide({kind}:{kind:'lesson'|'exercises'}){
 const lesson=kind==='lesson';
 const prompt=lesson?exchangeText(
  'Read the attached ProfiProfit Exchange v1 instructions, JSON Schema and example. Prepare a 60-minute English lesson for an adult at B1 level on travel. First propose the lesson plan and exercises. After my approval, generate a complete, validated Exchange v1 JSON file (kind: lesson), including instructions, answer keys, teacher notes, timing and formatting. List any media I need to attach separately.',
  'Изучи приложенные инструкции ProfiProfit Exchange v1, JSON Schema и пример. Подготовь урок английского на 60 минут для взрослого ученика уровня B1 на тему путешествий. Сначала предложи план и упражнения. После моего согласования создай полный проверенный JSON-файл Exchange v1 (kind: lesson) с инструкциями, ключами, заметками преподавателя, таймингом и форматированием. Отдельно перечисли медиафайлы, которые нужно прикрепить.'
 ):exchangeText(
  'Read the attached ProfiProfit Exchange v1 instructions, JSON Schema and example. Prepare exercises on the topic and level I specify. Return a complete, validated Exchange v1 JSON file (kind: exercises) with instructions, answer keys, teacher notes and formatting. List any media I need to attach separately.',
  'Изучи приложенные инструкции ProfiProfit Exchange v1, JSON Schema и пример. Подготовь упражнения по указанным мной теме и уровню. Верни полный проверенный JSON-файл Exchange v1 (kind: exercises) с инструкциями, ключами, заметками преподавателя и форматированием. Отдельно перечисли медиафайлы, которые нужно прикрепить.'
 );
 return <details className="pp-import-ai-guide">
  <summary>{exchangeText('How to prepare materials with ChatGPT','Как подготовить материалы в ChatGPT')}</summary>
  <ol>
   <li>{exchangeText('Open a chat in ChatGPT or create a dedicated project for preparing lessons.','Откройте чат в ChatGPT или создайте отдельный проект для подготовки уроков.')}</li>
   <li>{exchangeText('Download the three reference files below and attach them to the chat or project. The instructions are in Russian; ask ChatGPT to follow them and use your preferred language.','Скачайте три файла ниже и приложите их к чату или проекту.')}<ul className="pp-import-guide-links">
    <li><a href={exchangeDocs+'profiprofit-exchange-v1-chatgpt.md'} target="_blank" rel="noopener noreferrer">{exchangeText('Generation instructions and import guide','Инструкция для ChatGPT и руководство по импорту')}</a></li>
    <li><a href={exchangeDocs+'profiprofit-exchange-v1.schema.json'} target="_blank" rel="noopener noreferrer">{exchangeText('JSON Schema — supported format','JSON Schema — поддерживаемый формат')}</a></li>
    <li><a href={exchangeDocs+'profiprofit-exchange-v1.teaching.example.json'} target="_blank" rel="noopener noreferrer">{exchangeText('Working lesson example','Рабочий пример урока')}</a></li>
   </ul></li>
   <li>{exchangeText('Describe the topic, level, age group, duration, objectives, preferred methodology and activities. Use anonymized student information; do not share access links or credentials.','Укажите тему, уровень, возрастную группу, длительность, цели, методику и желаемые упражнения. Используйте обезличенную информацию об ученике; не передавайте ссылки доступа или пароли.')}</li>
   <li>{exchangeText('Copy and adapt this example request:','Скопируйте и адаптируйте пример запроса:')}<p className="pp-import-guide-prompt">{prompt}</p></li>
   <li>{exchangeText('Save the JSON file from ChatGPT or copy the raw JSON into this dialog. Click Validate, attach requested media (or choose them later), then Import. Open Preview and check the content, answer keys and media before using the material in a lesson.','Сохраните JSON-файл из ChatGPT или вставьте сам JSON в это окно. Нажмите «Проверить», прикрепите запрошенные медиафайлы (или выберите их позже), затем нажмите «Импортировать». Откройте предпросмотр и проверьте содержание, ключи и медиа перед уроком.')}</li>
  </ol>
  <a className="pp-import-full-guide" href={'/guides/ai-teaching.html?lang='+getLanguage()+'&theme='+(document.documentElement.dataset.theme==='dark'?'dark':'light')} target="_blank" rel="noopener noreferrer">{exchangeText('Full guide: set up your teaching assistant and learner profiles','Полное руководство: настройка ассистента и профилей учеников')}</a>
 </details>;
}
type Props={kind:'lesson'|'exercises';plan?:Plan;initialStage?:string;onClose:()=>void;onImport:(value:Exchange,stage:string)=>Promise<void>};
export function ImportDialog({kind,plan,initialStage,onClose,onImport}:Props){
 const dialog=useRef<HTMLDialogElement>(null);
 const lock=useRef(false);
 const [uploads]=useState(()=>new ImportUploads());
 const decoded=useRef(new Map<string,File>());
 const prepared=useRef<Exchange|undefined>(undefined);
 const [text,setText]=useState('');
 const [value,setValue]=useState<Exchange>();
 const [stage,setStage]=useState(initialStage||plan?.stages[0]?.id||'');
 const [files,setFiles]=useState<Record<string,File|undefined>>({});
 const [chooseLater,setChooseLater]=useState(false);
 const [error,setError]=useState('');
 const [progress,setProgress]=useState('');
 const [report,setReport]=useState('');
 useEffect(()=>{dialog.current?.showModal();dialog.current?.querySelector('textarea')?.focus({preventScroll:true});},[]);
 const blocks=(value?.kind==='lesson'?value.plan.blocks:value?.blocks||[]) as ExchangeBlock[];
 const requests=blocks.flatMap(block=>(block.mediaRequests||[]).map(request=>({block,request,key:JSON.stringify([block.id,request.id])})));
 const warningsFor=(block:ExchangeBlock)=>blockWarnings(block,getLanguage()==="ru");
 const blockFile=(key:string)=>requests.some(entry=>entry.key===key&&!!(entry.block as PackagedBlock).exchangeFiles?.[entry.request.id]);
 const missingCount=requests.filter(({key})=>!files[key]&&!blockFile(key)).length;
 const canImport=!!value&&(kind!=='exercises'||!!stage)&&(!missingCount||chooseLater);
 function check(){
  prepared.current=undefined;
  decoded.current.clear();
  setValue(undefined);
  setFiles({});
  setChooseLater(false);
  setError('');
  try{
   const next=parseExchange(text);
   if(next.kind!==kind)throw Error(exchangeText('Choose the matching import entry point.','Выберите импорт урока или упражнений в соответствующем разделе.'));
   setValue(next);
  }catch(error){setError((error as Error).message);}
 }
 async function save(){
  if(!value||!canImport||lock.current)return;
  lock.current=true;
  setError('');
  setProgress(exchangeText('Preparing import…','Подготовка импорта…'));
  try{
   const withoutBytes=(blocks:Block[])=>blocks.map(block=>{
    const {exchangeFiles:_,...metadata}=block as PackagedBlock;
    return metadata;
   });
   const next=prepared.current??structuredClone(value.kind==='lesson'?{...value,plan:{...value.plan,blocks:withoutBytes(value.plan.blocks)}}:{...value,blocks:withoutBytes(value.blocks)});
   const target=(next.kind==='lesson'?next.plan.blocks:next.blocks) as ExchangeBlock[];
   const used=new Set<string>();
   for(const {block,request,key} of prepared.current?[]:requests){
    let file=files[key]??decoded.current.get(key);
    if(!file){file=packagedFile(block,request.id);if(file)decoded.current.set(key,file);}
    if(!file)continue;
    setProgress(exchangeText('Uploading ','Загрузка ')+file.name);
    used.add(key);
    const destination=target.find(candidate=>candidate.id===block.id)! as PackagedBlock;
    assignImportMedia(destination,request,await uploads.upload(key,file,request));
   }
   if(!prepared.current)await uploads.discardUnused(used);
   for(const block of target)delete (block as PackagedBlock).exchangeFiles;
   prepared.current=next;
   const completed=requests.length-target.reduce((count,block)=>count+(block.mediaRequests?.length||0),0);
   setProgress(exchangeText('Saving…','Сохранение…'));
   uploads.beginSave();
   await onImport(next,stage);
   setReport(exchangeText('Imported exercises: ','Импортировано упражнений: ')+target.length+exchangeText('. Media files skipped: ','. Пропущено файлов: ')+(requests.length-completed));
  }catch(error){setError((error as Error).message);}
  finally{lock.current=false;setProgress('');}
 }
 async function cancel(){
  if(lock.current)return;
  lock.current=true;
  setProgress(exchangeText('Closing import…','Закрытие импорта…'));
  try{await uploads.cancel();onClose();}catch(error){setError((error as Error).message);}
  finally{lock.current=false;setProgress('');}
 }
 return <dialog ref={dialog} className="mb-dialog pp-exchange-dialog pp-import-dialog" aria-labelledby="pp-import-heading" onCancel={event=>{event.preventDefault();void cancel();}}>
  <h2 id="pp-import-heading">{kind==='lesson'?exchangeText('Import lesson','Импорт урока'):exchangeText('Import exercises','Импорт упражнений')}</h2>
  <div className="pp-import-body">
  {!report&&<ImportAiGuide kind={kind}/>}
  {!report&&<fieldset disabled={!!progress||!!prepared.current}>
   <label>{exchangeText('JSON file','Файл JSON')}<input type="file" accept=".json,application/json" onChange={async event=>{
    const file=event.target.files?.[0];
    if(!file)return;
    try{if(file.size>MAX_PACKAGE_BYTES)throw Error(PACKAGE_LIMIT_MESSAGE);setText(await file.text());setValue(undefined);setChooseLater(false);setError('');}catch(error){setError((error as Error).message);}
   }}/></label>
   <label>{exchangeText('Or paste JSON','Или вставьте JSON')}<textarea value={text} rows={5} onChange={event=>{setText(event.target.value);setValue(undefined);setChooseLater(false);}}/></label>
   {kind==='exercises'&&<label>{exchangeText('Section','Секция')}<select value={stage} onChange={event=>setStage(event.target.value)}>{plan?.stages.map(section=><option key={section.id} value={section.id}>{section.name}</option>)}</select></label>}
   <button type="button" onClick={check} disabled={!text.trim()}>{exchangeText('Validate','Проверить')}</button>
   {value&&<p role="status">{exchangeText('Exercises checked: ','Проверено упражнений: ')}{blocks.length}</p>}
   {value&&blocks.some(block=>warningsFor(block).length>0)&&<ul className="pp-import-warnings">{blocks.flatMap(block=>warningsFor(block).map((warning,index)=><li key={block.id+index}>{block.title||block.type} · {warning}</li>))}</ul>}
   {requests.map(({key,request})=><div key={key} className="pp-exchange-request">
    <strong>{request.name}{(blockFile(key)&&!files[key])?exchangeText(' · Included in package',' · В пакете'):''}</strong>
    {request.source&&<small>{Object.values(request.source).join(' · ')}</small>}
    <input aria-label={request.name} type="file" accept={request.kind+'/*'} onChange={event=>{const file=event.target.files?.[0];setFiles(old=>({...old,[key]:file}));if(!file)setChooseLater(false);}}/>
   </div>)}
   {missingCount>0&&<div className="pp-exchange-defer"><button type="button" className="pp-exchange-choose-later" aria-pressed={chooseLater} onClick={()=>setChooseLater(current=>!current)}>{chooseLater?'✓ ':''}{exchangeText("I'll choose later","Выберу позже")}</button><small>{chooseLater?exchangeText('The remaining files can be attached in the editor.','Оставшиеся файлы можно прикрепить в редакторе.'):exchangeText('Attach the remaining files or choose them later.','Прикрепите оставшиеся файлы или выберите их позже.')}</small></div>}
  </fieldset>}
  {error&&<p role="alert">{error}</p>}
  {progress&&<p role="status">{progress}</p>}
  {report&&<p role="status">{report}</p>}
  </div>
  <footer className="mb-dialog-actions">
   <button type="button" disabled={!!progress} onClick={()=>void cancel()}>{report?exchangeText('Close','Закрыть'):exchangeText('Cancel','Отмена')}</button>
   {!report&&<button type="button" className="primary" disabled={!canImport||!!progress} onClick={()=>void save()}>{exchangeText('Import','Импортировать')}</button>}
  </footer>
 </dialog>;
}

export function ExportDialog({plan,selected,scope,onClose,onExport}:{plan:Plan;selected:string;scope:string;onClose:()=>void;onExport:(value:{kind:"lesson";plan:Plan}|{kind:"exercises";blocks:Block[]})=>void}){
 const dialog=useRef<HTMLDialogElement>(null);
 const [busy,setBusy]=useState(false);
 const [error,setError]=useState("");
 const [includeFiles,setIncludeFiles]=useState(true);
 const [ids,setIds]=useState(()=>new Set(selected?[selected]:[]));
 useEffect(()=>{dialog.current?.showModal();},[]);
 async function save(full:boolean){
  setBusy(true);setError("");
  try{
   const source=full?plan.blocks:plan.stages.flatMap(stage=>plan.blocks.filter(block=>block.stage===stage.id&&ids.has(block.id)));
   const blocks=[];
   const budget={remaining:MAX_PACKAGE_MEDIA_BYTES,includeFiles};
   for(const block of source)blocks.push(await packageBlock(block,scope,budget));
   onExport(full?{kind:"lesson",plan:{...plan,blocks}}:{kind:"exercises",blocks});
  }catch(error){setError((error as Error).message);}
  finally{setBusy(false);}
 }
 return <dialog ref={dialog} className="mb-dialog pp-exchange-dialog pp-export-dialog" onCancel={event=>{event.preventDefault();if(!busy)onClose();}}>
  <h2>{exchangeText('Export material','Экспорт материала')}</h2>
  <label className="pp-export-option"><input type="checkbox" checked={includeFiles} disabled={busy} onChange={event=>setIncludeFiles(event.target.checked)}/>{exchangeText('Include media files','Включить медиафайлы')}</label>
  <button type="button" className="pp-export-full" disabled={busy} onClick={()=>void save(true)}>{exchangeText('Export full lesson','Экспорт всего урока')}</button>
  <fieldset disabled={busy} className="pp-export-exercises"><legend>{exchangeText('Exercises to export','Упражнения для экспорта')}</legend><div className="pp-export-list">
   {plan.stages.flatMap(stage=>plan.blocks.filter(block=>block.stage===stage.id).map(block=><label className="pp-export-option" key={block.id}>
    <input type="checkbox" checked={ids.has(block.id)} onChange={()=>setIds(old=>{const next=new Set(old);next.has(block.id)?next.delete(block.id):next.add(block.id);return next;})}/><span><small>{stage.name}</small>{block.title||block.type}</span>
   </label>))}</div>
  </fieldset>
  {error&&<p role="alert">{error}</p>}{busy&&<p role="status">{exchangeText("Preparing package…","Подготовка пакета…")}</p>}
  <footer className="mb-dialog-actions"><button type="button" disabled={busy} onClick={onClose}>{exchangeText('Close','Закрыть')}</button><button type="button" className="primary" disabled={!ids.size||busy} onClick={()=>void save(false)}>{exchangeText('Export selected','Экспорт выбранного')}</button></footer>
 </dialog>;
}

export function MissingMedia({block,onChange,include}:{block:PackagedBlock;onChange:(block:Block)=>void;include?:(request:MediaRequest)=>boolean}){
 const requests=(block.mediaRequests||[]).filter(request=>!include||include(request));
 const pending=useRef(false);
 const mounted=useRef(false);
 useEffect(()=>{mounted.current=true;return()=>{mounted.current=false;};},[]);
 const latest=useRef(block);
 latest.current=block;
 const [busy,setBusy]=useState(false);
 const [error,setError]=useState('');
 if(!requests.length)return null;
 return <section className="pp-exchange-request">
  {requests.map(request=><label key={request.id}>{request.name} · {Object.values(request.source||{}).join(' · ')}
   <input type="file" accept={request.kind+'/*'} disabled={busy} onChange={async event=>{
    const file=event.target.files?.[0];
    event.target.value='';
    if(!file||pending.current)return;
    pending.current=true;
    setBusy(true);setError('');
    try{
     const uploads=new ImportUploads();
     let entry;
     try{entry=await uploads.upload(request.id,file,request);}
     catch(error){await uploads.cancel();throw error;}
     if(!mounted.current||!latest.current.mediaRequests?.some(item=>item.id===request.id)){
      await uploads.cancel();
      return;
     }
     const updated=structuredClone(latest.current);
     assignImportMedia(updated,request,entry);
     onChange(updated);
    }catch(error){setError((error as Error).message);}
    finally{pending.current=false;setBusy(false);}
   }}/>
  </label>)}
  {error&&<p role="alert">{error}</p>}
 </section>;
}
