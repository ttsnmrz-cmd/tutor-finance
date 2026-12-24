import {useEffect,useRef,useState} from 'react';
import {t} from '../i18n';
import {validPuzzleCard,MAX_PUZZLE_CARDS} from './lessonPuzzle';
import {gameClipboardFile,gameThumbnail,gameImageTypes} from './gamePicture';
import {EmojiPicker} from './EmojiPicker';
import {maskFor,puzzles,type CustomCard,type PuzzleSet as Deck} from './wordPuzzle';
import {GameFilters,GameSelect,anyScope,matchesScope,type Scope} from './GameFilters';

type PuzzleSet=Deck & {scope?:Scope};
function matches(set:PuzzleSet,scope:Scope){
 const {age,level}=set.scope??anyScope;
 return matchesScope(scope,age,level==='All'?[]:[level]);
}

const empty:CustomCard={rebus:true,left:'',right:'',word:'',mask:'',image:''};
const letters=(text:string)=>text.replace(/[^a-z]/gi,'').toLowerCase();
function fresh():PuzzleSet{return {id:crypto.randomUUID(),name:'',cards:[]};}

const missing:CustomCard={...empty,rebus:false};
const builtIn:CustomCard[]=puzzles.map(({word,mask,picture},i)=>({
 word,mask:i===0?'s___f':mask,image:{car:'🚗',bird:'🐦',butterfly:'🦋'}[picture],
 rebus:i===0,left:i===0?'s':'',right:i===0?'f':''
}));
type EditorProps=
 |{lesson:{cards:CustomCard[];onChange:(cards:CustomCard[])=>void};active?:never;onPlay?:never}
 |{lesson?:never;active?:PuzzleSet;onPlay:(set?:PuzzleSet,index?:number)=>void};

export function PuzzleEditor({active,onPlay,lesson}:EditorProps){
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
 const [selected,setIndex]=useState(0);
 const [draft,setDraft]=useState(deck.cards[0]??empty);
 const cards=lesson?.cards??deck.cards;
 const index=Math.min(selected,cards.length);
 const card=lesson?cards[index]??missing:draft;
 // A lesson owns its edits immediately, including incomplete cards. Fillers
 // still edits a separate draft and persists it only with Save card.
 function setCard(next:CustomCard){
  if(!lesson){setDraft(next);return;}
  const updated=cards.slice();updated[index]=next;
  lesson.onChange(updated);
 }
 const onImage=useRef((image:string)=>{});
 onImage.current=image=>setCard({...card,image});
 const [error,setError]=useState(''),[busy,setBusy]=useState(false);
 const drag=useRef<{start:number;mask:string;hide:boolean}|null>(null);
 const sequence=useRef(0);
 const {word,mask,image,rebus,left,right}=card;
 const valid=!!deck.name.trim()&&!!image&&!!word&&mask.includes('_')&&(!rebus||!!(left||right));
 const dirty=card!==(deck.cards[index]??empty)||deck.name!==(sets.find(s=>s.id===deck.id)?.name??'');
 function edit(set:PuzzleSet,i=0){
  sequence.current++;setBusy(false);setError('');setDeck(set);setIndex(i);setCard(set.cards[i]??empty);
 }
 function selectCard(i:number){
  sequence.current++;setBusy(false);setError('');setIndex(i);
 }
 function copySet(id:string){
  const source=id==='builtin'?builtIn:visible.find(set=>set.id===id)?.cards;
  if(!lesson||!source?.length)return;
  if(source.length+cards.length>MAX_PUZZLE_CARDS||!source.every(validPuzzleCard)){setError(t('puzzle.invalid'));return;}
  selectCard(cards.length);
  lesson.onChange([...cards,...structuredClone(source)]);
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
  if(lesson){
   if(!confirm(t('puzzle.removeCard')))return;
   const next=lesson.cards.filter((_,i)=>i!==index);
   selectCard(Math.max(0,Math.min(index,next.length-1)));
   lesson.onChange(next);
   return;
  }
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
   const image=await gameThumbnail(file);
   if(token===sequence.current)onImage.current(image);
  }catch{if(token===sequence.current)setError(t('puzzle.imageError'));}
  finally{if(token===sequence.current)setBusy(false);}
 }
 useEffect(()=>{
  function paste(e:ClipboardEvent){
   const file=gameClipboardFile(e.clipboardData);
   if(file){e.preventDefault();void load(file);}
  }
  const stop=()=>{drag.current=null;};
  document.addEventListener('paste',paste);
  window.addEventListener('pointerup',stop);window.addEventListener('pointercancel',stop);
  return ()=>{sequence.current++;document.removeEventListener('paste',paste);window.removeEventListener('pointerup',stop);window.removeEventListener('pointercancel',stop);};
 },[]);
 function mark(end:number){
  const range=drag.current;
  if(!range)return;
  const mask=Array.from(word,(ch,i)=>i<Math.min(range.start,end)||i>Math.max(range.start,end)?range.mask[i]:range.hide?'_':ch).join('');
  setCard({...card,mask});
 }
 function start(i:number){drag.current={start:i,mask,hide:mask[i]!=='_'};mark(i);}
 function change(key:'word'|'left'|'right'|'mode',value:string){
  const next=key==='mode'?{...card,rebus:value==='rebus'}:{...card,[key]:letters(value)};
  if(lesson&&!next.rebus){next.left='';next.right='';}
  const {word,left,right}=next;
  next.mask=next.rebus&&word.startsWith(left)&&word.endsWith(right)&&word.length>left.length+right.length?
   left+'_'.repeat(word.length-left.length-right.length)+right:lesson&&next.rebus?'_'.repeat(word.length):key==='word'||key==='mode'?word:mask;
  setCard(next);
 }
 return <div className="wp-editor mb-filler-config">
  {lesson?<GameFilters scope={scope} onChange={setScope}>
   <GameSelect label={t('puzzle.sets')} value="" onChange={copySet}
    items={[['',t('puzzle.import')],['builtin',t('puzzle.builtIn')],...visible.map((s):[string,string]=>[s.id,s.name+' ('+s.cards.length+')'])]}/>
  </GameFilters>:<>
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
  </>}
  <div className="wp-line">
   {cards.map((c,i)=><button type="button" key={i} aria-pressed={i===index} onClick={()=>lesson?selectCard(i):navigate(deck,i)}>{i+1}. {c.word}{lesson&&!validPuzzleCard(c)?' !':''}</button>)}
   <button type="button" disabled={index===cards.length||!!lesson&&cards.length>=MAX_PUZZLE_CARDS} onClick={()=>lesson?selectCard(cards.length):navigate(deck,cards.length)}>+ {t('puzzle.add')}</button>
  </div>
  <div className="wp-line game-filters">
   <div data-filter="mode"><GameSelect label={t('puzzle.mode')} value={rebus?'rebus':'missing'} onChange={value=>change('mode',value)}
    items={[['missing',t('puzzle.missing')],['rebus',t('puzzle.rebus')]]}/></div>
   <label>{t('puzzle.answer')}<input value={word} placeholder={rebus?'scarf':'butterfly'} maxLength={lesson?32:14} onChange={e=>change('word',e.target.value)}/></label>
  </div>
  {lesson&&<EmojiPicker emojiOnly word={word} value={image.startsWith('data:')?'':image}
   onChange={value=>{sequence.current++;setBusy(false);setError('');setCard({...card,image:value});}}/>}
  <div className="wp-picture">
   {rebus&&<><input aria-label={t('puzzle.before')} maxLength={5} value={left} placeholder="S" onChange={e=>change('left',e.target.value)}/> + </>}
   <label>{image&&(image.startsWith('data:')?<img src={image} alt=""/>:<span>{image}</span>)}{t('puzzle.upload')}
    <input type="file" accept={[...gameImageTypes,'.svg'].join(',')} onChange={e=>{const file=e.target.files?.[0];if(file)void load(file);e.target.value='';}}/>
   </label>
   {rebus&&<> + <input aria-label={t('puzzle.after')} maxLength={5} value={right} placeholder="F" onChange={e=>change('right',e.target.value)}/></>}
  </div>
  {word&&<>
   {(!lesson||!rebus)&&<>
   <small>{t('puzzle.hide')}</small>
   <div className="wp-mask">{Array.from(word,(ch,i)=><button type="button" className="wp-letter" key={i} aria-pressed={mask[i]==='_'}
    onPointerDown={e=>{if(e.button===0)start(i);}} onPointerEnter={e=>{if(e.buttons===1)mark(i);}}
    onClick={e=>{if(e.detail===0){start(i);drag.current=null;}}}>{ch}</button>)}</div>
   </>}
   <strong className="wp-sample">{t('puzzle.preview')} · {lesson?maskFor(0,false,card):mask}</strong>
  </>}
  {lesson&&cards[index]&&!validPuzzleCard(card)&&<small>{t('puzzle.invalid')}</small>}
  {error&&<span role="alert">{error}</span>}
  <div className="wp-line">
   {!lesson&&<>
   <button type="button" disabled={!valid||busy||!dirty} onClick={save}>{t('puzzle.save')}</button>
   <button type="button" className="mb-filler-primary" disabled={dirty||busy||!deck.cards[index]} onClick={()=>onPlay({id:deck.id,name:deck.name,cards:deck.cards},index)}>{t('puzzle.play')}</button>
   </>}
   {cards[index]&&<button type="button" onClick={remove}>{t('common.delete')}</button>}
  </div>
 </div>;
}
