import {useContext,useRef,useState} from 'react';
import {LiveAnswerContext,useLiveAnswer} from './liveAnswers';
import {supabase} from '../supabase';
type Result='correct'|'incorrect'|'empty';
const signature=(answers:Record<string,string>)=>JSON.stringify(Object.entries(answers).sort(([a],[b])=>a.localeCompare(b)));
export function useHomeworkGrade(blockId:string,answers:Record<string,string>,needed:boolean){
 const context=useContext(LiveAnswerContext);
 const assignment=context?.homeworkAssignmentId;
 const token=new URLSearchParams(location.search).get('token');
 const enabled=needed&&!!assignment&&!!token;
 const [grade,setGrade]=useLiveAnswer<{signature:string;results:Record<string,Result>}|null>(blockId+':server-grade',null);
 const [busy,setBusy]=useState(false),[error,setError]=useState('');
 const current=signature(answers),latest=useRef({signature:current,generation:0}),pending=useRef(false);
 if(latest.current.signature!==current)latest.current={signature:current,generation:latest.current.generation+1};
 async function checkGrade():Promise<Record<string,Result>|null>{
  if(!enabled||context?.readOnly||pending.current)return null;
  const generation=latest.current.generation;pending.current=true;setBusy(true);setError('');
  try{
   const {data,error}=await supabase.rpc('check_secure_student_homework',{p_access_token:token,p_assignment_id:assignment,p_block_id:blockId,p_answers:answers});
   if(error||!data||typeof data!=='object'||Array.isArray(data)||!Object.values(data).every(v=>v==='correct'||v==='incorrect'||v==='empty'))throw Error('Grade unavailable');
   if(latest.current.signature!==current||latest.current.generation!==generation)return null;
   const results=data as Record<string,Result>;setGrade({signature:current,results});return results;
  }catch{setError(document.documentElement.lang==='ru'?'Не удалось проверить ответы. Попробуйте ещё раз.':'Could not check answers. Please try again.');return null;}
  finally{pending.current=false;setBusy(false);}
 }
 // Only return server-issued results for the same individual answer. Dirty
 // units are additionally filtered by useCheckedUnit in the renderer.
 let results:Record<string,Result>|null=null;
 if(grade)try{
  const prior=new Map<string,string>(JSON.parse(grade.signature));
  results=Object.fromEntries(Object.entries(grade.results).filter(([id])=>prior.has(id)===Object.hasOwn(answers,id)&&prior.get(id)===answers[id]));
 }catch{/* malformed legacy grade: require Check again */}
 return {enabled,busy,error,check:async()=>!!await checkGrade(),checkGrade,results};
}
