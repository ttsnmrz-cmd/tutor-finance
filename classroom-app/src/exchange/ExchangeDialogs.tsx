import {MAX_PACKAGE_BYTES,MAX_PACKAGE_MEDIA_BYTES,PACKAGE_LIMIT_MESSAGE} from '../planning/assetLimits';
import {useEffect,useRef,useState} from 'react';
import {getLanguage,t,useLanguage} from '../i18n';
import type {Block,Plan} from '../planning/model';
import {sectionChoices,sectionGuidance,localized} from '../planning/methodology';
import {assignImportMedia,ImportUploads} from './importUploads';
import {blockWarnings,parseExchange,type Exchange,type ExchangeBlock,type MediaRequest} from './model';
import {packageBlock,packagedFile,type PackagedBlock} from './packageMedia';
import './exchange.css';

export const exchangeText=(en:string,ru:string)=>getLanguage()==='ru'?ru:en;

type ImportFailure={phase:'validation'|'kind'|'read'|'save'|'close';message:string};
function ImportError({failure}:{failure:ImportFailure}){
 useLanguage();
 const [copyState,setCopyState]=useState<'idle'|'copied'|'manual'>('idle');
 const {phase,message}=failure;
 const limit=message===PACKAGE_LIMIT_MESSAGE;
 const privateData=message==='Exchange contains private or unsupported fields'||message==='Replace temporary signed links with portable media';
 const repair=phase==='validation'&&!limit&&!privateData;
 const title=repair?(message.endsWith(': media request does not match the exercise')?t('exchange.importError.mediaMismatch'):message==='Invalid JSON'?t('exchange.importError.invalidJson'):t('exchange.importError.title')):undefined;
 const hint=phase==='kind'?t('exchange.importError.wrongKind'):limit?t('exchange.importError.packageLimit'):privateData?t('exchange.importError.privateFields'):repair?t('exchange.importError.repairHint'):phase==='read'?t('exchange.importError.readFailure'):phase==='save'?t('exchange.importError.saveFailure'):t('exchange.importError.closeFailure');
 const prompt=t('exchange.importError.repairPrompt')+'\n\n'+t('exchange.importError.technical')+': '+message;
 async function copy(){try{await navigator.clipboard.writeText(prompt);setCopyState('copied');}catch{setCopyState('manual');}}
 return <div className="pp-import-error"><div role="alert">{title&&<strong>{title}</strong>}<p>{hint}</p>{phase!=='kind'&&<small className="pp-import-diagnostic">{message}</small>}</div>{repair&&<div className="pp-import-error-actions"><button type="button" onClick={()=>void copy()}><svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7"><rect x="8" y="8" width="13" height="13" rx="2"/><path d="M16 8V5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h3"/></svg>{t('exchange.importError.copy')}</button>{copyState==='copied'&&<small role="status">{t('exchange.importError.copied')}</small>}</div>}{repair&&copyState==='manual'&&<label>{t('exchange.importError.manualCopy')}<textarea readOnly rows={4} value={prompt} onFocus={event=>event.currentTarget.select()}/></label>}</div>;
}

function ImportStep({number,children}:{number:number;children:import('react').ReactNode}){return <h3 className="pp-import-step" data-import-step={number}><span>{number}</span>{children}</h3>;}
type Props={kind:'lesson'|'exercises';plan?:Plan;initialStage?:string;onClose:()=>void;onImport:(value:Exchange,stage:string,newSectionName?:string,newSectionHomework?:boolean)=>Promise<void>};
export function ImportDialog({kind,plan,initialStage,onClose,onImport}:Props){
 const dialog=useRef<HTMLDialogElement>(null);
 const lock=useRef(false);
 const [uploads]=useState(()=>new ImportUploads());
 const decoded=useRef(new Map<string,File>());
 const prepared=useRef<Exchange|undefined>(undefined);
 const [text,setText]=useState('');
 const [value,setValue]=useState<Exchange>();
 const [sourceKind,setSourceKind]=useState<Exchange['kind']>();
 const [confirmScope,setConfirmScope]=useState(false);
 const [stage,setStage]=useState(plan?.stages.some(s=>s.id===initialStage)?initialStage!:plan?.stages[0]?.id||'');
 const [newSection,setNewSection]=useState(kind==='exercises'&&!plan?.stages.length);
 const [sectionName,setSectionName]=useState('');
 const [sectionKind,setSectionKind]=useState('');
 const sectionType=useRef<HTMLSelectElement>(null);
 const customSection=sectionKind==='__custom__';
 const newSectionName=customSection?sectionName.trim():sectionKind;
 const newSectionHomework=sectionKind==='Homework';
 const sectionInput=useRef<HTMLInputElement>(null);
 const [sectionError,setSectionError]=useState(false);
 const creatingSection=newSection||!plan?.stages.length;
 const locale=useLanguage();
 const choices=sectionChoices(plan?.framework??'Custom',true);
 const chooseType={en:'Choose a section type',ru:'Выберите тип секции',pl:'Wybierz typ sekcji'}[locale];
 const typeLabel={en:'Section type',ru:'Тип секции',pl:'Typ sekcji'}[locale];
 const steps={en:['Upload file or paste JSON','Validate','Attach media (optional)','Import'],ru:['Загрузить файл или вставить JSON','Проверить','Прикрепить медиа (необязательно)','Импортировать'],pl:['Wczytaj plik lub wklej JSON','Sprawdź','Dodaj multimedia (opcjonalnie)','Importuj']}[locale];
 const mediaHint={en:'Validate the JSON to see which media files are missing.',ru:'Проверьте JSON, чтобы увидеть недостающие медиафайлы.',pl:'Sprawdź JSON, aby zobaczyć brakujące multimedia.'}[locale];
 const mediaReady={en:'No additional media files needed.',ru:'Дополнительные медиафайлы не нужны.',pl:'Nie potrzeba dodatkowych multimediów.'}[locale];
 const missingLabel={en:'Missing media',ru:'Недостающие медиа',pl:'Brakujące multimedia'}[locale];
 const validatedLabel={en:'Validated',ru:'Проверено',pl:'Sprawdzono'}[locale];
 const homeworkHint={en:'Homework is not shown during the lesson.',ru:'Домашнее задание не показывается во время урока.',pl:'Praca domowa nie jest wyświetlana podczas lekcji.'}[locale];
 const customHint={en:'Custom sections are included in the lesson.',ru:'Пользовательская секция включается в урок.',pl:'Sekcje niestandardowe są częścią lekcji.'}[locale];
 const [files,setFiles]=useState<Record<string,File|undefined>>({});
 const [chooseLater,setChooseLater]=useState(false);
 const [error,setError]=useState<ImportFailure>();
 const [progress,setProgress]=useState('');
 const [report,setReport]=useState('');
 useEffect(()=>{dialog.current?.showModal();dialog.current?.querySelector('textarea')?.focus({preventScroll:true});},[]);
 const blocks=(value?.kind==='lesson'?value.plan.blocks:value?.blocks||[]) as ExchangeBlock[];
 const requests=blocks.flatMap(block=>(block.mediaRequests||[]).map(request=>({block,request,key:JSON.stringify([block.id,request.id])})));
 const warningsFor=(block:ExchangeBlock)=>blockWarnings(block,getLanguage()==="ru");
 const blockFile=(key:string)=>requests.some(entry=>entry.key===key&&!!(entry.block as PackagedBlock).exchangeFiles?.[entry.request.id]);
 const missingCount=requests.filter(({key})=>!files[key]&&!blockFile(key)).length;
 // Keep media controls visible after attaching a previously missing file, so it can be replaced.
 const showMedia=!value||requests.some(({key})=>!blockFile(key));
 const destinationHomework=creatingSection?newSectionHomework:!!plan?.stages.find(s=>s.id===stage)?.homework;
 const scopeMismatch=kind==='exercises'&&sourceKind==='lesson'&&!!value&&blocks.some(block=>(block.scope==='homework')!==destinationHomework);
 const canImport=!!value&&(kind!=='exercises'||creatingSection||!!plan?.stages.some(s=>s.id===stage))&&(!missingCount||chooseLater)&&(!scopeMismatch||confirmScope);
 const detectedLabel={en:'Detected format: ',ru:'Распознан формат: ',pl:'Wykryty format: '}[locale];
 const lessonLabel={en:'full lesson',ru:'целый урок',pl:'cała lekcja'}[locale];
 const exercisesLabel={en:'exercises',ru:'упражнения',pl:'ćwiczenia'}[locale];
 const extractionHint={en:'Only exercises will be added to the selected section. The current lesson will not be replaced.',ru:'В выбранную секцию будут добавлены только упражнения. Текущий урок не будет заменён.',pl:'Tylko ćwiczenia zostaną dodane do wybranej sekcji. Bieżąca lekcja nie zostanie zastąpiona.'}[locale];
 const scopeHint={en:'The selected section changes the homework/lesson scope of some exercises. Confirm the destination to continue.',ru:'Выбранная секция изменит назначение некоторых упражнений (урок / домашняя работа). Подтвердите назначение, чтобы продолжить.',pl:'Wybrana sekcja zmieni przeznaczenie części ćwiczeń (lekcja / praca domowa). Potwierdź miejsce docelowe.'}[locale];
 const scopeConfirm={en:'Import into this section',ru:'Импортировать в эту секцию',pl:'Importuj do tej sekcji'}[locale];
 const existingSectionLabel={en:'Choose existing section',ru:'Выбрать существующую секцию',pl:'Wybierz istniejącą sekcję'}[locale];
 function check(){
  prepared.current=undefined;
  decoded.current.clear();
  setValue(undefined);
  setSourceKind(undefined);
  setConfirmScope(false);
  setFiles({});
  setChooseLater(false);
  setError(undefined);
  try{
   const next=parseExchange(text);
   setSourceKind(next.kind);
   if(kind==='lesson'&&next.kind!=='lesson'){setError({phase:'kind',message:'Wrong import kind'});return;}
   if(kind==='exercises'){
    const imported=next.kind==='lesson'?next.plan.blocks.map(block=>next.plan.stages.find(section=>section.id===block.stage)?.homework?{...block,scope:'homework' as const}:block):next.blocks;
    if(!imported.length)throw Error('Expected at least one exercise');
    if(imported.every(block=>block.scope==='homework')){
     const homework=plan?.stages.find(section=>section.id===stage&&section.homework)||plan?.stages.find(section=>section.homework);
     if(homework){setStage(homework.id);setNewSection(false);}else{setNewSection(true);setSectionKind('Homework');}
     setSectionError(false);
    }
    setValue({format:next.format,version:next.version,kind:'exercises',blocks:imported});
   }else setValue(next);
  }catch(error){setError({phase:'validation',message:(error as Error).message});}
 }
 async function save(){
  if(!value||!canImport||lock.current)return;
  if(kind==='exercises'&&creatingSection&&!newSectionName){
   setSectionError(true);if(customSection)sectionInput.current?.focus();else sectionType.current?.focus();return;
  }
  lock.current=true;
  setError(undefined);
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
   await onImport(next,stage,kind==='exercises'&&creatingSection?newSectionName:undefined,kind==='exercises'&&creatingSection?newSectionHomework:undefined);
   setReport(exchangeText('Imported exercises: ','Импортировано упражнений: ')+target.length+exchangeText('. Media files skipped: ','. Пропущено файлов: ')+(requests.length-completed));
  }catch(error){setError({phase:'save',message:(error as Error).message});}
  finally{lock.current=false;setProgress('');}
 }
 async function cancel(){
  if(lock.current)return;
  lock.current=true;
  setProgress(exchangeText('Closing import…','Закрытие импорта…'));
  try{await uploads.cancel();onClose();}catch(error){setError({phase:'close',message:(error as Error).message});}
  finally{lock.current=false;setProgress('');}
 }
 return <dialog ref={dialog} className="mb-dialog pp-exchange-dialog" onCancel={event=>{event.preventDefault();void cancel();}}>
  <h2>{kind==='lesson'?exchangeText('Import lesson','Импорт урока'):exchangeText('Import exercises','Импорт упражнений')}</h2>
  {!report&&<fieldset disabled={!!progress||!!prepared.current}>
   <ImportStep number={1}>{steps[0]}</ImportStep>
   <label>{exchangeText('JSON file','Файл JSON')}<input type="file" accept=".json,application/json" onChange={async event=>{
    const file=event.target.files?.[0];
    if(!file)return;
    setValue(undefined);setSourceKind(undefined);setConfirmScope(false);setChooseLater(false);setError(undefined);
    try{if(file.size>MAX_PACKAGE_BYTES)throw Error(PACKAGE_LIMIT_MESSAGE);setText(await file.text());}catch(error){setText('');setError({phase:'read',message:(error as Error).message});}
   }}/></label>
   <label>{exchangeText('Or paste JSON','Или вставьте JSON')}<textarea value={text} rows={5} onChange={event=>{setText(event.target.value);setValue(undefined);setSourceKind(undefined);setConfirmScope(false);setChooseLater(false);setError(undefined);}}/></label>
   <ImportStep number={2}>{steps[1]}</ImportStep>
   <button type="button" className="pp-import-validate" onClick={check} disabled={!text.trim()}>{exchangeText('Validate','Проверить')}</button>
   {error&&(error.phase==='validation'||error.phase==='kind'||error.phase==='read')&&<ImportError key={error.phase+':'+error.message} failure={error}/>}
   {value&&<div className="pp-import-validation-result" role="status"><div className="pp-import-validated"><strong>✓ {validatedLabel}</strong><span>{exchangeText('Exercises checked: ','Проверено упражнений: ')}{blocks.length}</span>{sourceKind&&<span>{detectedLabel}{sourceKind==='lesson'?lessonLabel:exercisesLabel}</span>}</div>{missingCount>0?<span className="pp-import-missing">{missingLabel}: {missingCount}</span>:<small>{mediaReady}</small>}</div>}
   {kind==='exercises'&&value&&sourceKind==='lesson'&&<small className="pp-import-hint">{extractionHint}</small>}
   {value&&blocks.some(block=>warningsFor(block).length>0)&&<ul className="pp-import-warnings">{blocks.flatMap(block=>warningsFor(block).map((warning,index)=><li key={block.id+index}><strong>{block.title||block.type}</strong><span>{warning}</span></li>))}</ul>}
   {showMedia&&<>
   <ImportStep number={3}>{steps[2]}</ImportStep>
   {!value&&<small className="pp-import-hint">{mediaHint}</small>}
   {requests.map(({key,request})=><div key={key} className="pp-exchange-request">
    <strong>{request.name}{(blockFile(key)&&!files[key])?exchangeText(' · Included in package',' · В пакете'):''}</strong>
    {request.source&&<small>{Object.values(request.source).join(' · ')}</small>}
    <input aria-label={request.name} type="file" accept={request.kind+'/*'} onChange={event=>{const file=event.target.files?.[0];setFiles(old=>({...old,[key]:file}));if(!file)setChooseLater(false);}}/>
   </div>)}
   {missingCount>0&&<div className="pp-exchange-defer"><button type="button" className="pp-exchange-choose-later" aria-pressed={chooseLater} onClick={()=>setChooseLater(current=>!current)}>{chooseLater?'✓ ':''}{exchangeText("I'll choose later","Выберу позже")}</button><small>{chooseLater?exchangeText('The remaining files can be attached in the editor.','Оставшиеся файлы можно прикрепить в редакторе.'):exchangeText('Attach the remaining files or choose them later.','Прикрепите оставшиеся файлы или выберите их позже.')}</small></div>}
   </>}
   <ImportStep number={showMedia?4:3}>{steps[3]}</ImportStep>
   {kind==='exercises'&&<div className="pp-exchange-section">
    {!!plan?.stages.length&&<div className="pp-exchange-section-row">
     <label>{t('builder.destinationSection')}<select disabled={creatingSection} value={stage} onChange={event=>{setStage(event.target.value);setConfirmScope(false);}}>{plan.stages.map(section=><option key={section.id} value={section.id}>{section.name}{section.homework&&section.name!=='Homework'?' · '+localized(sectionGuidance.Homework.name,locale):''}</option>)}</select></label>
     <button type="button" aria-expanded={creatingSection} onClick={()=>{setNewSection(v=>!v);setSectionError(false);setConfirmScope(false);if(!creatingSection)requestAnimationFrame(()=>sectionType.current?.focus());}}>{creatingSection?existingSectionLabel:'+ '+t('builder.addSection')}</button>
    </div>}
    {creatingSection&&<>
     <label>{typeLabel}<select ref={sectionType} value={sectionKind} aria-invalid={sectionError&&!sectionKind||undefined} onChange={event=>{setSectionKind(event.target.value);setSectionError(false);setConfirmScope(false);if(event.target.value==='__custom__')requestAnimationFrame(()=>sectionInput.current?.focus());}}>
      <option value="">{chooseType}</option>
      {choices.map(name=><option key={name} value={name}>{localized(sectionGuidance[name].name,locale)}</option>)}
      <option value="__custom__">＋ {t('builder.customSection')}</option>
     </select>{sectionError&&!sectionKind&&<small role="alert">{chooseType}</small>}</label>
     {newSectionHomework&&<small role="status">{homeworkHint}</small>}
     {customSection&&<label>{t('builder.sectionName')}<input ref={sectionInput} type="text" maxLength={160} value={sectionName} aria-invalid={sectionError||undefined} placeholder={t('builder.enterSectionName')} onChange={event=>{setSectionName(event.target.value);setSectionError(false);}}/>{sectionError&&<small role="alert">{t('builder.enterSectionName')}</small>}<small>{customHint}</small></label>}
    </>}
    {scopeMismatch&&(!creatingSection||!!newSectionName)&&<div className="pp-import-scope-warning"><small>{scopeHint}</small><label><input type="checkbox" checked={confirmScope} onChange={event=>setConfirmScope(event.target.checked)}/> {scopeConfirm}</label></div>}
   </div>}
  </fieldset>}
  {error&&(error.phase==='save'||error.phase==='close')&&<ImportError key={error.phase+':'+error.message} failure={error}/>}
  {progress&&<p role="status">{progress}</p>}
  {report&&<p role="status">{report}</p>}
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
