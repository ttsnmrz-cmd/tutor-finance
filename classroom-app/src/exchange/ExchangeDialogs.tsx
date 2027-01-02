import {materialTips} from '../ui/materialTips';
import {CoverSlide} from '../builder/LessonCover';
import {mediaRequestAccept} from './model';
import {importAudioLink,type MediaLink} from '../builder/mediaStorage';
import {IMAGE_MIME_TYPES,MAX_IMAGE_BYTES,MAX_PACKAGE_BYTES,MAX_PACKAGE_MEDIA_BYTES,PACKAGE_LIMIT_MESSAGE} from '../planning/assetLimits';
import {useEffect,useMemo,useRef,useState,type ClipboardEvent,type MouseEvent} from 'react';
import {getLanguage,t,useLanguage} from '../i18n';
import type {Block,Plan} from '../planning/model';
import {sectionChoices,sectionGuidance,localized} from '../planning/methodology';
import {fileDigest,lessonMedia,type LessonAsset} from './lessonMedia';
import {assignImportMedia,ImportUploads} from './importUploads';
import {blockWarnings,parseExchange,type Exchange,type ExchangeBlock,type MediaRequest} from './model';
import {packageBlock,packagedFile,type PackagedBlock} from './packageMedia';
import './exchange.css';
import {AIInstructions} from './AIInstructions';

export const exchangeText=(en:string,ru:string)=>getLanguage()==='ru'?ru:en;

type ImportFailure={phase:'kind';fileKind:Exchange['kind']}|{phase:'validation'|'read'|'save'|'close';message:string};
function ImportError({failure}:{failure:ImportFailure}){
 useLanguage();
 const [copyState,setCopyState]=useState<'idle'|'copied'|'manual'>('idle');
 if(failure.phase==='kind'){
  const lesson=failure.fileKind==='lesson';
  return <div className="pp-import-error"><div role="alert">
   <strong>{t(lesson?'exchange.importError.lessonFile':'exchange.importError.exercisesFile')}</strong>
   <p>{t(lesson?'exchange.importError.lessonAction':'exchange.importError.exercisesAction')}</p>
  </div></div>;
 }
 const {phase,message}=failure;
 const limit=message===PACKAGE_LIMIT_MESSAGE;
 const privateData=message==='Exchange contains private or unsupported fields'||message==='Replace temporary signed links with portable media';
 const repair=phase==='validation'&&!limit&&!privateData;
 const title=repair?(message.endsWith(': media request does not match the exercise')?t('exchange.importError.mediaMismatch'):message==='Invalid JSON'?t('exchange.importError.invalidJson'):t('exchange.importError.title')):undefined;
 const hint=limit?t('exchange.importError.packageLimit'):privateData?t('exchange.importError.privateFields'):repair?t('exchange.importError.repairHint'):phase==='read'?t('exchange.importError.readFailure'):phase==='save'?t('exchange.importError.saveFailure'):t('exchange.importError.closeFailure');
 const prompt=t('exchange.importError.repairPrompt')+'\n\n'+t('exchange.importError.technical')+': '+message;
 async function copy(){try{await navigator.clipboard.writeText(prompt);setCopyState('copied');}catch{setCopyState('manual');}}
 return <div className="pp-import-error"><div role="alert">{title&&<strong>{title}</strong>}<p>{hint}</p><small className="pp-import-diagnostic">{message}</small></div>{repair&&<div className="pp-import-error-actions"><button type="button" onClick={()=>void copy()}><svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7"><rect x="8" y="8" width="13" height="13" rx="2"/><path d="M16 8V5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h3"/></svg>{t('exchange.importError.copy')}</button>{copyState==='copied'&&<small role="status">{t('exchange.importError.copied')}</small>}</div>}{repair&&copyState==='manual'&&<label>{t('exchange.importError.manualCopy')}<textarea readOnly rows={4} value={prompt} onFocus={event=>event.currentTarget.select()}/></label>}</div>;
}

function ImportStep({number,children}:{number:number;children:import('react').ReactNode}){return <h3 className="pp-import-step" data-import-step={number}><span>{number}</span>{children}</h3>;}
type Props={kind:'lesson'|'exercises';plan?:Plan;savedPlan?:Plan;title?:string;initialStage?:string;onClose:()=>void;onImport:(value:Exchange,stage:string,newSectionName?:string,newSectionHomework?:boolean)=>Promise<void>};
export function ImportDialog({kind,plan,savedPlan,title,initialStage,onClose,onImport}:Props){
 const dialog=useRef<HTMLDialogElement>(null);
 const lock=useRef(false);
 const [uploads]=useState(()=>new ImportUploads());
 const decoded=useRef(new Map<string,File>());
 const prepared=useRef<Exchange|undefined>(undefined);
 const [text,setText]=useState('');
 const [value,setValue]=useState<Exchange>();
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
 const [audioUrls,setAudioUrls]=useState<Record<string,string>>({});
 const mediaInputs=useRef(new Map<string,HTMLInputElement>());
 const [pasteError,setPasteError]=useState('');
 const [pasteFallback,setPasteFallback]=useState<Record<string,string>>({});
 const [chooseLater,setChooseLater]=useState(false);
 const [error,setError]=useState<ImportFailure>();
 const [progress,setProgress]=useState('');
 const [report,setReport]=useState('');
 useEffect(()=>{dialog.current?.showModal();dialog.current?.querySelector('textarea')?.focus({preventScroll:true});void materialTips();},[]);
 const blocks=(value?.kind==='lesson'?value.plan.blocks:value?.blocks||[]) as ExchangeBlock[];
 const findAsset=useMemo(()=>{
  if(!value||kind!=='lesson'||!plan)return;
  const current=lessonMedia(plan);
  const saved=savedPlan&&savedPlan!==plan?lessonMedia(savedPlan):undefined;
  return (request:MediaRequest,digest?:string)=>{
   const match=current(request,digest);
   return match===undefined?saved?.(request,digest):match;
  };
 },[value,kind,plan,savedPlan]);
 const requests=blocks.flatMap(block=>(block.mediaRequests||[]).map(request=>({block,request,key:JSON.stringify([block.id,request.id])})));
 const packaged=(block:PackagedBlock,request:MediaRequest)=>!!block.exchangeFiles?.[request.id];
 const keyFor=(block:ExchangeBlock,request:MediaRequest)=>JSON.stringify([block.id,request.id]);
 const audioUrl=(key:string)=>importAudioLink(audioUrls[key]?.trim()||'');
 const invalidUrl=(key:string)=>!!audioUrls[key]?.trim()&&!audioUrl(key);
 const attached=(block:PackagedBlock,request:MediaRequest)=>{
  const key=keyFor(block,request);
  return !!(files[key]||audioUrl(key)||packaged(block,request)||findAsset?.(request));
 };
 const warningsFor=(block:ExchangeBlock)=>blockWarnings(block,locale,request=>attached(block,request));
 const coverImage=value?.kind==='lesson'?value.plan.lessonCover?.image:undefined;
 const coverKey='lessonCover';
 const coverFile=files[coverKey];
 const missingCount=Number(!!coverImage&&!coverFile)+requests.filter(({block,request})=>!attached(block,request)).length;
 // Keep media controls visible after attaching a previously missing file, so it can be replaced.
 const showMedia=!value||!!coverImage||requests.some(({block,request})=>!packaged(block,request));
 const canImport=!!value&&(kind!=='exercises'||creatingSection||!!plan?.stages.some(s=>s.id===stage))&&(!missingCount||chooseLater)&&!requests.some(({key})=>invalidUrl(key));
 const imageSlots=[...(coverImage?[{key:coverKey,missing:!coverFile}]:[]),...requests.filter(({request})=>request.kind==='image').map(({block,request,key})=>({key,missing:!attached(block,request)}))];
 function inputRef(key:string,node:HTMLInputElement|null){
  if(node)mediaInputs.current.set(key,node);else mediaInputs.current.delete(key);
 }
 function selectFile(key:string,file:File|undefined){
  setFiles(old=>({...old,[key]:file}));
  setAudioUrls(old=>({...old,[key]:''}));
  setPasteFallback(old=>({...old,[key]:''}));
  setPasteError('');
 }
 function focusImageSlot(event:MouseEvent<HTMLElement>){
  if(!lock.current&&!prepared.current&&event.target instanceof Element&&!event.target.closest('input,button,a,select,textarea'))event.currentTarget.focus({preventScroll:true});
 }
 function pasteImage(event:ClipboardEvent<HTMLDialogElement>){
  if(!value||report||lock.current||prepared.current||!imageSlots.length||event.defaultPrevented)return;
  const target=event.target instanceof Element?event.target:null;
  // Leave the JSON, section name and audio URL text inputs alone, even if a
  // clipboard offers both text and an image. An audio/video file row is not an image target.
  if(target?.closest('textarea,input:not([type=file]),[contenteditable=true]'))return;
  const row=target?.closest<HTMLElement>('.pp-exchange-request');
  if(row&&!row.hasAttribute('data-import-image-key'))return;
  const items=Array.from(event.clipboardData.items).filter(item=>item.kind==='file'&&item.type.startsWith('image/')).map(item=>item.getAsFile()).filter((file):file is File=>!!file);
  const pictures=items.length?items:Array.from(event.clipboardData.files).filter(file=>file.type.startsWith('image/'));
  if(!pictures.length)return;
  event.preventDefault();event.stopPropagation();
  const explicit=row?.dataset.importImageKey;
  const missing=imageSlots.filter(slot=>slot.missing);
  const slot=explicit?imageSlots.find(slot=>slot.key===explicit):missing.length===1?missing[0]:undefined;
  if(!slot){setPasteError(t('exchange.pasteImageTarget'));return;}
  if(pictures.length!==1){setPasteError(t('gallery.maxSelection').replace('{count}','1'));return;}
  const file=pictures[0];
  if(!IMAGE_MIME_TYPES.has(file.type)||!file.size||file.size>MAX_IMAGE_BYTES){setPasteError(t('gallery.singleHint'));return;}
  selectFile(slot.key,file);
  // Keep the native chooser visibly in sync where its FileList setter is
  // supported. Otherwise show a selected filename while retaining the same File.
  const input=mediaInputs.current.get(slot.key);
  try{
   if(!input)throw Error();
   const transfer=new DataTransfer();transfer.items.add(file);input.files=transfer.files;
   if(input.files?.[0]!==file&&input.files?.[0]?.name!==file.name)throw Error();
  }catch{if(input)input.value='';setPasteFallback(old=>({...old,[slot.key]:file.name}));}
 }

 function check(){
  prepared.current=undefined;
  decoded.current.clear();
  setValue(undefined);
  setFiles({});
  setAudioUrls({});
  setPasteFallback({});
  setPasteError('');
  setChooseLater(false);
  setError(undefined);
  try{
   const next=parseExchange(text,locale);
   if(next.kind!==kind){setError({phase:'kind',fileKind:next.kind});return;}
   for(const block of next.kind==='lesson'?next.plan.blocks:next.blocks)delete (block as PackagedBlock).inlineMediaOrigins;
   setValue(next);
  }catch(error){setError({phase:'validation',message:(error as Error).message});}
 }
 async function save(){
  if(!value||!canImport||lock.current)return;
  if(kind==='exercises'&&creatingSection&&!newSectionName){
   setSectionError(true);if(customSection)sectionInput.current?.focus();else sectionType.current?.focus();return;
  }
  lock.current=true;
  setError(undefined);
  setProgress(kind==='lesson'?t('exchange.importingLesson'):exchangeText('Preparing import…','Подготовка импорта…'));
  try{
   const withoutBytes=(blocks:Block[])=>blocks.map(block=>{
    const {exchangeFiles:_,...metadata}=block as PackagedBlock;
    return metadata;
   });
   const next=prepared.current??structuredClone(value.kind==='lesson'?{...value,plan:{...value.plan,blocks:withoutBytes(value.plan.blocks)}}:{...value,blocks:withoutBytes(value.blocks)});
   const target=(next.kind==='lesson'?next.plan.blocks:next.blocks) as ExchangeBlock[];
   const used=new Set<string>();
   const uploaded=new Map<string,LessonAsset>();
   for(const {block,request,key} of prepared.current?[]:requests){
    const destination=target.find(candidate=>candidate.id===block.id)! as PackagedBlock&{externalMedia?:MediaLink[]};
    const url=audioUrl(key);
    if(url){
     destination.externalMedia=[...(destination.externalMedia||[]),{id:crypto.randomUUID(),url,kind:'audio',caption:request.caption||'',exchangeRequestId:request.id}];
     destination.mediaRequests=destination.mediaRequests?.filter(item=>item.id!==request.id);
     continue;
    }
    let file=files[key]??decoded.current.get(key);
    if(!file){file=packagedFile(block,request.id);if(file)decoded.current.set(key,file);}
    const digest=file&&kind==='lesson'?await fileDigest(file):undefined;
    const uploadKey=file&&digest&&request.kind+':'+file.type+':'+digest;
    const existing=findAsset?.(request,digest)??(uploadKey?uploaded.get(uploadKey):undefined);
    if(existing){assignImportMedia(destination,request,file?{...existing,name:file.name,caption:request.caption||'',exchangeSource:request.source}:existing);continue;}
    if(!file)continue;
    setProgress(t('media.uploading')+' '+file.name);
    used.add(key);
    const entry={...await uploads.upload(key,file,request),exchangeDigest:digest};
    if(uploadKey)uploaded.set(uploadKey,entry);
    assignImportMedia(destination,request,entry);
   }
   // Do not match the previous lesson's media by name or ID on replacement.
   if(!prepared.current&&next.kind==='lesson'&&coverImage&&coverFile){
    used.add(coverKey);
    setProgress(t('media.uploading')+' '+coverFile.name);
    const asset=await uploads.upload(coverKey,coverFile,{...coverImage,target:'gallery',kind:'image'});
    next.plan.lessonCoverAsset={id:coverImage.id,name:coverImage.name,caption:'',storagePath:asset.storagePath};
   }
   if(!prepared.current)await uploads.discardUnused(used);
   for(const block of target)delete (block as PackagedBlock).exchangeFiles;
   prepared.current=next;
   const completed=requests.length-target.reduce((count,block)=>count+(block.mediaRequests?.length||0),0);
   setProgress(kind==='lesson'?t('exchange.importingLesson'):exchangeText('Saving…','Сохранение…'));
   uploads.beginSave();
   await onImport(next,stage,kind==='exercises'&&creatingSection?newSectionName:undefined,kind==='exercises'&&creatingSection?newSectionHomework:undefined);
   if(kind==='exercises'||!plan)setReport(exchangeText('Imported exercises: ','Импортировано упражнений: ')+target.length+exchangeText('. Media files skipped: ','. Пропущено файлов: ')+(requests.length-completed+Number(!!coverImage&&!coverFile)));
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
 return <dialog ref={dialog} className="mb-dialog pp-exchange-dialog" onPaste={pasteImage} onCancel={event=>{
  // Native file inputs emit a bubbling cancel event too. Only Escape/dismiss
  // on the dialog itself should close the import and discard its state.
  if(event.target!==event.currentTarget)return;
  event.preventDefault();void cancel();
 }}>
  <div className="pp-import-heading"><h2>{title??t(kind==='lesson'?'importAI.lesson':'importAI.exercises')}</h2><AIInstructions/></div>
  {!report&&<fieldset disabled={!!progress||!!prepared.current}>
   <ImportStep number={1}>{steps[0]}</ImportStep>
   <label>{t('exchange.file')}<input type="file" accept=".json,application/json" onChange={async event=>{
    const file=event.target.files?.[0];
    if(!file)return;
    setValue(undefined);setChooseLater(false);setError(undefined);setPasteError('');
    try{if(file.size>MAX_PACKAGE_BYTES)throw Error(PACKAGE_LIMIT_MESSAGE);setText(await file.text());}catch(error){setText('');setError({phase:'read',message:(error as Error).message});}
   }}/></label>
   <label>{t('exchange.paste')}<textarea value={text} rows={5} onChange={event=>{setText(event.target.value);setValue(undefined);setChooseLater(false);setError(undefined);setPasteError('');}}/></label>
   <ImportStep number={2}>{steps[1]}</ImportStep>
   <button type="button" className="pp-import-validate" onClick={check} disabled={!text.trim()}>{steps[1]}</button>
   {error?.phase==='kind'&&<ImportError failure={error}/>}
   {value&&<div className="pp-import-validation-result" role="status"><div className="pp-import-validated"><strong>✓ {validatedLabel}</strong><span>{t('exchange.checked')}: {blocks.length}</span></div>{missingCount>0?<span className="pp-import-missing">{missingLabel}: {missingCount}</span>:<small>{mediaReady}</small>}</div>}
   {value?.kind==='lesson'&&<details className="pp-exchange-cover">
    <summary>{t('cover.preview')} · {t('cover.title')}</summary>
    <CoverSlide plan={value.plan}/>
   </details>}
   {value&&blocks.some(block=>warningsFor(block).length>0)&&<ul className="pp-import-warnings">{blocks.flatMap(block=>warningsFor(block).map((warning,index)=><li key={block.id+index}><strong>{block.title||block.type}</strong><span>{warning}</span></li>))}</ul>}
   {showMedia&&<>
   <ImportStep number={3}>{steps[2]}</ImportStep>
   {!value&&error?.phase!=='kind'&&<small className="pp-import-hint">{mediaHint}</small>}
   {pasteError&&<small className="pp-exchange-link-error" role="alert">{pasteError}</small>}
   {coverImage&&<div className="pp-exchange-request" data-import-image-key={coverKey} tabIndex={0} role="group" aria-label={coverImage.name} onClick={focusImageSlot}>
    <strong>{t('cover.image')} · {coverImage.name}</strong><small>{coverImage.alt}</small>
    <input aria-label={coverImage.name} type="file" accept="image/*" ref={node=>inputRef(coverKey,node)} onChange={event=>selectFile(coverKey,event.target.files?.[0])}/>
    <small className="pp-exchange-paste-hint">{t('exchange.pasteImageHint')}</small>
    {pasteFallback[coverKey]&&<small role="status">✓ {pasteFallback[coverKey]}</small>}
   </div>}
   {requests.map(({block,key,request})=><div key={key} className="pp-exchange-request" data-import-image-key={request.kind==='image'?key:undefined} tabIndex={request.kind==='image'?0:undefined} role={request.kind==='image'?'group':undefined} aria-label={request.kind==='image'?request.name:undefined} onClick={request.kind==='image'?focusImageSlot:undefined}>
    <strong>{request.name}{!files[key]&&!audioUrl(key)&&(packaged(block,request)||findAsset?.(request))?' · '+t(packaged(block,request)?'exchange.inPackage':'exchange.reusedFile'):''}</strong>
    {request.source&&<small>{Object.values(request.source).join(' · ')}</small>}
    <input aria-label={request.name} type="file" accept={mediaRequestAccept(request)} ref={node=>inputRef(key,node)} onChange={event=>{
     const file=event.target.files?.[0];if(file)selectFile(key,file);
    }}/>
    {request.kind==='image'&&<small className="pp-exchange-paste-hint">{t('exchange.pasteImageHint')}</small>}
    {pasteFallback[key]&&<small role="status">✓ {pasteFallback[key]}</small>}
    {request.target==='media'&&request.kind==='audio'&&<>
     <label className="pp-exchange-audio-link">{t('exchange.audioUrl')}<input type="url" aria-label={t('exchange.audioUrl')+': '+request.name} placeholder="https://" value={audioUrls[key]||''} aria-invalid={invalidUrl(key)||undefined} onChange={event=>{
      const raw=event.target.value;
      setAudioUrls(old=>({...old,[key]:raw}));
      if(importAudioLink(raw.trim())){
       const input=mediaInputs.current.get(key);if(input)input.value='';
       setFiles(old=>({...old,[key]:undefined}));
      }
     }}/></label>
     {invalidUrl(key)&&<small className="pp-exchange-link-error" role="alert">{t('exchange.audioUrlError')}</small>}
    </>}
   </div>)}
   {missingCount>0&&<div className="pp-exchange-defer"><button type="button" className="pp-exchange-choose-later" aria-pressed={chooseLater} onClick={()=>setChooseLater(current=>!current)}>{chooseLater?'✓ ':''}{t('exchange.later')}</button><small>{chooseLater?t('exchange.attachLater'):t('exchange.attachHint')}</small></div>}
   </>}
   <ImportStep number={showMedia?4:3}>{steps[3]}</ImportStep>
   {kind==='exercises'&&<div className="pp-exchange-section">
    {!!plan?.stages.length&&<div className="pp-exchange-section-row">
     <label>{t('builder.destinationSection')}<select disabled={creatingSection} value={stage} onChange={event=>setStage(event.target.value)}>{plan.stages.map(section=><option key={section.id} value={section.id}>{section.name}{section.homework&&section.name!=='Homework'?' · '+localized(sectionGuidance.Homework.name,locale):''}</option>)}</select></label>
     <button type="button" aria-expanded={creatingSection} onClick={()=>{setNewSection(v=>!v);setSectionError(false);if(!creatingSection)requestAnimationFrame(()=>sectionType.current?.focus());}}>{creatingSection?t('common.cancel'):'+ '+t('builder.addSection')}</button>
    </div>}
    {creatingSection&&<>
     <label>{typeLabel}<select ref={sectionType} value={sectionKind} aria-invalid={sectionError&&!sectionKind||undefined} onChange={event=>{setSectionKind(event.target.value);setSectionError(false);if(event.target.value==='__custom__')requestAnimationFrame(()=>sectionInput.current?.focus());}}>
      <option value="">{chooseType}</option>
      {choices.map(name=><option key={name} value={name}>{localized(sectionGuidance[name].name,locale)}</option>)}
      <option value="__custom__">＋ {t('builder.customSection')}</option>
     </select>{sectionError&&!sectionKind&&<small role="alert">{chooseType}</small>}</label>
     {newSectionHomework&&<small role="status">{homeworkHint}</small>}
     {customSection&&<label>{t('builder.sectionName')}<input ref={sectionInput} type="text" maxLength={160} value={sectionName} aria-invalid={sectionError||undefined} placeholder={t('builder.enterSectionName')} onChange={event=>{setSectionName(event.target.value);setSectionError(false);}}/>{sectionError&&<small role="alert">{t('builder.enterSectionName')}</small>}<small>{customHint}</small></label>}
    </>}
   </div>}
  </fieldset>}
  {error&&error.phase!=='kind'&&<ImportError key={error.phase+':'+error.message} failure={error}/>}
  {progress&&<p role="status">{progress}</p>}
  {report&&<p role="status">{report}</p>}
  <footer className="mb-dialog-actions">
   <button type="button" disabled={!!progress} onClick={()=>void cancel()}>{report?t('calendar.close'):t('common.cancel')}</button>
   {!report&&<button type="button" className="primary" disabled={!canImport||!!progress} onClick={()=>void save()}>{steps[3]}</button>}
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
   <input type="file" accept={mediaRequestAccept(request)} disabled={busy} onChange={async event=>{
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
