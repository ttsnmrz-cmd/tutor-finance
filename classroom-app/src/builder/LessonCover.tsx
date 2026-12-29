import {useLayoutEffect,useEffect,useRef,useState} from 'react';
import {t} from '../i18n';
import type {Plan,LessonCover} from '../planning/model';
import {classroomImageUrl,uploadClassroomImage} from './galleryStorage';
import {clampNotesWidth} from './NotesWidthHandle';
import {IconChoice,SymbolIcon} from './CoverSymbols';
import './lesson-cover.css';

type CoverPlan=Pick<Plan,'title'|'lessonCover'|'lessonCoverAsset'>;

export function CoverSlide({plan,scope='',signedUrl}:{plan:CoverPlan;scope?:string;signedUrl?:string}){
 const {lessonCover:cover,lessonCoverAsset:asset}=plan;
 const [src,setSrc]=useState('');
 useEffect(()=>{
  setSrc('');
  if(!asset||asset.id!==cover?.image?.id)return;
  let disposed=false,revoke:(()=>void)|undefined;
  void classroomImageUrl(asset,scope).then(file=>{
   if(disposed)file.revoke?.();
   else{revoke=file.revoke;setSrc(file.src);}
  }).catch(()=>{}); // The text cover remains available without the optional asset.
  return ()=>{disposed=true;revoke?.();};
 },[asset,scope,cover?.image?.id]);
 const mark=cover?.highlight;
 const at=mark?plan.title.indexOf(mark):-1;
 return <article className="pp-cover" data-lesson-slide="0">
  <div className="pp-cover-hero" style={{'--art-width':(cover?.image?.width??33)+'%','--art-height':Math.round(100*(cover?.image?.width??33)/45)+'%'} as React.CSSProperties}><div>
   {mark&&at>=0?<h2>{plan.title.slice(0,at)}<span className="pp-mark">{mark}</span>{plan.title.slice(at+mark.length)}</h2>:<h2>{plan.title}</h2>}{cover?.intro&&<p>{cover.intro}</p>}
  </div>
  {!!cover?.phrases?.length&&<aside className="pp-bubbles">{cover.phrases.map((phrase,i)=><span key={i}>{phrase}</span>)}</aside>}
  {cover?.image&&(signedUrl||src)&&<picture><img alt={cover.image.alt??''} src={signedUrl||src}/></picture>}</div>
  {!!cover?.goals?.length&&<div className="pp-cover-goals"><h3>{t('cover.goals')}</h3><ol>{cover.goals.map((goal,i)=>{
   const icon=cover.goalIcons?.[i]||'auto';
   return <li key={i}>{icon!=='none'&&<span className="pp-goal-icon"><SymbolIcon name={icon==='auto'?['chat','swap','pin','target'][i]:icon}/></span>}<span>{goal}</span></li>;
  })}</ol></div>}
 </article>;
}

export function CoverButton({plan,scope,edit,structureRow=false}:{plan:Plan;scope:string;edit:(next:Plan)=>void;structureRow?:boolean}){
 const [open,setOpen]=useState(false);
 return <><button type="button" className={structureRow?"mb-select-section pp-cover-structure-button":"pp-cover-button"} onClick={()=>setOpen(true)}>{structureRow&&<svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="4" width="18" height="16" rx="2"/><path d="M7 9h10M7 13h7M7 16h4"/></svg>}<span>{t('cover.title')}</span></button>
 {open&&<CoverDialog plan={plan} scope={scope} edit={edit} close={()=>setOpen(false)}/>}</>;
}

// Keep the same container queries and text wrapping as the full lesson.
function ScaledCover({plan,scope}:{plan:Plan;scope:string}){
 const frame=useRef<HTMLDivElement>(null);
 useLayoutEffect(()=>{
  const host=frame.current!;
  const page=host.firstElementChild as HTMLElement;
  const workspace=host.closest('.mb-builder')||document.documentElement;
  function fit(){
   const available=workspace.clientWidth||document.documentElement.clientWidth;
   let width=available;
   // Same notes rail, divider and responsive gaps as ExercisePreview.
   if(window.innerWidth>700&&available>620){
    let notes=available*.27;
    try{
     const saved=Number(localStorage.getItem('pp-teacher-live-notes-width'));
     if(Number.isFinite(saved)&&saved>=220)notes=saved;
    }catch{}
    width-=clampNotesWidth(notes,available)+(window.innerWidth<=1180?10:26);
   }
   width-=2; // activity border
   page.style.width=width+'px';
   const height=page.offsetHeight;
   const scale=Math.min(1,host.clientWidth/width,host.clientHeight/(height||1));
   page.style.transform='scale('+scale+')';
  }
  const observer=new ResizeObserver(fit);
  for(const node of [workspace,host,page])observer.observe(node);
  fit();
  return ()=>observer.disconnect();
 },[]);
 return <div className="pp-cover-frame" ref={frame}><div className="pp-cover-page">
  <CoverSlide plan={plan} scope={scope}/>
 </div></div>;
}

function GrowingField(props:React.TextareaHTMLAttributes<HTMLTextAreaElement>){
 const field=useRef<HTMLTextAreaElement>(null);
 useLayoutEffect(()=>{
  if(CSS.supports('field-sizing','content'))return;
  const el=field.current!;
  function size(){
   el.style.height='auto';
   el.style.height=(el.scrollHeight+el.offsetHeight-el.clientHeight)+'px';
  }
  let width=-1;
  const observer=new ResizeObserver(()=>{
   if(width!==el.clientWidth){width=el.clientWidth;size();}
  });
  observer.observe(el);
  size();
  return ()=>observer.disconnect();
 },[props.value]);
 return <textarea {...props} ref={field} rows={1}/>;
}

function CoverDialog({plan,scope,edit,close}:{plan:Plan;scope:string;edit:(next:Plan)=>void;close:()=>void}){
 const dialog=useRef<HTMLDialogElement>(null),fileInput=useRef<HTMLInputElement>(null),uploading=useRef(false);
 const [intro,setIntro]=useState(plan.lessonCover?.intro??'');
 const [goals,setGoals]=useState(()=>Array.from({length:4},(_,i)=>plan.lessonCover?.goals?.[i]??''));
 const [icons,setIcons]=useState(()=>goals.map((_,i)=>plan.lessonCover?.goalIcons?.[i]||'auto'));
 const [phrases,setPhrases]=useState(()=>Array.from({length:3},(_,i)=>plan.lessonCover?.phrases?.[i]??''));
 const [highlight,setHighlight]=useState(plan.lessonCover?.highlight??'');
 const [selection,setSelection]=useState('');
 const [image,setImage]=useState(plan.lessonCover?.image);
 const [asset,setAsset]=useState(plan.lessonCoverAsset);
 const [busy,setBusy]=useState(false),[error,setError]=useState(false);
 useEffect(()=>{const el=dialog.current!;el.showModal();return ()=>el.close();},[]);
 const cover:LessonCover={};
 if(intro.trim())cover.intro=intro.trim();
 const items=goals.map(s=>s.trim()).filter(Boolean);
 if(items.length){
  cover.goals=items;
  const chosen=icons.filter((_,i)=>goals[i].trim());
  if(chosen.some(icon=>icon!=='auto'))cover.goalIcons=chosen;
 }
 const bubbles=phrases.map(s=>s.trim()).filter(Boolean);
 if(bubbles.length)cover.phrases=bubbles;
 if(highlight&&plan.title.includes(highlight))cover.highlight=highlight;
 if(image){const alt=image.alt?.trim();cover.image={id:image.id,name:image.name,...(image.width?{width:image.width}:{}),...(alt?{alt}:{})};}
 const next={...plan};
 delete next.lessonCover;delete next.lessonCoverAsset;
 if(Object.keys(cover).length)next.lessonCover=cover;
 if(image&&asset?.id===image.id)next.lessonCoverAsset=asset;
 async function upload(file:File){
  if(uploading.current)return;uploading.current=true;setBusy(true);setError(false);
  try{
   if(!file.name.trim()||file.name.length>160||/[\\/:?#\x00-\x1f]/.test(file.name)||/^\.{1,2}$/.test(file.name))throw Error();
   const entry=await uploadClassroomImage(file);
   setAsset(entry);setImage({id:entry.id,name:entry.name});
  }catch{setError(true);}finally{uploading.current=false;setBusy(false);}
 }
 return <dialog ref={dialog} className="mb-dialog pp-cover-dialog" aria-label={t('cover.title')} onCancel={e=>{if(e.target!==e.currentTarget)return;e.preventDefault();if(!busy)close();}} onPaste={e=>{const file=Array.from(e.clipboardData.items).find(item=>item.kind==='file'&&item.type.startsWith('image/'))?.getAsFile();if(file){e.preventDefault();e.stopPropagation();void upload(file);}}}>
  <div className="mb-dialog-heading"><h2>{t('cover.title')}</h2><button type="button" disabled={busy} aria-label={t('cover.close')} onClick={close}>×</button></div>
  <form onSubmit={e=>{e.preventDefault();if(!busy){edit(next);close();}}}>
   <div className="pp-cover-editor-layout"><div className="pp-cover-editor-fields">
   <p>{t('cover.hint')}</p>
   <fieldset disabled={busy}>
    <legend>{t('cover.select')}</legend>
    <GrowingField readOnly aria-label={t('cover.select')} value={plan.title} onSelect={e=>{
     const el=e.currentTarget;
     setSelection(el.value.slice(el.selectionStart,el.selectionEnd).trim());
    }}/>
    <div className="pp-mark-actions">
     <button type="button" disabled={!selection||Array.from(selection).length>120} onClick={()=>setHighlight(selection)}>{t('cover.underline')}</button>
     {cover.highlight&&<button type="button" onClick={()=>setHighlight('')}>{t('cover.unmark')}</button>}
    </div>
   </fieldset>
   <label className="mb-field">{t('cover.intro')}<GrowingField maxLength={300} value={intro} onChange={e=>setIntro(e.target.value)}/></label>
   <fieldset disabled={busy}><legend>{t('cover.phrases')}</legend>
    {phrases.map((value,i)=><GrowingField key={i} maxLength={60} aria-label={t('cover.phrases')+' '+(i+1)} value={value} onChange={e=>setPhrases(phrases.map((s,j)=>i===j?e.target.value:s))}/>)}
   </fieldset>
   <fieldset disabled={busy}><legend>{t('cover.goals')}</legend>
   {goals.map((value,i)=><div className="pp-goal-row" key={i}>
    <IconChoice value={icons[i]} index={i} change={name=>setIcons(icons.map((s,j)=>i===j?name:s))}/>
    <GrowingField aria-label={t('cover.goals')+' '+(i+1)} value={value} maxLength={120} onChange={e=>setGoals(goals.map((s,j)=>i===j?e.target.value:s))}/></div>)}</fieldset>
   <div className="mb-field"><span>{t('cover.image')}</span><input ref={fileInput} hidden type="file" accept="image/png,image/jpeg,image/webp" disabled={busy} onChange={e=>{const file=e.target.files?.[0];if(file)void upload(file);e.target.value='';}}/><button className="pp-cover-image-select" type="button" disabled={busy} onClick={()=>fileInput.current?.click()}>{t('cover.imagePaste')}</button>{image&&<small>{image.name}</small>}</div>
   {image&&!asset&&<p role="status">{t('exchange.warning.missingMedia')} · {image.name}</p>}
   {error&&<p role="alert">{t('cover.failed')}</p>}
   {image&&<><label className="pp-art-size">{t('imageLabels.width')}
     <input type="range" min="20" max="45" step="1" disabled={busy} value={image.width??33} onChange={e=>setImage({...image,width:e.target.valueAsNumber})}/>
     <output>{image.width??33}%</output>
    </label><label className="mb-field">{t('cover.alt')}<GrowingField maxLength={160} value={image.alt??''} onChange={e=>setImage({...image,alt:e.target.value})}/></label>
    <button type="button" disabled={busy} onClick={()=>{setImage(undefined);setAsset(undefined);}}>{t('cover.clear')}</button></>}
   </div><section className="pp-cover-editor-preview" aria-label={t('cover.preview')}><h3>{t('cover.preview')}</h3><ScaledCover plan={next} scope={scope}/></section></div>
   <div className="mb-dialog-actions">
    <button type="button" disabled={busy} onClick={()=>{setIntro('');setIcons(icons.map(()=>'auto'));setHighlight('');setPhrases(phrases.map(()=>''));setGoals(goals.map(()=>''));setImage(undefined);setAsset(undefined);}}>{t('cover.remove')}</button>
    <button type="button" disabled={busy} onClick={close}>{t('cover.cancel')}</button>
    <button type="submit" className="primary" disabled={busy}>{t('cover.save')}</button>
   </div>
  </form>
 </dialog>;
}
