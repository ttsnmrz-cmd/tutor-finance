import {BoardAppearance,ColorDot} from './BoardAppearance';
import {cardTone} from './boardStyle';
import {ImageLoadingIndicator} from '../blocks/LoadingIndicator';
import {RequiredMediaNotice} from '../exchange/RequiredMediaNotice';
import {IMAGE_MIME_TYPES,MAX_GALLERY_IMAGES} from '../planning/assetLimits';
import {createPortal} from 'react-dom';
import {useEffect,useLayoutEffect,useRef,useState} from 'react';
import type {Block} from '../planning/model';
import {ui,t} from '../i18n';
import {FormattedText,formatOf} from './textFormatting';
import {classroomImageUrl,uploadClassroomImage,galleryImageWidth,type GalleryImage} from './galleryStorage';
type GalleryBlock=Block&{galleryImages?:GalleryImage[]};
const verticalLayout=(block:Block)=>(block as Block&{galleryLayout?:string}).galleryLayout==='vertical';
const pictures=(block:Block)=>(block as GalleryBlock).galleryImages||[];

function ImagePlaceholderIcon(){return <svg aria-hidden="true" width="30" height="30" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="3" width="18" height="18" rx="3"/><circle cx="8.5" cy="8.5" r="1.5"/><path d="m3 17 5-5 4 4 4-5 5 5"/></svg>;}
export function EmptyImagePicker({onClick,disabled=false,single=false}:{onClick:()=>void;disabled?:boolean;single?:boolean}){
 const ru=document.documentElement.lang.startsWith('ru');
 return <button type="button" className="mb-empty-image-picker" disabled={disabled} onClick={onClick}><ImagePlaceholderIcon/><strong>{ui(single?'Upload image':'Add images')}</strong><small>{ru?'Выберите файл или вставьте из буфера обмена':'Choose a file or paste from the clipboard'}</small></button>;
}
function LocalPicture({scope,image,index,expanded=false}:{scope:string;image:GalleryImage;index:number;expanded?:boolean}){
 const [src,setSrc]=useState(''),[error,setError]=useState(''),[loaded,setLoaded]=useState(false);
 useEffect(()=>{let disposed=false,url='',revoke:(()=>void)|undefined;setSrc('');setError('');setLoaded(false);void classroomImageUrl(image,scope).then(result=>{if(disposed){result.revoke?.();return;}url=result.src;revoke=result.revoke;setSrc(url);}).catch(e=>{if(!disposed)setError((e as Error).message);});return()=>{disposed=true;revoke?.();};},[scope,image.id]);
 return error?<p role="alert">{ui(error)}</p>:<>{!loaded&&<ImageLoadingIndicator/>}{src&&<img className="mb-gallery-image" src={src} alt={image.caption||t('gallery.image')+' '+(index+1)} onLoad={()=>setLoaded(true)} onError={()=>setError(document.documentElement.lang.startsWith('ru')?'Не удалось загрузить изображение':'Unable to load image')} style={{width:(expanded?100:galleryImageWidth(image))+'%',...(!loaded?{position:'absolute',visibility:'hidden',pointerEvents:'none'}:{})}}/>}</>;
}
function GalleryView({scope,images,index,setIndex,expandable=false,onWidthChange}:{scope:string;images:GalleryImage[];index:number;setIndex:(n:number)=>void;expandable?:boolean;onWidthChange?:(width:number)=>void}){
 const current=Math.min(index,Math.max(0,images.length-1)),image=images[current],[expanded,setExpanded]=useState(false);
 return <div className={'mb-gallery-view'+(expanded?' is-expanded':'')} onKeyDown={e=>{if((e.target as HTMLElement).matches('input,select,textarea'))return;if(e.key==='ArrowLeft'&&current>0){e.preventDefault();setIndex(current-1);}if(e.key==='ArrowRight'&&current<images.length-1){e.preventDefault();setIndex(current+1);}}}>
 <div className={"mb-gallery-stage"+(!image?" mb-gallery-empty-preview":"")}>{image?<LocalPicture key={image.id} scope={scope} image={image} index={current} expanded={expanded}/>:<span>{t('gallery.firstImage')}</span>}{image&&expandable&&galleryImageWidth(image)<100&&<button type="button" className="mb-gallery-expand" aria-pressed={expanded} aria-label={expanded?(document.documentElement.lang.startsWith('ru')?'Вернуть заданную ширину':'Restore image width'):(document.documentElement.lang.startsWith('ru')?'На всю ширину':'Full width')} title={expanded?(document.documentElement.lang.startsWith('ru')?'Вернуть заданную ширину':'Restore image width'):(document.documentElement.lang.startsWith('ru')?'На всю ширину':'Full width')} onClick={()=>setExpanded(v=>!v)}>{expanded?'↙':'↗'}</button>}</div>
 {images.length>0&&<div className={"mb-gallery-navigation"+(onWidthChange?" mb-gallery-navigation-edit":"")}><div className="mb-gallery-pager"><button type="button" aria-label={t('gallery.previous')} disabled={current===0} onClick={()=>setIndex(current-1)}>‹</button><span role="status">{current+1} / {images.length}</span><button type="button" aria-label={t('gallery.next')} disabled={current===images.length-1} onClick={()=>setIndex(current+1)}>›</button></div>{image&&onWidthChange&&<label className="mb-gallery-width-control"><span>{document.documentElement.lang.startsWith('ru')?'Ширина':'Width'}</span><input type="range" min={30} max={100} step={5} aria-label={t('imageLabels.width')} value={galleryImageWidth(image)} onChange={event=>onWidthChange(Number(event.target.value))}/><output>{galleryImageWidth(image)}%</output></label>}</div>}
 </div>;
}
export function GalleryEditor({block,onChange,scope}:{block:Block;onChange:(b:Block)=>void;scope:string}){
 const [index,setIndex]=useState(0),[upload,setUpload]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState('');
 const latest=useRef(block),alive=useRef(true),inFlight=useRef(false);latest.current=block;useEffect(()=>{alive.current=true;return()=>{alive.current=false;};},[]);
 const images=pictures(block),current=Math.min(index,Math.max(0,images.length-1)),image=images[current];
 async function add(files:File[]){if(inFlight.current||!files.length)return;setError('');if(pictures(latest.current).length+files.length>MAX_GALLERY_IMAGES){setError(t('gallery.limit'));return;}inFlight.current=true;setBusy(true);try{const entries=await Promise.all(files.map(file=>uploadClassroomImage(file)));if(!alive.current)return;const before=pictures(latest.current);onChange({...latest.current,galleryImages:[...before,...entries]} as Block);setIndex(before.length);setUpload(false);}catch(e){if(alive.current)setError(ui((e as Error).message));}finally{inFlight.current=false;if(alive.current)setBusy(false);}}
 const openUpload=()=>{setError('');setUpload(true);};
 return <div className="mb-gallery-editor" data-board-editor={block.freeBoard||undefined}>
 {block.freeBoard&&<>
 <label><input type="checkbox" checked={!!block.boardCheck} onChange={e=>onChange({...block,boardCheck:e.target.checked})}/> {t('board.checkOrder')}</label>
 <BoardAppearance block={block} onChange={onChange}/>
 <label><input type="checkbox" checked={!!block.boardBackground} onChange={e=>onChange({...block,boardBackground:e.target.checked})}/> {t('board.background')}</label>
 </>}<RequiredMediaNotice block={block} target="gallery"/><div className="mb-gallery-toolbar"><button type="button" onClick={openUpload}>+ {t('gallery.addImages')}</button>{!block.freeBoard&&<label className="mb-field mb-gallery-layout-field">{document.documentElement.lang==='ru'?'Отображение галереи':'Gallery layout'}<select value={verticalLayout(block)?'vertical':'carousel'} onChange={e=>onChange({...block,galleryLayout:e.target.value} as Block)}><option value="carousel">{document.documentElement.lang==='ru'?'Карусель':'Carousel'}</option><option value="vertical">{document.documentElement.lang==='ru'?'Вертикально':'Vertical'}</option></select></label>}</div>
 
 {images.length?<GalleryView scope={scope} images={images} index={current} setIndex={setIndex} onWidthChange={block.freeBoard?undefined:width=>{if(image)onChange({...block,galleryImages:images.map(item=>item.id===image.id?{...item,widthPercent:width}:item)} as Block);}}/>:<EmptyImagePicker onClick={openUpload} disabled={busy}/>}
 {block.freeBoard&&image&&(!block.boardBackground||current!==0)&&<div className="pp-board-patterns">{t('board.color')}<ColorDot tone={cardTone(image.caption,current,image.boardTone)} index={current} choose={boardTone=>onChange({...block,galleryImages:images.map(i=>i.id===image.id?{...i,boardTone}:i)} as Block)}/></div>}
 {image&&<label className="mb-field">{t('gallery.description')}<textarea rows={2} aria-label={t('gallery.description')} value={image.caption} onChange={e=>onChange({...block,galleryImages:images.map(i=>i.id===image.id?{...i,caption:e.target.value}:i)} as Block)}/></label>}
 {image&&<div className="mb-gallery-editor-actions"><button type="button" onClick={()=>{if(confirm(t('gallery.removeConfirm'))){onChange({...block,galleryImages:images.filter(i=>i.id!==image.id)} as Block);setIndex(Math.max(0,current-1));}}}>{t('gallery.remove')}</button></div>}
 {images.some(item=>!item.storagePath)&&<p className="mb-help">{t('gallery.storageHint')}</p>}
 {upload&&<ImageUpload busy={busy} error={error} onFiles={files=>void add(files)} onClose={()=>{if(!busy)setUpload(false);}}/>}
 </div>;
}
export function ImageUpload({busy,error,onFiles,onClose,maxFiles=MAX_GALLERY_IMAGES,accept=Array.from(IMAGE_MIME_TYPES).join(','),hint,clipboardFile}:{busy:boolean;error:string;onFiles:(files:File[])=>void;onClose:()=>void;maxFiles?:number;accept?:string;hint?:string;clipboardFile?:(data:DataTransfer)=>File|undefined}){
 const dialog=useRef<HTMLDialogElement>(null),input=useRef<HTMLInputElement>(null),[selectionError,setSelectionError]=useState('');
 function choose(files:File[]){if(busy||!files.length)return;setSelectionError('');if(files.length>maxFiles){setSelectionError(t('gallery.maxSelection').replace('{count}',String(maxFiles)));return;}onFiles(files);}
 useLayoutEffect(()=>{dialog.current?.showModal();},[]);
 return createPortal(<dialog ref={dialog} className="mb-dialog mb-image-upload mb-image-picker" onMouseDown={e=>e.stopPropagation()} onCancel={e=>{e.preventDefault();if(!busy)onClose();}} onDragOver={e=>e.preventDefault()} onDrop={e=>{e.preventDefault();e.stopPropagation();choose(Array.from(e.dataTransfer.files));}} onPaste={e=>{e.stopPropagation();const pasted=clipboardFile?.(e.clipboardData);const files=pasted&&!e.clipboardData.files.length?[pasted]:Array.from(e.clipboardData.files);if(files.length){e.preventDefault();choose(files);}}}>
 <div className="mb-image-upload-heading"><h2>{maxFiles===1?t('sets.upload'):t('gallery.addImages')}</h2><button disabled={busy} aria-label={t('guide.closeLabel')} onClick={onClose}>×</button></div>
 <input ref={input} type="file" accept={accept} multiple={maxFiles!==1} hidden aria-label={t('gallery.chooseFiles')} disabled={busy} onChange={e=>{const files=Array.from(e.target.files||[]);e.target.value='';choose(files);}}/>
 <button type="button" className="mb-image-dropzone" disabled={busy} onClick={()=>input.current?.click()}><ImagePlaceholderIcon/><strong>{busy?t('gallery.saving'):maxFiles===1?t('gallery.selectFile'):t('gallery.selectFiles')}</strong><small>{t('gallery.dropPaste')}</small></button>
 <p className="mb-help">{hint??(maxFiles===1?t('gallery.singleHint'):t('gallery.multipleHint').replace('{count}',String(maxFiles)))}</p>
 {(selectionError||error)&&<p role="alert">{selectionError||error}</p>}
 </dialog>,document.body);
}
export function GalleryPreview({block,scope}:{block:Block;scope:string}){
 const [index,setIndex]=useState(0),images=pictures(block),current=Math.min(index,Math.max(0,images.length-1));
 return <div className="mb-gallery-preview">{(block.content||formatOf(block,'content',block.content))&&<div className="mb-columns-existing"><FormattedText text={block.content} html={formatOf(block,'content',block.content)}/></div>}{verticalLayout(block)?<div className="mb-gallery-vertical">{images.map((image,i)=><figure key={image.id} className="mb-gallery-vertical-item"><div className="mb-gallery-stage"><LocalPicture scope={scope} image={image} index={i}/></div>{image.caption&&<figcaption className="mb-gallery-caption">{image.caption}</figcaption>}</figure>)}</div>:<><GalleryView scope={scope} images={images} index={current} setIndex={setIndex} expandable/>{images[current]?.caption&&<p className="mb-gallery-caption">{images[current].caption}</p>}</>}</div>;
}
