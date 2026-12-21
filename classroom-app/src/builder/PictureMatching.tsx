import {useEffect,useRef,useState} from 'react';
import {t} from '../i18n';
import type {Item,Block} from '../planning/model';
import type {ExchangeBlock} from '../exchange/model';
import {ImageUpload} from './GalleryExercise';
import {uploadClassroomImage} from './galleryStorage';
import {FormattedText,formatOf,formatPatch} from './textFormatting';

function marker(item:Item){
 return formatOf(item,'expected',item.expected||'')?.match(/data-mec-image=["']([a-f0-9-]{36})["']/i)?.[1];
}
export function readyPicture(block:ExchangeBlock,item:Item){
 const id=marker(item);
 return !!id&&!block.mediaRequests?.some(request=>request.id===id);
}

function withoutCards(block:ExchangeBlock,removed:Item[]):ExchangeBlock{
 const ids=new Set(removed.map(marker));
 return {...block,mediaRequests:block.mediaRequests?.filter(r=>r.target!=='inline'||!ids.has(r.id))};
}

type Props={block:ExchangeBlock;onChange:(next:Block)=>void};
export function MatchingMode({block,onChange}:Props){
 function change(){
  if(!block.matchingPictures){onChange({...block,matchingPictures:true});return;}
  if(block.items.some(marker)&&!confirm(t('matching.removePictures')))return;
  const items=block.items.map(item=>{
   if(!marker(item))return item;
   const {editorFormatting}=formatPatch(item,'expected','','');
   delete editorFormatting.expected;
   return {...item,expected:'',editorFormatting};
  });
  onChange({...withoutCards(block,block.items),matchingPictures:undefined,items});
 }
 return <div className="mb-tf-buttons" role="group" aria-label={t('matching.title')}>
  <button type="button" aria-pressed={!block.matchingPictures} onClick={()=>block.matchingPictures&&change()}>{t('matching.textPair')}</button>
  <button type="button" aria-pressed={!!block.matchingPictures} onClick={()=>!block.matchingPictures&&change()}>{t('matching.picturePair')}</button>
 </div>;
}

export function PictureMatchingEditor({block,onChange}:Props){
 const [index,setIndex]=useState<number|null>(null);
 const [busy,setBusy]=useState(false),[error,setError]=useState('');
 const current=useRef(block),alive=useRef(true),pending=useRef(false);
 current.current=block;
 useEffect(()=>{alive.current=true;return()=>{alive.current=false;};},[]);
 async function upload(file:File){
  if(index===null||pending.current)return;
  pending.current=true;setBusy(true);setError('');
  try{
   const image=await uploadClassroomImage(file);
   const latest=current.current;
   if(!alive.current||latest.id!==block.id)return;
   if(!latest.items[index]||latest.items[index].prompt!==block.items[index].prompt||marker(latest.items[index])!==marker(block.items[index])){
    setIndex(null);return;
   }
   const item=latest.items[index];
   const span=document.createElement('span');
   span.dataset.mecImage=image.id;
   span.dataset.storagePath=image.storagePath;
   span.dataset.wrap='block';
   span.dataset.width='100';
   span.dataset.alt=t('gallery.image');
   const expected=image.id; // Stable, distinct answer key even for identical file names.
   const updated={...item,expected,...formatPatch(item,'expected',expected,span.outerHTML)};
   onChange({...withoutCards(latest,[item]),items:latest.items.map((row,i)=>i===index?updated:row)});
   setIndex(null);
  }catch(e){setError((e as Error).message);}
  finally{pending.current=false;setBusy(false);}
 }
 return <div className="mb-picture-matching">
  {block.items.map((item,i)=>{
   const ready=readyPicture(block,item);
   return <div className="mb-picture-pair" key={i}>
    <label>{t('matching.leftText')} {i+1}
     <textarea rows={4} value={item.prompt} onChange={event=>{
      const prompt=event.target.value;
      onChange({...block,items:block.items.map((row,n)=>n===i?{...row,prompt}:row)});
     }}/>
    </label>
    <button type="button" onClick={()=>{setIndex(i);setError('');}}>
     {ready&&<FormattedText text={item.expected!} html={formatOf(item,'expected',item.expected!)}/>}
     {t(ready?'matching.replaceImage':'matching.addImage')}
    </button>
    <button type="button" aria-label={t('matching.deletePair')+' '+(i+1)} onClick={()=>{
     if(confirm(t('matching.deleteConfirm')))onChange({...withoutCards(block,[item]),items:block.items.filter((_,n)=>n!==i)});
    }}>×</button>
   </div>;
  })}
  <button type="button" onClick={()=>onChange({...block,items:[...block.items,{prompt:'',expected:''}]})}>+ {t('matching.addPair')}</button>
  {block.items.some(item=>!item.prompt.trim()||!readyPicture(block,item))&&<p className="mb-help">{t('matching.authorHint')}</p>}
  {index!==null&&<ImageUpload maxFiles={1} busy={busy} error={error} onClose={()=>{if(!busy)setIndex(null);}} onFiles={files=>void upload(files[0])}/>}
 </div>;
}
