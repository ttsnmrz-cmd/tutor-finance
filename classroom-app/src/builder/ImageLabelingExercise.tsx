import {nextSpot,spotPoint} from './spotDifferences';
import {exerciseShuffle} from './exerciseShuffle';
import {ImageLoadingIndicator} from '../blocks/LoadingIndicator';
import {RequiredMediaNotice} from '../exchange/RequiredMediaNotice';
import {AuthorHelp} from './AuthorHelp';
import {EmptyImagePicker,ImageUpload} from './GalleryExercise';
import {LiveAnswerContext,useLiveAnswer,useShuffleSeed,useAnswerIntent,useCheckedUnit} from './liveAnswers';
import {ui,t} from '../i18n';
import {ChoiceLabelEditor} from './ChoiceLabelEditor';
import {ChoiceLabelText,formatOf,formatPatch} from './textFormatting';
import {useContext,useEffect,useRef,useState} from 'react';
import type {Block} from '../planning/model';
import {classroomImageUrl,uploadClassroomImage,type GalleryImage} from './galleryStorage';

export type LabelZone={id:string;answer:string;x:number;y:number;w:number;h:number;shape?:'rectangle'|'oval';editorFormatting?:Record<string,{plain:string;html:string}>};
type LabelBlock=Block&{spotDifferences?:boolean;labelImageWidth?:number;labelImage?:GalleryImage;labelZones?:LabelZone[];labelDistractors?:string[];labelPendingAnswers?:string[];imageGapMode?:'type'|'drag'};
const data=(block:Block)=>block as LabelBlock;
const zoneShape=(z:LabelZone)=>z.shape||'oval';
const clamp=(v:number)=>Math.max(0,Math.min(100,v));
 // Preserve the existing filtered bank order, including repeated labels and distractors.
 function imageBank(b:LabelBlock,gap:boolean){
  return [...(b.labelZones||[]).map(zone=>{
   const text=(gap?zone.answer.split('|')[0]:zone.answer).trim();
   return {text,html:formatOf(zone,'bank',text)};
  }),...(b.labelDistractors||[]).map((value,index)=>({text:value.trim(),html:formatOf(b,'distractor:'+index,value.trim())}))].filter(entry=>entry.text);
 }
 function zoneLabel(zone:LabelZone,word:string,html?:string){return {...zone,...formatPatch(zone,'bank',word.trim(),html||''),answer:word};}
 function replaceDistractors(b:LabelBlock,values:string[]){
  const previous=b.labelDistractors||[],used=new Set<number>();
  const formatting=(b as LabelBlock&{editorFormatting?:Record<string,{plain:string;html:string}>}).editorFormatting;
  if(!formatting)return {labelDistractors:values};
  const next=Object.fromEntries(Object.entries(formatting).filter(([key])=>!/^distractor:\d+$/.test(key)));
  values.forEach((value,index)=>{
   const old=previous.findIndex((v,i)=>!used.has(i)&&v.trim()===value.trim());
   if(old<0)return;used.add(old);
   const html=formatOf(b,'distractor:'+old,value.trim());
   if(html!==undefined)next['distractor:'+index]={plain:value.trim(),html};
  });
  return {labelDistractors:values,editorFormatting:next};
 }

// Exchange stores rectangles. Keep a small valid anchor and centre the field on it,
// including for older hand-drawn zones, independently of image scale.
function gapAnchor(x:number,y:number){
 return {x:Math.min(99,clamp(x-.5)),y:Math.min(99,clamp(y-.5)),w:1,h:1,shape:'rectangle' as const};
}
function gapPosition(z:LabelZone){
 const length=z.answer.split('|').reduce((n,a)=>Math.max(n,a.trim().length),0);
 const width=Math.min(24,Math.max(7,length*.65+2));
 return {
  '--gap-width':width+'em',
  '--gap-x':(z.x+z.w/2)+'%',
  '--gap-y':(z.y+z.h/2)+'%'
 } as React.CSSProperties;
}
function imageWidth(b:LabelBlock){return Math.max(30,Math.min(100,Number(b.labelImageWidth)||70));}
function Picture(props:{scope:string;image?:GalleryImage}){return <PictureLoad key={props.scope+':'+(props.image?.id||'empty')} {...props}/>;}
function PictureLoad({scope,image}:{scope:string;image?:GalleryImage}){
 const [src,setSrc]=useState(''),[error,setError]=useState(''),[loaded,setLoaded]=useState(false);
 useEffect(()=>{let url='',active=true,revoke:(()=>void)|undefined;setSrc('');setError('');setLoaded(false);if(image)void classroomImageUrl(image,scope).then(result=>{if(!active){result.revoke?.();return;}url=result.src;revoke=result.revoke;setSrc(url);}).catch(e=>{if(active)setError(image?.storagePath?'This image requires student access to the teacher’s image storage. The lesson is connected, but image access is not yet configured.':(e as Error).message);});return()=>{active=false;revoke?.();};},[scope,image?.id]);
 return error?<p role="alert">{error}</p>:!image?<div className="mb-image-label-empty mb-image-label-no-image">{document.documentElement.lang.startsWith('ru')?'Нет изображения':'No image'}</div>:<>{!loaded&&<ImageLoadingIndicator labeling/>}{src&&<img src={src} alt={image.caption||'Labeling exercise'} draggable={false} onLoad={()=>setLoaded(true)} onError={()=>setError(document.documentElement.lang==='ru'?'Не удалось загрузить изображение':'Unable to load image')} style={!loaded?{position:'absolute',visibility:'hidden',pointerEvents:'none'}:undefined}/>}</>;
}
function ImageDistractorsEditor({values,onChange}:{values:string[];onChange:(values:string[])=>void}){
 const [open,setOpen]=useState(false);
 const count=values.filter(value=>value.trim()).length;
 const ru=document.documentElement.lang==='ru';
 return <div className="mb-image-distractors">
  <button type="button" className="mb-teacher-note-add" aria-expanded={open} onClick={()=>setOpen(v=>!v)}>{open?'▾':count?'▸':'＋'} {count?(ru?'Лишние варианты':'Distractors'):(ru?'Добавить лишние варианты':'Add distractors')}{count?' ('+count+')':''}</button>
  {open&&<textarea rows={3} aria-label={ru?'Лишние варианты (по одному на строку)':'Distractors (one per line)'} placeholder={ru?'По одному на строку':'One per line'} value={values.join('\n')} onChange={e=>onChange(e.target.value.split('\n'))}/>}
 </div>;
}
export function ImageLabelingEditor({block,onChange,scope}:{block:Block;onChange:(b:Block)=>void;scope:string}){
 const b=data(block),zones=b.labelZones||[],stage=useRef<HTMLDivElement>(null),start=useRef<{x:number;y:number}|null>(null),[draft,setDraft]=useState<LabelZone|null>(null),[error,setError]=useState(''),[busy,setBusy]=useState(false),[uploadOpen,setUploadOpen]=useState(false);
 const gap=(block as Block&{choiceMode?:string}).choiceMode==='image_gap';
 const spot=!gap&&b.spotDifferences===true;
 const [bulkOpen,setBulkOpen]=useState(false),[bulkText,setBulkText]=useState('');
 const [newShape,setNewShape]=useState<'rectangle'|'oval'>('rectangle');
 const gesture=useRef<{zone:LabelZone;point:{x:number;y:number};resize:boolean}|null>(null),latest=useRef<LabelZone|null>(null);
 const patch=(p:Partial<LabelBlock>)=>onChange({...b,...p,...(gap?{imageGapMode:'type'}:{})} as Block);
 const pendingAnswerFocus=useRef<string|null>(null),currentBlock=useRef(b),currentChange=useRef(onChange),uploading=useRef(false),alive=useRef(true);currentBlock.current=b;currentChange.current=onChange;
 useEffect(()=>{alive.current=true;return()=>{alive.current=false;};},[]);
 const openUpload=()=>{setError('');setUploadOpen(true);};
 function closeBulk(){
  if(!bulkOpen)return;
  const lines=bulkText.split(/\r?\n/).map(x=>x.trim()).filter(Boolean);
  if(lines.length&&!b.labelImage){setError(document.documentElement.lang.startsWith('ru')?'Сначала загрузите изображение. Введённые ответы сохранены в редакторе.':'Upload an image first. Your entered answers are still in the editor.');return;}
  if(lines.length)patch({labelZones:[...zones,...lines.map((answer,i)=>({id:crypto.randomUUID(),answer,...(gap?gapAnchor(50,10+(i%9)*10):{x:39+(i%8)*0.7,y:40+(i%8)*0.7,w:22,h:16,shape:newShape})}))]});
  setBulkText('');setBulkOpen(false);setError('');
 }
 function addZone(zone:Omit<LabelZone,'id'|'answer'>){const id=crypto.randomUUID();pendingAnswerFocus.current=id;setBulkOpen(false);patch({labelZones:[...zones,{...zone,id,answer:''}]});}
 function point(e:React.MouseEvent){const rect=stage.current!.getBoundingClientRect();return {x:clamp((e.clientX-rect.left)/rect.width*100),y:clamp((e.clientY-rect.top)/rect.height*100)};}
 async function upload(file?:File){if(!file||uploading.current)return;const id=b.id;uploading.current=true;setBusy(true);setError('');try{const image=await uploadClassroomImage(file);if(!alive.current||currentBlock.current.id!==id)return;currentChange.current({...currentBlock.current,labelImage:image,...(gap?{imageGapMode:'type'}:{})} as Block);setUploadOpen(false);}catch(e){if(alive.current)setError((e as Error).message);}finally{uploading.current=false;if(alive.current)setBusy(false);}}
 function begin(e:React.PointerEvent){
  const target=e.target as Element;
  if(bulkOpen||!b.labelImage||e.button!==0||!stage.current)return;
  if(gap&&!target.closest('[data-gap-move]'))return;
  e.preventDefault();
  stage.current.focus();
  const p=point(e);
  start.current=p;
  (gap?target:stage.current).setPointerCapture(e.pointerId);
  const zoneId=target.closest('[data-gap-zone]')?.getAttribute('data-gap-zone');
  const zone=zones.find(z=>z.id===zoneId);
  gesture.current=zone?{zone,point:p,resize:!!target.closest('[data-gap-resize]')}:null;
  latest.current=zone?{...zone}:{id:'',answer:'',x:p.x,y:p.y,w:0,h:0,shape:newShape};
  setDraft(latest.current);
 }
 function update(e:React.PointerEvent){
  if(!start.current)return;
  const p=point(e),s=start.current,g=gesture.current;
  let next:LabelZone;
  if(g){
   const z=g.zone,dx=p.x-g.point.x,dy=p.y-g.point.y;
   if(gap)next={...z,...gapAnchor(z.x+z.w/2+dx,z.y+z.h/2+dy)};
   else if(g.resize)next={...z,w:Math.max(1,Math.min(100-z.x,z.w+dx)),h:Math.max(1,Math.min(100-z.y,z.h+dy))};
   else next={...z,x:Math.max(0,Math.min(100-z.w,z.x+dx)),y:Math.max(0,Math.min(100-z.h,z.y+dy))};
  }else next={id:'',answer:'',x:Math.min(p.x,s.x),y:Math.min(p.y,s.y),w:Math.abs(p.x-s.x),h:Math.abs(p.y-s.y),shape:newShape};
  latest.current=next;
  setDraft(next);
 }
 function finish(){const d=latest.current;if(d&&d.w>=1&&d.h>=1){if(gesture.current){patch({labelZones:zones.map(z=>z.id===d.id?{...z,x:d.x,y:d.y,w:d.w,h:d.h}:z)});}else{addZone(d);}}start.current=null;gesture.current=null;latest.current=null;setDraft(null);}
 return <div className="mb-image-label-editor" onPaste={e=>{if(uploadOpen)return;const file=Array.from(e.clipboardData.items).find(item=>item.kind==='file'&&item.type.startsWith('image/'))?.getAsFile();if(!file)return;e.preventDefault();e.stopPropagation();void upload(file);}}> 
  {!spot&&<>
  {!gap&&<ImageDistractorsEditor key={block.id} values={b.labelDistractors||[]} onChange={values=>patch(replaceDistractors(b,values))}/>}
  {(b.labelImage||zones.length>0)&&<div className="mb-tf-buttons" role="group"><button type="button" aria-pressed={!bulkOpen} onClick={closeBulk}>{document.documentElement.lang.startsWith('ru')?'Ручной ввод':'Manual Input'}</button><button type="button" aria-pressed={bulkOpen} onClick={()=>{if(!bulkOpen){setBulkText('');setBulkOpen(true);}}}>{document.documentElement.lang.startsWith('ru')?'Массовый ввод':'Bulk Edit'}</button>{bulkOpen&&<AuthorHelp text={document.documentElement.lang.startsWith('ru')?'Вставьте новые ответы — по одному на строку. Переключитесь на ручной ввод, чтобы добавить зоны. Существующие зоны сохранятся.':'Paste new answers, one per line. Switch to Manual Input to add zones. Existing zones will be preserved.'}/>}</div>}
  {bulkOpen&&(b.labelImage||zones.length>0)&&<div style={{display:'grid',gap:8}}><textarea aria-label={document.documentElement.lang.startsWith('ru')?'Ответы — по одному на строку':'Answers · one per line'} placeholder={document.documentElement.lang.startsWith('ru')?'По одному ответу на строку':'One answer per line'} rows={6} value={bulkText} onChange={e=>setBulkText(e.target.value)}/><p className="mb-help" role="status">{bulkText.split(/\r?\n/).filter(x=>x.trim()).length} {document.documentElement.lang.startsWith('ru')?'новых зон':'new zones'}</p></div>}
  {!!b.labelPendingAnswers?.length&&<aside className="pp-required-media mb-pending-image-answers" aria-label={document.documentElement.lang==='ru'?'Ответы без зон':'Answers without zones'}>
   <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"><circle cx="12" cy="12" r="9"/><path d="M12 7v6m0 4h.01"/></svg>
   <div style={{flex:1}}><strong>{document.documentElement.lang==='ru'?'Ответы без зон':'Answers without zones'}</strong>
    <p style={{margin:'4px 0 8px',fontSize:13}}>{document.documentElement.lang==='ru'?'Назначьте эти импортированные ответы зонам или удалите ненужные слова.':'Assign these imported answers to zones or remove the words you no longer need.'}</p>
    <div style={{display:'flex',flexWrap:'wrap',gap:6}}>{b.labelPendingAnswers.map((answer,i)=><span key={i} style={{display:'inline-flex',alignItems:'center',gap:6,maxWidth:'100%',padding:'2px 6px 2px 10px',border:'1px solid #D99B26',borderRadius:8}}>
     <span style={{overflowWrap:'anywhere'}}>{answer}</span><button type="button" className="mb-pending-answer-remove" aria-label={(document.documentElement.lang==='ru'?'Удалить ответ ':'Remove pending answer ')+answer} title={document.documentElement.lang==='ru'?'Удалить из списка':'Remove from list'} style={{padding:0,width:26,height:26,minWidth:26,minHeight:26,display:'inline-grid',placeItems:'center'}} onClick={()=>patch({labelPendingAnswers:(b.labelPendingAnswers||[]).filter((_,index)=>index!==i)})}>×</button>
    </span>)}</div>
   </div>
  </aside>}
  </>}
  <RequiredMediaNotice block={block} target="label"/><div className="mb-image-label-toolbar" data-spot={spot||undefined}><button type="button" onClick={openUpload} disabled={busy}>{spot&&<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><rect x="3" y="3" width="18" height="18" rx="3"/><circle cx="9" cy="9" r="2"/><path d="m3 18 5-5 4 4 5-6 4 5"/></svg>}{ui(b.labelImage?'Replace image':'Upload image')}</button>{b.labelImage&&<label style={{display:"inline-flex",alignItems:"center",gap:8}}>{t('imageLabels.width')} <input type="range" min={30} max={100} step={5} value={imageWidth(b)} onChange={e=>patch({labelImageWidth:Number(e.target.value)})} aria-label={t('imageLabels.width')}/><span>{imageWidth(b)}%</span></label>}{!gap&&!spot&&b.labelImage&&<label>{t('imageLabels.zoneShape')} <select aria-label="New zone shape" value={newShape} onChange={e=>setNewShape(e.target.value as 'rectangle'|'oval')}><option value="rectangle">{t('imageLabels.rectangle')}</option><option value="oval">{t('imageLabels.oval')}</option></select></label>}<AuthorHelp text={spot?t('imageLabels.spotHint'):gap?t('imageGap.placeHint'):t('imageLabels.drawHint')}/></div>
  {error&&!uploadOpen&&<p role="alert">{error}</p>}
  {uploadOpen&&<ImageUpload maxFiles={1} busy={busy} error={error} onFiles={files=>void upload(files[0])} onClose={()=>{if(!busy)setUploadOpen(false);}}/>}
  {!b.labelImage?<EmptyImagePicker single onClick={openUpload} disabled={busy}/>:spot?<div className="mb-image-label-stage mb-spot-stage" style={{width:imageWidth(b)+'%',marginInline:'auto'}}>
   <Picture scope={scope} image={b.labelImage}/>
  </div>:<div ref={stage} className={'mb-image-label-stage is-editing'+(gap?' mb-image-gap-stage':'')} onClick={e=>{
    if(!gap||bulkOpen||e.target!==e.currentTarget||!stage.current?.querySelector('img')?.offsetHeight)return;
    const p=point(e);addZone(gapAnchor(p.x,p.y));
   }} style={{width:`${imageWidth(b)}%`,marginInline:"auto"}} tabIndex={0} aria-label="Paste image with Ctrl+V" onPointerDown={begin} onPointerMove={update} onPointerUp={finish} onPointerCancel={()=>{start.current=null;gesture.current=null;latest.current=null;setDraft(null);}}><Picture scope={scope} image={b.labelImage}/>{gap?zones.map((zone,i)=>{
    const z=draft?.id===zone.id?draft:zone;
    return <div key={z.id} className="mb-image-gap-field" data-gap-zone={z.id} style={gapPosition(z)}>
     <span data-gap-move title={t('imageGap.placeHint')}>{i+1}</span>
     <input ref={el=>{if(el&&pendingAnswerFocus.current===z.id){pendingAnswerFocus.current=null;el.focus({preventScroll:true});}}}
      aria-label={t('imageGap.field')+' '+(i+1)} value={z.answer} readOnly={bulkOpen} autoComplete="off"
      onChange={e=>patch({labelZones:zones.map(q=>q.id===z.id?{...q,answer:e.target.value}:q)})}/>
    </div>;
   }):[...zones.filter(z=>!draft?.id||z.id!==draft.id),...(draft?[draft]:[])].map(z=><div key={z.id||'draft'} className="mb-image-label-zone" title={z.id?`${zones.findIndex(q=>q.id===z.id)+1}. ${z.answer}`:undefined} data-gap-zone={z.id||undefined} data-shape={zoneShape(z)} style={{left:z.x+'%',top:z.y+'%',width:z.w+'%',height:z.h+'%',...(z.id?{pointerEvents:'auto' as const,cursor:'move',touchAction:'none'}:{})}}>{z.id?zones.findIndex(q=>q.id===z.id)+1:''}{z.id&&<span data-gap-resize style={{position:'absolute',right:-4,bottom:-4,width:10,height:10,background:'#7953a6',border:'1px solid white',cursor:'nwse-resize',touchAction:'none'}}/>}</div>)}</div>}
  {/* Newest zone first in the editor only; retain source order and original zone numbers. */}
  {!spot&&!bulkOpen&&zones.map((z,i)=><div className="mb-image-label-zone-row" style={gap?{display:"grid",gridTemplateColumns:"24px minmax(0,1fr) auto",alignItems:"center",gap:8}:undefined} key={z.id}><span>{i+1}</span>{!gap&&<select aria-label={'Shape for zone '+(i+1)} value={zoneShape(z)} onChange={e=>patch({labelZones:zones.map(q=>q.id===z.id?{...q,shape:e.target.value as 'rectangle'|'oval'}:q)})}><option value="oval">Oval</option><option value="rectangle">Rectangle</option></select>}{!gap?<ChoiceLabelEditor plainOnly label={'Answer for zone '+(i+1)} value={z.answer} html={formatOf(z,'bank',z.answer)} onChange={(value,html)=>patch({labelZones:zones.map(q=>q.id===z.id?zoneLabel(q,value,html):q)})} plainInput={<input ref={el=>{if(el&&pendingAnswerFocus.current===z.id){pendingAnswerFocus.current=null;el.focus({preventScroll:true});el.scrollIntoView({block:'nearest',inline:'nearest'});}}} aria-label={'Answer for zone '+(i+1)} placeholder={t('imageLabels.correctLabel')} value={z.answer} onChange={e=>patch({labelZones:zones.map(q=>q.id===z.id?zoneLabel(q,e.target.value):q)})}/>}/>:<input style={{width:"100%",minWidth:0}} aria-label={'Answer for zone '+(i+1)} placeholder={t('imageLabels.correctLabel')} value={z.answer} onChange={e=>patch({labelZones:zones.map(q=>q.id===z.id?{...q,answer:e.target.value}:q)})}/>}<button type="button" onClick={()=>patch({labelZones:zones.filter(q=>q.id!==z.id)})}>{t('common.remove')}</button></div>).reverse()}
  {!spot&&!bulkOpen&&b.labelImage&&<button type="button" onClick={()=>addZone(gap?gapAnchor(50,50):{x:35,y:35,w:25,h:20,shape:newShape})}>+ {t('imageLabels.addZone')}</button>}
 </div>;
}
type Mark={x:number;y:number;zone:null};
function SpotPreview({block,scope}:{block:LabelBlock;scope:string}){
 const context=useContext(LiveAnswerContext);
 const readOnly=context?.readOnly||context?.review;
 const submit=useAnswerIntent(block.id);
 const [marks,setMarks]=useLiveAnswer<Record<number,Mark>>(block.id+':placements',{});
 const next=nextSpot(marks);
 function add(e:React.MouseEvent<HTMLDivElement>){
  const image=e.currentTarget.querySelector('img');
  if(readOnly||next===null||!image?.naturalWidth)return;
  const point=spotPoint(image.getBoundingClientRect(),e.clientX,e.clientY);
  if(!point)return;
  const value={...point,zone:null};
  submit({kind:'place',field:'placements',item:String(next),value,exclusive:'zone'},
   ()=>setMarks(old=>({...old,[next]:value})));
 }
 function remove(item:string){
  submit({kind:'remove',field:'placements',item,exclusive:'zone'},()=>setMarks(old=>{
   const copy={...old};delete copy[Number(item)];return copy;
  }));
 }
 return <div className="mb-image-label-preview">
  {!readOnly&&<p className="mb-spot-hint">{next===null?t('imageLabels.full'):t('imageLabels.spotHint')}</p>}
  <div className="mb-image-label-stage mb-spot-stage" style={{width:imageWidth(block)+'%'}} onClick={add}>
   <Picture scope={scope} image={block.labelImage}/>
   {Object.entries(marks).map(([id,pos])=><button type="button" key={id}
    className="mb-image-label-placed mb-spot-mark" disabled={readOnly}
    aria-label={readOnly?String(Number(id)+1):t('imageLabels.removeMark')+' '+(Number(id)+1)}
    style={{left:pos.x+'%',top:pos.y+'%'}}
    onClick={e=>{e.stopPropagation();remove(id);}}>{Number(id)+1}</button>)}
  </div>
 </div>;
}

export function ImageLabelingPreview(props:{block:Block;scope:string;teacherHints?:boolean}){
 return data(props.block).spotDifferences===true?<SpotPreview block={props.block} scope={props.scope}/>:<LabelPreview {...props}/>;
}

function LabelPreview({block,scope,teacherHints=false}:{block:Block;scope:string;teacherHints?:boolean}){
 const submit=useAnswerIntent(block.id);
 const review=useContext(LiveAnswerContext)?.review===true;
 const b=data(block),zones=b.labelZones||[],bank=imageBank(b,false),words=bank.map(entry=>entry.text);
 const seed=useShuffleSeed(block.id);
 const [order]=useState(()=>exerciseShuffle(words.map((_,i)=>i),seed)),[placed,setPlaced]=useLiveAnswer<Record<number,{x:number;y:number;zone:string|null}>>(block.id+':placements',{}),[selected,setSelected]=useLiveAnswer<number|null>(block.id+':selected',null),[checked,setChecked]=useLiveAnswer(block.id+':checked',false),stage=useRef<HTMLDivElement>(null),dragged=useRef<number|null>(null);
 const unitChecked=useCheckedUnit(block.id,'placements',checked);
 const touch=useRef<{index:number;pointer:number;x:number;y:number}|null>(null),skipClick=useRef(false);
 const dragLabel=useRef<HTMLElement|null>(null);
 function clearDragLabel(){dragLabel.current?.remove();dragLabel.current=null;}
 useEffect(()=>()=>{dragLabel.current?.remove();dragLabel.current=null;},[]);
 function makeDragLabel(source:HTMLButtonElement){
  clearDragLabel();
  const el=document.createElement('span'),style=getComputedStyle(source),rect=source.getBoundingClientRect();
  el.className='mb-image-label-drag-preview';el.setAttribute('aria-hidden','true');
  el.textContent=source.textContent||'';
  Object.assign(el.style,{position:'fixed',zIndex:'2147483647',pointerEvents:'none',userSelect:'none',display:'inline-flex',alignItems:'center',justifyContent:'center',boxSizing:'border-box',fontFamily:style.fontFamily,fontSize:style.fontSize,fontWeight:style.fontWeight,lineHeight:style.lineHeight,color:style.color,backgroundColor:style.backgroundColor==='rgba(0, 0, 0, 0)'?(document.documentElement.dataset.theme==='dark'?'#41354e':'#fff'):style.backgroundColor,border:'2px solid #9277b5',borderRadius:style.borderRadius,padding:style.padding,borderWidth:style.borderWidth,boxShadow:'0 4px 12px #0004',whiteSpace:'normal',width:rect.width+'px',height:rect.height+'px',maxWidth:'none'});
  document.body.append(el);dragLabel.current=el;return el;
 }
 function positionDragLabel(el:HTMLElement,x:number,y:number){el.style.left=Math.max(0,Math.min(x-el.offsetWidth/2,window.innerWidth-el.offsetWidth-4))+'px';el.style.top=Math.max(0,Math.min(y-el.offsetHeight/2,window.innerHeight-el.offsetHeight-4))+'px';}
 function touchHandlers(index:number){
  return {
   onPointerDown(e:React.PointerEvent<HTMLButtonElement>){
    if(review||e.pointerType==='mouse'||!e.isPrimary)return;
    skipClick.current=false;
    touch.current={index,pointer:e.pointerId,x:e.clientX,y:e.clientY};
    e.currentTarget.setPointerCapture(e.pointerId);
   },
   onPointerMove(e:React.PointerEvent<HTMLButtonElement>){
    const active=touch.current;
    if(!active||active.pointer!==e.pointerId||Math.hypot(e.clientX-active.x,e.clientY-active.y)<8&&!dragLabel.current)return;
    const label=dragLabel.current||makeDragLabel(e.currentTarget);
    positionDragLabel(label,e.clientX,e.clientY);
   },
   onPointerUp(e:React.PointerEvent<HTMLButtonElement>){
    const active=touch.current;
    if(!active||active.pointer!==e.pointerId)return;
    touch.current=null;clearDragLabel();
    if(Math.hypot(e.clientX-active.x,e.clientY-active.y)<8)return;
    skipClick.current=true;
    const rect=stage.current?.getBoundingClientRect();
    if(rect&&e.clientX>=rect.left&&e.clientX<=rect.right&&e.clientY>=rect.top&&e.clientY<=rect.bottom)place(active.index,e.clientX,e.clientY);
   },
   onPointerCancel(){touch.current=null;clearDragLabel();},
   onLostPointerCapture(){touch.current=null;clearDragLabel();},
  };
 }
 function tap(callback:()=>void){if(skipClick.current){skipClick.current=false;return;}callback();}
 function startDrag(e:React.DragEvent<HTMLButtonElement>,index:number){
  if(review){e.preventDefault();return;}
  dragged.current=index;e.dataTransfer.setData('application/x-image-label-word',String(index));e.dataTransfer.setData('text/plain',words[index]);e.dataTransfer.effectAllowed='move';
  // Native drag image tracks the cursor even outside the image and does not intercept drops.
  const label=makeDragLabel(e.currentTarget);
  positionDragLabel(label,e.clientX,e.clientY);
  e.dataTransfer.setDragImage(label,Math.round(label.offsetWidth/2),Math.round(label.offsetHeight/2));
  requestAnimationFrame(()=>{if(dragLabel.current===label)clearDragLabel();});
 }
 function endDrag(){dragged.current=null;clearDragLabel();}
 function drop(e:React.DragEvent){e.preventDefault();e.stopPropagation();const raw=e.dataTransfer.getData('application/x-image-label-word');const index=raw?Number(raw):dragged.current;endDrag();if(index===null||!Number.isInteger(index)||index<0||index>=words.length)return;place(index,e.clientX,e.clientY);}
 function place(index:number,cx:number,cy:number){const rect=stage.current!.getBoundingClientRect(),x=clamp((cx-rect.left)/rect.width*100),y=clamp((cy-rect.top)/rect.height*100);const zone=zones.find(z=>{if(zoneShape(z)==='rectangle')return x>=z.x&&x<=z.x+z.w&&y>=z.y&&y<=z.y+z.h;const rx=z.w/2,ry=z.h/2;if(!rx||!ry)return false;return ((x-z.x-rx)/rx)**2+((y-z.y-ry)/ry)**2<=1;});const value={x,y,zone:zone?.id||null};submit({kind:'place',field:'placements',item:String(index),value,exclusive:'zone'},()=>setPlaced(old=>{const next={...old};if(zone)for(const k of Object.keys(next))if(next[+k].zone===zone.id)delete next[+k];next[index]=value;return next;}));setChecked(false);setSelected(null);}
 function returnToBank(index:number){submit({kind:'remove',field:'placements',item:String(index),exclusive:'zone'},()=>setPlaced(old=>{const next={...old};delete next[index];return next;}));setChecked(false);setSelected(null);}
 function correct(i:number){const z=zones.find(z=>z.id===placed[i]?.zone);return !!z&&typeof words[i]==='string'&&z.answer.trim().toLocaleLowerCase()===words[i].toLocaleLowerCase();}
 return <div className="mb-image-label-preview"><div ref={stage} className="mb-image-label-stage" style={{width:`${imageWidth(b)}%`,marginInline:"auto"}} onDragOver={e=>{e.preventDefault();e.stopPropagation();e.dataTransfer.dropEffect='move';}} onDrop={drop} onClick={e=>{if(selected!==null)place(selected,e.clientX,e.clientY);}}><Picture scope={scope} image={b.labelImage}/>{teacherHints&&zones.map((z,i)=><div key={z.id} className="mb-image-label-teacher-zone" data-shape={zoneShape(z)} style={{left:z.x+'%',top:z.y+'%',width:z.w+'%',height:z.h+'%'}}><span className="mb-image-label-answer" aria-label={(document.documentElement.lang==='ru'?'Правильный ответ ':'Correct answer ')+(i+1)+': '+z.answer}>{z.answer.trim()?<ChoiceLabelText text={z.answer.trim()} html={formatOf(z,'bank',z.answer.trim())}/>:i+1}</span></div>)}{Object.entries(placed).filter(([key])=>!!words[Number(key)]).map(([key,pos])=><button type="button" key={key} draggable {...touchHandlers(Number(key))} aria-label={'Return '+words[Number(key)]+' to word bank'} title="Click to return to word bank, or drag to another zone" onDragStart={e=>startDrag(e,Number(key))} onDragEnd={endDrag} onClick={e=>{e.stopPropagation();tap(()=>returnToBank(Number(key)));}} className="mb-image-label-placed" data-result={(unitChecked(key)||review)?(correct(Number(key))?'correct':'incorrect'):undefined} style={{left:pos.x+'%',top:pos.y+'%'}}><ChoiceLabelText text={words[Number(key)]} html={bank[Number(key)]?.html}/></button>)}</div>
 <div className="mb-image-label-bank mb-drag-bank">{order.filter(i=>words[i]&&!placed[i]).map(i=><button key={i} type="button" draggable {...touchHandlers(i)} onDragStart={e=>startDrag(e,i)} onDragEnd={endDrag} onClick={()=>tap(()=>setSelected(selected===i?null:i))} aria-pressed={selected===i}><ChoiceLabelText text={words[i]} html={bank[i]?.html}/></button>)}{words.length>0&&!order.some(i=>words[i]&&!placed[i])&&<span className="mb-drag-bank-empty">{t('sentence.allPlaced')}</span>}</div>
 <div className="mb-image-label-actions" style={{display:"flex",alignItems:"center",justifyContent:"space-between",width:"100%",gap:12,marginTop:24}}><button type="button" className="mb-image-label-reset" style={{marginRight:"auto",backgroundColor:"#CDA13E",color:"#1F242D",borderColor:"#CDA13E"}} onClick={()=>{submit({kind:'reset'},()=>setPlaced({}));setChecked(false);setSelected(null);}}>{t('common.reset')}</button><span className="mb-image-label-score" style={{flex:"1 1 auto",textAlign:"center"}} role="status">{(checked||review)?new Set(Object.keys(placed).filter(k=>correct(Number(k))).map(k=>placed[Number(k)].zone)).size+" / "+zones.length+" "+t('exercise.correctCount'):""}</span><button type="button" className="mb-image-label-check" style={{marginLeft:"auto"}} onClick={()=>setChecked(true)}>{t('exercise.check')}</button></div></div>;
}

export function ImageGapPreview({block,scope,teacherHints=false}:{block:Block;scope:string;teacherHints?:boolean}){
 const submit=useAnswerIntent(block.id);
 const b=data(block),zones=b.labelZones||[];
 const [answers,setAnswers]=useLiveAnswer<Record<string,string>>(block.id+':imageGapAnswers',{});
 const [checked,setChecked]=useLiveAnswer(block.id+':imageGapChecked',false);
 const gapChecked=useCheckedUnit(block.id,'imageGapAnswers',checked);
 // Recover previously placed words until a typed answer (including '') replaces them.
 const [placed,setPlaced]=useLiveAnswer<Record<string,number>>(block.id+':imageGapPlaced',{});
 const legacy=b.imageGapMode==='drag'&&Object.keys(placed).length?imageBank(b,true):[];
 const value=(z:LabelZone)=>answers[z.id]??legacy[placed[z.id]]?.text??'';
 const norm=(s:string)=>s.trim().replace(/\s+/g,' ').toLocaleLowerCase();
 const correct=(z:LabelZone)=>!!value(z).trim()&&z.answer.split('|').some(a=>norm(a)===norm(value(z)));
 return <div className="mb-image-label-preview">
  <div className="mb-image-label-stage mb-image-gap-stage" style={{width:imageWidth(b)+'%',marginInline:'auto'}}>
   <Picture scope={scope} image={b.labelImage}/>
   {zones.map((z,i)=><div key={z.id} className="mb-image-gap-field" style={gapPosition(z)}
    data-result={gapChecked(z.id)?correct(z)?'correct':'incorrect':undefined}>
    <input aria-label={t('imageGap.field')+' '+(i+1)} title={teacherHints?(i+1)+'. '+z.answer:undefined}
     value={value(z)} autoComplete="off" spellCheck={false} autoCorrect="off" autoCapitalize="off"
     onChange={e=>{
      const v=e.target.value;
      submit({kind:'set',field:'imageGapAnswers',item:z.id,value:v},()=>setAnswers(old=>({...old,[z.id]:v})),true);
      setChecked(false);
     }}/>
    {teacherHints&&z.answer.trim()&&<span className="mb-image-label-answer" data-side={z.y+z.h/2<50?'below':'above'}
     aria-label={t('exercise.correctAnswer')+' '+(i+1)+': '+z.answer}>{z.answer.split('|')[0].trim()}</span>}
   </div>)}
  </div>
  <div className="mb-image-label-actions">
   <button type="button" className="mb-image-label-reset" onClick={()=>{submit({kind:'reset'},()=>{setAnswers({});if(legacy.length)setPlaced({});});setChecked(false);}}>{t('common.reset')}</button>
   <span className="mb-image-label-score" role="status">{checked?zones.filter(correct).length+' / '+zones.length+' '+t('exercise.correctCount'):''}</span>
   <button type="button" className="mb-image-label-check" onClick={()=>setChecked(true)}>{t('exercise.check')}</button>
  </div>
 </div>;
}
