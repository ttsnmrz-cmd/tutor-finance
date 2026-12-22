import {supabase} from '../supabase';
import {uploadClassroomImage} from '../builder/galleryStorage';
import {uploadMedia} from '../builder/mediaStorage';
import {attachInlineImage, type PackagedBlock} from './packageMedia';
import {acceptsRequestedMedia,type MediaRequest} from './model';
import type {LessonAsset as Entry} from './lessonMedia';

type Upload={file:File;id:string;path?:string;entry?:Entry;bucket:string};

export class ImportUploads {
 private uploads=new Map<string,Upload>();
 private saveAttempted=false;

 async upload(key:string,file:File,request:MediaRequest){
  const previous=this.uploads.get(key);
  if(previous?.file===file&&previous.entry)return previous.entry;
  if(previous&&previous.file!==file)await this.remove(key,previous);
  const image=request.kind==='image';
  if(!acceptsRequestedMedia(request,file.type))throw Error('Choose a file of the requested media type.');
  const upload:Upload=previous?.file===file?previous:{file,id:crypto.randomUUID(),bucket:image?'classroom-images':'classroom-media'};
  this.uploads.set(key,upload);
  const attempt={id:upload.id,onTarget:(path:string)=>{upload.path=path;}};
  upload.entry={...await (image?uploadClassroomImage(file,attempt):uploadMedia(file,attempt)),caption:request.caption||'',exchangeSource:request.source};
  return upload.entry;
 }

 async discardUnused(used:Set<string>){
  for(const [key,upload] of this.uploads)if(!used.has(key))await this.remove(key,upload);
 }

 beginSave(){this.saveAttempted=true;}

 async cancel(){
  // After a write attempt the server may have committed even if the response was lost.
  if(!this.saveAttempted)await this.discardUnused(new Set());
 }

 private async remove(key:string,upload:Upload){
  const path=upload.path;
  if(path){
   const {data,error:authError}=await supabase.auth.getUser();
   if(authError||!data.user||!path.startsWith(data.user.id+'/'))throw Error('Sign in as the same teacher to clean up import files.');
   const {error}=await supabase.storage.from(upload.bucket).remove([path]);
   if(error)throw Error('Could not clean up an unfinished import file. Retry cancellation.');
  }
  this.uploads.delete(key);
 }
}

export function assignImportMedia(block:PackagedBlock,request:MediaRequest,asset:Entry){
 const origin={exchangeRequestId:request.id,exchangeRequestName:request.name,exchangeDigest:asset.exchangeDigest};
 // The same stored file can occupy multiple independent editor slots.
 const duplicate=block.galleryImages?.some(item=>item.id===asset.id)||block.mediaFiles?.some(item=>item.id===asset.id)||
  block.inlineMediaOrigins?.[asset.id]||block.mediaRequests?.some(item=>item.id!==request.id&&item.id===asset.id);
 const entry={...asset,...origin,id:duplicate?crypto.randomUUID():asset.id,caption:request.caption??asset.caption,exchangeSource:request.source??asset.exchangeSource};
 if(request.target==='inline'){
  attachInlineImage(block,request.id,entry);
  block.inlineMediaSources={...block.inlineMediaSources,[entry.id]:entry.exchangeSource};
  block.inlineMediaOrigins={...block.inlineMediaOrigins,[entry.id]:origin};
 }else if(request.target==='label')block.labelImage=entry;
 else if(request.target==='gallery')block.galleryImages=[...(block.galleryImages||[]),{...entry,...(request.widthPercent!==undefined?{widthPercent:request.widthPercent}:{})}];
 else if('kind' in entry)block.mediaFiles=[...(block.mediaFiles||[]),entry];
 block.mediaRequests=block.mediaRequests?.filter(item=>item.id!==request.id);
}
