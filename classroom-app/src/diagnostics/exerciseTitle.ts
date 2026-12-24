import {effectiveTopics, type CatalogMaterial} from './catalog.ts';

const boilerplate = /^(?:multiple[- ]choice|study guide|inline choice|fill in the gaps|выбор ответа|wielokrotny wybór|(?:unit|exercise|section|задание|ćwiczenie)\s+[\d.]+[a-z]?)$/iu;
const instruction = /^(?:choose|select|complete|fill|read|listen|write|wybierz|uzupełnij|przeczytaj|выберите|заполните|прочитайте)\s/iu;

function heading(text:string, source:string) {
 return text.replaceAll('*','').split(/\s+[–—·|\-]\s+|:\s+|\n/).map(s=>s.trim())
  .filter(s=>s && s!==source && !boilerplate.test(s) && !instruction.test(s))
  .join(' · ');
}

// Exchange v1 has no exercise.title. Project the topics actually tested by the units,
// keeping the original instruction, source and numbering intact for preview/export.
export function exerciseTitle(material:CatalogMaterial, exercise:CatalogMaterial['exercises'][number]):string {
 const ids=new Set(effectiveTopics(exercise).flat());
 const titles=new Set<string>();
 for(const topic of material.topics??[]) {
  if(!ids.has(topic.id))continue;
  const title=heading(topic.title,topic.title===material.title?'':material.title);
  if(title)titles.add(title);
  else if(topic.rule && topic.rule.length<=80 && !/[.!?]$/.test(topic.rule)){
   const rule=heading(topic.rule,material.title);
   if(rule)titles.add(rule);
  }
 }
 if(titles.size)return [...titles].join(' · ');

 // Unclassified imports may only carry a reading heading or a gapped sentence.
 const context=exercise.sentences?.[0]?.prompt || exercise.prompt;
 const label=heading(context,material.title).split(' · ')[0];
 return label.slice(0,100).trim() || '#'+(material.exercises.indexOf(exercise)+1);
}
