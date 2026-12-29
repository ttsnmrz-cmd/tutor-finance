import type {Item} from '../planning/model';
export const tones=['purple','gold','green','blue','rose'] as const;
export type BoardTone=typeof tones[number];
export const patterns=['dots','grid','ruled','plain'] as const;
export function cardTone(text:string,index:number,choice?:BoardTone):BoardTone{
 const role=/^([AB]):\s+/i.exec(text);
 return choice??((role?role[1].toUpperCase()==='B':index%2===1)?'gold':'purple');
}

// Reuse matching rows on insert/delete and keep manual colors during typing.
export function editBoardLines(old:Item[],value:string):Item[]{
 const lines=value.split('\n'),used=new Set<number>();
 const matched=lines.map((prompt,i)=>{
  const at=old[i]?.prompt===prompt&&!used.has(i)?i:old.findIndex((row,j)=>row.prompt===prompt&&!used.has(j));
  if(at>=0)used.add(at);
  return at;
 });
 return lines.map((prompt,i)=>{
  const at=matched[i];
  if(at>=0)return old[at];
  const boardTone=old.length===lines.length&&!used.has(i)?old[i]?.boardTone:undefined;
  return boardTone?{prompt,boardTone}:{prompt};
 });
}
