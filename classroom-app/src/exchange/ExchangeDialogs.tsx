import {useEffect,useRef,useState} from 'react';
import {getLanguage} from '../i18n';
import type {Block,Plan} from '../planning/model';
import {uploadClassroomImage} from '../builder/galleryStorage';
import {uploadMedia} from '../builder/mediaStorage';
import {blockWarnings,parseExchange,type Exchange,type ExchangeBlock} from './model';
import {attachInlineImage,packageBlock,packagedFile,type PackagedBlock} from './packageMedia';
import './exchange.css';

export const exchangeText=(en:string,ru:string)=>getLanguage()==='ru'?ru:en;

type Props={kind:'lesson'|'exercises';plan?:Plan;initialStage?:string;onClose:()=>void;onImport:(value:Exchange,stage:string)=>Promise<void>};
export function ImportDialog({kind,plan,initialStage,onClose,onImport}:Props){
 const dialog=useRef<HTMLDialogElement>(null);
 const lock=useRef(false);
 const prepared=useRef<Exchange|undefined>(undefined);
 const [text,setText]=useState('');
 const [value,setValue]=useState<Exchange>();
 const [stage,setStage]=useState(initialStage||plan?.stages[0]?.id||'');
 const [files,setFiles]=useState<Record<string,File|null|undefined>>({});
 const [error,setError]=useState('');
 const [progress,setProgress]=useState('');
 const [report,setReport]=useState('');
 useEffect(()=>{dialog.current?.showModal();},[]);
 const blocks=(value?.kind==='lesson'?value.plan.blocks:value?.blocks||[]) as ExchangeBlock[];
 const requests=blocks.flatMap(block=>(block.mediaRequests||[]).map(request=>({block,request,key:block.id+':'+request.id})));
 const warningsFor=(block:ExchangeBlock)=>blockWarnings(block,getLanguage()==="ru");
 const blockFile=(key:string)=>requests.some(entry=>entry.key===key&&!!(entry.block as PackagedBlock).exchangeFiles?.[entry.request.id]);
 function check(){
  prepared.current=undefined;
  setValue(undefined);
  setFiles({});
  setError('');
  try{
   const next=parseExchange(text);
   if(next.kind!==kind)throw Error(exchangeText('Choose the matching import entry point.','Выберите импорт урока или упражнений в соответствующем разделе.'));
   setValue(next);
  }catch(error){setError((error as Error).message);}
 }
 async function save(){
  if(!value||lock.current)return;
  lock.current=true;
  setError('');
  setProgress(exchangeText('Preparing import…','Подготовка импорта…'));
  try{
   const next=prepared.current??structuredClone(value);
   const target=(next.kind==='lesson'?next.plan.blocks:next.blocks) as ExchangeBlock[];
   for(const {block,request,key} of prepared.current?[]:requests){
    const file=files[key]===null?undefined:files[key]??packagedFile(block,request.id);
    if(!file)continue;
    setProgress(exchangeText('Uploading ','Загрузка ')+file.name);
    const destination=target.find(candidate=>candidate.id===block.id)! as PackagedBlock;
    if(request.kind==='image'){
     const entry={...await uploadClassroomImage(file),caption:request.caption||'',exchangeSource:request.source};
     if(request.target==='inline')attachInlineImage(destination,request.id,entry);
     else if(request.target==='label')destination.labelImage=entry;
     else destination.galleryImages=[...(destination.galleryImages||[]),entry];
    }else{
     if(!file.type.startsWith(request.kind+'/'))throw Error(exchangeText('Choose the requested media type.','Выберите файл указанного типа.'));
     destination.mediaFiles=[...(destination.mediaFiles||[]),{...await uploadMedia(file),caption:request.caption||'',exchangeSource:request.source}];
    }
    destination.mediaRequests=destination.mediaRequests?.filter(entry=>entry.id!==request.id);
   }
   for(const block of target)delete (block as PackagedBlock).exchangeFiles;
   prepared.current=next;
   const completed=requests.length-target.reduce((count,block)=>count+(block.mediaRequests?.length||0),0);
   setProgress(exchangeText('Saving…','Сохранение…'));
   await onImport(next,stage);
   setReport(exchangeText('Imported exercises: ','Импортировано упражнений: ')+target.length+exchangeText('. Media files skipped: ','. Пропущено файлов: ')+(requests.length-completed));
  }catch(error){setError((error as Error).message);}
  finally{lock.current=false;setProgress('');}
 }
 return <dialog ref={dialog} className="pp-exchange-dialog" onCancel={event=>{event.preventDefault();if(!lock.current)onClose();}}>
  <h2>{kind==='lesson'?exchangeText('Import lesson','Импорт урока'):exchangeText('Import exercises','Импорт упражнений')}</h2>
  {!report&&<fieldset disabled={!!progress||!!prepared.current}>
   <label>{exchangeText('JSON file','Файл JSON')}<input type="file" accept=".json,application/json" onChange={async event=>{
    const file=event.target.files?.[0];
    if(!file)return;
    try{setText(await file.text());setValue(undefined);setError('');}catch(error){setError((error as Error).message);}
   }}/></label>
   <label>{exchangeText('Or paste JSON','Или вставьте JSON')}<textarea value={text} rows={5} onChange={event=>{setText(event.target.value);setValue(undefined);}}/></label>
   {kind==='exercises'&&<label>{exchangeText('Section','Секция')}<select value={stage} onChange={event=>setStage(event.target.value)}>{plan?.stages.map(section=><option key={section.id} value={section.id}>{section.name}</option>)}</select></label>}
   <button type="button" onClick={check} disabled={!text.trim()}>{exchangeText('Validate','Проверить')}</button>
   {value&&<p role="status">{exchangeText('Exercises checked: ','Проверено упражнений: ')}{blocks.length}</p>}
   {value&&blocks.some(block=>warningsFor(block).length>0)&&<ul>{blocks.flatMap(block=>warningsFor(block).map((warning,index)=><li key={block.id+index}>{block.title||block.type} · {warning}</li>))}</ul>}
   {requests.map(({key,request})=><div key={key} className="pp-exchange-request">
    <strong>{request.name}{(blockFile(key)&&files[key]!==null)?exchangeText(' · Included in package',' · В пакете'):''}</strong>
    {request.source&&<small>{Object.values(request.source).join(' · ')}</small>}
    {files[key]!==null?<><input aria-label={request.name} type="file" accept={request.kind+'/*'} onChange={event=>setFiles(old=>({...old,[key]:event.target.files?.[0]||null}))}/><button type="button" onClick={()=>setFiles(old=>({...old,[key]:null}))}>{exchangeText('Skip','Пропустить')}</button></>:<button type="button" onClick={()=>setFiles(old=>({...old,[key]:undefined}))}>{exchangeText('Choose file','Выбрать файл')}</button>}
   </div>)}
   {requests.length>0&&<button type="button" onClick={()=>setFiles(Object.fromEntries(requests.map(({key})=>[key,null])))}>{exchangeText('Skip all','Пропустить все')}</button>}
  </fieldset>}
  {error&&<p role="alert">{error}</p>}
  {progress&&<p role="status">{progress}</p>}
  {report&&<p role="status">{report}</p>}
  <footer>
   <button type="button" disabled={!!progress} onClick={onClose}>{report?exchangeText('Close','Закрыть'):exchangeText('Cancel','Отмена')}</button>
   {!report&&<button type="button" className="primary" disabled={!value||!!progress||kind==='exercises'&&!stage} onClick={()=>void save()}>{exchangeText('Import','Импортировать')}</button>}
  </footer>
 </dialog>;
}

export function ExportDialog({plan,selected,scope,onClose,onExport}:{plan:Plan;selected:string;scope:string;onClose:()=>void;onExport:(value:{kind:"lesson";plan:Plan}|{kind:"exercises";blocks:Block[]})=>void}){
 const dialog=useRef<HTMLDialogElement>(null);
 const [busy,setBusy]=useState(false);
 const [error,setError]=useState("");
 const [ids,setIds]=useState(()=>new Set(selected?[selected]:[]));
 useEffect(()=>{dialog.current?.showModal();},[]);
 async function save(full:boolean){
  setBusy(true);setError("");
  try{
   const source=full?plan.blocks:plan.stages.flatMap(stage=>plan.blocks.filter(block=>block.stage===stage.id&&ids.has(block.id)));
   const blocks=[];
   for(const block of source)blocks.push(await packageBlock(block,scope));
   onExport(full?{kind:"lesson",plan:{...plan,blocks}}:{kind:"exercises",blocks});
  }catch(error){setError((error as Error).message);}
  finally{setBusy(false);}
 }
 return <dialog ref={dialog} className="pp-exchange-dialog" onCancel={event=>{event.preventDefault();if(!busy)onClose();}}>
  <h2>{exchangeText('Export material','Экспорт материала')}</h2>
  <button type="button" disabled={busy} onClick={()=>void save(true)}>{exchangeText('Export full lesson','Экспорт всего урока')}</button>
  <fieldset><legend>{exchangeText('Exercises to export','Упражнения для экспорта')}</legend>
   {plan.stages.flatMap(stage=>plan.blocks.filter(block=>block.stage===stage.id).map(block=><label key={block.id}>
    <input type="checkbox" checked={ids.has(block.id)} onChange={()=>setIds(old=>{const next=new Set(old);next.has(block.id)?next.delete(block.id):next.add(block.id);return next;})}/>{stage.name} · {block.title||block.type}
   </label>))}
  </fieldset>
  {error&&<p role="alert">{error}</p>}{busy&&<p role="status">{exchangeText("Preparing package…","Подготовка пакета…")}</p>}
  <footer><button type="button" disabled={busy} onClick={onClose}>{exchangeText('Close','Закрыть')}</button><button type="button" className="primary" disabled={!ids.size||busy} onClick={()=>void save(false)}>{exchangeText('Export selected','Экспорт выбранного')}</button></footer>
 </dialog>;
}
