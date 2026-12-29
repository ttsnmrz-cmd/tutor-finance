import {useLayoutEffect,useRef,useState} from 'react';

type Size={width:number;height:number};
const empty={height:400,positions:[] as {x:number;y:number;dx:number;dy:number}[]};

// Leave space for the overhanging number (14 px) and up to 8 px
// of vertical scatter on either side of a row.
export function boardLayout(width:number,height:number,sizes:Size[],columns:number){
 if(!sizes.length||!width)return empty;
 const maxW=Math.max(...sizes.map(s=>s.width)),maxH=Math.max(...sizes.map(s=>s.height));
 const right=maxW+20,bottom=maxH+20;
 const span=Math.max(1,width-24-right);
 const n=Math.ceil(sizes.length/columns);
 const heights=Array.from({length:n},(_,i)=>Math.max(...sizes.slice(i*columns,(i+1)*columns).map(s=>s.height)));
 // Keep automatic rows distinct even for the reading-order tolerance.
 const steps=heights.slice(0,-1).map(h=>h+46);
 const minimum=Math.ceil(steps.reduce((a,b)=>a+b,0)/Math.max(1,n-1)*.42)+22;
 const offsets=[0];
 for(const step of steps)offsets.push(offsets.at(-1)!+Math.max(step,minimum));
 const needed=Math.max(400,20+offsets[n-1]+bottom+16);
 const vertical=Math.max(1,Math.max(needed,height)-20-bottom);
 const free=vertical-offsets[n-1]-16;
 const positions=sizes.map((s,i)=>{
  const row=Math.floor(i/columns),count=Math.min(columns,sizes.length-row*columns);
  const cell=(width-44)/count;
  const slack=Math.max(0,cell-s.width-24);
  const left=cell*(i%columns)+(cell-s.width)/2+Math.sin(7*i+2)*Math.min(slack*.4,24);
  const y=offsets[row]+8+Math.cos(5*i+1)*8+free*(row+.5)/n;
  // Normalize each anchor against its own travel, not the largest card.
  const dx=Math.max(1,width-11-s.width),dy=Math.max(1,Math.max(needed,height)-11-s.height);
  return {x:(13+Math.min(span,Math.max(0,left)))/dx,y:(9+y)/dy,dx,dy};
 });
 return {height:needed,positions};
}

export function useBoardLayout(columns:number,layoutKey:string){
 const board=useRef<HTMLDivElement>(null);
 const [layout,setLayout]=useState(empty);
 useLayoutEffect(()=>{
  const root=board.current;
  if(!root)return;
  const cards=Array.from(root.querySelectorAll<HTMLButtonElement>('.pp-board-anchors > button'));
  const measure=()=>{
   const rect=root.getBoundingClientRect();
   const next=boardLayout(rect.width,rect.height,cards.map(el=>el.getBoundingClientRect()),columns);
   setLayout(old=>JSON.stringify(old)===JSON.stringify(next)?old:next);
  };
  measure();
  const observer=new ResizeObserver(measure);
  observer.observe(root);
  for(const card of cards)observer.observe(card);
  return ()=>observer.disconnect();
 },[columns,layoutKey]);
 return {board,layout};
}
