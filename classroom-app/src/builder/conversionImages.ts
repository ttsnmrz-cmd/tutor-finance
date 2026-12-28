import type {ExchangeBlock,MediaRequest} from '../exchange/model';
import {MAX_GALLERY_IMAGES} from '../planning/assetLimits';
import type {GalleryImage} from './galleryStorage';
import {builderType,type BuilderExerciseType} from './choiceData';
import {formatOf,formatPatch,type FormatEntry} from './textFormatting';
import {validImageId} from './inlineImages';

type Picture=GalleryImage&{exchangeSource?:MediaRequest['source']};
type Images=ExchangeBlock&{
 galleryImages?:Picture[];labelImage?:Picture;labelImageWidth?:number;
 inlineMediaSources?:Record<string,MediaRequest['source']>;
 typeConversionBackups?:{block:Images}[];
};
function slot(kind:BuilderExerciseType){
 if(kind==='gallery')return 'gallery';
 if(kind==='image_labeling'||kind==='image_gap'||kind==='spot')return 'label';
 return 'inline';
}
function markers(html:string){
 const template=document.createElement('template');
 template.innerHTML=html;
 return {template,nodes:Array.from(template.content.querySelectorAll<HTMLElement>('span[data-mec-image]:not([data-sticker-url])'))};
}
function itemImages(block:Images){
 return block.items.flatMap(item=>Object.entries((item as {editorFormatting?:Record<string,FormatEntry>}).editorFormatting||{})
  .filter(([key])=>key==='prompt'||key.startsWith('option:')||key==='expected'&&block.type==='matching')
  .flatMap(([,entry])=>markers(entry.html).nodes));
}

// Convert a picture's location, never its file. Keep overflow in Add text so it
// remains visible and editable even when the destination has one board.
export function transferImages(source:Images,next:Images){
 const from=slot(builderType(source)),to=slot(builderType(next));
 const images:Picture[]=from==='gallery'?[...(source.galleryImages||[])]:from==='label'&&source.labelImage?[source.labelImage]:[];
 const pending=(source.mediaRequests||[]).filter(r=>r.target===from&&from!=='inline');
 const requests=(next.mediaRequests||[]).filter(r=>r.target==='inline'||r.target==='media'&&next.type==='video');
 const html=formatOf(next,'content',next.content);
 const {template,nodes}=markers(html||'');
 if(!html)template.content.textContent=next.content;
 const retainedItems=new Set(itemImages(next).map(node=>node.dataset.mecImage));
 const kept=new Set([...nodes.map(node=>node.dataset.mecImage),...retainedItems]);
 // A converted pair or tokenized passage can lose its owner. Rescue only its image.
 const original=formatOf(source,'content',source.content)||'';
 const orphaned=[...markers(original).nodes,...itemImages(source)];
 let changed=false;
 for(const node of orphaned){
  const id=node.dataset.mecImage;
  if(!id||kept.has(id)||formatOf(next,'instructions',next.instructions)?.includes(id))continue;
  template.content.append(node);nodes.push(node);kept.add(id);changed=true;
 }
 // Matching can restore its original picture cards from the conversion backup.
 if(next.matchingPictures){
  for(const node of nodes)if(retainedItems.has(node.dataset.mecImage)){node.remove();changed=true;}
  for(let i=images.length-1;i>=0;i--)if(retainedItems.has(images[i].id))images.splice(i,1);
  for(let i=pending.length-1;i>=0;i--){
   if(!retainedItems.has(pending[i].id))continue;
   const {widthPercent,...request}=pending.splice(i,1)[0];
   requests.push({...request,target:'inline'});
  }
 }
 const previous=new Map<string,Picture>();
 if(nodes.length&&to!=='inline'){
  for(const {block} of source.typeConversionBackups||[]){
   for(const image of block.galleryImages||[])previous.set(image.id,image);
   if(block.labelImage)previous.set(block.labelImage.id,block.labelImage);
  }
  for(const node of nodes){
   if(images.length+pending.length>=(to==='label'?1:MAX_GALLERY_IMAGES))break;
   const id=node.dataset.mecImage||'';
   if(!validImageId(id)||node.closest('[data-spoiler]'))continue;
   // Do not move unrelated illustrations out of formatted text beside a board.
   if(from!=='inline'&&(source.labelImage||source.galleryImages?.length)&&!previous.has(id)&&!requests.some(r=>r.id===id))continue;
   const widthPercent=Math.max(30,Math.min(100,Number(node.dataset.width)||100));
   const index=requests.findIndex(r=>r.target==='inline'&&r.id===id);
   if(index!==-1)pending.push({...requests.splice(index,1)[0],widthPercent});
   else{
    const old=previous.get(id);
    images.push({...old,id,name:old?.name||node.dataset.alt||'Image',caption:old?.caption||'',
     widthPercent,storagePath:node.dataset.storagePath,exchangeSource:source.inlineMediaSources?.[id]??old?.exchangeSource});
   }
   node.remove();changed=true;
  }
 }
 delete next.galleryImages;delete next.labelImage;
 if(to==='gallery'){
  next.galleryImages=images.splice(0,MAX_GALLERY_IMAGES);
  if(from==='label'&&next.galleryImages[0]&&source.labelImageWidth)
   next.galleryImages[0]={...next.galleryImages[0],widthPercent:source.labelImageWidth};
  for(const request of pending.splice(0,MAX_GALLERY_IMAGES-next.galleryImages.length))
   requests.push({...request,target:'gallery',widthPercent:from==='label'?source.labelImageWidth:request.widthPercent});
 }else if(to==='label'){
  if(images.length){
   next.labelImage=images.shift();
   if(from!=='label'&&next.labelImage?.widthPercent)next.labelImageWidth=next.labelImage.widthPercent;
  }else if(pending.length){
   const {widthPercent,...request}=pending.shift()!;
   if(widthPercent)next.labelImageWidth=widthPercent;
   requests.push({...request,target:'label'});
  }
 }
 function append(image:Picture){
  const node=document.createElement('span');
  node.dataset.mecImage=image.id;node.dataset.wrap='block';
  node.dataset.width=String(from==='label'&&source.labelImageWidth||image.widthPercent||100);
  node.dataset.alt=image.caption||image.name;
  if(image.storagePath)node.dataset.storagePath=image.storagePath;
  if(image.exchangeSource)next.inlineMediaSources={...next.inlineMediaSources,[image.id]:image.exchangeSource};
  template.content.append(node);changed=true;
 }
 images.forEach(append);
 for(const {widthPercent,...request} of pending){
  const id=validImageId(request.id)?request.id:crypto.randomUUID();
  requests.push({...request,id,target:'inline'});
  append({id,name:request.name,caption:request.caption||'',widthPercent});
 }
 if(changed)Object.assign(next,formatPatch(next,'content',next.content,template.innerHTML));
 if(requests.length||source.mediaRequests)next.mediaRequests=requests;
 return next;
}
