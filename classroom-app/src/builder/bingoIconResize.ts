import {validateLocalImage} from './galleryStorage';

export const ICON_MAX_EDGE=100;
// Icons are static thumbnails. Never enlarge small images or flatten transparency.
export async function resizeBingoIcon(file:File):Promise<File>{
 await validateLocalImage(file);
 const url=URL.createObjectURL(file);
 try{
  const image=new Image();
  await new Promise<void>((resolve,reject)=>{
   image.onload=()=>image.naturalWidth&&image.naturalHeight?resolve():reject(Error('Image decode failed'));
   image.onerror=()=>reject(Error('Image decode failed'));
   image.src=url;
  });
  const scale=Math.min(1,ICON_MAX_EDGE/Math.max(image.naturalWidth,image.naturalHeight));
  const canvas=document.createElement('canvas');
  canvas.width=Math.max(1,Math.round(image.naturalWidth*scale));
  canvas.height=Math.max(1,Math.round(image.naturalHeight*scale));
  const ctx=canvas.getContext('2d',{alpha:true});
  if(!ctx)throw Error('Image processing is unavailable');
  ctx.imageSmoothingQuality='high';
  ctx.drawImage(image,0,0,canvas.width,canvas.height);
  const blob=await new Promise<Blob|null>(resolve=>canvas.toBlob(resolve,'image/webp',0.85));
  if(!blob||!['image/webp','image/png'].includes(blob.type)||!blob.size||blob.size>48*1024)throw Error('Unable to compress icon');
  const ext=blob.type==='image/webp'?'webp':'png';
  return new File([blob],(file.name.replace(/\.[^.]+$/,'')||'icon')+'.'+ext,{type:blob.type});
 }finally{URL.revokeObjectURL(url);}
}
