import {type ReactNode,useEffect,useMemo,useState} from 'react';
import {t} from '../i18n';
import {supabase} from '../supabase';
import {FolderIcon} from '../materials/FolderIcon';
import {aspects,branchRows,catalogIndex,type Aspect,type Branch,type Catalog} from './catalog';
import './catalog.css';

export type CatalogPath={language:string;aspect:Aspect|'all'|'loose';id?:string};
const languageName=(code:string)=>{
 try{return new Intl.DisplayNames([code],{type:'language'}).of(code)?.replace(/^./u,c=>c.toLocaleUpperCase(code))??code;}
 catch{return code;}
};
const toggle=(ids:string[],id:string)=>ids.includes(id)?ids.filter(k=>k!==id):[...ids,id];

export function DiagnosticCatalog({tabs,path,navigate,open,busy}:{
 tabs:ReactNode;path:CatalogPath;navigate:(value:CatalogPath)=>void;open:(material:string,exercise:string)=>void;busy:boolean;
}){
 const [catalog,setCatalog]=useState<Catalog>();
 const [edit,setEdit]=useState<Branch>();
 const [saving,setSaving]=useState(false);
 const [error,setError]=useState('');
 const [tag,filterTag]=useState('');
 const [query,search]=useState('');
 const [reload,retry]=useState(0);
 useEffect(()=>{
  let active=true;
  async function load(){
   const {data,error}=await supabase.rpc('diagnostic_catalog');
   if(!active)return;
   if(error||!data)setError(t('diagnostic.studentFailed'));
   else setCatalog(data);
  }
  void load().catch(()=>{if(active)setError(t('diagnostic.studentFailed'));});
  return ()=>{active=false;};
 },[reload]);
 const languages=[...new Set(catalog?.materials.map(m=>m.language.toLowerCase()))].sort();
 const language=languages.includes(path.language)?path.language:languages[0];
 const {rows,tags}=useMemo(()=>catalogIndex(catalog?.materials??[],language),[catalog,language]);
 if(!catalog)return <>{tabs}{error?<p role="alert">{error} <button onClick={()=>{setError('');retry(reload+1);}}>{t('diagnostic.tryAgain')}</button></p>:<p>{t('common.loading')}</p>}</>;
 if(!language)return <>{tabs}<p>{t('diagnostic.empty')}</p></>;
 const nodes=catalog.nodes.filter(n=>n.language===language);
 const {aspect}=path;
 const branch=nodes.filter(n=>n.aspect===aspect);
 const selected=branch.find(n=>n.id===path.id);
 const topic=selected?.parent?branch.find(n=>n.id===selected.parent):selected;
 const target=selected?branch.filter(n=>n.id===selected.id||n.parent===selected.id):branch;
 const filed=new Set(branchRows(rows,nodes).map(r=>r.id));
 const visible=aspect==='all'?rows:aspect==='loose'?rows.filter(r=>!filed.has(r.id)):branchRows(rows,target);
 const matches=visible.filter(r=>(!tag||r.tags.includes(tag))&&[r.title,r.number,r.prompt].join(' ').toLowerCase().includes(query.trim().toLowerCase()));
 function go(next:CatalogPath){navigate(next);filterTag('');search('');setError('');}
 function add(parent:string|null){
  if(aspect==='all'||aspect==='loose')return;
  setEdit({language,aspect,parent,id:crypto.randomUUID(),title:'',tags:[],exercises:[],revision:0});
 }
 async function save(node:Branch){
  setSaving(true);setError('');
  try{
   const {data,error}=await supabase.rpc('diagnostic_catalog',{p_node:node});
   if(error||!data){setError(t(error?.code==='PT409'?'diagnostic.materialConflict':'diagnostic.studentFailed'));return;}
   setCatalog(old=>old&&({...old,nodes:[...old.nodes.filter(n=>n.id!==node.id),data]}));
   go({language,aspect,id:node.id});setEdit(undefined);
  }catch{setError(t('diagnostic.studentFailed'));}
  finally{setSaving(false);}
 }
 const trail:{label:string;path:CatalogPath}[]=[
  {label:languageName(language),path:{language,aspect:'all'}},
  {label:t(`diagnostic.catalog.${aspect}`),path:{language,aspect}},
 ];
 if(topic&&(!edit||edit.parent||edit.revision))trail.push({label:topic.title,path:{language,aspect,id:topic.id}});
 if(selected?.parent&&(!edit||edit.revision))trail.push({label:selected.title,path});
 const folder=(n:Branch)=><button type="button" className="dc-folder" key={n.id} aria-pressed={selected===n}
   onClick={()=>go({language,aspect,id:n.id})}><FolderIcon filled={selected===n}/>{n.title}</button>;
 return <>
  <nav className="pp-diagnostic-breadcrumbs dc-path" aria-label={t('materials.breadcrumbs')}>
   {trail.map((item,index)=><span key={index}>
    {index>0&&<i aria-hidden="true">›</i>}
    {index===trail.length-1?<span aria-current="page">{item.label}</span>:
     <button type="button" disabled={busy||!!edit} onClick={()=>go(item.path)}>{item.label}</button>}
   </span>)}
  </nav>
  {tabs}
  <div className="dc-library">
  <fieldset disabled={busy||!!edit} className="dc-sidebar">
   <select aria-label={t('diagnostic.catalog.language')} value={language} onChange={e=>go({language:e.target.value,aspect:'all'})}>
    {languages.map(l=><option key={l} value={l}>{languageName(l)}</option>)}
   </select>
   {(['all',...aspects,'loose'] as const).map(a=><button type="button" key={a} aria-pressed={a===aspect}
    onClick={()=>go({language,aspect:a})}><FolderIcon filled={a===aspect}/>{t(`diagnostic.catalog.${a}`)}</button>)}
  </fieldset>
  <div className="dc-main">
   {error&&<p role="alert">{error}</p>}
   {edit?<form onSubmit={e=>{e.preventDefault();if(edit.title.trim()&&!saving)void save(edit);}}>
    <fieldset disabled={saving}>
     <label>{edit.parent?t('diagnostic.rule'):t('diagnostic.topic')}
      <input autoFocus required maxLength={120} value={edit.title} onChange={e=>setEdit({...edit,title:e.target.value})}/>
     </label>
     <p>{t('diagnostic.catalog.hint')}</p>
     {tags.size>0&&<><h4>{t('diagnostic.catalog.tags')}</h4><div className="dc-links">
      {[...tags].map(([id,name])=><label key={id}><input type="checkbox" checked={edit.tags.includes(id)}
       onChange={()=>setEdit({...edit,tags:toggle(edit.tags,id)})}/>{name}</label>)}
     </div></>}
     <h4>{t('diagnostic.catalog.manual')}</h4><div className="dc-links">
      {rows.map(r=><label key={r.id}><input type="checkbox" checked={edit.exercises.includes(r.id)}
       onChange={()=>setEdit({...edit,exercises:toggle(edit.exercises,r.id)})}/>{r.title} · {r.number} · {r.prompt}</label>)}
     </div>
     <div className="dc-tools"><button className="pp-diagnostic-primary" disabled={!edit.title.trim()}>{t('diagnostic.catalog.save')}</button>
      <button type="button" onClick={()=>{setEdit(undefined);setError('');if(error)retry(reload+1);}}>{t('common.cancel')}</button></div>
    </fieldset>
   </form>:<>
    {aspect!=='all'&&aspect!=='loose'&&<>
     <div className="dc-tools">{branch.filter(n=>!n.parent).map(folder)}
      {catalog.editable&&<button onClick={()=>add(null)}>＋ {t('diagnostic.catalog.addTopic')}</button>}</div>
     {topic&&<div className="dc-tools">{branch.filter(n=>n.parent===topic.id).map(folder)}
      {catalog.editable&&<>
       {aspect!=='reading'&&aspect!=='listening'&&<button onClick={()=>add(topic.id)}>＋ {t('diagnostic.catalog.addRule')}</button>}
       <button onClick={()=>setEdit(selected)}>{t('diagnostic.catalog.edit')}</button>
      </>}</div>}
    </>}
    {(aspect==='all'||aspect==='loose')&&tags.size>0&&<select style={{minWidth:0,maxWidth:'100%'}} value={tag}
     aria-label={t('diagnostic.catalog.tags')} onChange={event=>filterTag(event.target.value)}>
     <option value="">{t('diagnostic.catalog.tags')}</option>
     {[...tags].map(([key,title])=><option key={key} value={key}>{title}</option>)}
    </select>}
    <div className="dc-tools"><strong>{t('diagnostic.catalog.all')} · {matches.length}</strong>
     <input type="search" aria-label={t('diagnostic.catalog.search')} placeholder={t('diagnostic.catalog.search')} value={query} onChange={e=>search(e.target.value)}/></div>
    {matches.length===0&&<p>{query?t('diagnostic.catalog.none'):t('diagnostic.catalog.empty')}</p>}
    {matches.map(r=><button className="dc-row" disabled={busy} key={r.id} onClick={()=>open(r.material,r.exercise)}>
     <span><strong>{r.title} · {r.number}</strong><span>{r.prompt}</span></span><span aria-hidden="true">›</span>
    </button>)}
   </>}
  </div>
  </div>
 </>;
}
