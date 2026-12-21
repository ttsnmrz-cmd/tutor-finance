// Serve with Vite. All Storage and signing operations stay in memory.
import {createRoot} from 'react-dom/client';
import {setProfiProfitSupabase} from '../src/supabase';
import {uploadClassroomImage,validateLocalImage} from '../src/builder/galleryStorage';
import {GalleryEditor,GalleryPreview} from '../src/builder/GalleryExercise';
import {ImageLabelingEditor,ImageLabelingPreview,ImageGapPreview} from '../src/builder/ImageLabelingExercise';
import {FormattedText,sanitizeHtml} from '../src/builder/textFormatting';
import {TextImageScope} from '../src/builder/inlineImages';
import {packageBlock,packagedFile} from '../src/exchange/packageMedia';
import {ImportUploads} from '../src/exchange/importUploads';

async function run(){
 const files=new Map<string,File>(),uid=crypto.randomUUID();
 setProfiProfitSupabase({
  auth:{getUser:async()=>({data:{user:{id:uid}}})},
  storage:{from:()=>({upload:async(path:string,file:File)=>{files.set(path,file);return {};}})},
  functions:{invoke:async(_, {body})=>({data:{signedUrl:URL.createObjectURL(files.get(body.path)!)}})}
 } as any);
 const svg=(content:string)=>new File([content],'map.svg',{type:'image/svg+xml'});
 const wrap=(inner:string)=>`<svg data-d-component="svg" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 80 40">${inner}</svg>`;
 for(const bad of ['<script/>','<g data-d-component="svg" onload="x"/>','<foreignObject/>','<animate/>','<use href="#x"/>','<image href="https://invalid"/>','<style/>','<path fill="url(https://invalid)"/>','<path style="fill:url(data:x)"/>','<g>']){
  if(await validateLocalImage(svg(wrap(bad))).then(()=>true,()=>false))throw Error(bad);
 }
 if(await validateLocalImage(svg(wrap(' '.repeat(10*1024*1024)))).then(()=>true,()=>false))throw Error('size limit');
 const source=wrap('<path data-d-component="path" fill="#123456" d="M0 0H80V40H0Z"/>');
 const image=await uploadClassroomImage(svg(source));
 const html=sanitizeHtml(`<span data-mec-image="${image.id}" data-storage-path="${image.storagePath}"></span>`);
 if(!html.includes('.svg'))throw Error('inline path');
 const block:any={id:crypto.randomUUID(),content:'',items:[],galleryImages:[image],labelImage:image,editorFormatting:{title:{plain:'map',html}}};
 const packed=JSON.parse(JSON.stringify(await packageBlock(block,'')));
 const uploads=new ImportUploads();
 if(packed.mediaRequests.length!==3)throw Error('missing media');
 for(const request of packed.mediaRequests){
  const copy=await uploads.upload(request.id,packagedFile(packed,request.id)!,request);
  if(!copy.storagePath?.endsWith('.svg')||await files.get(copy.storagePath)?.text()!==source)throw Error(request.target);
 }
 const root=createRoot(document.querySelector('#view')!);
 for(const context of [null,{studentId:uid,lessonId:1},{studentId:uid,assignmentId:crypto.randomUUID()}]){
  const scope=context?'public-image:'+JSON.stringify(context):'editor';
  const props={block,scope,onChange:()=>{}};
  root.render(<TextImageScope.Provider key={scope} value={scope}>
   {context?<><GalleryPreview {...props}/><ImageLabelingPreview {...props}/><ImageGapPreview {...props}/></>:
    <><GalleryEditor {...props}/><ImageLabelingEditor {...props}/><ImageLabelingEditor {...props} block={{...block,choiceMode:'image_gap'}}/></>}
   <FormattedText text="map" html={html}/>
  </TextImageScope.Provider>);
  await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve(null))));
  for(let i=0;i<80&&document.querySelectorAll('#view img[src]').length<4;i++)await new Promise(r=>setTimeout(r,25));
  const images=Array.from(document.querySelectorAll<HTMLImageElement>('#view img[src]'));
  if(images.length!==4)throw Error(scope+' images '+images.length);
  for(const img of images){await img.decode();if(!img.naturalWidth||!img.getBoundingClientRect().width)throw Error(scope);}
 }
}
run().then(()=>document.querySelector('#result')!.textContent='PASS',e=>document.querySelector('#result')!.textContent=String(e));
