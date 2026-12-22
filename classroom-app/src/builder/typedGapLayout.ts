import type {Item} from '../planning/model';

// Keep the same indices as FormattedText, including nonstandard legacy markers.
// Read the plain text so adjacent inline formatting does not split a word.
export function compactTypedGaps(content:string,items:Item[]){
 const parts=content.split(/(_{2,})/g);
 const compact:boolean[]=[];
 for(let i=1;i<parts.length;i+=2){
  const size=items[compact.length]?.gapSize??'short';
  compact.push(size==='short'&&parts[i]==='____'&&
   (/\p{L}\p{M}*$/u.test(parts[i-1])||/^\p{L}/u.test(parts[i+1])));
 }
 return compact;
}
