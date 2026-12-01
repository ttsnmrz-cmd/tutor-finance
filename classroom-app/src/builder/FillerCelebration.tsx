import {useEffect,useRef,useState} from 'react';
import type {CSSProperties} from 'react';
const colors=['#D99B26','#7953A6','#4E2A84','#67C9D7','#F38FA9','#5DBB83'];
export function FillerCelebration({success}:{success:boolean}){
 const previous=useRef(success);
 const [burst,setBurst]=useState(false);
 useEffect(()=>{
  const rising=success&&!previous.current;
  previous.current=success;
  setBurst(rising);
  if(!rising)return;
  const timer=window.setTimeout(()=>setBurst(false),1300);
  return()=>window.clearTimeout(timer);
 },[success]);
 if(!burst||!success)return null;
 return <div className="mb-filler-confetti" aria-hidden="true">{Array.from({length:26},(_,i)=><i key={i} style={{'--confetti-x':Math.round(Math.cos(i*2.399)*Math.min(190,60+i*6))+'px','--confetti-y':(-55-(i%7)*18)+'px','--confetti-turn':(i%2?1:-1)*(150+i*23)+'deg','--confetti-delay':(i%5)*30+'ms',background:colors[i%colors.length]} as CSSProperties}/>)}</div>;
}
