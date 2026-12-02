import {parseExchange} from '../exchange/model.ts';
import type {Block,Plan} from '../planning/model.ts';

export const lessonLevels=['A1','A1–A2','A2','A2–B1','B1','B1–B2','B2','B2–C1','C1','C1–C2','C2'] as const;
export type LessonInput={topic:string;cefr:string;age:string;minutes:number;objectives:string;requirements:string;homework:boolean;reserve:boolean};
export const MOCK_MODEL='mock-lesson-v1';
export const MOCK_RESERVE_MICROS=20_000;

export function readLessonInput(value:unknown):LessonInput{
 if(!value||typeof value!=='object'||Array.isArray(value))throw Error('invalid_input');
 const input=value as Record<string,unknown>;
 const limits={topic:120,age:60,objectives:600,requirements:800};
 const fields=Object.fromEntries(Object.entries(limits).map(([field,max])=>{
  const text=input[field]??'';
  if(typeof text!=='string'||text.length>max||/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/.test(text))throw Error('invalid_input');
  return [field,text.trim()];
 })) as Pick<LessonInput,keyof typeof limits>;
 if(!fields.topic||typeof input.cefr!=='string'||!lessonLevels.some(level=>level===input.cefr)||
    typeof input.minutes!=='number'||!Number.isInteger(input.minutes)||input.minutes<15||input.minutes>120||
    typeof input.homework!=='boolean'||typeof input.reserve!=='boolean')throw Error('invalid_input');
 return {...fields,cefr:input.cefr,minutes:input.minutes,homework:input.homework,reserve:input.reserve};
}

export function makeMockLesson(input:LessonInput):string{
 const warm=Math.ceil(input.minutes*.15);
 const model=Math.ceil(input.minutes*.2);
 const practice=Math.ceil(input.minutes*.25);
 const finish=Math.ceil(input.minutes*.1);
 const produce=input.minutes-warm-model-practice-finish;
 const goal={id:'goal',text:input.objectives||'Discuss the topic and ask a relevant follow-up question.',criterion:'Make two relevant contributions and ask one follow-up question.'};
 const stages:Plan['stages']=[];
 const blocks:Block[]=[];
 function add(id:string,name:string,purpose:string,minutes:number,type:Block['type'],instructions:string,content:string,scope:Block['scope']='lesson'){
  stages.push({id,name,purpose,minutes,notes:'',homework:scope==='homework',reflection:id==='review'});
  blocks.push({id:id+'-task',stage:id,title:name,type,instructions,content,items:[],objectives:[goal.id],minutes,
   role:id==='model'?'presentation':id==='review'?'assessment':'practice',scope});
 }
 add('warm','Warm-up / Lead-in','Activate prior knowledge.',warm,'questions','Think, then share.','What do you already know about this topic? Give one example.');
 add('model','Presentation','Notice ways to support an idea.',model,'text','Read these sentence starters.','I think …\nFor example, …\nWhat about you?');
 add('practice','Controlled Practice','Rehearse with support.',practice,'questions','Complete the sentence starters with your own ideas.','I think …\nFor example, …\nWhat about you?');
 add('produce','Freer Practice / Production','Apply the language in conversation.',produce,'questions','Talk about the topic. Ask a follow-up question.','Share two ideas about '+input.topic+'. Listen to the other person and ask for an example.');
 add('review','Cool-down / Wrap-up','Check the learning objective.',finish,'questions','Give an example from your conversation.','What did you say? What question did you ask?');
 if(input.homework)add('homework','Homework','Consolidate the lesson language.',0,'writing','Write a short response.','Give two ideas about the topic and finish with one question.','homework');
 if(input.reserve)add('reserve','Reserve activities','Practise one more exchange if time allows.',0,'questions','Switch roles and try again.','Ask a new question about the topic and respond to it.','reserve');
 const plan:Plan={schemaVersion:1,readiness:'draft',title:input.topic,cefr:input.cefr,age:input.age,
  duration:input.minutes,framework:'PPP',vocabulary:'for example; what about you?',grammar:'Questions and sentence starters for giving an opinion',
  outcomes:goal.text,objectives:[goal],stages,blocks};
 return JSON.stringify({format:'profiprofit-exchange',version:1,kind:'lesson',plan});
}

export function validateGeneratedLesson(raw:string){
 if(raw.length>150_000)throw Error('invalid_result');
 const exchange=parseExchange(raw);
 if(exchange.kind!=='lesson'||!exchange.plan.blocks.length||exchange.plan.stages.reduce((total,stage)=>total+stage.minutes,0)!==exchange.plan.duration)
  throw Error('invalid_result');
 return exchange;
}
