import {effectiveTopics, type CatalogMaterial} from './catalog.ts';

const boilerplate = /^(?:multiple[- ]choice|study guide|inline choice|fill in the gaps|выбор ответа|wielokrotny wybór|(?:unit|exercise|section|задание|ćwiczenie)\s+[\d.]+[a-z]?)$/iu;
const instruction = /^(?:choose|select|complete|fill|read|listen|write|wybierz|uzupełnij|przeczytaj|выберите|заполните|прочитайте)\s/iu;

function heading(text:string, source:string) {
 return text.replaceAll('*','').split(/\s+[–—·|\-]\s+|:\s+|\n/).map(s=>s.trim())
  .filter(s=>s && s!==source && !boilerplate.test(s) && !instruction.test(s))
  .join(' · ');
}

const titleLimit=72;
function compactTitle(title:string){
 const chars=Array.from(title);
 if(chars.length<=titleLimit)return title;
 const head=chars.slice(0,titleLimit-1).join('');
 const words=head.replace(/\s+\S*$/u,'');
 return (words.length>=Math.floor(titleLimit*.65)?words:head.trimEnd())+'…';
}

// The catalog label is a heading, not a list of tags. Keep all original topics
// on the source for search, grouping and assessment.
export function exerciseTitle(material:CatalogMaterial, exercise:CatalogMaterial['exercises'][number]):string {
 const ids=new Set(effectiveTopics(exercise).flat());
 const titles=new Set<string>();
 for(const topic of material.topics??[]) {
  if(!ids.has(topic.id))continue;
  const title=heading(topic.title,topic.title===material.title?'':material.title).split(' · ')[0];
  if(title)titles.add(title);
  else if(topic.rule && topic.rule.length<=80 && !/[.!?]$/.test(topic.rule)){
   const rule=heading(topic.rule,material.title);
   if(rule)titles.add(rule);
  }
 }
 const [first,second]=titles;
 if(first){
  const pair=second?first+' · '+second:'';
  return titles.size===2&&Array.from(pair).length<=titleLimit?pair:compactTitle(first);
 }

 // Unclassified imports may only carry a reading heading or a gapped sentence.
 const context=exercise.sentences?.[0]?.prompt || exercise.prompt;
 const label=heading(context,material.title).split(' · ')[0];
 return compactTitle(label) || '#'+(material.exercises.indexOf(exercise)+1);
}
