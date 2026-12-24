import {useEffect,useRef,useState} from 'react';
import {t} from '../i18n';
import {FillerCelebration} from './FillerCelebration';
import {enterLetter,maskFor,newPuzzle,nextSlot,puzzles,solved,type Puzzle} from './wordPuzzle';
import car from './fluent-3d/car.png';
import bird from './fluent-3d/bird.png';
import butterfly from './fluent-3d/butterfly.png';
import license from './fluent-3d/LICENSE.txt?raw';
import './wordPuzzle.css';

const images={car,bird,butterfly};
export function WordPuzzle({game,studentMode,onChange,lesson}:{lesson?:{navigate:(index:number)=>void;readOnly:boolean};game:Puzzle;studentMode:boolean;onChange:(p:Puzzle)=>void}){
 const root=useRef<HTMLDivElement>(null);
 useEffect(()=>{if(document.activeElement?.matches('.mb-filler-picker'))root.current?.focus({preventScroll:true});},[]);
 const [selected,select]=useState<number|null>(null);
 const active=selected??nextSlot(game);
 const {custom,deck}=game;
 const card=custom??puzzles[game.card],won=solved(game),rebus=custom?.rebus??(game.card===0);
 const locked=won||lesson?.readOnly;
 const total=game.total??puzzles.length;
 const picture=puzzles[game.card]?.picture;
 const left=custom?custom.left:'S',right=custom?custom.right:'F';
 const mask=maskFor(game.card,game.hint,custom);
 function type(key:string){
  const next=enterLetter(game,active,key);
  if(next===game)return;
  select(key==='Backspace'?game.order.at(-1)??null:null);
  onChange(next);
 }
 function check(){
  if(locked)return;
  select(null);
  onChange({...game,checked:true});
 }
 useEffect(()=>{
  function keydown(e:KeyboardEvent){
   if(lesson&&(lesson.readOnly||e.defaultPrevented||document.querySelector('dialog[open]')||
     (!root.current?.contains(e.target as Node)&&document.querySelectorAll('.wp-game').length>1)))return;
   if(e.altKey||e.ctrlKey||e.metaKey||e.isComposing||!root.current?.getClientRects().length)return;
   if(e.target instanceof HTMLElement&&e.target.closest('input,textarea,select,[contenteditable=true],dialog'))return;
   if(e.key==='Enter'&&!(e.target instanceof HTMLButtonElement)){e.preventDefault();check();}
   else if(e.key==='Backspace'||/^[a-z]$/i.test(e.key)){e.preventDefault();type(e.key==='Backspace'?e.key:e.key.toLowerCase());}
  }
  document.addEventListener('keydown',keydown);
  return ()=>document.removeEventListener('keydown',keydown);
 });
 let slot=0;
 return <div ref={root} tabIndex={-1} className="wp-game" lang="en">
  {!lesson&&<div className="wp-actions">
   {studentMode||custom?<strong>{rebus?t('puzzle.rebus'):t('puzzle.missing')}</strong>:<>
    <button type="button" aria-pressed={rebus} onClick={()=>!rebus&&onChange(newPuzzle())}>Rebus</button>
    <button type="button" aria-pressed={!rebus} onClick={()=>rebus&&onChange(newPuzzle(1))}>Missing letters</button>
   </>}
    {!studentMode&&rebus&&<button type="button" aria-pressed={game.hint} onClick={()=>onChange(newPuzzle(game.card,!game.hint,deck))}>Hint</button>}
   <span>{game.card+1} / {total}</span>
  </div>}
  <div className="wp-clue" data-custom={!!custom} data-rebus={rebus}>{rebus&&left&&left+' + '} {custom&&!custom.image.startsWith('data:')?<span className="wp-emoji" role="img" aria-label={t('puzzle.picture')}>{custom.image}</span>:<img src={custom?custom.image:images[picture]} alt={custom?t('puzzle.picture'):picture}/>}{rebus&&right&&' + '+right}</div>
  <div className="wp-word" style={custom&&!lesson?{fontSize:`min(52px, ${Math.min(9,97/card.word.length)}cqi)`}:undefined} data-won={won} role="group" aria-label={t('puzzle.lesson')}>
   {Array.from(mask,(letter,i)=>{
    if(letter!=='_')return <span key={i}>{letter}</span>;
    const index=slot++;
    return <button type="button" className="wp-slot" key={i} aria-label={`${t('puzzle.letter')} ${i+1} ${game.letters[index].trim()}`}
      disabled={locked} aria-pressed={active===index&&!won} onClick={()=>select(index)}>{game.letters[index]}</button>;
   })}
  </div>
  <div className="mb-filler-feedback" role="status">
   <FillerCelebration success={won}/>
   {won?<strong className="mb-filler-success">{lesson?<span aria-hidden="true">✓ </span>:<span className="wp-star">★ </span>}{lesson?t('exercise.correct'):'Well done!'}</strong>:game.checked?t('puzzle.retry'):rebus&&!game.hint?t('puzzle.solve'):t('puzzle.fill')}
  </div>
  <div className="wp-keys">{['qwertyuiop','asdfghjkl','zxcvbnm'].map(row=><div key={row} className={lesson?"wp-key-row":undefined}>
   {Array.from(row,key=><button type="button" key={key} className="wp-key" disabled={locked} onClick={()=>type(key)}>{key.toUpperCase()}</button>)}
   {row==='zxcvbnm'&&<button type="button" className="wp-key wp-delete" disabled={locked||!game.order.length} aria-label={t('puzzle.erase')} onClick={()=>type('Backspace')}>⌫</button>}
  </div>)}</div>
  <div className="wp-actions">
   {lesson&&<button type="button" aria-label={t('puzzle.previous')} disabled={!game.card} onClick={()=>lesson.navigate(game.card-1)}>←</button>}
   <button type="button" disabled={locked} className={won?'':'mb-filler-primary'} onClick={check}>{lesson?t('exercise.check'):'Check'}</button>
   {lesson&&<button type="button" aria-label={t('puzzle.next')} disabled={game.card+1>=total} onClick={()=>lesson.navigate(game.card+1)}>→</button>}
   {!studentMode&&<button type="button" className={won?'mb-filler-primary':''} onClick={()=>onChange(newPuzzle((game.card+1)%total,false,deck))}>Next card →</button>}
  </div>
  {!custom&&<details><summary>Microsoft Fluent Emoji · MIT</summary><small>{license}</small></details>}
 </div>;
}
