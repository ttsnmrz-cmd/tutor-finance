import type {SupabaseClient} from '@supabase/supabase-js';
import {formatIpa,lookupIpa} from './lookupIpa.ts';
type Word={word:string;ipa:string;translation:string};
// Store the selected word even when the external dictionary has no British IPA.
// Only fill an empty transcription; never overwrite another device's edits.
export async function captureVocabularyWord(client:SupabaseClient,token:string,selection:string,lookup=lookupIpa){
 const word=selection.trim().replace(/\s+/g,' ');
 if(!token||!word||word.length>300)throw Error('Invalid vocabulary selection');
 const key=(value:string)=>value.trim().toLowerCase();
 const controller=new AbortController();
 let timer:ReturnType<typeof setTimeout>|undefined;
 let ipa='';
 try{
  ipa=formatIpa(await Promise.race([lookup(word,true,controller.signal),new Promise<string>(resolve=>{timer=setTimeout(()=>{controller.abort();resolve('');},3500);})]));
 }catch{}finally{clearTimeout(timer);controller.abort();}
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
