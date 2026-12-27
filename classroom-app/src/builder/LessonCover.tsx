import {useEffect,useRef,useState} from 'react';
import {t} from '../i18n';
import type {Plan,LessonCover} from '../planning/model';
import {classroomImageUrl,uploadClassroomImage} from './galleryStorage';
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
 return <article className="pp-cover" data-lesson-slide="0">
  <div className="pp-cover-hero"><div>
   <h2>{plan.title}</h2>{cover?.intro&&<p>{cover.intro}</p>}
  </div>{cover?.image&&(signedUrl||src)&&<img alt={cover.image.alt} src={signedUrl||src}/>}</div>
  {!!cover?.goals?.length&&<div className="pp-cover-goals"><h3>{t('cover.goals')}</h3><ol>{cover.goals.map((goal,i)=><li key={i}>{goal}</li>)}</ol></div>}
 </article>;
}

export function CoverButton({plan,scope,edit,structureRow=false}:{plan:Plan;scope:string;edit:(next:Plan)=>void;structureRow?:boolean}){
 const [open,setOpen]=useState(false);
 return <><button type="button" className={structureRow?"mb-select-section pp-cover-structure-button":"pp-cover-button"} onClick={()=>setOpen(true)}>{structureRow&&<svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="4" width="18" height="16" rx="2"/><path d="M7 9h10M7 13h7M7 16h4"/></svg>}<span>{t('cover.title')}</span></button>
 {open&&<CoverDialog plan={plan} scope={scope} edit={edit} close={()=>setOpen(false)}/>}</>;
}

function CoverDialog({plan,scope,edit,close}:{plan:Plan;scope:string;edit:(next:Plan)=>void;close:()=>void}){
 const dialog=useRef<HTMLDialogElement>(null),fileInput=useRef<HTMLInputElement>(null),uploading=useRef(false);
 const [intro,setIntro]=useState(plan.lessonCover?.intro??'');
 const [goals,setGoals]=useState(()=>Array.from({length:4},(_,i)=>plan.lessonCover?.goals?.[i]??''));
 const [image,setImage]=useState(plan.lessonCover?.image);
 const [asset,setAsset]=useState(plan.lessonCoverAsset);
 const [busy,setBusy]=useState(false),[error,setError]=useState(false);
 useEffect(()=>{const el=dialog.current!;el.showModal();return ()=>el.close();},[]);
 const cover:LessonCover={};
 if(intro.trim())cover.intro=intro.trim();
 const items=goals.map(s=>s.trim()).filter(Boolean);
 if(items.length)cover.goals=items;
 if(image)cover.image={...image,alt:image.alt.trim()||plan.title.trim().slice(0,160)||t('cover.image')};
 const next={...plan};
 delete next.lessonCover;delete next.lessonCoverAsset;
 if(Object.keys(cover).length)next.lessonCover=cover;
 if(image&&asset?.id===image.id)next.lessonCoverAsset=asset;
 async function upload(file:File){
  if(uploading.current)return;uploading.current=true;setBusy(true);setError(false);
  try{
   if(!file.name.trim()||file.name.length>160||/[\\/:?#\x00-\x1f]/.test(file.name)||/^\.{1,2}$/.test(file.name))throw Error();
   const entry=await uploadClassroomImage(file);
   setAsset(entry);setImage({id:entry.id,name:entry.name,alt:''});
  }catch{setError(true);}finally{uploading.current=false;setBusy(false);}
 }
 return <dialog ref={dialog} className="mb-dialog pp-cover-dialog" aria-label={t('cover.title')} onCancel={e=>{if(e.target!==e.currentTarget)return;e.preventDefault();if(!busy)close();}} onPaste={e=>{const file=Array.from(e.clipboardData.items).find(item=>item.kind==='file'&&item.type.startsWith('image/'))?.getAsFile();if(file){e.preventDefault();e.stopPropagation();void upload(file);}}}>
  <div className="mb-dialog-heading"><h2>{t('cover.title')}</h2><button type="button" disabled={busy} aria-label={t('cover.close')} onClick={close}>×</button></div>
  <form onSubmit={e=>{e.preventDefault();if(!busy){edit(next);close();}}}>
   <div className="pp-cover-editor-layout"><div className="pp-cover-editor-fields">
   <p>{t('cover.hint')}</p>
   <label className="mb-field">{t('cover.intro')}<textarea maxLength={300} value={intro} onChange={e=>setIntro(e.target.value)}/></label>
   <fieldset disabled={busy}><legend>{t('cover.goals')}</legend>
   {goals.map((value,i)=><textarea rows={2} key={i} aria-label={t('cover.goals')+' '+(i+1)} value={value} maxLength={120} onChange={e=>setGoals(goals.map((s,j)=>i===j?e.target.value:s))}/>)}</fieldset>
   <div className="mb-field"><span>{t('cover.image')}</span><input ref={fileInput} hidden type="file" accept="image/png,image/jpeg,image/webp" disabled={busy} onChange={e=>{const file=e.target.files?.[0];if(file)void upload(file);e.target.value='';}}/><button className="pp-cover-image-select" type="button" disabled={busy} onClick={()=>fileInput.current?.click()}>{t('cover.imagePaste')}</button>{image&&<small>{image.name}</small>}</div>
   {image&&!asset&&<p role="status">{t('exchange.warning.missingMedia')} · {image.name}</p>}
   {error&&<p role="alert">{t('cover.failed')}</p>}
   {image&&<><label className="mb-field">{t('cover.alt')}<input maxLength={160} value={image.alt} onChange={e=>setImage({...image,alt:e.target.value})}/></label>
    <button type="button" disabled={busy} onClick={()=>{setImage(undefined);setAsset(undefined);}}>{t('cover.clear')}</button></>}
   </div><section className="pp-cover-editor-preview" aria-label={t('cover.preview')}><h3>{t('cover.preview')}</h3><CoverSlide plan={next} scope={scope}/></section></div>
   <div className="mb-dialog-actions">
    <button type="button" disabled={busy} onClick={()=>{setIntro('');setGoals(goals.map(()=>''));setImage(undefined);setAsset(undefined);}}>{t('cover.remove')}</button>
    <button type="button" disabled={busy} onClick={close}>{t('cover.cancel')}</button>
    <button type="submit" className="primary" disabled={busy}>{t('cover.save')}</button>
   </div>
  </form>
 </dialog>;
}
