import {ItemMenu,LibraryTools,titleOnOverflow,ToolIcon} from '../materials/LibraryTools';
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
  const previous=draftRef.current;
  draftRef.current=next;setDraft(next);setNotice('');
  if(keyRef.current&&(next||JSON.stringify(readDraft(keyRef.current))===JSON.stringify(previous))){
   setStorageWarning(!writeDraft(keyRef.current,next));
  }
 }
 async function load(){
  try{const {data,error}=await supabase.from('vocabulary_sets').select('id,name,pairs').order('name');if(error)throw error;setSets(data as VocabularySet[]);}
  catch{setError(t('game.setLoadError'));}
 }
 useEffect(()=>{
  let alive=true;
  async function init(){
   try{
    const {data,error}=await supabase.auth.getSession();if(!alive)return;
    const owner=data.session?.user.id;
    if(error||!owner)throw Error(t('payments.sessionExpired'));
    keyRef.current=draftKey(owner,wordsOnly);
    const saved=readDraft(keyRef.current);draftRef.current=saved;setDraft(saved);
    if(saved)setNotice(t('sets.restored'));
    await load();if(alive)setReady(true);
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
  if(!name||name.length>120){setError(t('sets.nameLength'));return;}
  if(pairs.length<2||pairs.length>100){setError(t('sets.size'));return;}
  const incomplete=current.pairs.map((p,i)=>({word:p[0].trim(),picture:p[1].trim(),row:i+1})).filter(p=>(p.word||p.picture)&&(!p.word||(!wordsOnly&&!p.picture)));if(incomplete.length){setError(t('sets.incomplete')+' · '+incomplete.map(p=>p.row).join(', '));return;}
  if(duplicates.size){setError(t('sets.duplicate')+' · '+[...duplicates].join(', '));return;}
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
    if(saved.name!==name||JSON.stringify(saved.pairs)!==JSON.stringify(pairs))throw Error(t('sets.conflict'));
   }
   if(!saved)throw Error(t('sets.conflict'));
   // Do not remove a newer draft from another view.
   if(JSON.stringify(readDraft(key))===submitted)writeDraft(key,null);
   if(keyRef.current!==key)return;
   draftRef.current=null;setDraft(null);setSets(old=>[...old.filter(s=>s.id!==saved!.id),saved!].sort((a,b)=>a.name.localeCompare(b.name)));
   setNotice(t('common.saved')+' · '+saved.name);setStorageWarning(false);
   if(play)onPlay?.(saved);
  }catch(e){if(keyRef.current===key)setError(t('sets.saveError')+' '+(e as Error).message);}
  finally{busyRef.current=false;if(keyRef.current===key)setBusy(false);}
 }
 const trash=useTrashMove('vocabulary',()=>void load());
 const [search,setSearch]=useState(''),[sortBySize,setSortBySize]=useState(false);
 const query=search.trim().toLocaleLowerCase();
 const listing=!draft;
 const visible=listing&&query?sets.filter(set=>set.name.toLocaleLowerCase().includes(query)||
  set.pairs.some(([word])=>word.toLocaleLowerCase().includes(query))):sets;
 const sorted=listing&&sortBySize?[...visible].sort((a,b)=>b.pairs.length-a.pairs.length):visible;
 const selected=sets.find(s=>s.id===draft?.id);
 const unchanged=!!selected&&draft?.name===selected.name&&JSON.stringify(draft.pairs)===JSON.stringify(selected.pairs);
 function start(next:Draft){
  setError('');setNotice('');
  if(next.id){draftRef.current=next;setDraft(next);}
  else changeDraft(next);
 }
 function close(){
  if(!unchanged&&!window.confirm(t('puzzle.discard')))return;
  changeDraft(null);setError('');setStorageWarning(false);
 }
 function play(){
  if(unchanged&&selected){changeDraft(null);onPlay?.(selected);}
  else void save(true);
 }
 const title=library?t('materials.vocabularySets'):t('game.sets');
 return <section className={listing?'vocab-library'+(library?'':' vocab-picker'):'vocab-sets'}>
 {listing?<LibraryTools title={title} count={sorted.length} search={search} onSearch={setSearch}
  actions={<button type="button" className="ml-new-material-icon" aria-label={t('puzzle.newSet')} title={t('puzzle.newSet')}
   disabled={!ready||busy} onClick={()=>start(fresh())}><ToolIcon kind="material"/></button>}
  active={sortBySize} options={<>
   <button type="button" aria-pressed={!sortBySize} onClick={()=>setSortBySize(false)}>{t('materials.sortName')}</button>
   <button type="button" aria-pressed={sortBySize} onClick={()=>setSortBySize(true)}>{t('materials.sortSize')}</button>
  </>}/>:<strong>{title}</strong>}
 {trash.notice}
 {!draft&&error&&<p role="alert">{error}</p>}
 {notice&&<p role="status">{notice}</p>}
 {storageWarning&&<p role="alert">{t('sets.storage')}</p>}
 {listing&&ready&&!error&&!sorted.length&&<p role="status">{query?t('common.notFound'):t('game.noSets')}</p>}
 {listing&&sorted.map(s=><div key={s.id} className="vocab-list-row">
  <button type="button" className="vocab-open" onClick={()=>start(s)}>
   <span onMouseEnter={titleOnOverflow}>{s.name}</span><small title={t('game.words')}>{s.pairs.length}</small>
  </button>
  <ItemMenu label={t('materials.actionsFor')+' '+s.name}>
   <button type="button" onClick={()=>start(s)}>{t('common.edit')}</button>
   <button type="button" onClick={()=>start({...s,id:'',insertId:crypto.randomUUID(),name:s.name+' ('+t('common.copy')+')'})}>{t('common.copy')}</button>
   <button type="button" className="ml-trash-danger" disabled={trash.busy} onClick={()=>trash.move(s.id)}>{t('trash.move')}</button>
  </ItemMenu>
 </div>)}
 {draft&&<>
  <fieldset disabled={busy} className="vocab-draft-fields">
   <input className="vocab-name" aria-label={t('puzzle.name')} placeholder={t('puzzle.name')} value={draft.name}
    onChange={e=>changeDraft({...draft,name:e.target.value})}/>
   {draft.pairs.map((p,i)=><div key={i} className="vocab-pair"
    data-incomplete={!!(p[0].trim()||p[1].trim())&&(!p[0].trim()||(!wordsOnly&&!p[1].trim()))||undefined}>
    <input aria-label={t('vocabulary.word')+' '+(i+1)} placeholder={t('sets.english')} value={p[0]} onChange={e=>change(i,0,e.target.value)}/>
    <EmojiPicker word={p[0]} value={p[1]} onChange={value=>change(i,1,value)}/>
    <button type="button" className="vocab-remove" aria-label={t('matching.deletePair')+' '+(i+1)}
     onClick={()=>changeDraft({...draft,pairs:draft.pairs.filter((_,k)=>k!==i)})}>×</button>
   </div>)}
   <small>{wordsOnly?t('sets.optional'):t('sets.hint')}</small>
   <div className="vocab-add"><button type="button" disabled={draft.pairs.length>=100}
    onClick={()=>changeDraft({...draft,pairs:[...draft.pairs,['','']]})}>+ {t('matching.addPair')}</button></div>
  </fieldset>
  <div className="vocab-footer">
   {error&&<p className="vocab-save-error" role="alert">{error}</p>}
   <button type="button" disabled={busy} onClick={close}>{t('common.cancel')}</button><span/>
   <button type="button" className={onPlay?'':'vocab-primary'} disabled={busy||unchanged} onClick={()=>void save(false)}>
    {busy?t('calendar.saving'):t('sets.save')}
   </button>
   {onPlay&&<button type="button" className="vocab-primary" disabled={busy} onClick={play}>
    {unchanged?t('puzzle.play'):t('sets.savePlay')}
   </button>}
  </div>
 </>}
 </section>;
}
