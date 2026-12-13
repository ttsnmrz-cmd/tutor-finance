import {useContext,useLayoutEffect,useRef} from 'react';
import {LiveAnswerContext} from './liveAnswers';
import {checkAnswerSignature,cueForGrade,cueForScore,type createCheckSoundController} from './checkSoundPolicy';

type Grade=Record<string,'correct'|'incorrect'|'empty'>;
type Ticket=ReturnType<ReturnType<typeof createCheckSoundController>['begin']>;

/** Explicit handlers only. The existing Check path runs even with sound
 * disabled; a ticket is local to this mounted renderer. */
export function useCheckSound(block:string){
 const context=useContext(LiveAnswerContext);
 const pending=useRef<Ticket|null>(null);
 const latest=useRef(context);
 latest.current=context;
 useLayoutEffect(()=>()=>{pending.current?.cancel();pending.current=null;},[block]);
 function begin(){
  pending.current?.cancel();
  const ticket=context?.checkSound?.begin(block)??null;
  pending.current=ticket;
  return ticket;
 }
 function current(signature:string){
  return !!latest.current&&!latest.current.readOnly&&checkAnswerSignature(latest.current.values,block)===signature;
 }
 function local(setChecked:()=>void,score:number,total:number){
  const cue=cueForScore(score,total);
  if(!context?.checkSound||!cue){setChecked();return;}
  const signature=checkAnswerSignature(context.values,block),ticket=begin();
  if(context.checkBlock){
   void Promise.resolve(context.checkBlock(block,signature)).then(ok=>ticket?.finish(ok&&current(signature)?cue:null),()=>ticket?.cancel());
  }else if(context.confirmLocalCheck){
   void context.confirmLocalCheck(block,signature,setChecked).then(ok=>ticket?.finish(ok&&current(signature)?cue:null),()=>ticket?.cancel());
  }else{
   setChecked();
   ticket?.finish(cue);
  }
 }
 async function server(setChecked:()=>void,check:()=>Promise<Grade|null>,ids:readonly string[]){
  const signature=checkAnswerSignature(context?.values??{},block),ticket=begin();
  let grade:Grade|null;
  try{grade=await check();}catch{ticket?.cancel();return;}
  if(!grade){ticket?.cancel();return;}
  setChecked();
  const complete=Object.keys(grade).length===ids.length&&new Set(ids).size===ids.length&&ids.every(id=>Object.hasOwn(grade,id));
  ticket?.finish(complete&&current(signature)?cueForGrade(ids.map(id=>grade![id]),ids.length):null);
 }
 return {local,server};
}
