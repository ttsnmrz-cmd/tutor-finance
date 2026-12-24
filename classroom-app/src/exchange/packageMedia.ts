import type {RequestOrigin} from './lessonMedia';
import {MAX_PACKAGE_MEDIA_BYTES,PACKAGE_LIMIT_MESSAGE} from '../planning/assetLimits';
import {classroomImageUrl, type GalleryImage} from '../builder/galleryStorage';
import {mediaUrl, type MediaEntry} from '../builder/mediaStorage';
import {repairLinkedMediaRequests,type ExchangeBlock,type MediaRequest} from './model';

export type PackagedFile={name:string;mime:string;base64:string};
type Sourced=RequestOrigin&{exchangeSource?:MediaRequest['source']};
type MediaBlock=ExchangeBlock&{inlineMediaOrigins?:Record<string,RequestOrigin>;inlineMediaSources?:Record<string,MediaRequest['source']>;labelImage?:GalleryImage&Sourced;galleryImages?:(GalleryImage&Sourced)[];mediaFiles?:(MediaEntry&Sourced)[]};
export type PackagedBlock=MediaBlock&{exchangeFiles?:Record<string,PackagedFile>};

export async function packageBlock(input:MediaBlock,scope:string,budget:{remaining:number;includeFiles?:boolean}={remaining:MAX_PACKAGE_MEDIA_BYTES}):Promise<PackagedBlock>{
 const block=repairLinkedMediaRequests(input) as MediaBlock;
 const result:PackagedBlock=structuredClone(block);
 const requests=[...(block.mediaRequests||[])];
 const files:Record<string,PackagedFile>={};
 async function pack(target:MediaRequest['target'],kind:MediaRequest['kind'],name:string,caption:string,resolve:()=>Promise<{src:string;revoke?:()=>void}>,source?:MediaRequest['source'],widthPercent?:number){
  const id=crypto.randomUUID();
  requests.push({id,target,kind,name,caption,source,...(target==='gallery'&&widthPercent!==undefined?{widthPercent}:{})});
  if(budget.includeFiles===false)return id;
  const url=await resolve();
  try{
   const response=await fetch(url.src);
   if(!response.ok)throw Error('Could not export '+name);
   const reader=response.body?.getReader();
   if(!reader)throw Error('Could not read '+name);
   const chunks:Uint8Array<ArrayBuffer>[]=[];
   let size=0;
   try{
    if(Number(response.headers.get('content-length'))>budget.remaining)throw Error(PACKAGE_LIMIT_MESSAGE);
    for(;;){
     const {done,value}=await reader.read();
     if(done)break;
     size+=value.length;
     if(size>budget.remaining)throw Error(PACKAGE_LIMIT_MESSAGE);
     chunks.push(new Uint8Array(value));
    }
   }catch(error){await reader.cancel();throw error;}
   finally{reader.releaseLock();}
   budget.remaining-=size;
   const blob=new Blob(chunks,{type:response.headers.get('content-type')?.split(';')[0].trim()||''});
   const base64=await new Promise<string>((resolve,reject)=>{
    const reader=new FileReader();
    reader.onerror=()=>reject(reader.error);
    reader.onload=()=>resolve(String(reader.result).split(',')[1]);
    reader.readAsDataURL(blob);
   });
   files[id]={name,mime:blob.type,base64};
  }finally{url.revoke?.();}
  return id;
 }
 if(block.labelImage){
  const entry=block.labelImage;
  await pack('label','image',entry.name,entry.caption,()=>classroomImageUrl(entry,scope),entry.exchangeSource);
  delete result.labelImage;
 }
 for(const entry of block.galleryImages||[])await pack('gallery','image',entry.name,entry.caption,()=>classroomImageUrl(entry,scope),entry.exchangeSource,entry.widthPercent);
 if(block.type==='video')for(const entry of block.mediaFiles||[])await pack('media',entry.kind,entry.name,entry.caption,()=>mediaUrl(entry,scope),entry.exchangeSource);
 delete result.galleryImages;
 delete result.mediaFiles;
 const images=new Map<string,string>();
 for(const owner of [result,...result.items]){
  const formatting=(owner as {editorFormatting?:Record<string,{plain:string;html:string}>}).editorFormatting;
  for(const entry of Object.values(formatting||{})){
   const template=document.createElement('template');
   template.innerHTML=entry.html;
   for(const node of template.content.querySelectorAll<HTMLElement>('[data-mec-image]')){
    if(node.dataset.stickerUrl)continue;
    const id=node.dataset.mecImage||'';
    const storagePath=node.dataset.storagePath;
    if(requests.some(request=>request.target==='inline'&&request.id===id))continue;
    const key=JSON.stringify([storagePath,id]); // Separate inline slots may share the same stored bytes.
    let requestId=images.get(key);
    if(!requestId){
     const name=node.dataset.alt||'Inline image';
     requestId=await pack('inline','image',name,'',()=>classroomImageUrl({id,storagePath,name,caption:''},scope),block.inlineMediaSources?.[id]);
     images.set(key,requestId);
    }
    node.dataset.mecImage=requestId;
    delete node.dataset.storagePath;
   }
   entry.html=template.innerHTML;
  }
 }
 delete result.inlineMediaSources;
 delete result.inlineMediaOrigins;
 if(requests.length)result.mediaRequests=requests;
 if(Object.keys(files).length)result.exchangeFiles=files;
 return result;
}

export function packagedFile(block:PackagedBlock,id:string):File|undefined{
 const entry=block.exchangeFiles?.[id];
 if(!entry)return;
 const binary=atob(entry.base64);
 const bytes=new Uint8Array(binary.length);
 for(let index=0;index<binary.length;index++)bytes[index]=binary.charCodeAt(index);
 return new File([bytes],entry.name,{type:entry.mime});
}

export function attachInlineImage(block:MediaBlock,requestId:string,image:GalleryImage){
 for(const owner of [block,...block.items]){
  const formatting=(owner as {editorFormatting?:Record<string,{html:string}>}).editorFormatting;
  for(const entry of Object.values(formatting||{})){
   const template=document.createElement('template');
   template.innerHTML=entry.html;
   for(const node of template.content.querySelectorAll<HTMLElement>('[data-mec-image]')){
    if(node.dataset.mecImage!==requestId)continue;
    node.dataset.mecImage=image.id;
    if(image.storagePath)node.dataset.storagePath=image.storagePath;
   }
   entry.html=template.innerHTML;
  }
 }
}
