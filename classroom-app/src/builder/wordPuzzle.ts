export const puzzles=[
 {word:'scarf',mask:'_____',picture:'car'},
 {word:'butterfly',mask:'bu__er_ly',picture:'butterfly'},
 {word:'bird',mask:'b__d',picture:'bird'},
] as const;
export type CustomCard={word:string;mask:string;image:string;rebus:boolean;left:string;right:string};
export type PuzzleSet={id:string;name:string;cards:CustomCard[]};
export type Puzzle={round:string;card:number;hint:boolean;letters:string;order:number[];checked:boolean;
 custom?:CustomCard;total?:number;deck?:PuzzleSet};

export function maskFor(card:number,hint:boolean,custom?:CustomCard){
 if(custom)return custom.rebus&&!hint?'_'.repeat(custom.word.length):custom.mask;
 return card===0&&hint?'s___f':puzzles[card].mask;
}
export function newPuzzle(card=0,hint=false,deck?:PuzzleSet):Puzzle{
 const custom=deck?.cards[card];
 return {round:crypto.randomUUID(),card,hint,letters:' '.repeat(maskFor(card,hint,custom).split('_').length-1),order:[],checked:false,
  ...(deck?{deck,custom,total:deck.cards.length}:{})};
}
// Sets stay on the teacher's device. Student turns carry only the editable fields.
export function sharedPuzzle(p:Puzzle,student:boolean){
 const {round,letters,order,checked,card,hint,custom,total}=p;
 return student?{round,letters,order,checked}:{round,letters,order,checked,card,hint,custom,total};
}
export function solved(p:Puzzle){
 let i=0;
 return p.checked&&maskFor(p.card,p.hint,p.custom).replace(/_/g,()=>p.letters[i++])===(p.custom??puzzles[p.card]).word;
}
export function enterLetter(p:Puzzle,slot:number,key:string){
 const erase=key==='Backspace';
 const at=erase?p.order.at(-1):slot;
 if(solved(p)||at===undefined||at<0||at>=p.letters.length||(!erase&&!/^[a-z]$/.test(key)))return p;
 const order=p.order.filter(i=>i!==at);
 if(!erase)order.push(at);
 const letters=p.letters.slice(0,at)+(erase?' ':key)+p.letters.slice(at+1);
 return {...p,letters,order,checked:false};
}
export function nextSlot(p:Puzzle){
 const last=p.order.at(-1)??-1;
 const next=p.letters.indexOf(' ',last+1);
 return next>=0?next:p.letters.includes(' ')?p.letters.indexOf(' '):last;
}
// Only the teacher selects the card, hint and round.
export function puzzleTurn(p:Puzzle,turn?:Partial<Puzzle>):Puzzle{
 if(!turn||turn.round!==p.round||solved(p))return p;
 const {letters,order,checked}=turn;
 if(typeof letters!=='string'||letters.length!==p.letters.length||/[^a-z ]/.test(letters)||typeof checked!=='boolean'||
    !Array.isArray(order)||order.length!==letters.replaceAll(' ','').length||new Set(order).size!==order.length||
    !order.every(i=>Number.isInteger(i)&&i>=0&&i<letters.length&&letters[i]!==' '))return p;
 return {...p,letters,order,checked};
}
