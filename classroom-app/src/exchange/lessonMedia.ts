import type {Plan} from '../planning/model';
import type {MediaRequest} from './model';
import type {PackagedBlock} from './packageMedia';
import type {GalleryImage} from '../builder/galleryStorage';
import type {MediaEntry} from '../builder/mediaStorage';

export type RequestOrigin={exchangeRequestId?:string;exchangeRequestName?:string;exchangeDigest?:string};
export type LessonAsset=(GalleryImage|MediaEntry)&RequestOrigin&{exchangeSource?:MediaRequest['source']};

// Compare the original bytes, not a filename, when a package supplies its own file.
export async function fileDigest(file:File){
 const digest=await crypto.subtle.digest('SHA-256',await file.arrayBuffer());
 return Array.from(new Uint8Array(digest),byte=>byte.toString(16).padStart(2,'0')).join('');
}

function sourceKey(source?:MediaRequest['source']){
 return JSON.stringify(Object.entries(source||{}).sort(([a],[b])=>a.localeCompare(b)));
}

// Only the teacher's current lesson provides storage references. A portable
// request can select an existing attachment but cannot supply its path.
export function lessonMedia(plan:Plan){
 const index=new Map<string,LessonAsset|null>();
 function add(target:MediaRequest['target'],asset:LessonAsset){
  if(!asset.storagePath||!asset.id)return;
  function put(field:string,value?:string){
   if(!value)return;
   const key=JSON.stringify([target,'kind' in asset?asset.kind:'image',field,value]);
   const previous=index.get(key);
   index.set(key,previous===undefined||previous?.storagePath===asset.storagePath?asset:null);
  }
  put('id',asset.id);
  put('id',asset.exchangeRequestId);
  put('digest',asset.exchangeDigest);
  for(const name of [asset.name,asset.exchangeRequestName]){
   if(name)put('name',JSON.stringify([name,sourceKey(asset.exchangeSource)]));
  }
 }
 for(const block of plan.blocks as PackagedBlock[]){
  if(block.labelImage)add('label',block.labelImage);
  for(const entry of block.galleryImages||[])add('gallery',entry);
  for(const entry of block.mediaFiles||[])add('media',entry);
  for(const owner of [block,...block.items]){
   const formatting=(owner as {editorFormatting?:Record<string,{html:string}>}).editorFormatting;
   for(const {html} of Object.values(formatting||{})){
    if(!html.includes('data-storage-path'))continue;
    const template=document.createElement('template');
    template.innerHTML=html;
    for(const node of template.content.querySelectorAll<HTMLElement>('[data-mec-image][data-storage-path]')){
     const id=node.dataset.mecImage!;
     add('inline',{...block.inlineMediaOrigins?.[id],id,storagePath:node.dataset.storagePath,name:node.dataset.alt||'',caption:'',exchangeSource:block.inlineMediaSources?.[id]});
    }
   }
  }
 }
 return (request:MediaRequest,digest?:string)=>{
  const get=(field:string,value:string)=>index.get(JSON.stringify([request.target,request.kind,field,value]));
  if(digest)return get('digest',digest);
  const byId=get('id',request.id);
  const byName=get('name',JSON.stringify([request.name,sourceKey(request.source)]));
  if(byId===undefined)return byName;
  if(!byId||byName&&byId.storagePath!==byName.storagePath)return null;
  if(request.source&&sourceKey(byId.exchangeSource)!==sourceKey(request.source))return null;
  return byId;
 };
}
