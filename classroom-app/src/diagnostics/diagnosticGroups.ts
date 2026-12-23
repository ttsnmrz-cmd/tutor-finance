import type {DiagnosticTest,Exercise,Topic} from './model.ts';
import {effectiveTopics} from './catalog.ts';

export type DiagnosticGroup={key:string;kind:'topic'|'mixed'|'unclassified';topic?:Topic;exercises:Exercise[]};

// The tree is only a projection. Never rewrite authoring order, topic IDs or answer units.
export function diagnosticGroups(test:DiagnosticTest):DiagnosticGroup[]{
 const byTopic=new Map(test.topics.map(topic=>[topic.id,{key:'topic:'+topic.id,kind:'topic' as const,topic,exercises:[] as Exercise[]}]));
 const mixed:DiagnosticGroup={key:'mixed',kind:'mixed',exercises:[]};
 const unclassified:DiagnosticGroup={key:'unclassified',kind:'unclassified',exercises:[]};
 for(const exercise of test.exercises){
  const distinct=new Set<string>();
  let missing=false;
  for(const ids of effectiveTopics(exercise)){
   if(!ids.length)missing=true;
   for(const id of ids){if(byTopic.has(id))distinct.add(id);else missing=true;}
  }
  if(distinct.size===1&&!missing){byTopic.get([...distinct][0])!.exercises.push(exercise);}
  else if(distinct.size>0)mixed.exercises.push(exercise);
  else unclassified.exercises.push(exercise);
 }
 return [...byTopic.values(),...(mixed.exercises.length?[mixed]:[]),...(unclassified.exercises.length?[unclassified]:[])];
}
