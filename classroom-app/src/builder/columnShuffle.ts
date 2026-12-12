/** Repair only category clusters in an already seeded permutation.
 * No random source, answer changes, or mutation. Retain the original permutation
 * when it already satisfies the best feasible run limit (minimum of two).
 */
export function spreadColumnGroups<T>(shuffled:readonly T[],groupOf:(item:T)=>string):T[]{
 const counts=new Map<string,number>();
 for(const item of shuffled){const g=groupOf(item);counts.set(g,(counts.get(g)||0)+1);}
 const largest=Math.max(0,...counts.values());
 const limit=Math.max(2,Math.ceil(largest/(shuffled.length-largest+1)));
 let tail:string|undefined,run=0;
 if(shuffled.every(item=>{const g=groupOf(item);run=g===tail?run+1:1;tail=g;return run<=limit;}))return [...shuffled];
 tail=undefined;run=0;
 const remaining=[...shuffled],out:T[]=[];
 while(remaining.length){
  // Choose the earliest seeded candidate that still permits a valid suffix.
  const tried=new Set<string>();
  const index=remaining.findIndex(item=>{
   const g=groupOf(item);if(tried.has(g))return false;tried.add(g);
   const nextRun=g===tail?run+1:1;if(nextRun>limit)return false;
   const total=remaining.length-1;
   for(const [key,count] of counts){
    const left=count-(key===g?1:0);
    const capacity=limit*(total-left+1)-(key===g?nextRun:0);
    if(left>capacity)return false;
   }
   return true;
  });
  // Defensive fallback: never drop or duplicate items.
  if(index<0)return [...out,...remaining];
  const [item]=remaining.splice(index,1),g=groupOf(item);
  counts.set(g,counts.get(g)!-1);run=g===tail?run+1:1;tail=g;out.push(item);
 }
 return out;
}
