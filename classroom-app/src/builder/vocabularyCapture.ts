import type {SupabaseClient} from '@supabase/supabase-js';
import {formatIpa,lookupIpa} from './lookupIpa.ts';
type Word={word:string;ipa:string;translation:string};
export type VocabularySource={kind:'lesson';ref:string;snapshotId:string}|{kind:'homework';ref:string};
export const vocabularyGroupsUnavailable=(error:unknown)=>(error as {code?:string})?.code==='PGRST202';
/** A missing RPC is the only compatibility fallback; denied/failed writes never fall back. */
async function captureSource(client:SupabaseClient,token:string,words:Word[],source?:VocabularySource){
 if(!source)return false;
 const unique=new Map<string,Word>();
 for(const w of words){const k=w.word.trim().toLowerCase();const old=unique.get(k);unique.set(k,old?{...old,ipa:old.ipa||w.ipa,translation:old.translation||w.translation}:w);}
 const {data,error}=await client.rpc('capture_secure_student_vocabulary_words',{p_access_token:token,p_words:[...unique.values()],p_source_kind:source.kind,p_source_ref:source.ref,p_snapshot_id:source.kind==='lesson'?source.snapshotId:null});
 if(vocabularyGroupsUnavailable(error))return false;
 if(error)throw error;
 if(!Number.isSafeInteger(Number(data))||data===null||Number(data)<1)throw Error('Invalid vocabulary revision');
 return true;
}
// Store the selected word even when the external dictionary has no British IPA.
// Only fill an empty transcription; never overwrite another device's edits.
export async function captureVocabularyWord(client:SupabaseClient,token:string,selection:string,lookup=lookupIpa,source?:VocabularySource){
 const word=selection.trim().replace(/\s+/g,' ');
 if(!token||!word||word.length>300)throw Error('Invalid vocabulary selection');
 const key=(value:string)=>value.trim().toLowerCase();
 const controller=new AbortController();
 let timer:ReturnType<typeof setTimeout>|undefined;
 let ipa='';
 try{
  ipa=formatIpa(await Promise.race([lookup(word,true,controller.signal),new Promise<string>(resolve=>{timer=setTimeout(()=>{controller.abort();resolve('');},7500);})]));
 }catch{}finally{clearTimeout(timer);controller.abort();}
 async function addOnly(){
  const {error}=await client.rpc('add_secure_student_vocabulary_word',{p_access_token:token,p_word:word});
  if(error)throw error;
 }
 if(await captureSource(client,token,[{word,ipa:ipa.length<=500?ipa:'',translation:''}],source))return;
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
export async function importVocabularyWords(client:SupabaseClient,token:string,incoming:Word[],source?:VocabularySource):Promise<number>{
 if(!token)throw Error('Missing student access token');
 const key=(value:string)=>value.trim().toLowerCase();
 const additions=incoming.filter(w=>w.word.trim()).map(w=>({word:w.word.trim(),ipa:formatIpa(w.ipa||''),translation:(w.translation||'').trim()}));
 if(additions.some(w=>w.word.length>300||w.ipa.length>500||w.translation.length>500))throw Error('Vocabulary entry too long');
 if(!additions.length)return 0;
 if(await captureSource(client,token,additions,source))return additions.length;
 for(let attempt=0;attempt<3;attempt++){
  const {data,error}=await client.rpc('get_secure_student_vocabulary',{p_access_token:token});
  if(error)throw error;
  if(!Array.isArray(data?.words)||!Number.isSafeInteger(Number(data.revision)))throw Error('Invalid vocabulary response');
  const before=data.words as Word[],next=new Map(before.map(w=>[key(w.word),w]));
  for(const w of additions){const k=key(w.word),old=next.get(k);next.set(k,old?{...old,ipa:old.ipa||w.ipa,translation:old.translation||w.translation}:w);}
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

/** Save one explicitly edited selection to the existing dictionary, keeping its source.
 * Source import preserves existing nonempty fields; an explicit translation edit uses
 * the existing optimistic revision guard and never overwrites a concurrent edit. */
export async function saveSelectedVocabulary(client:SupabaseClient,token:string,selection:string,translation:string,baseline:string,source?:VocabularySource,lookup=lookupIpa):Promise<void>{
 const word=selection.trim().replace(/\s+/g,' '),desired=translation.trim(),expected=baseline.trim();
 if(!token||!word||word.length>300||desired.length>500)throw Error('Invalid vocabulary selection');
 const key=(value:string)=>value.trim().toLowerCase();
 async function read(){
  const {data,error}=await client.rpc('get_secure_student_vocabulary',{p_access_token:token});
  if(error)throw error;
  if(!Array.isArray(data?.words)||!Number.isSafeInteger(Number(data.revision)))throw Error('Invalid vocabulary response');
  return {words:data.words as Word[],revision:Number(data.revision)};
 }
 const before=await read(),found=before.words.find(w=>key(w.word)===key(word));
 const old=found?.translation.trim()||'';
 if(old!==expected&&old!==desired)throw Error('Vocabulary revision conflict');
 let ipa=found?.ipa||'';
 if(!ipa.trim()){
  const controller=new AbortController();let timer:ReturnType<typeof setTimeout>|undefined;
  try{ipa=formatIpa(await Promise.race([lookup(word,true,controller.signal),new Promise<string>(resolve=>{timer=setTimeout(()=>{controller.abort();resolve('');},7500);})]));}
  catch{}finally{clearTimeout(timer);controller.abort();}
 }
 // An import cannot replace an existing translation, but records the current lesson/homework source.
 // Do not refill an existing translation that another device may have cleared.
 await importVocabularyWords(client,token,[{word,ipa:ipa.length<=500?ipa:'',translation:old?'':desired}],source);
 const latest=await read(),current=latest.words.find(w=>key(w.word)===key(word));
 if(!current)throw Error('Save not confirmed');
 if(current.translation.trim()===desired)return;
 if(current.translation.trim()!==expected)throw Error('Vocabulary revision conflict');
 const words=latest.words.map(w=>key(w.word)===key(word)?{...w,translation:desired}:w);
 const {data,error}=await client.rpc('save_secure_student_vocabulary',{p_access_token:token,p_words:words,p_expected_revision:latest.revision});
 if(error)throw error;
 if(!Number.isSafeInteger(Number(data))||Number(data)<=latest.revision)throw Error('Save not confirmed');
}
