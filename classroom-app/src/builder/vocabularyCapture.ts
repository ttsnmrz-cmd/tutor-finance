import type {SupabaseClient} from '@supabase/supabase-js';
import {formatIpa,lookupIpa} from './lookupIpa.ts';
export type VocabularyLesson={id:string;title:string};
export type VocabularyWord={word:string;ipa:string;translation:string;lessons?:VocabularyLesson[]};
type Word=VocabularyWord;
export function mergeVocabularyLessons(a:VocabularyLesson[]=[],b:VocabularyLesson[]=[]):VocabularyLesson[]{return [...new Map([...a,...b].map(lesson=>[lesson.id,lesson])).values()];}
export function vocabularyLesson(liveSessionId:string|undefined,scopeKey:string,title:string):VocabularyLesson|undefined{
 const id=liveSessionId?'lesson:'+liveSessionId:scopeKey.startsWith('homework:')&&!scopeKey.startsWith('homework:review:')?'homework:'+scopeKey.slice(9):'';
 return id&&id.length<=200?{id,title:(title.trim()||'Lesson').slice(0,300)}:undefined;
}
// Store the selected word even when the external dictionary has no British IPA.
// Only fill an empty transcription; never overwrite another device's edits.
export async function captureVocabularyWord(client:SupabaseClient,token:string,selection:string,lookup=lookupIpa,lesson?:VocabularyLesson){
 const word=selection.trim().replace(/\s+/g,' ');
 if(!token||!word||word.length>300)throw Error('Invalid vocabulary selection');
 const key=(value:string)=>value.trim().toLowerCase();
 const controller=new AbortController();
 let timer:ReturnType<typeof setTimeout>|undefined;
 let ipa='';
 try{
  ipa=formatIpa(await Promise.race([lookup(word,true,controller.signal),new Promise<string>(resolve=>{timer=setTimeout(()=>{controller.abort();resolve('');},7500);})]));
 }catch{}finally{clearTimeout(timer);controller.abort();}
 if(lesson){await importVocabularyWords(client,token,[{word,ipa:ipa.length<=500?ipa:'',translation:''}],lesson);return;}
 async function addOnly(){
  const {error}=await client.rpc('add_secure_student_vocabulary_word',{p_access_token:token,p_word:word});
  if(error)throw error;
 }
 if(!ipa||ipa.length>500){await addOnly();return;}
 async function read(){
  const {data,error}=await client.rpc('get_secure_student_vocabulary',{p_access_token:token});
  if(error)throw error;
  if(!Number.isSafeInteger(Number(data?.revision))||!Array.isArray(data?.words))throw Error('Invalid vocabulary response');
  return {revision:Number(data.revision),words:data.words as Word[]};
 }
 for(let attempt=0;attempt<3;attempt++){
  const before=await read(),found=before.words.find(w=>key(w.word)===key(word));
  if(found?.ipa.trim())return;
  const words=found?before.words.map(w=>key(w.word)===key(word)?{...w,ipa}:w):[...before.words,{word,ipa,translation:''}];
  let failure:unknown;
  try{
   const {data,error}=await client.rpc('save_secure_student_vocabulary',{p_access_token:token,p_words:words,p_expected_revision:before.revision});
   if(error)throw error;
   if(Number.isSafeInteger(Number(data))&&Number(data)>before.revision)return;
   throw Error('Invalid vocabulary revision');
  }catch(error){failure=error;}
  const latest=await read(),remote=latest.words.find(w=>key(w.word)===key(word));
  // An ambiguous committed write may already have succeeded. Preserve newer IPA.
  if(remote?.ipa.trim())return;
  if((failure as {code?:string})?.code!=='PT409')throw failure;
 }
 // Heavy concurrent editing: use the existing atomic deduplicating add instead.
 await addOnly();
}

/** Import a list into the student's private dictionary; existing nonempty fields win. */
export async function importVocabularyWords(client:SupabaseClient,token:string,incoming:Word[],lesson?:VocabularyLesson):Promise<number>{
 if(!token)throw Error('Missing student access token');
 const key=(value:string)=>value.trim().toLowerCase();
 const additions=incoming.filter(w=>w.word.trim()).map(w=>({word:w.word.trim(),ipa:formatIpa(w.ipa||''),translation:(w.translation||'').trim()}));
 if(additions.some(w=>w.word.length>300||w.ipa.length>500||w.translation.length>500))throw Error('Vocabulary entry too long');
 for(let attempt=0;attempt<3;attempt++){
  const {data,error}=await client.rpc('get_secure_student_vocabulary',{p_access_token:token});
  if(error)throw error;
  if(!Array.isArray(data?.words)||!Number.isSafeInteger(Number(data.revision)))throw Error('Invalid vocabulary response');
  const before=data.words as Word[],next=new Map(before.map(w=>[key(w.word),w]));
  for(const w of additions){const k=key(w.word),old=next.get(k);const merged:Word=old?{...old,ipa:old.ipa||w.ipa,translation:old.translation||w.translation}:w;if(lesson&&data.supportsLessonGroups===true)merged.lessons=mergeVocabularyLessons(old?.lessons,[lesson]);next.set(k,merged);}
  const words=[...next.values()];
  if(words.length>1000)throw Error('Vocabulary limit');
  if(JSON.stringify(words)===JSON.stringify(before))return additions.length;
  const {data:revision,error:saveError}=await client.rpc('save_secure_student_vocabulary',{p_access_token:token,p_words:words,p_expected_revision:Number(data.revision)});
  if(saveError?.code==='PT409')continue;
  if(saveError)throw saveError;
  if(!Number.isSafeInteger(Number(revision))||Number(revision)<=Number(data.revision))throw Error('Save not confirmed');
  return additions.length;
 }
 throw Error('Vocabulary revision conflict');
}
