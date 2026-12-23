import {ItemMenu,LibraryTools,ToolIcon} from '../materials/LibraryTools';
import {useTrashMove} from '../materials/MaterialTrash';
import {t} from '../i18n';
import {useEffect,useRef,useState} from 'react';
import './vocabulary-sets.css';
import {EmojiPicker} from './EmojiPicker';
import {supabase} from '../supabase';
export type VocabularySet={id:string;name:string;pairs:string[][]};
type Draft=VocabularySet&{insertId?:string};
const draftKey=(owner:string,wordsOnly:boolean)=>'pp-vocabulary-draft:'+owner+':'+(wordsOnly?'words':'pairs');
function readDraft(key:string):Draft|null{
 try{
  const v=JSON.parse(localStorage.getItem(key)||'null');
  if(!v||typeof v.id!=='string'||typeof v.name!=='string'||!Array.isArray(v.pairs)||v.pairs.length>100||!v.pairs.every((p:unknown)=>Array.isArray(p)&&p.length===2&&p.every(x=>typeof x==='string')))return null;
  return v;
 }catch{return null;}
}
function writeDraft(key:string,value:Draft|null){
 try{if(value)localStorage.setItem(key,JSON.stringify(value));else localStorage.removeItem(key);return true;}catch{return false;}
}
export function VocabularySets({onPlay,wordsOnly=false,library=false}:{library?:boolean;onPlay?:(set:VocabularySet)=>void;wordsOnly?:boolean}){
 const [sets,setSets]=useState<VocabularySet[]>([]),[draft,setDraft]=useState<Draft|null>(null),[error,setError]=useState(''),[busy,setBusy]=useState(false),[ready,setReady]=useState(false),[storageWarning,setStorageWarning]=useState(false),[notice,setNotice]=useState('');
 const keyRef=useRef(''),draftRef=useRef<Draft|null>(null),busyRef=useRef(false);
 function changeDraft(next:Draft|null){
  draftRef.current=next;setDraft(next);setNotice('');
  if(keyRef.current)setStorageWarning(!writeDraft(keyRef.current,next));
 }
 async function load(){
  try{const {data,error}=await supabase.from('vocabulary_sets').select('id,name,pairs').order('name');if(error)throw error;setSets(data as VocabularySet[]);}
  catch(e){setError('Could not load sets: '+(e as Error).message);}
 }
 useEffect(()=>{
  let alive=true;
  async function init(){
   try{
    const {data,error}=await supabase.auth.getSession();if(!alive)return;
    const owner=data.session?.user.id;
    if(error||!owner)throw Error('Sign in again before editing vocabulary sets.');
    keyRef.current=draftKey(owner,wordsOnly);
    const saved=readDraft(keyRef.current);draftRef.current=saved;setDraft(saved);
    if(saved)setNotice('Unsaved draft restored from this browser.');
    setReady(true);await load();
   }catch(e){if(alive)setError((e as Error).message);}
  }
  void init();
  return()=>{alive=false;keyRef.current='';};
 },[wordsOnly]);
 const fresh=():Draft=>({id:'',insertId:crypto.randomUUID(),name:'',pairs:Array.from({length:5},()=>['',''])});
 function change(i:number,j:number,value:string){const old=draftRef.current;if(old&&!busyRef.current)changeDraft({...old,pairs:old.pairs.map((p,k)=>k===i?p.map((v,l)=>l===j?value:v):p)});}
 async function save(play:boolean){
  let current=draftRef.current;if(!current||busyRef.current||!keyRef.current)return;
  const name=current.name.trim(),pairs=current.pairs.map(p=>p.map(v=>v.trim())).filter(p=>p.some(Boolean)).map(p=>wordsOnly?[p[0],p[1]||'🔤']:p);
  const seen=new Set<string>(),duplicates=new Set<string>();for(const p of pairs){const word=p[0].toLowerCase();if(seen.has(word))duplicates.add(p[0]);seen.add(word);}
  if(!name||name.length>120){setError('Enter a set name (1–120 characters).');return;}
  if(pairs.length<2||pairs.length>100){setError('Enter between 2 and 100 words.');return;}
  const incomplete=current.pairs.map((p,i)=>({word:p[0].trim(),picture:p[1].trim(),row:i+1})).filter(p=>(p.word||p.picture)&&(!p.word||(!wordsOnly&&!p.picture)));if(incomplete.length){setError('Complete these rows: '+incomplete.map(p=>p.row+' ('+(p.word?'missing picture for '+p.word:'missing English word')+')').join(', ')+'.');return;}
  if(duplicates.size){setError('Duplicate words: '+[...duplicates].join(', ')+'. Remove duplicates before saving.');return;}
  if(!current.id&&!current.insertId){current={...current,insertId:crypto.randomUUID()};changeDraft(current);}
  const key=keyRef.current;const submitted=JSON.stringify(current);
  busyRef.current=true;setBusy(true);setError('');setNotice('');
  try{
   const query=current.id?supabase.from('vocabulary_sets').update({name,pairs}).eq('id',current.id):supabase.from('vocabulary_sets').upsert({id:current.insertId,name,pairs},{onConflict:'id',ignoreDuplicates:true});
   const result=await query.select('id,name,pairs').maybeSingle();if(result.error)throw result.error;
   let saved=result.data as VocabularySet|null;
   if(!saved&&!current.id){
    const found=await supabase.from('vocabulary_sets').select('id,name,pairs').eq('id',current.insertId).single();if(found.error)throw found.error;
    saved=found.data as VocabularySet;
    if(saved.name!==name||JSON.stringify(saved.pairs)!==JSON.stringify(pairs))throw Error('A different version of this set was already saved. Your draft is retained.');
   }
   if(!saved)throw Error('Set was not saved. It may have been deleted.');
   // Do not remove a newer draft from another view.
   if(JSON.stringify(readDraft(key))===submitted)writeDraft(key,null);
   if(keyRef.current!==key)return;
   draftRef.current=null;setDraft(null);setSets(old=>[...old.filter(s=>s.id!==saved!.id),saved!].sort((a,b)=>a.name.localeCompare(b.name)));
   setNotice('Set saved · '+saved.pairs.length+' words');setStorageWarning(false);
   if(play)onPlay?.(saved);
  }catch(e){if(keyRef.current===key)setError('Set not saved. Your draft is retained. '+(e as Error).message);}
  finally{busyRef.current=false;if(keyRef.current===key)setBusy(false);}
 }
 const trash=useTrashMove('vocabulary',()=>void load());
 const [search,setSearch]=useState(''),[sortBySize,setSortBySize]=useState(false);
 const query=search.trim().toLocaleLowerCase();
 const listing=library&&!draft;
 const visible=listing&&query?sets.filter(set=>set.name.toLocaleLowerCase().includes(query)||
  set.pairs.some(([word])=>word.toLocaleLowerCase().includes(query))):sets;
 const sorted=listing&&sortBySize?[...visible].sort((a,b)=>b.pairs.length-a.pairs.length):visible;
 function start(next:Draft){setError('');changeDraft(next);}
 return <section className={listing?'vocab-library':'vocab-sets'}>
 {listing?<LibraryTools title={t('materials.vocabularySets')} count={sorted.length} search={search} onSearch={setSearch}
  actions={<button type="button" aria-label={t('puzzle.newSet')} title={t('puzzle.newSet')} disabled={!ready||busy} onClick={()=>start(fresh())}><ToolIcon kind="material"/></button>}
  active={sortBySize} options={<>
   <button type="button" aria-pressed={!sortBySize} onClick={()=>setSortBySize(false)}>{t('materials.sortName')}</button>
   <button type="button" aria-pressed={sortBySize} onClick={()=>setSortBySize(true)}>{t('materials.sortSize')}</button>
  </>}/>:library?<strong>{t('materials.vocabularySets')}</strong>:
  <div className="vocab-heading"><strong>My sets</strong><button className="vocab-primary" disabled={!ready||!!draft||busy} onClick={()=>start(fresh())}>+ Create set</button></div>}
 {trash.notice}{!draft&&error&&<p role="alert">{error}</p>}{notice&&<p role="status">{notice}</p>}{storageWarning&&<p role="alert">Local draft storage is unavailable. Keep this panel open until saving succeeds.</p>}
 {listing&&query&&!sorted.length&&<p role="status">{t('common.notFound')}</p>}
 {!draft&&sorted.map(s=>{
  const copy=()=>start({...s,id:'',insertId:crypto.randomUUID(),name:s.name+' (copy)'});
  const move=<button type="button" className="ml-trash-danger" disabled={trash.busy} onClick={()=>trash.move(s.id)}>{t('trash.move')}</button>;
  return <div key={s.id} className="vocab-list-row">
   {listing?<><button type="button" className="vocab-open" title={s.name} onClick={()=>start(s)}><span>{s.name}</span><small title={t('game.words')}>{s.pairs.length}</small></button>
    <ItemMenu label={t('materials.actionsFor')+' '+s.name}>
     <button type="button" onClick={()=>start(s)}>{t('common.edit')}</button>
     <button type="button" onClick={copy}>{t('common.copy')}</button>
     {move}
    </ItemMenu></>:<>
    {onPlay?<button onClick={()=>onPlay(s)}>{s.name} · {s.pairs.length}</button>:<strong>{s.name} · {s.pairs.length}</strong>}
    <button onClick={()=>start(s)}>Edit</button><button onClick={copy}>Copy</button>{move}
   </>}
  </div>;
 })}
 {draft&&<><fieldset disabled={busy} className="vocab-draft-fields"><input className="vocab-name" aria-label="Set name" placeholder="Set name" value={draft.name} onChange={e=>changeDraft({...draft,name:e.target.value})}/>{wordsOnly?<label>Words (one per line)<textarea rows={7} value={draft.pairs.map(p=>p[0]).join('\n')} onChange={e=>changeDraft({...draft,pairs:e.target.value.split('\n').map(w=>[w,draft.pairs.find(p=>p[0]===w)?.[1]||''])})}/></label>:<>{draft.pairs.map((p,i)=><div key={i} className="vocab-pair" data-incomplete={!!(p[0].trim()||p[1].trim())&&(!p[0].trim()||!p[1].trim())||undefined}><input aria-label={'Word '+(i+1)} placeholder="English word" value={p[0]} onChange={e=>change(i,0,e.target.value)}/><EmojiPicker word={p[0]} value={p[1]} onChange={value=>change(i,1,value)}/><button className="vocab-remove" aria-label="Remove pair" onClick={()=>changeDraft({...draft,pairs:draft.pairs.filter((_,k)=>k!==i)})}>×</button></div>)}<small>Choose a picture for each word. Empty rows are ignored.</small><div className="vocab-add"><button disabled={draft.pairs.length>=100} onClick={()=>changeDraft({...draft,pairs:[...draft.pairs,['','']]})}>+ Add pair</button></div></>}</fieldset><div className="vocab-footer">{error&&<p className="vocab-save-error" role="alert">{error}</p>}<button disabled={busy} onClick={()=>{if(window.confirm('Discard this unsaved draft?')){changeDraft(null);setError('');}}}>Cancel</button><span/><button className="vocab-primary" disabled={busy} onClick={()=>void save(false)}>{busy?'Saving…':'Save set'}</button>{onPlay&&<button className="vocab-primary" disabled={busy} onClick={()=>void save(true)}>Save & Play</button>}</div></>}
 </section>;
}
