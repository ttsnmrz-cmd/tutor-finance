// The shared placement protocol addresses numbered labels by bank index.
// Keep authored labels intact when switching back to ordinary labelling.
const numbers=Array.from({length:100},(_,i)=>String(i+1));
export function spotBank(original:string[]=[],enabled:boolean){
 if(enabled)return [...original,...numbers];
 const tail=original.slice(-numbers.length);
 return numbers.every((n,i)=>tail[i]===n)?original.slice(0,-numbers.length):original;
}

export function nextSpot(marks:Record<number,unknown>){
 const next=Math.max(-1,...Object.keys(marks).map(Number))+1;
 if(next<numbers.length)return next;
 const free=numbers.findIndex((_,i)=>!Object.hasOwn(marks,i));
 return free<0?null:free;
}

export function spotPoint(rect:{left:number;top:number;width:number;height:number},cx:number,cy:number){
 if(!rect.width||!rect.height)return null;
 const x=(cx-rect.left)/rect.width*100,y=(cy-rect.top)/rect.height*100;
 return x>=0&&x<=100&&y>=0&&y<=100?{x,y}:null;
}
