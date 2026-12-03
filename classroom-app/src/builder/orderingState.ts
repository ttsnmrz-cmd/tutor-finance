/** A scored ordering task should not start already solved or one insertion away
 * from the solution (unless it only contains two items). Saved orders are not
 * passed through this function; the shared answer state remains authoritative.
 */
export function orderingNeedsMultipleMoves(order:readonly number[]):boolean{
 if(order.length<2)return true;
 if(order.length===2)return order[0]!==0;
 // An increasing subsequence of length n-1 means one item can be moved
 // to solve the entire permutation. Compute LIS in O(n log n).
 const tails:number[]=[];
 for(const value of order){
  let lo=0,hi=tails.length;
  while(lo<hi){const mid=(lo+hi)>>1;if(tails[mid]<value)lo=mid+1;else hi=mid;}
  tails[lo]=value;
 }
 return tails.length<=order.length-2;
}
export function createOrderingStart(initial:readonly number[],shuffle:(attempt:number)=>number[]):number[]{
 if(initial.length<2)return [...initial];
 for(let attempt=0;attempt<24;attempt++){
  const candidate=shuffle(attempt);
  // Avoid long runs in source order (including a simple rotation of the list).
  const hasRun=candidate.length>=4&&candidate.some((v,i)=>i>=2&&candidate[i-1]===v-1&&candidate[i-2]===v-2);
  if(!hasRun&&orderingNeedsMultipleMoves(candidate))return candidate;
 }
 return [...initial].reverse();
}
export function moveOrderingItem(order:readonly number[],from:number,target:number,after=false):number[]|null{
 if(!Number.isInteger(from)||!Number.isInteger(target)||from<0||from>=order.length||target<0||target>=order.length)return null;
 let to=target+(after?1:0);
 if(from<to)to--;
 if(to===from)return null;
 const next=[...order],item=next.splice(from,1)[0];
 next.splice(to,0,item);
 return next;
}
export function parseOrderingDrag(raw:string):number|null{
 return /^\d+$/.test(raw)?Number(raw):null;
}
