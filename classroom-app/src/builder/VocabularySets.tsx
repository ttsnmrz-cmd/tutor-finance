import {ItemMenu,LibraryTools,titleOnOverflow,ToolIcon} from '../materials/LibraryTools';
import {useTrashMove} from '../materials/MaterialTrash';
import {t,useLanguage} from '../i18n';
import {useEffect,useRef,useState} from 'react';
import './vocabulary-sets.css';
import {VocabularyFields} from './VocabularyFields';
import {GameFilters,GameSelect,anyScope,audienceName,matchesScope,type Scope} from './GameFilters';
import {byLevel,columns,combine,properties,vocabularyHref,type VocabularySet} from './vocabularyModel';
export type {VocabularySet} from './vocabularyModel';
import {supabase} from '../supabase';

type Draft=VocabularySet&{insertId?:string};
const draftKey=(owner:string)=>'pp-vocabulary-draft:'+owner+':pairs';
function readDraft(key:string):Draft|null{
 try{
  const v=JSON.parse(localStorage.getItem(key)||'null');
  if(!v||typeof v.id!=='string'||typeof v.name!=='string'||!Array.isArray(v.pairs)||v.pairs.length>2000||!v.pairs.every((p:unknown)=>Array.isArray(p)&&(p.length===2||p.length===3)&&p.every(x=>typeof x==='string')))return null;
  return v;
 }catch{return null;}
}
function writeDraft(key:string,value:Draft|null){
 try{if(value)localStorage.setItem(key,JSON.stringify(value));else localStorage.removeItem(key);return true;}catch{return false;}
}
export function VocabularySets({onPlay,initialIds=[],library=false,scope,pickerOnly=false,editId,presets=[]}:{
 presets?:VocabularySet[];pickerOnly?:boolean;editId?:string;scope?:Scope;library?:boolean;onPlay?:(set:VocabularySet,originals:VocabularySet[])=>void;initialIds?:string[]
}){
 const lang=useLanguage();
 const [chosen,choose]=useState(initialIds);
 const [resume,setResume]=useState<Draft|null>(null);
 const [savedSets,setSets]=useState<VocabularySet[]>([]),[draft,setDraft]=useState<Draft|null>(null),[error,setError]=useState(''),[busy,setBusy]=useState(false),[ready,setReady]=useState(false),[storageWarning,setStorageWarning]=useState(false),[notice,setNotice]=useState('');
 const sets=[...presets,...savedSets];
 const keyRef=useRef(''),draftRef=useRef<Draft|null>(null),busyRef=useRef(false);
 function changeDraft(next:Draft|null){
  const previous=draftRef.current;
  draftRef.current=next;setDraft(next);setNotice('');
  if(keyRef.current&&(next||JSON.stringify(readDraft(keyRef.current))===JSON.stringify(previous))){
   setStorageWarning(!writeDraft(keyRef.current,next));
  }
 }
 const request=useRef(0);
 async function load(){
  const generation=++request.current;
  try{const {data,error}=await supabase.from('vocabulary_sets').select(columns).order('name');if(generation!==request.current)return;if(error)throw error;setError('');setSets((data??[]) as VocabularySet[]);}
  catch{if(generation===request.current)setError(t('game.setLoadError'));}
 }
 useEffect(()=>{
  let alive=true;
  async function init(){
   try{
    const {data,error}=await supabase.auth.getSession();if(!alive)return;
    const owner=data.session?.user.id;
    if(error||!owner)throw Error(t('payments.sessionExpired'));
    keyRef.current=draftKey(owner);
    // Keep an unfinished draft from the former words-only Code editor recoverable.
    const legacy='pp-vocabulary-draft:'+owner+':words';
    if(!readDraft(keyRef.current)&&readDraft(legacy))keyRef.current=legacy;
    setResume(readDraft(keyRef.current));
    await load();if(alive)setReady(true);
   }catch(e){if(alive)setError((e as Error).message);}
  }
  void init();
  return()=>{alive=false;keyRef.current='';};
 },[]);
 useEffect(()=>{
  if(!pickerOnly||!ready)return;
  const refresh=()=>void load();
  const saved=(event:StorageEvent)=>{
   if(event.key===keyRef.current+':saved')refresh();
  };
  window.addEventListener('storage',saved);
  window.addEventListener('focus',refresh);
  return()=>{
   window.removeEventListener('storage',saved);
   window.removeEventListener('focus',refresh);
  };
 },[pickerOnly,ready]);
 const opened=useRef(false);
 useEffect(()=>{
  if(!library||!editId||!ready||opened.current||error)return;
  opened.current=true;
  const target=sets.find(s=>s.id===editId);
  if(!target){setError(t('common.notFound'));return;}
  start(resume?.id===editId?resume:target);
 },[library,editId,ready,sets,error]);
 const fresh=():Draft=>({id:'',insertId:crypto.randomUUID(),name:'',pairs:Array.from({length:5},()=>['','',''])});
 async function save(){
  let current=draftRef.current;if(!current||busyRef.current||!keyRef.current)return;
  const name=current.name.trim(),pairs=current.pairs.map(p=>p.map(v=>v.trim())).filter(p=>p.some(Boolean));
  const seen=new Set<string>(),duplicates=new Set<string>();for(const p of pairs){const word=p[0].toLowerCase();if(seen.has(word))duplicates.add(p[0]);seen.add(word);}
  if(!name||name.length>120){setError(t('sets.nameLength'));return;}
  if(pairs.length<2||pairs.length>100){setError(t('sets.size'));return;}
  const incomplete=current.pairs.map((p,i)=>({word:p[0].trim(),picture:p[1].trim()||p[2]?.trim(),row:i+1})).filter(p=>(p.word||p.picture)&&!p.word);if(incomplete.length){setError(t('sets.incomplete')+' · '+incomplete.map(p=>p.row).join(', '));return;}
  if(duplicates.size){setError(t('sets.duplicate')+' · '+[...duplicates].join(', '));return;}
  if(!current.id&&!current.insertId){current={...current,insertId:crypto.randomUUID()};changeDraft(current);}
  const meta=properties(current);
  const values={name,pairs,properties:{...meta,study:meta.study.trim(),translation:meta.translation.trim()}};
  const key=keyRef.current;const submitted=JSON.stringify(current);
  busyRef.current=true;setBusy(true);setError('');setNotice('');
  try{
   const query=current.id?supabase.from('vocabulary_sets').update(values).eq('id',current.id):supabase.from('vocabulary_sets').upsert({id:current.insertId,...values},{onConflict:'id',ignoreDuplicates:true});
   const result=await query.select(columns).maybeSingle();if(result.error)throw result.error;
   let saved=result.data as VocabularySet|null;
   if(!saved&&!current.id){
    const found=await supabase.from('vocabulary_sets').select(columns).eq('id',current.insertId).single();if(found.error)throw found.error;
    saved=found.data as VocabularySet;
    if(saved.name!==name||JSON.stringify(saved.pairs)!==JSON.stringify(pairs))throw Error(t('sets.conflict'));
   }
   if(!saved)throw Error(t('sets.conflict'));
   // Notify other tabs without sharing any vocabulary or changing the lesson snapshot.
   try{localStorage.setItem(key+':saved',String(Date.now()));}catch{/* Refresh on focus instead. */}
   // Do not remove a newer draft from another view.
   if(JSON.stringify(readDraft(key))===submitted)writeDraft(key,null);
   if(keyRef.current!==key)return;
   draftRef.current=null;setDraft(null);setSets(old=>[...old.filter(s=>s.id!==saved!.id),saved!].sort((a,b)=>a.name.localeCompare(b.name)));
   setNotice(t('common.saved')+' · '+saved.name);setStorageWarning(false);
   setResume(readDraft(key));
   if(onPlay)choose(old=>[...new Set([...old,saved!.id])]);
  }catch(e){if(keyRef.current===key)setError(t('sets.saveError')+' '+(e as Error).message);}
  finally{busyRef.current=false;if(keyRef.current===key)setBusy(false);}
 }
 const trash=useTrashMove('vocabulary',()=>void load());
 const [search,setSearch]=useState('');
 const [filters,setFilters]=useState<Record<string,string>>({});
 const [localScope,setLocalScope]=useState(anyScope);
 const applied=scope??localScope;
 const [sort,setSort]=useState('name');
 const selected=sets.find(s=>s.id===draft?.id);
 const unchanged=!!selected&&JSON.stringify(selected)===JSON.stringify(draft);
 function start(next:Draft){
  if(resume&&resume!==next){
   if(!window.confirm(t('puzzle.discard')))return;
   writeDraft(keyRef.current,null);
  }
  setResume(null);setError('');setNotice('');
  if(next.id){draftRef.current=next;setDraft(next);}
  else changeDraft(next);
 }
 function close(){
  if(!unchanged&&!window.confirm(t('puzzle.discard')))return;
  changeDraft(null);setError('');setStorageWarning(false);setResume(readDraft(keyRef.current));
 }
 const title=library?t('materials.vocabularySets'):t('game.sets');
 if(draft)return <section className="vocab-sets">
  {library?<nav className="ml-breadcrumbs" aria-label={t('materials.breadcrumbs')}>
   <button type="button" disabled={busy} onClick={close}>{title}</button>
   <span><i aria-hidden="true">›</i> <span aria-current="page">{draft.name.trim()||t('puzzle.newSet')}</span></span>
  </nav>:<strong>{title}</strong>}
  {storageWarning&&<p role="alert">{t('sets.storage')}</p>}
  <VocabularyFields set={draft} patch={p=>changeDraft({...draft,...p})} busy={busy} uploading={setBusy} report={setError}/>
  <div className="vocab-footer">
   {error&&<p className="vocab-save-error" role="alert">{error}</p>}
   <button type="button" disabled={busy} onClick={close}>{t('common.cancel')}</button><span/>
   <button type="button" className="vocab-primary" disabled={busy||unchanged} onClick={()=>void save()}>
    {busy?t('calendar.saving'):t('sets.save')}
   </button>
  </div>
 </section>;
 const query=search.trim().toLocaleLowerCase();
 const {study,translation,tag}=filters;
 const visible=sets.filter(s=>{
  const p=properties(s);
  return matchesScope(applied,p.audience,p.levels)&&
   (!study||study===p.study)&&(!translation||translation===p.translation)&&(!tag||p.tags.includes(tag))&&
   (!query||[s.name,...p.tags,...s.pairs.flatMap(([w,,tr])=>[w,tr||''])].some(v=>v.toLocaleLowerCase().includes(query)));
 });
 const date=(s:VocabularySet)=>Date.parse(s.updated_at||s.created_at||'')||0;
 visible.sort((a,b)=>(sort==='date'?date(b)-date(a):sort==='level'?byLevel(a)-byLevel(b):0)||a.name.localeCompare(b.name,lang));
 const selection=chosen.flatMap(id=>sets.filter(s=>s.id===id));
 function toggle(id:string){choose(old=>old.includes(id)?old.filter(k=>k!==id):[...old,id]);}
 function filter(key:string,label:string,values:string[]){
  const items:[string,string][]=[['',t('sets.any')],...[...new Set(values.filter(Boolean))].map((v):[string,string]=>[v,v])];
  return <div>{label}<GameSelect label={label} value={filters[key]||''} items={items}
   onChange={v=>setFilters({...filters,[key]:v})}/></div>;
 }
 const plural=new Intl.PluralRules(lang);
 function count(n:number){
  const form=plural.select(n);
  return n+' '+(form==='one'?t('sets.wordOne'):form==='few'?t('sets.wordFew'):t('sets.wordMany'));
 }
 return <section className={'vocab-library'+(library?'':' vocab-picker')}>
  <LibraryTools title={title} count={visible.length} search={search} onSearch={setSearch}
   actions={!pickerOnly&&<button type="button" className="ml-new-material-icon" aria-label={t('puzzle.newSet')} title={t('puzzle.newSet')}
    disabled={!ready||busy} onClick={()=>start(fresh())}><ToolIcon kind="material"/></button>}
   active={sort!=='name'||Object.values(filters).some(Boolean)} options={<>
    {filter('study',t('sets.learn'),sets.map(s=>properties(s).study))}
    {filter('translation',t('vocabulary.translationLanguage'),sets.map(s=>properties(s).translation))}
    {filter('tag',t('sets.tags'),sets.flatMap(s=>properties(s).tags))}
    <GameSelect label={t('materials.sort')} value={sort} onChange={setSort}
     items={[['name',t('materials.sortName')],['level',t('sets.byLevel')],['date',t('materials.sortUpdated')]]}/>
    <button type="button" onClick={()=>{setFilters({});setSort('name');setLocalScope(anyScope);}}>{t('common.reset')}</button>
   </>}/>
  {!scope&&<GameFilters scope={localScope} onChange={setLocalScope}/>}
  {trash.notice}
  {!pickerOnly&&resume&&<button type="button" className="vs-resume" onClick={()=>start(resume)}>{t('sets.resume')} · {resume.name}</button>}
  {error&&<p role="alert">{error}</p>}
  {notice&&<p role="status">{notice}</p>}
  {ready&&!error&&!visible.length&&<p role="status">{sets.length?t('common.notFound'):t('game.noSets')}</p>}
  {visible.map(s=>{
   const meta=properties(s);
   return <div key={s.id} className="vocab-list-row">
    {onPlay&&<input type="checkbox" aria-label={s.name} checked={chosen.includes(s.id)} onChange={()=>toggle(s.id)}/>}
    <button type="button" className="vocab-open" onClick={()=>onPlay?toggle(s.id):start(s)}>
     <svg width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true"><path d="M12 6Q8 3 2 5v14q6-2 10 1 4-3 10-1V5q-6-2-10 1v14"/></svg>
     <span className="vs-description">
      <strong onMouseEnter={titleOnOverflow}>{s.name}</strong>
      <small>{[count(s.pairs.length),[meta.study,meta.translation].filter(Boolean).join(' → ')].filter(Boolean).join(' · ')}</small>
      <span className="vs-chips">{[audienceName(meta.audience),...meta.levels,...meta.tags].map((v,i)=><span key={i}>{v}</span>)}</span>
     </span>
    </button>
    {s.id.startsWith('preset:')?null:pickerOnly?<a href={vocabularyHref(s.id)} target="_blank" rel="noopener" aria-label={t('common.edit')+' · '+s.name}>{t('common.edit')} ↗</a>:<ItemMenu label={t('materials.actionsFor')+' '+s.name}>
     <button type="button" onClick={()=>start(s)}>{t('common.edit')}</button>
     <button type="button" onClick={()=>start({...s,id:'',insertId:crypto.randomUUID(),name:s.name+' ('+t('common.copy')+')'})}>{t('common.copy')}</button>
     <button type="button" className="ml-trash-danger" disabled={trash.busy} onClick={()=>trash.move(s.id)}>{t('trash.move')}</button>
    </ItemMenu>}
   </div>;
  })}
  {onPlay&&<div className="vs-selection">
   <strong>{t('sets.selected')} · {selection.length}</strong>
   <button type="button" className="vocab-primary" disabled={!selection.length} onClick={()=>onPlay(combine(selection),selection)}>{t('sets.use')}</button>
  </div>}
 </section>;
}
