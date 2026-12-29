import {useContext,useEffect,useRef,useState} from 'react';
import {t} from '../i18n';
import type {Block} from '../planning/model';
import {classroomImageUrl,type GalleryImage} from './galleryStorage';
import {LiveAnswerContext,useAnswerIntent,useLiveAnswer,seededShuffle} from './liveAnswers';
import {FormattedText,formatOf} from './textFormatting';
import {boardOrder} from './boardOrder';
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
 const panel=useRef<HTMLDivElement>(null);
 const [full,setFull]=useState(false),[adding,setAdding]=useState(false);
 const [checked,setChecked]=useState('');
 useEffect(()=>{
  const sync=()=>setFull(document.fullscreenElement===panel.current);
  document.addEventListener('fullscreenchange',sync);
  return ()=>document.removeEventListener('fullscreenchange',sync);
 },[]);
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
 const columns=Math.min(3,Math.max(1,order.length));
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
 const placed=order.map(({id,text,image},i)=>{
  const move=state[id],active=floating?.id===id;
  const row=Math.floor(i/columns),count=Math.min(columns,cards.length-row*columns);
  const pos=active?floating:move?.round===round?move:id.startsWith('a')?{
   x:((i*37)%97)/97,y:((i*53+23)%97)/97
  }:{
   x:columns===1?.5:.045+.91*(i%columns+(columns-count)/2)/(columns-1),
   y:rows<2?.5:.035+.93*row/(rows-1)};
  return {id,text,image,move,active,pos};
 });
 const sequence=boardOrder(placed.filter(c=>!c.id.startsWith('a')).map(c=>({id:c.id,x:c.pos.x,y:c.pos.y})),rows);
 const signature=JSON.stringify([round,sequence,placed.map(c=>c.move?.z)]);
 const show=block.boardCheck&&checked===signature&&!floating;
 const score=sequence.filter((id,i)=>cards[i].id===id).length;
 function point(e:React.PointerEvent<HTMLButtonElement>){
  const area=e.currentTarget.parentElement!.getBoundingClientRect(),d=drag.current!;
  return {x:clamp((e.clientX-area.left-d.dx)/Math.max(1,area.width)),
          y:clamp((e.clientY-area.top-d.dy)/Math.max(1,area.height))};
 }
 const expand=full?t('board.collapse'):t('board.expand');
 return <div ref={panel} className="pp-board-panel">
 <div className="pp-board-tools mb-gallery-toolbar">
 <svg className="pp-board-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 4h9q2 0 2 2v6q0 2-2 2H9l-4 3v-3q-2 0-2-2V6q0-2 2-2ZM16 9h3q2 0 2 2v6q0 2-2 2v2l-4-3h-4q-2 0-2-2v-2"/></svg>
 <div className="pp-board-heading"><h2>{block.title||t('board.title')}</h2>
 {block.instructions&&block.instructions!==block.content&&<FormattedText text={block.instructions} html={formatOf(block,'instructions',block.instructions)}/>}
 {block.content&&<FormattedText text={block.content} html={formatOf(block,'content',block.content)}/>}</div>
 {!locked&&<>
 <button type="button" aria-label={t('board.shuffle')} title={t('board.shuffle')} onClick={()=>save('shuffle',{x:0,y:0},undefined,crypto.randomUUID())}>↻</button>
 <button type="button" title={t('board.new')} aria-label={t('board.new')} aria-expanded={adding} onClick={()=>setAdding(!adding)}>+</button>
 </>}
 {document.fullscreenEnabled&&<button type="button" title={expand} aria-label={expand} onClick={()=>full?document.exitFullscreen():panel.current?.requestFullscreen()}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 10V4h6m4 0h6v6m0 4v6h-6m-4 0H4v-6"/></svg></button>}
 </div>
 {!locked&&adding&&<div className="mb-gallery-toolbar pp-board-add">
 <input autoFocus aria-label={t('board.new')} placeholder={t('board.new')} maxLength={300} value={draft} onChange={e=>setDraft(e.target.value)}
 onKeyDown={e=>{if(e.key==='Enter'&&!e.nativeEvent.isComposing){e.preventDefault();addCard();}}}/>
 <button type="button" disabled={!draft.trim()||!newSlot} onClick={addCard}>+ {t('board.add')}</button>
 </div>}
 <div className="pp-board-scroll">
 <div className="pp-board" role="group" aria-label={t('board.title')} style={{minHeight:Math.max(400,rows*138),minWidth:columns*205}}>
 {block.boardBackground&&images[0]&&<Picture image={images[0]} scope={scope}/>}
 <div className="pp-board-anchors">
 {placed.map(({id,text,image,move,active,pos})=>{
  const rank=sequence.indexOf(id);
  const speaker=/^([AB]):\s+/i.exec(text);
  const gold=speaker?speaker[1].toUpperCase()==='B':Number(id.slice(1))%2===1;
  return <button key={id} type="button" disabled={locked} title={t('board.hint')}
   data-tone={gold?'gold':'purple'} data-result={show&&rank>=0?(cards[rank].id===id?'yes':'no'):undefined}
   style={{left:clamp(pos.x)*100+'%',top:clamp(pos.y)*100+'%',zIndex:active?top:move?.z||0}}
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
   {rank>=0&&<span className="pp-board-number">{rank+1}{show&&(cards[rank].id===id?' ✓':' ×')}</span>}
   <span className="pp-board-copy">{image&&<Picture image={image} scope={scope}/>}{speaker?text.slice(speaker[0].length):text}</span>
  </button>;
 })}
 </div></div></div>
 {block.boardCheck&&!locked&&cards.length>1&&<div className="mb-gallery-toolbar pp-board-check">
 <span role="status">{show&&score+' / '+cards.length}</span>
 <button type="button" onClick={()=>setChecked(signature)}>{t('exercise.check')}</button>
 </div>}
 </div>;
}
