// Exchange IDs also include readable names such as recap-1. Match case exactly.
const idPattern='[A-Za-z0-9_-]+';
export const choiceMarker=new RegExp('⟦choice:'+idPattern+'⟧','g');
export const choiceSplit=new RegExp('('+choiceMarker.source+')','g');
export const wholeChoice=new RegExp('^'+choiceMarker.source+'$');
export const choiceWithId=new RegExp('⟦choice:('+idPattern+')⟧','g');

export function unmatchedChoiceGaps(content:string,html:string|undefined,items:{inlineChoiceId?:string}[]){
 const ids=(text:string)=>Array.from(text.matchAll(choiceWithId),match=>match[1]);
 const markers=ids(content),rendered=html===undefined?markers:ids(html);
 const remaining=new Set(items.map(item=>item.inlineChoiceId));
 const gaps=new Set<number>();
 for(let i=0;i<Math.max(markers.length,rendered.length);i++){
  if(!remaining.delete(markers[i])||markers[i]!==rendered[i])gaps.add(i+1);
 }
 // When a marker is absent entirely, only the item position is available.
 if(items.length>markers.length){
  const seen=new Set<string>();
  items.forEach(({inlineChoiceId:id},i)=>{
   if(!id||seen.has(id)||remaining.has(id))gaps.add(i+1);
   if(id)seen.add(id);
  });
 }
 return [...gaps].sort((a,b)=>a-b);
}
