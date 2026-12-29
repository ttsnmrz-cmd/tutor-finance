import {useContext,useEffect,useRef,useState} from 'react';
import {t} from '../i18n';
import type {Block} from '../planning/model';
import {classroomImageUrl,type GalleryImage} from './galleryStorage';
import {LiveAnswerContext,useAnswerIntent,useLiveAnswer,seededShuffle} from './liveAnswers';
import {FormattedText,formatOf} from './textFormatting';
import './free-board.css';

type Position={x:number;y:number};
type Move=Position & {round:string;z:number;text?:string};
type BoardState=Record<string,Move>;
type Card={id:string;text:string;image?:GalleryImage};
const clamp=(v:number)=>Math.max(0,Math.min(1,v));
function Picture({image,scope}:{image:GalleryImage;scope:string}){
 const [src,setSrc]=useState('');
 useEffect(()=>{
  let active=true,release:(()=>void)|undefined;
  setSrc('');
  classroomImageUrl(image,scope).then(result=>{
   if(!active)return result.revoke?.();
   release=result.revoke;setSrc(result.src);
  }).catch(()=>{if(active)setSrc('');});
  return ()=>{active=false;release?.();};
 },[image.id,image.storagePath,scope]);
 return src?<img draggable={false} src={src} alt={image.caption||image.name}/>:<span>{image.caption||image.name}</span>;
}

export function FreeBoard({block,scope}:{block:Block&{galleryImages?:GalleryImage[]};scope:string}){
 const [state,setState]=useLiveAnswer<BoardState>(block.id+':answers',{});
 const submit=useAnswerIntent(block.id);
 const live=useContext(LiveAnswerContext);
 const locked=!!live?.readOnly;
 const [draft,setDraft]=useState('');
 const [floating,float]=useState<(Position&{id:string})|null>(null);
 const drag=useRef<{pointer:number;dx:number;dy:number;round:string}|null>(null);
 const round=state.shuffle?.round||block.id;
 const images=block.galleryImages||[];
 const cards:Card[]=[];
 block.items.forEach(({prompt},i)=>{if(prompt.trim())cards.push({id:'t'+i,text:prompt});});
 images.forEach((image,i)=>{if(i||!block.boardBackground)cards.push({id:'i'+i,text:image.caption,image});});
 const extras=Object.keys(state).filter(k=>/^a[0-9]{1,2}$/.test(k)&&typeof state[k]?.text==='string').sort();
 const firstSlot=live?.student?20:0;
 const newSlot=Array.from({length:20},(_,i)=>'a'+(firstSlot+i)).find(id=>!state[id]);
 const order=seededShuffle(cards,round,true);
 const columns=Math.max(2,Math.ceil(Math.sqrt(order.length*1.35)));
 const rows=Math.ceil(order.length/columns);
 // New cards must not reflow the existing layout.
 seededShuffle(extras,round,true).forEach(id=>order.push({id,text:state[id].text!}));
 const top=Math.max(0,...Object.values(state).map(m=>Number(m?.z)||0))+1;
 function save(id:string,pos:Position,text?:string,nextRound=round){
  if(locked)return;
  const value={...pos,round:nextRound,z:top,...(id.startsWith('a')?{text}: {})};
  submit({kind:'set',field:'answers',item:id,value},()=>setState(old=>({...old,[id]:value})));
 }
 function addCard(){
  if(!draft.trim()||!newSlot||locked)return;
  const offset=(extras.length%6)*.05;
  save(newSlot,{x:.35+offset,y:.35+offset},draft.trim());setDraft('');
 }
 function point(e:React.PointerEvent<HTMLButtonElement>){
  const el=e.currentTarget,area=el.parentElement!.getBoundingClientRect(),d=drag.current!;
  return {x:clamp((e.clientX-area.left-d.dx)/Math.max(1,area.width-el.offsetWidth)),
          y:clamp((e.clientY-area.top-d.dy)/Math.max(1,area.height-el.offsetHeight))};
 }
 return <>
 {block.content&&<FormattedText text={block.content} html={formatOf(block,'content',block.content)}/>}
 {!locked&&<div className="mb-gallery-toolbar pp-board-tools">
 <button type="button" onClick={()=>save('shuffle',{x:0,y:0},undefined,crypto.randomUUID())}>{t('board.shuffle')}</button>
 <input aria-label={t('board.new')} placeholder={t('board.new')} maxLength={300} value={draft} onChange={e=>setDraft(e.target.value)}
 onKeyDown={e=>{if(e.key==='Enter'&&!e.nativeEvent.isComposing){e.preventDefault();addCard();}}}/>
 <button type="button" disabled={!draft.trim()||!newSlot} onClick={addCard}>+ {t('board.add')}</button>
 </div>}
 <div className="pp-board" role="group" aria-label={t('board.title')} style={{minHeight:Math.max(420,rows*125)}}>
 {block.boardBackground&&images[0]&&<Picture image={images[0]} scope={scope}/>}
 {order.map(({id,text,image},i)=>{
  const move=state[id],active=floating?.id===id;
  const pos=active?floating:move?.round===round?move:id.startsWith('a')?{
   x:((i*37)%97)/97,y:((i*53+23)%97)/97
  }:{
   x:(i%columns+.15*Math.sin(i+1)+.16)/(columns-.68),
   y:rows<2?.5:(Math.floor(i/columns)+.12*Math.cos(i)+.13)/(rows-.74)};
  const x=clamp(pos.x)*100+'%',y=clamp(pos.y)*100+'%';
  return <button key={id} type="button" disabled={locked} title={t('board.hint')}
   style={{left:x,top:y,transform:'translate(-'+x+',-'+y+')',zIndex:active?top:move?.z||0}}
   onPointerDown={e=>{
    if(locked||drag.current||e.button!==0)return;
    const rect=e.currentTarget.getBoundingClientRect();
    drag.current={pointer:e.pointerId,dx:e.clientX-rect.left,dy:e.clientY-rect.top,round};
    e.currentTarget.setPointerCapture(e.pointerId);float({...pos,id});
   }}
   onPointerMove={e=>{if(drag.current?.pointer===e.pointerId)float({...point(e),id});}}
   onPointerUp={e=>{
    if(drag.current?.pointer!==e.pointerId)return;
    if(drag.current.round===round)save(id,point(e),text);
    drag.current=null;float(null);
   }}
   onLostPointerCapture={e=>{if(drag.current?.pointer===e.pointerId){drag.current=null;float(null);}}}
   onKeyDown={e=>{
    const d:Record<string,number[]>={ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,-1],ArrowDown:[0,1]};
    if(!Object.hasOwn(d,e.key))return;
    e.preventDefault();e.stopPropagation();
    const [dx,dy]=d[e.key];save(id,{x:clamp(pos.x+.04*dx),y:clamp(pos.y+.04*dy)},text);
   }}>
   {image&&<Picture image={image} scope={scope}/>}{text}
  </button>;
 })}
 </div></>;
}
