import {DiagnosticDropdown} from './DiagnosticDropdown';
import {type DragEvent,type ReactNode,useMemo,useState} from 'react';
import {t} from '../i18n';
import {supabase} from '../supabase';
import {FolderIcon} from '../materials/FolderIcon';
import {aspects,type Branch,type Catalog} from './catalog';
import {catalogTree,emptyLayout,insertAt,type Folder,type Layout,type Row} from './catalogTree';
import type {SavedDiagnostic} from './teacherApi';
import {Review} from './Review';
import './catalog.css';

export type CatalogPath={language:string;id:string};
const languageName=(code:string)=>{
 try{return new Intl.DisplayNames([code],{type:'language'}).of(code)?.replace(/^./u,c=>c.toLocaleUpperCase(code))??code;}
 catch{return code;}
};
const toggle=(ids:string[],id:string)=>ids.includes(id)?ids.filter(k=>k!==id):[...ids,id];
const names=()=>({
 tests:t('diagnostic.catalog.tests'),custom:t('diagnostic.catalog.custom'),exercises:t('diagnostic.exercises'),
 grammar:t('diagnostic.catalog.grammar'),vocabulary:t('diagnostic.catalog.vocabulary'),reading:t('diagnostic.catalog.reading'),
 listening:t('diagnostic.catalog.listening'),writing:t('diagnostic.catalog.writing'),speaking:t('diagnostic.catalog.speaking'),
 loose:t('diagnostic.catalog.loose')
});
type Props={
 user:string;catalog:Catalog;update:(value:Catalog)=>void;record:(value:SavedDiagnostic)=>void;
 notify:(message:string)=>void;path:CatalogPath;navigate:(value:CatalogPath)=>void;
 open:(material:string,exercise?:string)=>void;busy:boolean;trash:(id:string)=>void;
};
export function DiagnosticCatalog(props:Props){
 const languages=[...new Set(props.catalog.materials.map(m=>m.language.toLowerCase()))].sort();
 const language=languages.includes(props.path.language)?props.path.language:languages[0];
 return language?<Library {...props} key={language} language={language} languages={languages}/>:<p>{t('diagnostic.empty')}</p>;
}

function Library({catalog,user,update,language,languages,path,navigate,busy,open,trash,notify,record}:Props&{language:string;languages:string[]}){
 const key='diagnostics.layout.v1:'+user+':'+language;
 const [layout,setLayout]=useState<Layout>(()=>{try{return JSON.parse(localStorage.getItem(key)??'null')??emptyLayout;}catch{return emptyLayout;}});
 const [edit,setEdit]=useState<Branch>();
 const [saving,setSaving]=useState(false);
 const [error,setError]=useState('');
 const [query,search]=useState('');
 const [selection,select]=useState<Row[]>();
 const [review,setReview]=useState(false);
 const [collapsed,collapse]=useState<string[]>([]);
 const [drag,setDrag]=useState<{id:string;folder:boolean;root:string}>();
 const [hover,setHover]=useState('');
 const {folders,children,trail,root,items,rows,tags}=useMemo(()=>catalogTree(catalog,language,layout),[catalog,language,layout]);
 const current=folders.get(path.id)??folders.get('tests')!;
 const tests=root(current.id)==='tests';
 const labels=names();
 const label=(f:Folder)=>layout.names?.[f.id]||f.title||labels[f.id as keyof typeof labels];
 const selected=new Set(selection?.map(r=>r.id));
 const matches=items(current.id).filter(r=>[r.title,r.source,r.search].join(' ').toLowerCase().includes(query.trim().toLowerCase()));
 function go(id:string){
  notify('');
  navigate({language,id});search('');setError('');
  collapse(old=>old.filter(k=>!trail(id).some(f=>f.id===k)));
 }
 function persist(next:Layout){
  try{localStorage.setItem(key,JSON.stringify(next));setLayout(next);return true;}
  catch{setError(t('diagnostic.studentFailed'));return false;}
 }
 function add(){
  const aspect=trail(current.id).find(f=>f.branch)?.branch?.aspect??aspects.find(id=>id===current.id)??'grammar';
  setEdit({language,aspect,parent:current.branch&&!current.branch.parent?current.id:null,id:crypto.randomUUID(),title:'',tags:[],exercises:[],revision:0});
 }
 async function save(node:Branch){
  setSaving(true);setError('');
  try{
   if(node.revision&&!current.branch&&!layout.folders[node.id]){
    if(!persist({...layout,names:{...layout.names,[node.id]:node.title.trim()}}))return;
   }else if(tests){
    if(!persist({...layout,folders:{...layout.folders,[node.id]:node.title.trim()},parents:{...layout.parents,[node.id]:node.revision?current.parent:current.id}}))return;
   }else{
    const {data,error}=await supabase.rpc('diagnostic_catalog',{p_node:node});
    if(error||!data){setError(t(error?.code==='PT409'?'diagnostic.materialConflict':'diagnostic.studentFailed'));return;}
    update({...catalog,nodes:[...catalog.nodes.filter(n=>n.id!==node.id),data]});
    const parents={...layout.parents};
    if(!node.revision)parents[node.id]=current.id;
    for(const id of node.exercises)if(!current.branch?.exercises.includes(id)||!node.revision)delete parents[id];
    if(!persist({...layout,parents})) {setEdit(undefined);return;}
   }
   go(node.id);setEdit(undefined);
  }catch{setError(t('diagnostic.studentFailed'));}
  finally{setSaving(false);}
 }
 function check(group:Row[],name:string){
  const count=group.filter(r=>selected.has(r.id)).length;
  return <input type="checkbox" aria-label={name} disabled={!group.length} checked={count>0&&count===group.length}
   ref={input=>{if(input)input.indeterminate=count>0&&count<group.length;}}
   onChange={()=>{const ids=new Set(group.map(r=>r.id));
    select(count===group.length?selection?.filter(r=>!ids.has(r.id)):[...selection??[],...group.filter(r=>!selected.has(r.id))]);}}/>;
 }
 function dragProps(id:string,folder:boolean){
  const section=folder?root(id):root(current.id);
  function target(e:DragEvent){
   if(!drag||drag.id===id||drag.root!==section||(!folder&&drag.folder))return;
   const box=e.currentTarget.getBoundingClientRect();
   const ratio=(e.clientY-box.top)/box.height;
   const zone=folder?(!drag.folder||!folders.get(id)?.parent||ratio>.25&&ratio<.75?'in':ratio<.5?'before':'after'):ratio<.5?'before':'after';
   const parent=folder?(zone==='in'?id:folders.get(id)!.parent):current.id;
   if(drag.folder&&trail(parent).some(f=>f.id===drag.id))return;
   e.preventDefault();
   return {zone,parent};
  }
  return {
   draggable:catalog.editable&&!selection&&!busy&&(!folder||!!folders.get(id)?.parent),
   onDragStart:(e:DragEvent)=>{e.dataTransfer.setData('text/plain',id);e.dataTransfer.effectAllowed='move';setDrag({id,folder,root:section});},
   onDragEnd:()=>{setDrag(undefined);setHover('');},
   onDragOver:(e:DragEvent)=>{const hit=target(e);setHover(hit?id+hit.zone:'');},
   onDragLeave:(e:DragEvent)=>{if(!e.currentTarget.contains(e.relatedTarget as Node|null))setHover('');},
   'data-drop':drag&&hover.startsWith(id)?hover.slice(id.length):undefined,
   onDrop:(e:DragEvent)=>{
    const hit=target(e);setHover('');setDrag(undefined);
    if(!hit||!drag)return;
    const {parent,zone}=hit;
    const group=drag.folder?children(parent):items(parent);
    const orderKey=drag.folder?'folders:'+parent:parent;
    const order=insertAt(group.map(r=>r.id),drag.id,zone==='in'?undefined:id,zone==='after');
    persist({...layout,parents:folder?{...layout.parents,[drag.id]:parent}:layout.parents,order:{...layout.order,[orderKey]:order}});
    collapse(old=>old.filter(k=>k!==parent));
   }
  };
 }
 function tree(f:Folder):ReactNode{
  const nested=children(f.id),expanded=!collapsed.includes(f.id);
  return <div key={f.id}>
   <div className="dc-node" {...dragProps(f.id,true)} aria-current={f===current?'page':undefined}>
    {selection&&root(f.id)==='exercises'&&check(items(f.id),label(f))}
    {nested.length?<button aria-expanded={expanded} aria-label={label(f)} onClick={()=>collapse(toggle(collapsed,f.id))}>{expanded?'⌄':'›'}</button>:<i/>}
    <button className="dc-folder" title={label(f)} onClick={()=>go(f.id)}><FolderIcon filled={f===current||!!nested.length&&expanded}/><span>{label(f)}</span></button>
   </div>
   {expanded&&nested.length>0&&<div className="dc-children">{nested.map(tree)}</div>}
  </div>;
 }
 function finish(success=false){
  select(undefined);setReview(false);
  if(success){go('custom');notify(t('diagnostic.assignedSuccess'));}
 }
 if(review&&selection)return <div className="dc-library dc-review"><Review user={user} rows={selection} change={select} record={record} finish={finish}/></div>;
 return <>
 <div className="dc-library">
  <fieldset disabled={busy||!!edit} className="dc-sidebar">
   <DiagnosticDropdown label={t('diagnostic.catalog.language')} value={language} disabled={!!selection}
    options={languages.map(l=>[l,languageName(l)])} onChange={language=>navigate({language,id:'tests'})}/>
   {children('').map(tree)}
  </fieldset>
  <div className="dc-main">
   <nav className="pp-diagnostic-breadcrumbs dc-path" aria-label={t('materials.breadcrumbs')}>
    <span>{languageName(language)}</span>
    {trail(current.id).map(f=><span key={f.id}><i aria-hidden="true">›</i>
     {f===current?<strong aria-current="page">{label(f)}</strong>:<button disabled={busy||!!edit} onClick={()=>go(f.id)}>{label(f)}</button>}</span>)}
   </nav>
   {error&&<p role="alert">{error}</p>}
   {edit?<form onSubmit={e=>{e.preventDefault();if(edit.title.trim()&&!saving)void save(edit);}}>
    <fieldset disabled={saving}>
     <label>{t('diagnostic.title')}
      <input autoFocus required maxLength={120} value={edit.title} onChange={e=>setEdit({...edit,title:e.target.value})}/>
     </label>
     {!tests&&(!edit.revision||current.branch)&&<><p>{t('diagnostic.catalog.hint')}</p>
     {tags.size>0&&<><h4>{t('diagnostic.catalog.tags')}</h4><div className="dc-links">
      {[...tags].map(([id,name])=><label key={id}><input type="checkbox" checked={edit.tags.includes(id)}
       onChange={()=>setEdit({...edit,tags:toggle(edit.tags,id)})}/>{name}</label>)}
     </div></>}
     <h4>{t('diagnostic.catalog.manual')}</h4><div className="dc-links">
      {rows.map(r=><label key={r.id}><input type="checkbox" checked={edit.exercises.includes(r.id)}
       onChange={()=>setEdit({...edit,exercises:toggle(edit.exercises,r.id)})}/>{r.title} · {r.number} · {r.prompt}</label>)}
     </div>
     </>}
     <div className="dc-tools"><button className="pp-diagnostic-primary" disabled={!edit.title.trim()}>{t('diagnostic.catalog.save')}</button>
      <button type="button" onClick={()=>{setEdit(undefined);setError('');}}>{t('common.cancel')}</button></div>
    </fieldset>
   </form>:<>
    <div className="dc-tools">
     <strong>{selection&&!tests&&check(items(current.id),label(current))} {tests?labels.tests:labels.exercises} · {matches.length}</strong>
     <input type="search" aria-label={t('diagnostic.catalog.search')} placeholder={t('diagnostic.catalog.search')} value={query} onChange={e=>search(e.target.value)}/>
     {catalog.editable&&!selection&&<button className="dc-primary" disabled={busy} onClick={()=>{select([]);if(tests)go('exercises');}}>{t('diagnostic.assign')}</button>}
    </div>
    {catalog.editable&&!selection&&<div className="dc-tools">
     <button disabled={busy} onClick={add}>＋ {t('materials.newFolder')}</button>
     {current.branch&&<button disabled={busy} onClick={()=>setEdit(current.branch)}>{t('diagnostic.catalog.edit')}</button>}
     {!current.branch&&current.parent&&<button disabled={busy} onClick={()=>setEdit({id:current.id,language,title:label(current),aspect:'grammar',parent:null,revision:1,tags:[],exercises:[]})}>{t('materials.renameFolder')}</button>}
    </div>}
    {!matches.length&&<p>{t(query?'diagnostic.catalog.none':tests?'diagnostic.empty':'diagnostic.catalog.empty')}</p>}
    <div className="dc-list">{matches.map(r=><div className="dc-line" key={r.id} {...dragProps(r.id,false)}>
     {selection&&r.exercise&&check([r],r.title)}
     <button className="dc-row" disabled={busy||!!selection&&tests} title={[r.title,r.source].filter(Boolean).join(' · ')}
      onClick={()=>selection?select(selected.has(r.id)?selection.filter(x=>x.id!==r.id):[...selection,r]):open(r.material,r.exercise)}>
      {!selection&&<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><path d="M5 2h9l5 5v15H5zM14 2v6h5M8 14l3 3 5-6"/></svg>}
      <span>{r.title}</span>{!selection&&<i aria-hidden="true">›</i>}
     </button>
     {tests&&!selection&&catalog.editable&&<button className="ml-trash-danger" disabled={busy} aria-label={t('trash.move')} title={t('trash.move')} onClick={()=>trash(r.id)}>
      <svg width="18" height="18" viewBox="0 0 24 24" stroke="currentColor" fill="none" strokeWidth="1.7" aria-hidden="true"><path d="M3 6h18M9 6V3h6v3M5 6l1 15h12l1-15M10 10v7m4-7v7"/></svg>
     </button>}
    </div>)}</div>
   </>}
  </div>
 </div>
 {selection&&<div className="dc-tools dc-bar">
  <strong aria-live="polite">{t('diagnostic.catalog.selected')} · {selection.length}</strong>
  <button onClick={()=>finish()}>{t('common.cancel')}</button>
  <button className="dc-primary" disabled={!selection.length} onClick={()=>setReview(true)}>{t('diagnostic.studentNext')}</button>
 </div>}
 </>;
}
