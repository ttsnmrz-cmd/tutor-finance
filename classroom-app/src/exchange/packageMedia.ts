import {classroomImageUrl, type GalleryImage} from '../builder/galleryStorage';
import {mediaUrl, type MediaEntry} from '../builder/mediaStorage';
import type {ExchangeBlock,MediaRequest} from './model';

export type PackagedFile={name:string;mime:string;base64:string};
type Sourced={exchangeSource?:MediaRequest['source']};
type MediaBlock=ExchangeBlock&{labelImage?:GalleryImage&Sourced;galleryImages?:(GalleryImage&Sourced)[];mediaFiles?:(MediaEntry&Sourced)[]};
export type PackagedBlock=MediaBlock&{exchangeFiles?:Record<string,PackagedFile>};

export async function packageBlock(block:MediaBlock,scope:string):Promise<PackagedBlock>{
 const result:PackagedBlock=structuredClone(block);
 const requests=[...(block.mediaRequests||[])];
 const files:Record<string,PackagedFile>={};
 async function pack(target:MediaRequest['target'],kind:MediaRequest['kind'],name:string,caption:string,resolve:()=>Promise<{src:string;revoke?:()=>void}>,source?:MediaRequest['source']){
  const id=crypto.randomUUID();
  const url=await resolve();
  try{
   const response=await fetch(url.src);
   if(!response.ok)throw Error('Could not export '+name);
   const blob=await response.blob();
   const base64=await new Promise<string>((resolve,reject)=>{
    const reader=new FileReader();
    reader.onerror=()=>reject(reader.error);
    reader.onload=()=>resolve(String(reader.result).split(',')[1]);
    reader.readAsDataURL(blob);
   });
   files[id]={name,mime:blob.type,base64};
   requests.push({id,target,kind,name,caption,source});
  }finally{url.revoke?.();}
  return id;
 }
 if(block.labelImage){
  const entry=block.labelImage;
  await pack('label','image',entry.name,entry.caption,()=>classroomImageUrl(entry,scope),entry.exchangeSource);
  delete result.labelImage;
 }
 for(const entry of block.galleryImages||[])await pack('gallery','image',entry.name,entry.caption,()=>classroomImageUrl(entry,scope),entry.exchangeSource);
 for(const entry of block.mediaFiles||[])await pack('media',entry.kind,entry.name,entry.caption,()=>mediaUrl(entry,scope),entry.exchangeSource);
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
    const key=storagePath||id;
    let requestId=images.get(key);
    if(!requestId){
     const name=node.dataset.alt||'Inline image';
     requestId=await pack('inline','image',name,'',()=>classroomImageUrl({id,storagePath,name,caption:''},scope));
     images.set(key,requestId);
    }
    node.dataset.mecImage=requestId;
    delete node.dataset.storagePath;
   }
   entry.html=template.innerHTML;
  }
 }
 if(requests.length)result.mediaRequests=requests;
 if(Object.keys(files).length)result.exchangeFiles=files;
 return result;
}

export function packagedFile(block:PackagedBlock,id:string):File|undefined{
 const entry=block.exchangeFiles?.[id];
 if(!entry)return;
 const bytes=Uint8Array.from(atob(entry.base64),character=>character.charCodeAt(0));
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
