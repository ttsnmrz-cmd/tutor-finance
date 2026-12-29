import {useContext,useEffect,useRef,useState} from 'react';
import {t} from '../i18n';
import type {Block} from '../planning/model';
import {classroomImageUrl,type GalleryImage} from './galleryStorage';
import {LiveAnswerContext,useAnswerIntent,useLiveAnswer,seededShuffle} from './liveAnswers';
import {FormattedText,formatOf} from './textFormatting';
import {cardTone} from './boardStyle';
import {boardOrder} from './boardOrder';
import {useBoardLayout} from './boardLayout';
import {ToolIcon} from '../materials/LibraryTools';
import './free-board.css';

type Position={x:number;y:number};
type Move=Position & {round:string;z:number;text?:string};
type BoardState=Record<string,Move>;
type Card={id:string;text:string;image?:GalleryImage};
const clamp=(v:number)=>Math.max(0,Math.min(1,v));
function Picture({image,scope,onRatio}:{image:GalleryImage;scope:string;onRatio?:(ratio:number)=>void}){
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
 return src?<img draggable={false} onLoad={event=>{
  const {naturalWidth:w,naturalHeight:h}=event.currentTarget;
  if(w&&h)onRatio?.(w/h);
 }} src={src} alt={image.caption||image.name}/>:<span>{image.caption||image.name}</span>;
}

export function FreeBoard({block,scope}:{block:Block&{galleryImages?:GalleryImage[]};scope:string}){
 const [state,setState]=useLiveAnswer<BoardState>(block.id+':answers',{});
 const submit=useAnswerIntent(block.id);
 const live=useContext(LiveAnswerContext);
 const locked=!!live?.readOnly,canAdd=!!live?.liveLesson&&!locked;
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
 const background=block.boardBackground?images[0]:undefined;
 const [loaded,setLoaded]=useState<{id:string;ratio:number}>();
 const ratio=background&&loaded?.id===background.id?loaded.ratio:undefined;
 const cards:Card[]=[];
 block.items.forEach(({prompt},i)=>{if(prompt.trim())cards.push({id:'t'+i,text:prompt});});
 images.forEach((image,i)=>{if(i||!block.boardBackground)cards.push({id:'i'+i,text:image.caption,image});});
 const extras=Object.keys(state).filter(k=>/^a[0-9]{1,2}$/.test(k)&&typeof state[k]?.text==='string').sort();
 const firstSlot=live?.student?20:0;
 const newSlot=Array.from({length:20},(_,i)=>'a'+(firstSlot+i)).find(id=>!state[id]);
 const order=seededShuffle(cards,round,true);
 const columns=Math.min(3,Math.max(1,order.length));
 const rows=Math.ceil(order.length/columns);

 seededShuffle(extras,round,true).forEach(id=>order.push({id,text:state[id].text!}));
 const {board,layout}=useBoardLayout(columns,JSON.stringify(order.map(c=>c.id)));
 const top=Math.max(0,...Object.values(state).map(m=>Number(m?.z)||0))+1;
 function save(id:string,pos:Position,text?:string,nextRound=round){
  if(locked)return;
  const value={...pos,round:nextRound,z:top,...(id.startsWith('a')?{text}: {})};
  submit({kind:'set',field:'answers',item:id,value},()=>setState(old=>({...old,[id]:value})));
 }
 function addCard(){
  if(!draft.trim()||!newSlot||!canAdd)return;
  const offset=(extras.length%6)*.05;
  save(newSlot,{x:.35+offset,y:.35+offset},draft.trim());setDraft('');
 }
 const placed=order.map(({id,text,image},i)=>{
  const move=state[id],active=floating?.id===id;
  const pos=active?floating:move?.round===round?move:layout.positions[i]??{x:0,y:0};
  const bounds=layout.positions[i];
  return {id,text,image,move,active,pos,ax:pos.x*(bounds?.dx??1),ay:pos.y*(bounds?.dy??1)};

 });
 // Reading order compares actual top-left corners even when widths differ.
 const spanY=Math.max(1,...layout.positions.map(p=>p.dy));
 const sequence=boardOrder(placed.filter(c=>!c.id.startsWith('a')).map(c=>({id:c.id,x:c.ax,y:c.ay/spanY})),rows);
 const signature=JSON.stringify([round,sequence,placed.map(c=>c.move?.z)]);
 const show=block.boardCheck&&checked===signature&&!floating;
 const score=sequence.filter((id,i)=>cards[i].id===id).length;
 function point(e:React.PointerEvent<HTMLButtonElement>){
  const area=e.currentTarget.parentElement!.getBoundingClientRect(),d=drag.current!;
  const rect=e.currentTarget.getBoundingClientRect();
  return {x:clamp((e.clientX-area.left-d.dx)/Math.max(1,area.width-rect.width)),
          y:clamp((e.clientY-area.top-d.dy)/Math.max(1,area.height-rect.height))};
 }
 const expand=full?t('board.collapse'):t('board.expand');
 return <div ref={panel} className="pp-board-panel">
 <div className="pp-board-tools">
 <svg className="pp-board-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 4h9q2 0 2 2v6q0 2-2 2H9l-4 3v-3q-2 0-2-2V6q0-2 2-2ZM16 9h3q2 0 2 2v6q0 2-2 2v2l-4-3h-4q-2 0-2-2v-2"/></svg>
 <div className="pp-board-heading"><h2>{block.title||t('board.title')}</h2>
 {block.instructions&&block.instructions!==block.content&&<FormattedText text={block.instructions} html={formatOf(block,'instructions',block.instructions)}/>}
 {block.content&&<FormattedText text={block.content} html={formatOf(block,'content',block.content)}/>}</div>
 <div className="ul-tools"><div className="ul-actions">
 {!locked&&<>
 <button type="button" aria-label={t('common.reset')} title={t('common.reset')} onClick={()=>save('shuffle',{x:0,y:0},undefined,crypto.randomUUID())}><svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><path d="M3 12a9 9 0 1 1 3 6.7M3 12V5m0 7h7"/></svg></button>
 {canAdd&&<button type="button" title={t('board.new')} aria-label={t('board.new')} aria-expanded={adding} onClick={()=>setAdding(!adding)}><ToolIcon kind="material"/></button>}
 </>}
 {document.fullscreenEnabled&&<button type="button" title={expand} aria-label={expand} onClick={()=>full?document.exitFullscreen():panel.current?.requestFullscreen()}><svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><path d="M4 10V4h6m4 0h6v6m0 4v6h-6m-4 0H4v-6"/></svg></button>}
 </div></div></div>
 {canAdd&&adding&&<div className="mb-gallery-toolbar pp-board-add">
 <input autoFocus aria-label={t('board.new')} placeholder={t('board.new')} maxLength={300} value={draft} onChange={e=>setDraft(e.target.value)}
 onKeyDown={e=>{if(e.key==='Enter'&&!e.nativeEvent.isComposing){e.preventDefault();addCard();}}}/>
 <button type="button" disabled={!draft.trim()||!newSlot} onClick={addCard}>+ {t('board.add')}</button>
 </div>}
 <div className="pp-board-scroll" data-photo={ratio?true:undefined}>
 <div ref={board} className="pp-board" data-pattern={block.boardBackground&&images.length?'plain':block.boardPattern||'dots'} role="group" aria-label={t('board.title')} style={{minHeight:layout.height,minWidth:columns*166,...(ratio?{aspectRatio:String(ratio),width:`min(100%, ${ratio*(full?91:76)}dvh)`,height:'auto',flex:'none',marginInline:'auto'}:{})}}>
 {background&&<Picture key={background.id} image={background} scope={scope} onRatio={ratio=>setLoaded({id:background.id,ratio})}/>}
 <div className="pp-board-anchors">
 {placed.map(({id,text,image,move,active,pos,ax,ay})=>{
  const rank=sequence.indexOf(id);
  const speaker=/^([AB]):\s+/i.exec(text);
  const index=Number(id.slice(1));
  const tone=cardTone(text,index,image?.boardTone??(id.startsWith('t')?block.items[index]?.boardTone:undefined));
  return <button key={id} type="button" disabled={locked} title={t('board.hint')}
   data-tone={tone} data-result={show&&rank>=0?(cards[rank].id===id?'yes':'no'):undefined}
   style={{left:ax,top:ay,zIndex:active?top:move?.z||0}}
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
