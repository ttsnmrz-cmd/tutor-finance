import {type DragEvent,type ReactNode,useContext,useEffect,useMemo,useState} from 'react';
import {t} from '../i18n';
import {supabase} from '../supabase';
import {createPortal} from 'react-dom';
import {LibraryNode,LibraryContext} from '../materials/LibraryTree';
import {LibraryTools,titleOnOverflow,ToolIcon,ItemMenu,confirmFolder} from '../materials/LibraryTools';
import type {TrashPayload} from '../materials/trash';
import {TrashIcon} from '../materials/MaterialTrash';
import {aspects,type Branch,type Catalog} from './catalog';
import {catalogTree,emptyLayout,insertAt,type Folder,type Layout,type Row} from './catalogTree';
import type {SavedDiagnostic} from './teacherApi';
import {Review} from './Review';
import {ExerciseTopicButton} from './ExerciseTopicButton';
import {ListState} from '../ui/ListState';
import './catalog.css';

export type CatalogPath={language:string;id:string};
const languageName=(code:string)=>{
 try{return new Intl.DisplayNames([code],{type:'language'}).of(code)?.replace(/^./u,c=>c.toLocaleUpperCase(code))??code;}
 catch{return code;}
};
export type CatalogLocation={language:string;folders:{id:string;title:string}[]};

export function DiagnosticBreadcrumbs({location,inTest,disabled,onMaterials,navigate}:{
 location?:CatalogLocation;inTest?:boolean;disabled?:boolean;onMaterials?:()=>void;navigate:(value?:CatalogPath)=>void;
}){
 const folders=location?.folders??[];
 const language=location?.language;
 const tests=language?{language,id:'tests'}:undefined;
 const crumbs=[
  {id:'materials',title:t('navigation.materials'),action:onMaterials},
  {id:'diagnostics',title:t('diagnostic.materials'),action:()=>navigate(inTest?undefined:tests)},
  ...(language?[{id:'language',title:languageName(language),action:()=>navigate(tests)}]:[]),
  ...folders.map((folder,index)=>({id:folder.id,title:folder.title,
   action:inTest||index<folders.length-1?()=>navigate({language:language!,id:folder.id}):undefined})),
 ];
 return <nav className="pp-diagnostic-breadcrumbs dc-path" aria-label={t('materials.breadcrumbs')}>
  {crumbs.map(({id,title,action},index)=><span key={id}>{index>0&&<i aria-hidden="true">›</i>}
   {action?<button type="button" disabled={disabled} onClick={action}>{title}</button>:
    <span aria-current={!inTest&&index===crumbs.length-1?'page':undefined}>{title}</span>}
  </span>)}
 </nav>;
}

const exerciseDragType='application/x-profiprofit-diagnostic-exercise';
const toggle=(ids:string[],id:string)=>ids.includes(id)?ids.filter(k=>k!==id):[...ids,id];
const names=()=>({
 tests:t('diagnostic.catalog.tests'),custom:t('diagnostic.catalog.custom'),exercises:t('diagnostic.exercises'),
 grammar:t('diagnostic.catalog.grammar'),vocabulary:t('diagnostic.catalog.vocabulary'),reading:t('diagnostic.catalog.reading'),
 listening:t('diagnostic.catalog.listening'),writing:t('diagnostic.catalog.writing'),speaking:t('diagnostic.catalog.speaking'),
 loose:t('diagnostic.catalog.loose')
});
type Props={
 importButton:ReactNode;hide:(kind:'exercise'|'diagnostic_folder',payload:TrashPayload)=>void;
 user:string;catalog:Catalog;update:(value:Catalog)=>void;record:(value:SavedDiagnostic)=>void;
 notify:(message:string)=>void;path:CatalogPath;navigate:(value:CatalogPath)=>void;
 open:(material:string,exercise:string|undefined,origin:CatalogLocation)=>void;onMaterials?:()=>void;busy:boolean;trash:(id:string)=>void;
};
export function DiagnosticCatalog(props:Props){
 const languages=[...new Set(props.catalog.materials.map(m=>m.language.toLowerCase()))].sort();
 const language=languages.includes(props.path.language)?props.path.language:languages[0];
 return language?<Library {...props} key={language} language={language} languages={languages}/>:<p>{t('diagnostic.empty')}</p>;
}

function Library({catalog,user,importButton,hide,update,language,languages,path,navigate,busy,open,trash,notify,record,onMaterials}:Props&{language:string;languages:string[]}){
 const key='diagnostics.layout.v1:'+user+':'+language;
 const [layout,setLayout]=useState<Layout>(()=>{try{return JSON.parse(localStorage.getItem(key)??'null')??emptyLayout;}catch{return emptyLayout;}});
 const [edit,setEdit]=useState<Branch>();
 const [saving,setSaving]=useState(false);
 const [error,setError]=useState('');
 const [query,search]=useState('');
 const [selection,select]=useState<Row[]>();
 const [review,setReview]=useState(false);
 const context=useContext(LibraryContext);
 const [byName,sortByName]=useState(false);
 const [cards,showCards]=useState(false);
 const [drag,setDrag]=useState<{id:string;folder:boolean;root:string}>();
 const [hover,setHover]=useState<{id:string;zone:string}>();
 const {folders,children,trail,root,items,rows,tags}=useMemo(()=>catalogTree(catalog,language,layout),[catalog,language,layout]);
 const current=folders.get(path.id)??folders.get('tests')!;
 const tests=root(current.id)==='tests';
 const labels=names();
 const label=(f:Folder)=>layout.names?.[f.id]||f.title||labels[f.id as keyof typeof labels];
 const heading=current.id==='exercises'?t('diagnostic.catalog.all'):label(current);
 const location:CatalogLocation={language,folders:trail(current.id).map(f=>({id:f.id,title:label(f)}))};
 const selected=new Set(selection?.map(r=>r.id));
 const matches=items(current.id).filter(r=>[r.title,r.source,r.search].join(' ').toLowerCase().includes(query.trim().toLowerCase()));
 if(byName)matches.sort((a,b)=>a.title.localeCompare(b.title));
 const treeId=(id:string)=>'diagnostics:'+language+':'+id;
 const trashTarget=context?.trashTarget;
 const dragRow=drag&&!drag.folder&&drag.root==='exercises'?matches.find(row=>row.id===drag.id&&row.exercise):undefined;
 function hideExercise(row:Row){hide('exercise',{language,title:row.title.slice(0,2000),keys:[row.id]});}
 useEffect(()=>{
  if(!trashTarget||!dragRow||!catalog.editable||selection||busy||edit)return;
  const valid=(e:globalThis.DragEvent)=>!trashTarget.disabled&&e.dataTransfer?.types.includes(exerciseDragType);
  const clear=()=>trashTarget.removeAttribute('data-diagnostic-trash-drop');
  const over=(e:globalThis.DragEvent)=>{
   if(!valid(e)||!e.dataTransfer)return;
   e.preventDefault();e.dataTransfer.dropEffect='move';
   trashTarget.setAttribute('data-diagnostic-trash-drop','');
  };
  const leave=(e:globalThis.DragEvent)=>{if(!(e.relatedTarget instanceof Node&&trashTarget.contains(e.relatedTarget)))clear();};
  const drop=(e:globalThis.DragEvent)=>{
   clear();
   if(!valid(e)||e.dataTransfer?.getData(exerciseDragType)!==dragRow.id)return;
   e.preventDefault();e.stopPropagation();setDrag(undefined);setHover(undefined);
   hideExercise(dragRow);
  };
  trashTarget.addEventListener('dragover',over);
  trashTarget.addEventListener('dragleave',leave);
  trashTarget.addEventListener('drop',drop);
  return ()=>{
   clear();
   trashTarget.removeEventListener('dragover',over);
   trashTarget.removeEventListener('dragleave',leave);
   trashTarget.removeEventListener('drop',drop);
  };
 },[trashTarget,dragRow,catalog.editable,selection,busy,edit,hide,language]);
 function go(id:string){
  notify('');
  navigate({language,id});search('');setError('');
  context?.reveal(['diagnostics','diagnostics:'+language,...trail(id).map(f=>treeId(f.id))]);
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
   // Built-in categories cannot become descendants of a removable folder.
   if(drag.folder&&!folders.get(drag.id)?.branch&&!layout.folders[drag.id]&&(folders.get(parent)?.branch||layout.folders[parent]))return;
   e.preventDefault();
   return {zone,parent};
  }
  return {
   draggable:catalog.editable&&!selection&&!busy&&!edit&&(folder||!byName)&&(!folder||!!folders.get(id)?.parent),
   onDragStart:(e:DragEvent)=>{
    e.dataTransfer.setData('text/plain',id);
    if(!folder&&section==='exercises'&&matches.some(row=>row.id===id&&row.exercise))
     e.dataTransfer.setData(exerciseDragType,id);
    e.dataTransfer.effectAllowed='move';setDrag({id,folder,root:section});
   },
   onDragEnd:()=>{setDrag(undefined);setHover(undefined);},
   onDragOver:(e:DragEvent)=>{const hit=target(e);setHover(hit?{id,zone:hit.zone}:undefined);},
   onDragLeave:(e:DragEvent)=>{if(!e.currentTarget.contains(e.relatedTarget as Node|null))setHover(undefined);},
   'data-drop':drag&&hover?.id===id?hover.zone:undefined,
   onDrop:(e:DragEvent)=>{
    const hit=target(e);setHover(undefined);setDrag(undefined);
    if(!hit||!drag)return;
    const {parent,zone}=hit;
    const group=drag.folder?children(parent):items(parent);
    const orderKey=drag.folder?'folders:'+parent:parent;
    const order=insertAt(group.map(r=>r.id),drag.id,zone==='in'?undefined:id,zone==='after');
    persist({...layout,parents:folder?{...layout.parents,[drag.id]:parent}:layout.parents,order:{...layout.order,[orderKey]:order}});
    context?.reveal([treeId(parent)]);
   }
  };
 }
 async function removeFolder(f:Folder){
  const nested=[f.id];
  for(const id of nested)nested.push(...children(id).map(child=>child.id));
  const keys=[...nested.filter(id=>folders.get(id)?.branch||layout.folders[id]),...items(f.id).map(r=>r.id)];
  if(await confirmFolder(label(f),keys.length>1))hide('diagnostic_folder',{title:label(f),language,keys});
 }
 function editFolder(f:Folder){
  go(f.id);
  setEdit(f.branch??{id:f.id,language,title:label(f),aspect:'grammar',parent:null,revision:1,tags:[],exercises:[]});
 }
 function controls(f:Folder){
  if(!catalog.editable||selection||!f.parent||edit)return null;
  return <>
   <button disabled={busy} onClick={()=>editFolder(f)}>
    {f.branch?t('diagnostic.catalog.edit'):t('materials.renameFolder')}
   </button>
   {(f.branch||layout.folders[f.id])&&<button className="ml-trash-danger" disabled={busy} onClick={()=>removeFolder(f)}>{t('trash.move')}</button>}
  </>;
 }
 function tree(f:Folder):ReactNode{
  const nested=children(f.id),menu=controls(f);
  const renameOnly=!!menu&&!f.branch&&!layout.folders[f.id];
  const folderAction=renameOnly?<button type="button" className="dc-folder-rename" disabled={busy}
   aria-label={t('materials.renameFolder')+' · '+label(f)} title={t('materials.renameFolder')} onClick={()=>editFolder(f)}>
   <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="m15 5 4 4M4 20l4-.8L20 7a2.8 2.8 0 0 0-4-4L4.8 15z"/>
   </svg></button>:menu&&<ItemMenu label={t('materials.actionsFor')+' '+label(f)}>{menu}</ItemMenu>;
  return <LibraryNode key={f.id} id={treeId(f.id)} title={label(f)} active={f===current} disabled={busy||!!edit}
   events={dragProps(f.id,true)} select={()=>go(f.id)} menu={folderAction}
   checkbox={selection&&root(f.id)==='exercises'&&check(items(f.id),label(f))}>
   {nested.length?nested.map(tree):null}
  </LibraryNode>;
 }
 function finish(success=false){
  select(undefined);setReview(false);
  if(success){go('custom');notify(t('diagnostic.assignedSuccess'));}
 }
 // Open the initial language once, then honour the user's saved expansion state.
 useEffect(()=>{
  if(!path.language){
   navigate({language,id:current.id});
   context?.reveal(['diagnostics:'+language]);
  }
 },[language,path.language]);
 function languageFolder(code:string){
  const id='diagnostics:'+code;
  const active=code===language;
  function enter(){
   if(!active)navigate({language:code,id:'tests'});
   context?.reveal([id]);
  }
  return <LibraryNode key={code} id={id} title={languageName(code)} disabled={!!selection&&!active}
   collapsed={!active} select={enter} expand={enter}>
   {active&&children('').map(tree)}
  </LibraryNode>;
 }
 if(review&&selection)return <div className="dc-library dc-review"><Review user={user} rows={selection} change={select} record={record} finish={finish}/></div>;
 const navigation=<fieldset disabled={busy||!!edit} className="ul-diagnostic-tree">
  {languages.map(languageFolder)}
 </fieldset>;
 return <>
 <div className={context?'dc-library dc-unified':'dc-library'}>
  {context?context.slot&&createPortal(navigation,context.slot):navigation}
  <div className="dc-main">
   <LibraryTools title={heading} count={matches.length} search={query} onSearch={search}
    trail={<DiagnosticBreadcrumbs location={location} onMaterials={onMaterials} disabled={busy||!!edit}
     navigate={next=>{if(next)go(next.id);}}/>}
    actions={!edit&&catalog.editable&&!selection&&<>
     {importButton}
     <button className="dc-primary" disabled={busy} onClick={()=>{select([]);if(tests)go('exercises');}}>{t('diagnostic.assign')}</button>
     <button className="ml-new-folder-icon" disabled={busy} title={t('materials.newFolder')} aria-label={t('materials.newFolder')} onClick={add}><ToolIcon kind="folder"/></button>
    </>}
    active={byName||cards}
    options={<>
     <label>{t('materials.sort')}<select value={byName?'name':'manual'} onChange={e=>sortByName(e.target.value==='name')}>
      <option value="manual">{t('materials.manualOrder')}</option><option value="name">{t('materials.byTitle')}</option>
     </select></label>
     <button onClick={()=>showCards(!cards)}>{cards?t('materials.listView'):t('materials.cardView')}</button>
    </>} menu={controls(current)}/>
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
    {selection&&!tests&&<label>{check(items(current.id),label(current))} {label(current)}</label>}
    {!matches.length&&(query.trim()?
     <ListState kind="filtered" title={t('diagnostic.catalog.none')} icon={<ToolIcon kind="filter"/>}
      action={{label:t('common.clearSearch'),onClick:()=>search('')}}/>:
     <p>{t(tests?'diagnostic.empty':'diagnostic.catalog.empty')}</p>)}
    <div className={cards?"dc-list ul-cards":"dc-list"}>{matches.map(r=><div className="dc-line" key={r.id} {...dragProps(r.id,false)}>
     {selection&&r.exercise&&check([r],r.title)}
     <ExerciseTopicButton details={r.details} className="dc-row" disabled={busy||!!selection&&tests}
      onClick={()=>selection?select(selected.has(r.id)?selection.filter(x=>x.id!==r.id):[...selection,r]):open(r.material,r.exercise,location)}>
      {!selection&&<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><path d="M5 2h9l5 5v15H5zM14 2v5h5M8 14l2.5 2.5 5-5"/></svg>}
      <span onMouseEnter={r.exercise?undefined:titleOnOverflow}>{r.title}</span>
     </ExerciseTopicButton>
     {!selection&&catalog.editable&&<button type="button" className="dc-row-trash"
      aria-label={t('trash.move')+' · '+r.title} title={t('trash.move')}
      disabled={busy} onClick={()=>tests?trash(r.id):hideExercise(r)}><TrashIcon/></button>}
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
