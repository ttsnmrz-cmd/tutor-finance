import type {Block} from '../planning/model.ts';
import {maskFor,type Puzzle,type CustomCard} from './wordPuzzle.ts';

export const MAX_PUZZLE_CARDS=50;
export type LessonPuzzleBlock=Block & {choiceMode:'typed';puzzle:{cards:CustomCard[]}};
export function isLessonPuzzle(block:Block):block is LessonPuzzleBlock {
 return block.type==='gaps'&&(block as Partial<LessonPuzzleBlock>).choiceMode==='typed'&&'puzzle' in block;
}

export function validPuzzleCard(value:unknown):value is CustomCard {
 if(!value||typeof value!=='object')return false;
 const {word,mask,image,rebus,left,right}=value as CustomCard;
 if(typeof word!=='string'||!/^[a-z]{1,32}$/.test(word)||typeof mask!=='string'||mask.length!==word.length||
    !mask.includes('_')||![...mask].every((c,i)=>c==='_'||c===word[i]))return false;
 if(typeof rebus!=='boolean'||![left,right].every(s=>typeof s==='string'&&/^[a-z]{0,5}$/i.test(s))||
    (rebus&&!left&&!right))return false;
 if(typeof image!=='string'||image.length>40000)return false;
 return /^data:image\/webp;base64,UklGR[A-Za-z0-9+/]+={0,2}$/.test(image)||
  (image.length<=32&&/^(?:\p{Extended_Pictographic}|\p{Regional_Indicator}{2})(?:\uFE0F|\p{Emoji_Modifier}|\u200D\p{Extended_Pictographic})*$/u.test(image));
}

// Keep one typed-answer unit per card so the existing shared transport can
// reconcile independent edits. The lesson never stores a Fillers set ID.
export function withPuzzleCards(block:Block,cards:CustomCard[]):LessonPuzzleBlock {
 return {...block,type:'gaps',choiceMode:'typed',puzzle:{cards:cards.map(c=>({...c}))},
  items:cards.map(c=>{
   const mask=maskFor(0,false,c);
   return {prompt:'',expected:[...c.word].filter((_,i)=>mask[i]==='_').join('')};
  })};
}

// A single typed unit is atomic across devices. Do not send the deck, solution
// or a client-supplied score. WordPuzzle recomputes the result from the input.
export function restorePuzzle(base:Puzzle,raw?:string):Puzzle{
 if(!raw)return base;
 try{
  const {letters,order,checked}=JSON.parse(raw);
  if(typeof letters==='string'&&letters.length===base.letters.length&&/^[a-z ]+$/.test(letters)&&
     Array.isArray(order)&&order.length===letters.trim().replaceAll(' ','').length&&
     new Set(order).size===order.length&&order.every(i=>Number.isInteger(i)&&letters[i]?.trim()))
   return {...base,letters,order,checked:checked===true};
 }catch{/* Ignore malformed or stale progress. */}
 return base;
}
