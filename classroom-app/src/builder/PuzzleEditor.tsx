import {useEffect,useRef,useState} from 'react';
import {t} from '../i18n';
import type {CustomCard,PuzzleSet as Deck} from './wordPuzzle';
import {GameFilters,GameSelect,anyScope,matchesScope,type Scope} from './GameFilters';

type PuzzleSet=Deck & {scope?:Scope};
function matches(set:PuzzleSet,scope:Scope){
 const {age,level}=set.scope??anyScope;
 return matchesScope(scope,age,level==='All'?[]:[level]);
}

const empty:CustomCard={rebus:true,left:'',right:'',word:'',mask:'',image:''};
const letters=(text:string)=>text.replace(/[^a-z]/gi,'').toLowerCase();
function fresh():PuzzleSet{return {id:crypto.randomUUID(),name:'',cards:[]};}

// Encode a single bounded raster clue, without metadata, for the existing Live payload.
async function thumbnail(file:File){
 if(!/^image\/(png|jpeg|webp)$/.test(file.type))throw Error();
 const bitmap=await createImageBitmap(file);
 try{
  const canvas=document.createElement('canvas'),ctx=canvas.getContext('2d')!;
  for(const size of [360,256,180,120]){
   const scale=Math.min(1,size/Math.max(bitmap.width,bitmap.height));
   canvas.width=Math.max(1,Math.round(bitmap.width*scale));
   canvas.height=Math.max(1,Math.round(bitmap.height*scale));
   ctx.drawImage(bitmap,0,0,canvas.width,canvas.height);
   const image=canvas.toDataURL('image/webp',.8);
   if(image.length<=40000)return image;
  }
  throw Error();
 }finally{bitmap.close();}
}

export function PuzzleEditor({active,onPlay}:{active?:PuzzleSet;onPlay:(set?:PuzzleSet,index?:number)=>void}){
 const owner=(window as Window & {currentUser?:{id:string}}).currentUser?.id;
 const key='profiprofit:word-puzzles:'+owner;
 const [sets,setSets]=useState<PuzzleSet[]>(()=>{
  try{return owner?JSON.parse(localStorage.getItem(key)||'[]'):[];}catch{return [];}
 });
 const [deck,setDeck]=useState(()=>sets.find(s=>s.id===active?.id)??sets[0]??fresh());
 const [scope,setScope]=useState(anyScope);
 const visible=sets.filter(s=>matches(s,scope));
 function filter(next:Scope){
  if(!matches(deck,next)){
   if(dirty&&!confirm(t('puzzle.discard')))return;
   edit(sets.find(s=>matches(s,next))??fresh());
  }
  setScope(next);
 }
 const [index,setIndex]=useState(0);
 const [card,setCard]=useState(deck.cards[0]??empty);
 const [error,setError]=useState(''),[busy,setBusy]=useState(false);
 const drag=useRef<{start:number;mask:string;hide:boolean}|null>(null);
 const sequence=useRef(0);
 const {word,mask,image,rebus,left,right}=card;
 const valid=!!deck.name.trim()&&!!image&&!!word&&mask.includes('_')&&(!rebus||!!(left||right));
 const dirty=card!==(deck.cards[index]??empty)||deck.name!==(sets.find(s=>s.id===deck.id)?.name??'');
 function edit(set:PuzzleSet,i=0){
  sequence.current++;setBusy(false);setError('');setDeck(set);setIndex(i);setCard(set.cards[i]??empty);
 }
 function navigate(set:PuzzleSet,i=0){
  if(!dirty||confirm(t('puzzle.discard')))edit(set,i);
 }
 function persist(next:PuzzleSet[]){
  try{
   if(!owner)throw Error();
   localStorage.setItem(key,JSON.stringify(next));setSets(next);return true;
  }catch{setError(t('puzzle.storage'));return false;}
 }
 function save(){
  if(!valid||busy)return;
  const cards=deck.cards.slice();cards[index]=card;
  const saved={...deck,scope:deck.scope??scope,name:deck.name.trim(),cards};
  if(persist([...sets.filter(s=>s.id!==deck.id),saved]))edit(saved,index);
 }
 function remove(){
  if(!confirm(t('puzzle.remove')))return;
  const cards=deck.cards.filter((_,i)=>i!==index);
  const remaining=sets.filter(s=>s.id!==deck.id);
  const next={...deck,cards};
  if(persist(cards.length?[...remaining,next]:remaining))edit(cards.length?next:remaining.find(s=>matches(s,scope))??fresh());
 }
 async function load(file:File){
  const token=++sequence.current;
  setBusy(true);setError('');
  try{
   const image=await thumbnail(file);
   if(token===sequence.current)setCard(c=>({...c,image}));
  }catch{if(token===sequence.current)setError(t('puzzle.imageError'));}
  finally{if(token===sequence.current)setBusy(false);}
 }
 useEffect(()=>{
  function paste(e:ClipboardEvent){
   const file=e.clipboardData?.files[0];
   if(file?.type.startsWith('image/')){e.preventDefault();void load(file);}
  }
  const stop=()=>{drag.current=null;};
  document.addEventListener('paste',paste);
  window.addEventListener('pointerup',stop);window.addEventListener('pointercancel',stop);
  return ()=>{document.removeEventListener('paste',paste);window.removeEventListener('pointerup',stop);window.removeEventListener('pointercancel',stop);};
 },[]);
 function mark(end:number){
  const range=drag.current;
  if(!range)return;
  const mask=Array.from(word,(ch,i)=>i<Math.min(range.start,end)||i>Math.max(range.start,end)?range.mask[i]:range.hide?'_':ch).join('');
  setCard(c=>({...c,mask}));
 }
 function start(i:number){drag.current={start:i,mask,hide:mask[i]!=='_'};mark(i);}
 function change(key:'word'|'left'|'right'|'mode',value:string){
  const next=key==='mode'?{...card,rebus:value==='rebus'}:{...card,[key]:letters(value)};
  const {word,left,right}=next;
  next.mask=next.rebus&&word.startsWith(left)&&word.endsWith(right)&&word.length>left.length+right.length?
   left+'_'.repeat(word.length-left.length-right.length)+right:key==='word'||key==='mode'?word:mask;
  setCard(next);
 }
 return <div className="wp-editor mb-filler-config">
  <GameFilters scope={scope} onChange={filter}>
   <GameSelect label={t('puzzle.sets')} value={deck.id}
    items={visible.concat(visible.some(s=>s.id===deck.id)?[]:[deck]).map(s=>[s.id,s.cards.length?s.name+' ('+s.cards.length+')':t('puzzle.newSet')])}
    onChange={id=>navigate(visible.find(s=>s.id===id)!)}/>
  </GameFilters>
  <div className="wp-line">
   <button type="button" onClick={()=>navigate(fresh())}>+ {t('puzzle.newSet')}</button>
   <button type="button" onClick={()=>{if(!dirty||confirm(t('puzzle.discard')))onPlay();}}>{t('puzzle.builtIn')}</button>
  </div>
  <small>{t('puzzle.local')}</small>
  <label>{t('puzzle.name')}<input maxLength={60} value={deck.name} onChange={e=>setDeck({...deck,name:e.target.value})}/></label>
  <div className="wp-line">
   {deck.cards.map((c,i)=><button type="button" key={i} aria-pressed={i===index} onClick={()=>navigate(deck,i)}>{i+1}. {c.word}</button>)}
   <button type="button" disabled={index===deck.cards.length} onClick={()=>navigate(deck,deck.cards.length)}>+ {t('puzzle.add')}</button>
  </div>
  <div className="wp-line">
   <select aria-label={t('puzzle.mode')} value={rebus?'rebus':'missing'} onChange={e=>change('mode',e.target.value)}>
    <option value="rebus">Rebus</option><option value="missing">Missing letters</option>
   </select>
   <label>{t('puzzle.answer')}<input value={word} placeholder={rebus?'scarf':'butterfly'} maxLength={14} onChange={e=>change('word',e.target.value)}/></label>
  </div>
  <div className="wp-picture">
   {rebus&&<><input aria-label={t('puzzle.before')} maxLength={5} value={left} placeholder="S" onChange={e=>change('left',e.target.value)}/> + </>}
   <label>{image&&<img src={image} alt=""/>}{t('puzzle.upload')}
    <input type="file" accept="image/png,image/jpeg,image/webp" onChange={e=>{const file=e.target.files?.[0];if(file)void load(file);e.target.value='';}}/>
   </label>
   {rebus&&<> + <input aria-label={t('puzzle.after')} maxLength={5} value={right} placeholder="F" onChange={e=>change('right',e.target.value)}/></>}
  </div>
  {word&&<>
   <small>{t('puzzle.hide')}</small>
   <div className="wp-mask">{Array.from(word,(ch,i)=><button type="button" className="wp-letter" key={i} aria-pressed={mask[i]==='_'}
    onPointerDown={e=>{if(e.button===0)start(i);}} onPointerEnter={e=>{if(e.buttons===1)mark(i);}}
    onClick={e=>{if(e.detail===0){start(i);drag.current=null;}}}>{ch}</button>)}</div>
   <strong className="wp-sample">{rebus?'Hint':t('puzzle.preview')} · {mask}</strong>
  </>}
  {error&&<span role="alert">{error}</span>}
  <div className="wp-line">
   <button type="button" disabled={!valid||busy||!dirty} onClick={save}>{t('puzzle.save')}</button>
   <button type="button" className="mb-filler-primary" disabled={dirty||busy||!deck.cards[index]} onClick={()=>onPlay({id:deck.id,name:deck.name,cards:deck.cards},index)}>{t('puzzle.play')}</button>
   {deck.cards[index]&&<button type="button" onClick={remove}>{t('common.delete')}</button>}
  </div>
 </div>;
}
