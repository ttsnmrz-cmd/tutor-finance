import {useContext,useEffect,useRef,useState} from 'react';
import {t} from '../i18n';
import {LiveAnswerContext,useAnswerIntent,useLiveAnswer} from './liveAnswers';
import {restorePuzzle,validPuzzleCard,type LessonPuzzleBlock} from './lessonPuzzle';
import {newPuzzle,type Puzzle} from './wordPuzzle';
import {WordPuzzle} from './WordPuzzle';

type Answers=Record<number,string>;
export function LessonPuzzlePreview({block}:{block:LessonPuzzleBlock}){
 const context=useContext(LiveAnswerContext);
 const submit=useAnswerIntent(block.id);
 const [answers,setAnswers]=useLiveAnswer<Answers>(block.id+':answers',{});
 const cards=block.puzzle?.cards??[];
 const key='pp-lesson-puzzle:'+JSON.stringify([context?.shuffleSeed,block.id,!!context?.student]);
 const [index,setIndex]=useState(()=>{
  try{const n=Number(sessionStorage.getItem(key));if(Number.isInteger(n)&&n>=0&&n<cards.length)return n;}catch{}
  return 0;
 });
 const previous=useRef(answers);
 useEffect(()=>{
  if(!context?.student&&context?.submitIntent){
   const changed=Object.keys(answers).filter(k=>answers[+k]!==previous.current[+k]);
   if(changed.length===1&&cards[+changed[0]])setIndex(+changed[0]);
  }
  previous.current=answers;
 },[answers,context,cards]);
 useEffect(()=>{try{sessionStorage.setItem(key,String(index));}catch{}},[index,key]);
 if(!validPuzzleCard(cards[index]))return <p role="alert">{t('puzzle.invalid')}</p>;
 const deck={id:block.id,name:block.title,cards};
 const game=restorePuzzle(newPuzzle(index,false,deck),answers[index]);
 function update({letters,order,checked}:Puzzle){
  const value=JSON.stringify({letters,order,checked});
  submit({kind:'set',field:'answers',item:String(index),value},()=>setAnswers(old=>({...old,[index]:value})),!checked);
 }
 return <div className="mb-fillers wp-lesson">
  <div className="wp-lesson-heading">
   {block.title.trim()&&<h2 className="mb-preview-instruction">{block.title}</h2>}
   <span>{t(cards[index].rebus?'puzzle.rebus':'puzzle.missing')}</span>
   <strong>{index+1} / {cards.length}</strong>
  </div>
  <WordPuzzle key={index} game={game} studentMode onChange={update} lesson={{navigate:setIndex,readOnly:!!context?.readOnly}}/>
 </div>;
}
