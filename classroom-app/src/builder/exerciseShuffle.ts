// Preserve existing ordering and sentence seeds. New exercises use high
// bits, since the low bit of this generator alternates on consecutive draws.
export function seededShuffle<T>(items:readonly T[],seed:string,highBits=false):T[]{
 let state=2166136261;
 for(let i=0;i<seed.length;i++)state=Math.imul(state^seed.charCodeAt(i),16777619);
 const out=[...items];
 for(let i=out.length-1;i>0;i--){
  state=(Math.imul(state,1664525)+1013904223)>>>0;
  const j=highBits?Math.floor(state/4294967296*(i+1)):state%(i+1);
  [out[i],out[j]]=[out[j],out[i]];
 }
 return out;
}


// Keep both outcomes possible for binary choices. Mix the seed before
// Fisher-Yates so consecutive question numbers don't alternate predictably.
export function exerciseShuffle<T>(items:readonly T[],seed:string):T[]{
 if(items.length<2)return [...items];
 const indices=items.map((_,i)=>i);
 for(let attempt=0;attempt<16;attempt++){
  const order=seededShuffle(indices,seed+':mix:'+attempt, true);
  if(items.length>2&&order.every((v,i)=>v===i))continue;
  if(items.length>=4&&order.some((v,i)=>i>=2&&order[i-1]===v-1&&order[i-2]===v-2))continue;
  return order.map(i=>items[i]);
 }
 return [...items].reverse();
}

export function matchingOrder(left:readonly number[],seed:string,key:(id:number)=>string){
 if(left.length<2)return [...left];
 const keys=left.map(key);
 for(let attempt=0;attempt<24;attempt++){
  const right=seededShuffle(left,seed+':'+attempt,true);
  if(right.every((id,i)=>key(id)!==keys[i]))return right;
 }
 // Group equivalent answers and rotate by the largest group. This also
 // minimizes unavoidable overlaps when one answer occupies over half the rows.
 const groups=new Map<string,number[]>();
 keys.forEach((k,i)=>{if(!groups.has(k))groups.set(k,[]);groups.get(k)!.push(i);});
 const positions=[...groups.values()].flat();
 const shift=Math.min(left.length-1,Math.max(...Array.from(groups.values(),g=>g.length)));
 const right=[...left];
 positions.forEach((pos,i)=>{right[pos]=left[positions[(i+shift)%left.length]];});
 return right;
}
