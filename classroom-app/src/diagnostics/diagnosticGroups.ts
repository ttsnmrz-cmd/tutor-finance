import type {DiagnosticTest,Exercise,Topic} from './model.ts';
import {gapCount} from './model.ts';

export type DiagnosticGroup={key:string;kind:'topic'|'mixed'|'unclassified';topic?:Topic;exercises:Exercise[]};

// The tree is only a projection. Never rewrite authoring order, topic IDs or answer units.
export function diagnosticGroups(test:DiagnosticTest):DiagnosticGroup[]{
 const byTopic=new Map(test.topics.map(topic=>[topic.id,{key:'topic:'+topic.id,kind:'topic' as const,topic,exercises:[] as Exercise[]}]));
 const mixed:DiagnosticGroup={key:'mixed',kind:'mixed',exercises:[]};
 const unclassified:DiagnosticGroup={key:'unclassified',kind:'unclassified',exercises:[]};
 for(const exercise of test.exercises){
  const inherited=(exercise.sentences??[]).flatMap(sentence=>Array.from({length:Math.min(gapCount(sentence.prompt),exercise.units.length)},()=>sentence.topicIds??exercise.topicIds));
  const distinct=new Set<string>();
  let missing=false;
  for(const [index,unit] of exercise.units.entries()){
   const ids=unit.topicIds??inherited[index]??exercise.topicIds;
   if(!ids.length)missing=true;
   for(const id of ids){if(byTopic.has(id))distinct.add(id);else missing=true;}
  }
  if(distinct.size===1&&!missing){byTopic.get([...distinct][0])!.exercises.push(exercise);}
  else if(distinct.size>0)mixed.exercises.push(exercise);
  else unclassified.exercises.push(exercise);
 }
 return [...byTopic.values(),...(mixed.exercises.length?[mixed]:[]),...(unclassified.exercises.length?[unclassified]:[])];
}
