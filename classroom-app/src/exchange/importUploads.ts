import {supabase} from '../supabase';
import {uploadClassroomImage, type GalleryImage} from '../builder/galleryStorage';
import {uploadMedia, type MediaEntry} from '../builder/mediaStorage';
import {attachInlineImage, type PackagedBlock} from './packageMedia';
import {acceptsRequestedMedia,type MediaRequest} from './model';

type Entry=(GalleryImage|MediaEntry)&{exchangeSource?:MediaRequest['source']};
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

export function assignImportMedia(block:PackagedBlock,request:MediaRequest,entry:Entry){
 if(request.target==='inline'){
  attachInlineImage(block,request.id,entry);
  block.inlineMediaSources={...block.inlineMediaSources,[entry.id]:request.source};
 }else if(request.target==='label')block.labelImage=entry;
 else if(request.target==='gallery')block.galleryImages=[...(block.galleryImages||[]),{...entry,...(request.widthPercent!==undefined?{widthPercent:request.widthPercent}:{})}];
 else if('kind' in entry)block.mediaFiles=[...(block.mediaFiles||[]),{...entry,exchangeRequestId:request.id}];
 block.mediaRequests=block.mediaRequests?.filter(item=>item.id!==request.id);
}
