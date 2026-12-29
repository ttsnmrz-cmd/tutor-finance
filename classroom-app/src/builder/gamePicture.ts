import {beforeMaterialUpload} from '../ui/materialTips';
import {validateLocalImage} from './galleryStorage';

export const gameImageTypes=['image/jpeg','image/webp','image/png','image/svg+xml'];
export function gameClipboardFile(data:DataTransfer|null){
 const file=Array.from(data?.files??[]).find(f=>f.type.startsWith('image/')||/\.svg$/i.test(f.name));
 if(file)return file;
 const text=(data?.getData('image/svg+xml')||data?.getData('text/plain')||'').trim();
 if(/^(?:<\?xml[^>]*>\s*)?<svg[\s>]/i.test(text))return new File([text],'clue.svg',{type:'image/svg+xml'});
}

// Validate SVG with the lesson gallery allowlist, then store only pixels.
// Some browsers cannot use createImageBitmap with an SVG File.
export async function gameThumbnail(input:File,vocabulary=false){
 const file=await validateLocalImage(!input.type&&/\.svg$/i.test(input.name)
  ?new File([input],input.name,{type:'image/svg+xml'}):input);
 if(!gameImageTypes.includes(file.type))throw Error();
 await beforeMaterialUpload();
 const url=URL.createObjectURL(file);
 try{
  const image=new Image();
  image.src=url;
  await image.decode();
  const canvas=document.createElement('canvas'),ctx=canvas.getContext('2d')!;
  for(const size of vocabulary?[128]:[360,256,180,120]){
   const scale=Math.min(1,size/Math.max(image.naturalWidth,image.naturalHeight));
   canvas.width=Math.max(1,Math.round(image.naturalWidth*scale));
   canvas.height=Math.max(1,Math.round(image.naturalHeight*scale));
   ctx.drawImage(image,0,0,canvas.width,canvas.height);
   const result=canvas.toDataURL('image/webp',vocabulary?.72:.8);
   if(result.startsWith('data:image/webp;')&&result.length<=(vocabulary?24000:40000))return result;
  }
  throw Error();
 }finally{URL.revokeObjectURL(url);}
}
