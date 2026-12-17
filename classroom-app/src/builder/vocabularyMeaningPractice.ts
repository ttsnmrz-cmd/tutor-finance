import {wordKey,type MeaningDocument} from './vocabularyMeaningModel.ts';
export type PracticeDirection='en'|'ru'|'definition'|'explain';
export type PracticeCard={id?:string;word:string;ipa:string;translation:string;definition?:string;example?:string;pos?:string;language?:string};
export type PersonalPracticeCard=PracticeCard&{id:string;definition:string;example:string;pos:string;language:string};
export type PersonalPracticeGroup={key:string;word:string;cards:PersonalPracticeCard[]};
/** One stable personal card per meaning; old words remain single cards without an invented definition. */
export function personalPracticeGroups(doc:MeaningDocument):PersonalPracticeGroup[]{
 return doc.words.map(w=>{
  const key=wordKey(w.word),rich=Object.hasOwn(doc.meaningGroups,key)?doc.meaningGroups[key]:undefined;
  const cards=rich?rich.map(m=>({id:m.id,word:w.word,ipa:m.ipa,translation:m.translation,definition:m.definition,example:m.example,pos:m.pos,language:m.language})):
   [{id:'legacy:'+key,word:w.word,ipa:w.ipa,translation:w.translation,definition:'',example:'',pos:'',language:''}];
  return {key,word:w.word,cards};
 });
}
/** Selection by meaning ID, not spelling. Groups may appear under several lesson sources. */
export function selectedPracticeCards(groups:readonly PersonalPracticeGroup[],selected:ReadonlySet<string>):PersonalPracticeCard[]{
 const seen=new Set<string>(),result:PersonalPracticeCard[]=[];
 for(const group of groups)for(const card of group.cards)if(selected.has(card.id)&&!seen.has(card.id)&&(card.translation.trim()||card.definition.trim())){seen.add(card.id);result.push(card);}
 return result;
}
export function eligiblePracticeIndices(cards:readonly PracticeCard[],direction:PracticeDirection):number[]{
 return cards.flatMap((c,i)=>c.word.trim()&&(direction==='definition'||direction==='explain'?c.definition?.trim():c.translation.trim())?[i]:[]);
}
export function practiceContent(card:PracticeCard,direction:PracticeDirection){
 const definition=card.definition??'';
 switch(direction){
  case 'en':return {prompt:card.word,answer:card.translation,cue:definition,englishPrompt:true,englishAnswer:false};
  case 'ru':return {prompt:card.translation,answer:card.word,cue:'',englishPrompt:false,englishAnswer:true};
  case 'definition':return {prompt:definition,answer:card.word,cue:'',englishPrompt:false,englishAnswer:true};
  case 'explain':return {prompt:card.word,answer:definition,cue:card.translation,englishPrompt:true,englishAnswer:false};
 }
}

// Merge only indistinguishable fronts. Keep source records intact for reverse practice.
export function practiceRound(cards:PracticeCard[],direction:PracticeDirection){
 if(direction==='ru'||direction==='definition')return cards;
 const field=direction==='en'?'translation':'definition';
 const groups=new Map<string,{card:PracticeCard,answers:Set<string>}>();
 for(const i of eligiblePracticeIndices(cards,direction)){
  const card=cards[i],{cue,answer}=practiceContent(card,direction);
  const key=JSON.stringify([wordKey(card.word),cue.trim(),card.ipa.trim()]);
  const group=groups.get(key)??{card,answers:new Set<string>()};
  group.answers.add(answer.trim());
  groups.set(key,group);
 }
 return Array.from(groups.values(),({card,answers})=>({...card,[field]:[...answers].join('; ')}));
}
