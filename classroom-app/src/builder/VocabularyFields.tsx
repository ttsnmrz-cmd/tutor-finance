import {useId,useState,type ClipboardEvent} from 'react';
import {t} from '../i18n';
import {ImageUpload} from './GalleryExercise';
import {EmojiPicker} from './EmojiPicker';
import {validateLocalImage} from './galleryStorage';
import {levels,properties,bulkPairs,type VocabularySet,type Properties} from './vocabularyModel';

import {audiences,GameSelect} from './GameFilters';
import './vocabulary-fields.css';

const imageTypes=['image/jpeg','image/webp','image/png'];
// Keep a small raster thumbnail inside the owner-protected set, without public URLs.
async function thumbnail(file:File){
 if(!imageTypes.includes(file.type))throw Error();
 const bitmap=await createImageBitmap(await validateLocalImage(file));
 try{
  const c=document.createElement('canvas'),scale=Math.min(1,128/Math.max(bitmap.width,bitmap.height));
  c.width=Math.max(1,Math.round(bitmap.width*scale));c.height=Math.max(1,Math.round(bitmap.height*scale));
  c.getContext('2d')!.drawImage(bitmap,0,0,c.width,c.height);
  const url=c.toDataURL('image/webp',.72);
  if(!url.startsWith('data:image/webp;')||url.length>24000)throw Error();
  return url;
 }finally{bitmap.close();}
}

export function VocabularyFields({set,patch,busy,uploading,report}:{
 set:VocabularySet;patch:(value:Partial<VocabularySet>)=>void;busy:boolean;uploading:(v:boolean)=>void;report:(message:string)=>void
}){
 const [imageRow,setImageRow]=useState<number|null>(null);
 const [imageError,setImageError]=useState('');
 const props=properties(set);
 const [expanded,expand]=useState(false);
 const propertiesId=useId();
 const [bulk,editBulk]=useState<{raw:string;original:string[][]}>();
 const [tags,setTags]=useState(props.tags.join(', '));
 function update(value:Partial<Properties>){patch({properties:{...props,...value}});}
 function change(index:number,column:number,value:string){
  const pairs=[...set.pairs],pair=[...pairs[index]];
  pair[column]=value;pairs[index]=pair;patch({pairs});
 }
 async function upload(file:File,index:number){
  uploading(true);report('');setImageError('');
  try{change(index,1,await thumbnail(file));setImageRow(null);}
  catch{(imageRow===null?report:setImageError)(t('sets.invalidImage'));}
  finally{uploading(false);}
 }
 function pasteImage(event:ClipboardEvent<HTMLDivElement>,index:number){
  const image=Array.from(event.clipboardData.files).find(file=>file.type.startsWith('image/'));
  if(!image||busy)return;
  event.preventDefault();
  event.stopPropagation();
  void upload(image,index);
 }
 return <fieldset disabled={busy} className="vocab-draft-fields">
  <div className="vs-heading">
   <input className="vocab-name" aria-label={t('puzzle.name')} placeholder={t('puzzle.name')} maxLength={120}
    value={set.name} onChange={e=>patch({name:e.target.value})}/>
   <button type="button" aria-expanded={expanded} aria-controls={propertiesId} onClick={()=>expand(!expanded)}>
    {t('sets.properties')}
    <svg aria-hidden="true" width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5"><path d="m3 6 5 5 5-5"/></svg>
   </button>
  </div>
  <div id={propertiesId} hidden={!expanded} className="vs-properties">
   <div className="vs-meta">
    <label>{t('sets.learn')}<input maxLength={50} value={props.study} onChange={e=>update({study:e.target.value})}/></label>
    <label>{t('vocabulary.translationLanguage')}<input maxLength={50} value={props.translation} onChange={e=>update({translation:e.target.value})}/></label>
    <div className="vs-audience">
     <span>{t('sets.audience')}</span>
     <GameSelect label={t('sets.audience')} value={props.audience} items={Object.entries(audiences())}
      onChange={audience=>update({audience})}/>
    </div>
    <label>{t('sets.tags')}<input value={tags} placeholder={t('sets.examples')} maxLength={400}
     onChange={e=>{setTags(e.target.value);update({tags:[...new Set(e.target.value.split(',').map(s=>s.trim()).filter(Boolean))]});}}/></label>
   </div>
   <div className="vs-switch" role="group" aria-label={t('sets.levels')}>{t('sets.levels')}
    {levels.map(l=><button type="button" key={l} aria-pressed={props.levels.includes(l)}
     onClick={()=>update({levels:props.levels.includes(l)?props.levels.filter(v=>v!==l):[...props.levels,l]})}>{l}</button>)}
   </div>
  </div>
  <div className="vs-switch">
   <button type="button" aria-pressed={!bulk} onClick={()=>editBulk(undefined)}>{t('vocabulary.manual')}</button>
   <button type="button" aria-pressed={!!bulk} onClick={()=>editBulk({raw:set.pairs.filter(p=>p.some(Boolean)).map(([w,,tr])=>w+(tr?' | '+tr:'')).join('\n'),original:set.pairs})}>{t('bulk.edit')}</button>
  </div>
  {bulk?<label>{t('sets.bulk')}<textarea rows={9} value={bulk.raw} onChange={e=>{
    editBulk({...bulk,raw:e.target.value});patch({pairs:bulkPairs(e.target.value,bulk.original)});
   }}/></label>:<>
   {set.pairs.map((p,i)=><div key={i} className="vocab-pair" onPaste={e=>pasteImage(e,i)}>
    <input aria-label={t('vocabulary.word')+' '+(i+1)} placeholder={t('vocabulary.word')} value={p[0]} onChange={e=>change(i,0,e.target.value)}/>
    <input aria-label={t('vocabulary.translation')+' '+(i+1)} placeholder={t('vocabulary.translation')} value={p[2]||''} onChange={e=>change(i,2,e.target.value)}/>
    <div className="vs-image">
     <EmojiPicker word={p[0]} value={p[1]} onChange={value=>change(i,1,value)}/>
     <button type="button" title={t('sets.pasteImage')} aria-label={t('sets.upload')+' '+(i+1)}
      onClick={()=>{setImageError('');setImageRow(i);}}>
      <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true"><path d="M12 16V3m-5 5 5-5 5 5M4 14v6h16v-6"/></svg>
     </button>
    </div>
    <button type="button" className="vocab-remove" aria-label={t('matching.deletePair')+' '+(i+1)}
     onClick={()=>patch({pairs:set.pairs.filter((_,k)=>k!==i)})}>×</button>
   </div>)}
   <div><button type="button" disabled={set.pairs.length>=100} onClick={()=>patch({pairs:[...set.pairs,['','','']]})}>+ {t('matching.addPair')}</button></div>
  </>}
  {imageRow!==null&&<ImageUpload maxFiles={1} accept={imageTypes.join(',')} hint={t('sets.imageHint')}
   busy={busy} error={imageError} onClose={()=>setImageRow(null)} onFiles={files=>void upload(files[0],imageRow)}/>}
 </fieldset>;
}
