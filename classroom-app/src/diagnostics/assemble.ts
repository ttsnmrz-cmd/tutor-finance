import {diagnosticSchema,inspectDiagnostic,type DiagnosticPackage} from './model.ts';
import type {SavedDiagnostic} from './teacherApi';
import type {AudioIndex} from './audioIndex';

export const selectionPrefix='selection:';
type Selection={material:SavedDiagnostic;exercise:string};

// Exchange IDs and author numbers are limited to 80 characters per namespace.
function uniqueLabels(){
  const used=new Set<string>();
  return (original:string)=>{
    let value=original;
    for(let i=2;used.has(value);i++){
      const suffix='.'+i;
      value=original.slice(0,80-suffix.length).replace(/[\uD800-\uDBFF]$/,'')+suffix;
    }
    used.add(value);
    return value;
  };
}

export function assembleDiagnostic(title:string,selected:readonly Selection[],materialId:string){
  const first=selected[0]?.material.package.test;
  if(!first)throw new Error('Empty diagnostic selection');
  const pkg:DiagnosticPackage={schema:diagnosticSchema,version:1,test:{
    title:title.trim(),language:first.language,explanationLanguage:first.explanationLanguage,
    catalogId:selectionPrefix+materialId,difficultyId:first.difficultyId,topics:[],exercises:[]
  }};
  const audio:AudioIndex={};
  const seen=new Set<string>(),references=new Map<string,string>();
  const exerciseId=uniqueLabels(),exerciseNumber=uniqueLabels(),unitId=uniqueLabels();
  const topicId=uniqueLabels(),topicNumber=uniqueLabels();
  for(const {material,exercise} of selected){
    const source=material.package.test;
    const key=JSON.stringify([material.id,exercise]);
    if(seen.has(key))continue;
    seen.add(key);
    const item=source.exercises.find(e=>e.id===exercise);
    if(!item||source.language.toLowerCase()!==first.language.toLowerCase())throw new Error('Invalid diagnostic selection');
    if(source.difficultyId!==first.difficultyId)pkg.test.difficultyId='mixed';
    if(source.explanationLanguage.toLowerCase()!==first.explanationLanguage.toLowerCase())pkg.test.explanationLanguage='mul';

    // Only copy referenced topics. Preserve distinct source definitions even if their IDs collide.
    function resolve(id:string){
      const topic=source.topics.find(t=>t.id===id);
      if(!topic)throw new Error('Missing diagnostic topic');
      const ref=JSON.stringify([source.catalogId,id,topic.number,topic.title,topic.rule,topic.example,topic.source]);
      const existing=references.get(ref);
      if(existing)return existing;
      const next=topicId(id);
      pkg.test.topics.push({...topic,id:next,number:topicNumber(topic.number)});
      references.set(ref,next);
      return next;
    }

    const copy=structuredClone(item);
    copy.id=exerciseId(item.id);
    copy.number=exerciseNumber(item.number);
    for(const part of [copy,...copy.sentences??[],...copy.units]){
      if(part.topicIds)part.topicIds=part.topicIds.map(resolve);
    }
    for(const unit of copy.units)unit.id=unitId(unit.id);
    pkg.test.exercises.push(copy);
    if(material.audio&&Object.hasOwn(material.audio,exercise))audio[copy.id]={...material.audio[exercise]};
  }
  if(!inspectDiagnostic(pkg).package)throw new Error('Invalid diagnostic package');
  return {package:pkg,audio};
}
