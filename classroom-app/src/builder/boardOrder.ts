export type Anchor={id:string;x:number;y:number};

// Group relative to the first anchor, so a staircase cannot merge two rows.
export function boardOrder(anchors:Anchor[],rows:number){
 const sorted=[...anchors].sort((a,b)=>a.y-b.y||a.x-b.x);
 const result:string[]=[];
 const tolerance=.28/Math.max(1,rows-1);
 for(let start=0;start<sorted.length;){
  let end=start+1;
  while(end<sorted.length&&sorted[end].y-sorted[start].y<=tolerance)end++;
  const line=sorted.slice(start,end).sort((a,b)=>a.x-b.x||a.y-b.y||a.id.localeCompare(b.id,'en'));
  result.push(...line.map(a=>a.id));
  start=end;
 }
 return result;
}
