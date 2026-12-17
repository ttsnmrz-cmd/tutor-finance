import type {SupabaseClient} from '@supabase/supabase-js';
import type {VocabularySource} from './vocabularyCapture';

export type TranslationLanguage='ru'|'pl'|'en';
export type Meaning={id:string;ipa:string;translation:string;definition:string;example:string;pos:string;level:string;language:string;sourceSenseId:string};
type LegacyWord={word:string;ipa:string;translation:string};
export type MeaningDocument={revision:number;words:LegacyWord[];meaningGroups:Record<string,Meaning[]>;learningLanguage?:string|null;nativeLanguage?:TranslationLanguage|null};
export type ReferenceRow={id:string;word:string;pos:string;kind:'definition'|'translation_context'|'translation_only';definition:string;context:string;ipa:string;learningLanguage?:'en'|'pl';translations:{en?:string[];ru:string[];pl:string[]};levels:string[];example?:string};
export type Suggestion={key:string;context:string;meaning:Omit<Meaning,'id'>};
export const wordKey=(s:string)=>s.trim().toLowerCase();
export const referenceKey=(s:string)=>wordKey(s.normalize('NFC')).replace(/\s+/gu,' ').replaceAll('ß','ss').replaceAll('ς','σ');
const validLevel=(s:string)=>['','A1','A2','B1','B2','C1','C2'].includes(s);
const fieldLimits={id:36,ipa:500,translation:500,definition:2000,example:2000,pos:80,level:2,language:2,sourceSenseId:200};
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const object=(x:unknown):x is Record<string,unknown>=>!!x&&typeof x==='object'&&!Array.isArray(x);
const string=(x:unknown,max:number):x is string=>typeof x==='string'&&x.length<=max;
export function validMeaning(x:unknown):x is Meaning{
 return object(x)&&Object.entries(fieldLimits).every(([k,n])=>string(x[k],n))&&Object.keys(x).length===Object.keys(fieldLimits).length&&uuid.test(String(x.id))&&validLevel(String(x.level))&&['','en','ru','pl'].includes(String(x.language));
}
export function blankMeaning(language:string,ipa='',id=crypto.randomUUID()):Meaning{return {id,ipa,translation:'',definition:'',example:'',pos:'',level:'',language,sourceSenseId:''};}
export function parseMeaningDocument(value:unknown):MeaningDocument{
 if(!object(value)||!Number.isSafeInteger(value.revision)||Number(value.revision)<0||!Array.isArray(value.words)||!object(value.meaningGroups))throw Error('Invalid vocabulary response');
 const words:LegacyWord[]=value.words.map(w=>{if(!object(w)||!string(w.word,300)||!w.word.trim()||!string(w.ipa,500)||!string(w.translation,500))throw Error('Invalid vocabulary word');return {word:w.word,ipa:w.ipa,translation:w.translation};});
 const keys=new Set(words.map(w=>wordKey(w.word)));if(keys.size!==words.length)throw Error('Duplicate word');
 const groups:Record<string,Meaning[]>=Object.create(null),ids=new Set<string>();
 for(const [k,g] of Object.entries(value.meaningGroups)){
  const w=words.find(w=>wordKey(w.word)===k);
  if(!w||!Array.isArray(g)||!g.length||g.length>50||!g.every(validMeaning)||g[0].ipa!==w.ipa||g[0].translation!==w.translation)throw Error('Invalid meaning group');
  for(const m of g){if(ids.has(m.id))throw Error('Duplicate meaning ID');ids.add(m.id);}
  groups[k]=g.map(m=>({...m}));
 }
 const nativeLanguage=value.nativeLanguage;if(nativeLanguage!==undefined&&nativeLanguage!==null&&!['ru','pl','en'].includes(String(nativeLanguage)))throw Error('Invalid native language');
 return {revision:Number(value.revision),words,meaningGroups:groups,...(typeof value.learningLanguage==='string'?{learningLanguage:value.learningLanguage}:{}),...(nativeLanguage===undefined?{}:{nativeLanguage:nativeLanguage as TranslationLanguage|null})};
}
export function initialMeanings(doc:MeaningDocument,word:string):Meaning[]{
 const k=wordKey(word),group=Object.hasOwn(doc.meaningGroups,k)?doc.meaningGroups[k]:undefined;if(group)return group.map(m=>({...m}));
 const old=doc.words.find(w=>wordKey(w.word)===k);
 return old?[{...blankMeaning('',old.ipa),translation:old.translation}]:[];
}
export function meaningKey(m:Pick<Meaning,'language'|'translation'|'definition'|'pos'>){return JSON.stringify([m.language,m.translation.trim().toLowerCase(),m.definition.trim().toLowerCase(),m.pos.trim().toLowerCase()]);}
/** Remove Russian dictionary stress marks, not the letters ё/й or Polish diacritics. */
export function plainTranslation(value:string):string{return value.normalize('NFC').replace(/(\p{Script=Cyrillic})\u0301/gu,'$1');}
export function suggestions(rows:ReferenceRow[],language:TranslationLanguage):Suggestion[]{
 const result:Suggestion[]=[];
 for(const row of rows){
  const translations=[...new Set((row.translations[language]??[]).map(plainTranslation).filter(v=>v.trim()))];
  const values=translations.length?translations:row.kind==='definition'?['']:[];
  for(const translation of values){
   const meaning={ipa:row.ipa,translation,definition:row.kind==='definition'?row.definition:'',example:row.kind==='definition'?(row.example??''):'',pos:row.pos,level:row.levels.length===1?row.levels[0]:'',language,sourceSenseId:row.id};
   result.push({key:JSON.stringify([row.id,language,translation]),context:row.kind==='translation_context'?row.context:'',meaning});
  }
 }
 return result;
}
// Untagged format-2 audit rows are English. Unconfigured profiles retain legacy lookup.
export function studyRows(rows:ReferenceRow[],study?:string|null){
 return study?rows.filter(row=>(row.learningLanguage??'en')===study):rows;
}
/** Translate only to the learner's configured language; unconfigured profiles use English definitions. */
export function profileTranslationLanguage(doc:MeaningDocument|null):TranslationLanguage{return doc?.nativeLanguage??'en';}
export function groupSuggestionsByPos(items:Suggestion[]){
 const groups=new Map<string,Suggestion[]>();
 for(const item of items){const pos=item.meaning.pos.trim();const group=groups.get(pos)??[];group.push(item);groups.set(pos,group);}
 return [...groups].map(([pos,items])=>({pos,items}));
}
export function parseReferenceRows(data:unknown,word:string):ReferenceRow[]{
 if(!object(data))throw Error('Invalid reference shard');
 const k=referenceKey(word);if(!Object.hasOwn(data,k))return [];
 const rows=data[k];if(!Array.isArray(rows)||rows.length>3000)throw Error('Invalid reference rows');
 const ids=new Set<string>();
 for(const r of rows){
  if(!object(r)||!string(r.id,200)||!r.id||ids.has(r.id)||!string(r.word,300)||referenceKey(r.word)!==k||!string(r.pos,80)||!string(r.ipa,500)||!string(r.definition,2000)||!string(r.context,2000)||r.example!==undefined&&(!string(r.example,2000)||r.kind!=='definition'&&r.example!=='')||!['definition','translation_context','translation_only'].includes(String(r.kind))||!object(r.translations)||(r.learningLanguage!==undefined&&!['en','pl'].includes(String(r.learningLanguage)))||!(r.translations.en===undefined?['ru','pl']:['ru','pl','en']).every(l=>Array.isArray((r.translations as Record<string,unknown>)[l])&&((r.translations as Record<string,unknown>)[l] as unknown[]).every(v=>string(v,500)))||!Array.isArray(r.levels)||!r.levels.every(l=>typeof l==='string'&&validLevel(l))||r.kind!=='definition'&&r.definition!=='')throw Error('Invalid reference row');
  ids.add(r.id);
 }
 return rows as ReferenceRow[];
}
export function uniqueIpa(rows:ReferenceRow[]){
 const choices=new Set(rows.map(r=>r.ipa.trim()).filter(Boolean));
 return choices.size===1?[...choices][0]:'';
}
/** One bounded same-origin static shard per lookup. No token, query text or third-party calls. */
export function createReferenceLookup(basePath:string,fetcher:typeof fetch=fetch){
 const base=new URL(basePath,location.origin);if(base.origin!==location.origin||base.search||base.hash||!base.pathname.endsWith('/'))throw Error('Invalid reference path');
 const cache=new Map<string,unknown>();
 return async(word:string,signal:AbortSignal):Promise<ReferenceRow[]>=>{
  const k=referenceKey(word);if(!k||k.length>300||k==='_credits')return [];
  const digest=new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(k)));
  const shard=Array.from(digest.slice(0,2),x=>x.toString(16).padStart(2,'0')).join('').slice(0,3);
  if(signal.aborted)throw new DOMException('Aborted','AbortError');
  if(cache.has(shard))return parseReferenceRows(cache.get(shard),word);
  const response=await fetcher(new URL(shard+'.json',base),{signal,credentials:'omit',referrerPolicy:'no-referrer',redirect:'error'});
  if(response.status===404)return [];
  if(!response.ok)throw Error('Reference unavailable');
  const raw=await response.text();if(raw.length>262144)throw Error('Reference shard too large');
  const data:unknown=JSON.parse(raw),rows=parseReferenceRows(data,word);
  if(!signal.aborted){if(cache.size>=32)cache.delete(cache.keys().next().value!);cache.set(shard,data);}
  return rows;
 };
}
export async function readMeaningDocument(client:SupabaseClient,token:string):Promise<MeaningDocument>{
 const {data,error}=await client.rpc('get_secure_student_vocabulary_v2',{p_access_token:token});if(error)throw error;
 return parseMeaningDocument(data);
}
export async function saveMeaningGroup(client:SupabaseClient,token:string,word:string,meanings:Meaning[],revision:number,source?:VocabularySource){
 word=word.trim();
 if(!word||word.length>300||!meanings.length||meanings.length>50||!meanings.every(validMeaning)||new Set(meanings.map(meaningKey)).size!==meanings.length||!Number.isSafeInteger(revision)||revision<0)throw Error('Invalid meaning group');
 const {data,error}=await client.rpc('save_secure_student_vocabulary_meanings',{p_access_token:token,p_word:word,p_meanings:meanings,p_expected_revision:revision,p_source_kind:source?.kind??null,p_source_ref:source?.ref??null,p_snapshot_id:source?.kind==='lesson'?source.snapshotId:null});
 if(error)throw error;
 if(data===null||!Number.isSafeInteger(Number(data))||Number(data)<revision)throw Error('Save not confirmed');
 return Number(data);
}

/** Explicit deletion is separate from quick-add save; no accidental empty group. */
export async function deleteMeaningGroup(client:SupabaseClient,token:string,word:string,revision:number){
 if(!word.trim()||!Number.isSafeInteger(revision)||revision<0)throw Error('Invalid deletion');
 const {data,error}=await client.rpc('save_secure_student_vocabulary_meanings',{p_access_token:token,p_word:word,p_meanings:[],p_expected_revision:revision,p_source_kind:null,p_source_ref:null,p_snapshot_id:null});
 if(error)throw error;
 if(data===null||!Number.isSafeInteger(Number(data))||Number(data)<=revision)throw Error('Delete not confirmed');
 return Number(data);
}
/** Keep the old bulk-import contract for simple cards. Never modify a rich projection. */
export function mergeLegacyBulk(doc:MeaningDocument,incoming:LegacyWord[]){
 const words=doc.words.map(w=>({...w})),positions=new Map(words.map((w,i)=>[wordKey(w.word),i]));
 let protectedWords=0;const skipped=new Set<string>();
 for(const w of incoming){
  const k=wordKey(w.word);if(!k||w.word.length>300||w.ipa.length>500||w.translation.length>500)throw Error('Invalid bulk entry');
  if(Object.hasOwn(doc.meaningGroups,k)){if(!skipped.has(k)){skipped.add(k);protectedWords++;}continue;}
  const i=positions.get(k);
  if(i===undefined){positions.set(k,words.length);words.push({...w});}
  else{const old=words[i];words[i]={...old,ipa:old.ipa||w.ipa,translation:old.translation||w.translation};}
 }
 if(words.length>1000)throw Error('Vocabulary limit');
 return {words,protectedWords};
}
export async function saveLegacyBulk(client:SupabaseClient,token:string,doc:MeaningDocument,incoming:LegacyWord[]){
 const result=mergeLegacyBulk(doc,incoming);
 if(JSON.stringify(result.words)===JSON.stringify(doc.words))return {...result,revision:doc.revision};
 const {data,error}=await client.rpc('save_secure_student_vocabulary',{p_access_token:token,p_words:result.words,p_expected_revision:doc.revision});
 if(error)throw error;
 if(data===null||!Number.isSafeInteger(Number(data))||Number(data)<=doc.revision)throw Error('Save not confirmed');
 return {...result,revision:Number(data)};
}

/** Display only: keep the original transcription in storage and never double-wrap it. */
export function displayVocabularyIpa(ipa:string):string{
 const value=ipa.trim().replace(/ɹ/g,'r').replace(/ɛ/g,'e').replace(/\./g,'').replace(/[͜͡]/g,'');
 if(!value)return '';
 if(value.startsWith('[')&&value.endsWith(']'))return value;
 if(value.startsWith('/')&&value.endsWith('/')){
  const converted=value.replace(/\/([^/]+)\//gu,'[$1]');
  if(converted.startsWith('[')&&converted.endsWith(']'))return converted;
 }
 return '['+value+']';
}
